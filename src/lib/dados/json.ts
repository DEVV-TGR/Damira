import { criarEmailsJson } from "./json-emails";
import { randomUUID } from "node:crypto";
import { OPCOES_BOLO } from "@/data/bolos-personalizados";
import { casa, DIAS_DA_SEMANA } from "@/data/casa";
import { CARTAS, CATEGORIAS, ementa, SUBCATEGORIAS, type Artigo } from "@/data/ementa";
import type { Box, KitBolo, Linha } from "@/data/encomendas";
import { regraDe } from "@/lib/encomendavel";
import { ALERGENIOS_POR_DEFEITO } from "@/lib/painel";
import { PREDEFINICOES, type HorarioSemanal, type VagaOcupada } from "@/lib/horarios";
import { PRODUTOS, type Produto as ProdutoDasEncomendas } from "@/lib/produtos";
import mensagensEn from "../../../messages/en.json";
import mensagensPt from "../../../messages/pt.json";
import { criarPainelJson, guardarAlteracaoJson, type EstadoJson } from "./json-painel";
import { categoriasDoCatalogo, FAMILIAS_DE_PARTIDA } from "@/db/categorias";
import { arvoreDaLoja, categoriaDe, categoriasOcultas, comFamiliaOculta, type ArvoreGravada } from "./familias";
import {
  conferirPedido,
  cotarLinhas,
  gerarReferencia,
  pedeConfirmacaoInicial,
  pedidoAceite,
  pedidoNovo,
  propostaEmAberto,
} from "./regras";
import {
  EsquemaEntradaPedido,
  EsquemaPedido,
  EsquemaLinhaCesto,
  EsquemaProduto,
  type ConfiguracaoDaCasa,
  type Cotacao,
  type DefinicoesLoja,
  type FonteDeDados,
  type FonteLoja,
  type GrupoComposicao,
  type OpcoesBolo,
  type Variancia,
  type OrdemEmenta,
  type Pedido,
  type PedidoGuardado,
  type Produto,
  type ResultadoCriarPedido,
  type ResultadoProposta,
} from "./tipos";

/**
 * # A implementação provisória: os JSON por trás da fronteira
 *
 * É **o único ficheiro que a migração troca**. A base de dados implementa a
 * mesma `FonteDeDados` (ver `tipos.ts`) e as páginas não dão por nada.
 *
 * ⚠️ **Os pedidos ficam em memória e não persistem.** Um `Map` num processo da
 * Vercel apaga-se no próximo arranque, e dois processos não se veem. Serve para
 * o cesto, o calendário e o checkout poderem ser construídos e testados antes
 * de haver base de dados — **não serve para receber um pedido a sério**, e não
 * está ligado a nenhuma página.
 *
 * ⚠️ **O que a casa ainda não deu fica `null`**, e não se inventa: o tempo de
 * produção, os alergénios, o sinal e o limite. Sem os tempos o calendário não se
 * calcula, e o `criarPedido` responde `indisponivel`. Os valores para trabalhar
 * estão em `exemplo.ts`, à parte.
 */

// ——— Euros → cêntimos ———

/* A conversão acontece uma vez, aqui. Rebenta em vez de arredondar em silêncio:
   um preço de 1,605 € no JSON é um erro de quem o escreveu, e arredondá-lo é
   decidir pela casa quanto custa. Os 95 + 12 de hoje são todos exatos. */
const emCent = (euros: number, onde: string): number => {
  const cent = Math.round(euros * 100);
  if (Math.abs(cent - euros * 100) > 1e-6) {
    throw new Error(`src/lib/dados/json.ts: ${onde} custa ${euros} €, que não é um número de cêntimos.`);
  }
  return cent;
};

// ——— O catálogo ———

/* O «necessita de confirmação» junta-se no fim, de uma vez, para os 107
   (`montarCatalogo`): é calculado, e não um dado dos JSON. */
type SemConfirmacao = Omit<Produto, "pedeConfirmacao">;

/**
 * Os sabores de um artigo, como variância a 0 € (#88). ⚠️ **Os mesmos ids que a
 * migração `0011` dá** (`<produto>-sabor`, `s1`, `s2`…): um cesto feito sobre
 * os JSON tem de continuar a valer sobre a base de dados.
 */
export const varianciaDosSabores = (produtoId: string, sabores: readonly string[]): Variancia[] =>
  sabores.length === 0
    ? []
    : [
        {
          id: `${produtoId}-sabor`,
          nome: { pt: "Sabor", en: "Flavour" },
          escolhas: sabores.map((sabor, i) => ({
            id: `s${i + 1}`,
            nome: { pt: sabor, en: null },
            acrescimoCent: 0,
            ativa: true,
            foto: null,
          })),
        },
      ];

const daEmenta = (artigo: Artigo): SemConfirmacao => {
  /* O mínimo e o passo da encomenda vivem ainda numa tabela por categoria (ver
     `encomendavel.ts`). Passam a ser por produto quando a gerente os puder
     editar; até lá, um artigo sem regra não se encomenda. */
  const regra = regraDe(artigo);
  return {
    id: artigo.id,
    origem: "ementa",
    familia: "ementa",
    boloPersonalizavel: true,
    boloCobertura: null,
    nome: { pt: artigo.nome, en: artigo.nomeEn },
    descricao: artigo.descricao,
    carta: artigo.carta,
    categoria: artigo.categoria,
    subcategoria: artigo.subcategoria,
    unidade: artigo.unidade,
    variantes: artigo.variantes
      ? artigo.variantes.map((variante) => ({
          id: variante.chave,
          rotulo: { pt: variante.chave, en: variante.chave },
          pessoas: null,
          precoCent: emCent(variante.preco, `${artigo.id} (${variante.chave})`),
          composicao: [],
          leva: [],
          ativa: true,
        }))
      : [
          {
            id: "unica",
            rotulo: null,
            pessoas: null,
            precoCent: artigo.preco === null ? null : emCent(artigo.preco, artigo.id),
            composicao: [],
            leva: [],
            ativa: true,
          },
        ],
    tipo: "simples",
    variancias: varianciaDosSabores(artigo.id, artigo.sabores),
    opcoes: [],
    extras: [],
    tempoProducao: null,
    quantidadeMinima: regra?.minimo ?? 1,
    multiplo: regra?.passo ?? 1,
    aVendaOnline: regra !== null,
    apareceNaEmenta: true,
    /* O JSON escreve `[]` em todos, e ali quer dizer que ninguém os preencheu —
       nunca «sem alergénios». Levam os de partida. */
    alergenios: artigo.alergenios.length > 0 ? artigo.alergenios : [...ALERGENIOS_POR_DEFEITO],
    vegan: artigo.vegan,
    fotos: artigo.foto ? [artigo.foto] : [],
    sinalPercent: null,
    limite: null,
    semGluten: false,
    arquivado: false,
    foraDeVenda: false,
    esgotadoNoDia: null,
    diasSemEncomenda: [],
  };
};

const paraPessoas = (n: number) => ({
  pt: mensagensPt.produto.paraPessoas.replace("{n}", String(n)),
  en: mensagensEn.produto.paraPessoas.replace("{n}", String(n)),
});

const linhas = (itens: readonly Linha[]) =>
  itens.map((item) => ({ nome: item.nome, quantidade: item.quantidade }));

/* O que um produto de variante única leva, por família. A box escreve a
   quantidade colada ao nome; o kit de bolo tem-na em coluna própria. */
const composicaoDe = (produto: ProdutoDasEncomendas): GrupoComposicao[] => {
  if (produto.familia === "bolo") {
    return [{ grupo: "itens", linhas: linhas((produto.fonte as KitBolo).itens) }];
  }
  if (produto.familia === "box") {
    const itens = (produto.fonte as Box).itens;
    return [{ grupo: "itens", linhas: itens.map((nome) => ({ nome, quantidade: null })) }];
  }
  return [];
};

const daEncomenda = (produto: ProdutoDasEncomendas): SemConfirmacao => {
  const fonte = produto.fonte;
  const variantes =
    fonte && "escaloes" in fonte
      ? fonte.escaloes.map((escalao) => ({
          id: String(escalao.pessoas),
          rotulo: paraPessoas(escalao.pessoas),
          pessoas: escalao.pessoas,
          precoCent: emCent(escalao.preco, `${produto.id} (${escalao.pessoas} pessoas)`),
          composicao: [
            { grupo: "salgados" as const, linhas: linhas(escalao.salgados) },
            { grupo: "doces" as const, linhas: linhas(escalao.doces) },
          ],
          leva: [],
          ativa: true,
        }))
      : [
          {
            id: "unica",
            rotulo: null,
            pessoas: null,
            precoCent: produto.preco === null ? null : emCent(produto.preco, produto.id),
            composicao: composicaoDe(produto),
            leva: [],
            ativa: true,
          },
        ];

  /* O bolo por medida não vem do JSON e o nome dele vive nas traduções. */
  const medida = produto.familia === "medida";
  return {
    id: produto.id,
    origem: "encomendas",
    familia: produto.familia,
    boloPersonalizavel: true,
    boloCobertura: null,
    nome: medida
      ? { pt: mensagensPt.produto.medida.nome, en: mensagensEn.produto.medida.nome }
      : { pt: produto.nome("pt"), en: produto.nome("en") },
    descricao: medida
      ? { pt: mensagensPt.produto.medida.resumo, en: mensagensEn.produto.medida.resumo }
      : produto.resumo
        ? { pt: produto.resumo("pt"), en: produto.resumo("en") }
        : null,
    carta: null,
    categoria: null,
    subcategoria: null,
    unidade: "un",
    variantes,
    /* O que se descreve pelo que leva é composto — a mesma conta da base de
       dados (`tipoDoProduto`). O bolo por medida é simples. */
    tipo: variantes.some((v) => v.composicao.length > 0) ? "composto" : "simples",
    variancias: [],
    opcoes: [],
    extras: [],
    tempoProducao: null,
    quantidadeMinima: 1,
    multiplo: 1,
    aVendaOnline: true,
    apareceNaEmenta: false,
    alergenios: [...ALERGENIOS_POR_DEFEITO],
    vegan: produto.vegan,
    fotos: produto.foto ? [produto.foto] : [],
    sinalPercent: null,
    limite: null,
    semGluten: false,
    arquivado: false,
    foraDeVenda: false,
    esgotadoNoDia: null,
    diasSemEncomenda: [],
  };
};

const montarCatalogo = (): Produto[] => {
  const catalogo = EsquemaProduto.array().parse(
    [...ementa.map(daEmenta), ...PRODUTOS.map(daEncomenda)].map((produto) => ({
      ...produto,
      pedeConfirmacao: pedeConfirmacaoInicial(produto),
    })),
  );
  /* A ementa e as encomendas vêm de ficheiros diferentes e agora partilham um
     espaço de ids. Um `nata` nos dois era um produto que tapava o outro. */
  const repetidos = catalogo
    .map((produto) => produto.id)
    .filter((id, i, todos) => todos.indexOf(id) !== i);
  if (repetidos.length > 0) {
    throw new Error(`src/lib/dados/json.ts: id repetido — ${[...new Set(repetidos)].join(", ")}`);
  }
  return catalogo;
};

export const CATALOGO_JSON: readonly Produto[] = montarCatalogo();

// ——— A casa ———

const lojaDoCasaJson = (): HorarioSemanal => {
  const semana = {} as Record<(typeof DIAS_DA_SEMANA)[number], { abre: string; fecha: string }[]>;
  for (const dia of DIAS_DA_SEMANA) {
    const horario = casa.horarios?.[dia] ?? null;
    semana[dia] = horario ? [horario] : [];
  }
  return semana;
};

/* «Temos pasteleiros todos os dias das 06H00 às 11H00 mais ou menos» — a
   Andreia, nas respostas de 11/10. É diferente do da loja, e usar o da loja no
   lugar dele era contar como produção as horas da tarde, em que a cozinha já
   fechou. Falta confirmar domingos e feriados; muda-se no painel. */
const seisAsOnze = [{ abre: "06:00", fecha: "11:00" }];

const COZINHA_DA_CASA: HorarioSemanal = {
  segunda: seisAsOnze,
  terca: seisAsOnze,
  quarta: seisAsOnze,
  quinta: seisAsOnze,
  sexta: seisAsOnze,
  sabado: seisAsOnze,
  domingo: seisAsOnze,
};

export const CONFIGURACAO_JSON: ConfiguracaoDaCasa = {
  loja: lojaDoCasaJson(),
  cozinha: COZINHA_DA_CASA,
  diasFechados: [],
  ...PREDEFINICOES,
  /* Os degraus que se combinaram a 04/10, até a casa os afinar no painel. Com um
     limite de 4 por vaga: 0 ou 1 pedido é verde, 2 amarelo-laranja, 3 vermelho,
     4 cheio. */
  limiaresAfluencia: { livre: 25, media: 50 },
};

const DEFINICOES_JSON: DefinicoesLoja = {
  aceitarCancelamentosSite: false,
  devolverSinalAoCancelar: false,
  valorMinimoCent: null,
  pausaAte: null,
};

/* A ordem do impresso (`src/data/ementa.ts`), até a gerente mexer nas
   categorias (#87). As cartas e os títulos das bebidas continuam fixos. */
const ORDEM_JSON: OrdemEmenta = {
  cartas: [...CARTAS],
  categorias: [...CATEGORIAS],
  subcategorias: [...SUBCATEGORIAS],
};

// ——— A fonte ———

/* O `entregue` continua a ocupar a vaga: gastou a capacidade daquela hora, e o
   «desfazer» nunca pode esbarrar no limite (`pedidos.md` › O levantamento). Os
   que esperam pela casa ou pelo cliente também a ocupam, como um confirmado
   (`pedidos.md` › Confirmar). Só o cancelado e o expirado a libertam. */
const ATIVOS = new Set<Pedido["estado"]>([
  "por-confirmar",
  "a-aguardar-aceite",
  "confirmado",
  "pendente",
  "pago",
  "entregue",
]);

// A referência e o aceite são públicos. O aparelho que gravou a alteração só interessa ao painel.
const semHistoricoDoPainel = (pedido: Pedido): Pedido => pedido.registo.length ? { ...pedido, registo: [] } : pedido;

export type OpcoesFonteJson = {
  catalogo?: readonly Produto[];
  configuracao?: ConfiguracaoDaCasa;
  definicoes?: DefinicoesLoja;
  ordem?: OrdemEmenta;
  /** As opções do bolo personalizado. Por defeito, as do PDF da casa. */
  opcoesBolo?: OpcoesBolo;
  /**
   * Pedidos que contam para a ocupação sem estarem no `Map` — os de exemplo do
   * modo de teste (`exemplo.ts`). Somam-se aos verdadeiros **dentro da fonte**,
   * para o calendário e a confirmação ao enviar verem as mesmas vagas cheias.
   */
  ocupacaoExtra?: (desde: Date, ate: Date) => VagaOcupada[];
  /**
   * Pedidos que já existem ao arrancar — os testes do painel precisam de
   * pedidos pagos, e só o Stripe paga (#42). Contam para tudo, como os outros.
   */
  pedidos?: readonly PedidoGuardado[];
};

/**
 * A fonte sobre os JSON. Cada chamada tem os seus próprios pedidos em memória —
 * é o que deixa os testes não se pisarem uns aos outros.
 */
/**
 * As famílias e as categorias de partida, sem base de dados: as mesmas que a
 * migração `0012` e a importação deixam numa base nova — as famílias de
 * `FAMILIAS_DE_PARTIDA` e uma categoria por cada uma que o catálogo usa.
 */
function arvoreDePartida(catalogo: readonly Produto[], ordem: OrdemEmenta): ArvoreGravada {
  return {
    familias: FAMILIAS_DE_PARTIDA.map((f) => ({
      id: f.id,
      nome: { pt: f.nomePt, en: f.nomeEn ?? null },
      posicao: f.posicao,
      arquivada: false,
    })),
    categorias: categoriasDoCatalogo(catalogo, ordem).map((c) => ({
      id: c.id,
      nome: { pt: c.nomePt, en: c.nomeEn ?? null },
      posicao: c.posicao,
      familiaId: c.familiaId,
      arquivada: false,
    })),
    /* As secções nascem vazias (27/11): é a gerente quem as cria. */
    seccoes: [],
  };
}

export function criarFonteJson(opcoes: OpcoesFonteJson = {}): FonteDeDados {
  return criarFonteJsonComEstado(opcoes).fonte;
}

/**
 * A mesma fonte, com o estado à mão. Só o `exemplo.ts` a usa, para o modo de
 * teste poder **simular um pedido pago** — o que de outra forma só o Stripe faz.
 * Nada do site lhe chega: o estado não sai daqui para as páginas.
 */
export function criarFonteJsonComEstado(opcoes: OpcoesFonteJson = {}): { fonte: FonteDeDados; estado: EstadoJson } {
  /* O catálogo, a configuração e as definições num estado que o painel
     (`json-painel.ts`) também escreve: o que a gerente grava é o que a loja lê
     a seguir. A ordem do `Map` é a do catálogo, com os produtos novos no fim. */
  const catalogo = opcoes.catalogo ?? CATALOGO_JSON;
  const ordem = opcoes.ordem ?? ORDEM_JSON;
  const iniciais = (opcoes.pedidos ?? []).map((pedido) => EsquemaPedido.parse(pedido));
  const estado: EstadoJson = {
    /* Cada produto já com a categoria onde aparece (26/11), como os da base de
       dados: a que trouxer, ou a que sai da família, da carta e da categoria. */
    porId: new Map(catalogo.map((produto) => [
      produto.id,
      { ...produto, alergeniosRevistos: produto.alergeniosRevistos ?? false, categoriaId: categoriaDe(produto) },
    ])),
    configuracao: opcoes.configuracao ?? CONFIGURACAO_JSON,
    definicoes: opcoes.definicoes ?? DEFINICOES_JSON,
    ordem,
    pedidos: new Map(iniciais.map((pedido) => [pedido.id, pedido])),
    porReferencia: new Map(iniciais.map((pedido) => [pedido.referencia, pedido.id])),
    versao: 0,
    opcoesBolo: opcoes.opcoesBolo ?? OPCOES_BOLO,
    arvore: arvoreDePartida(catalogo, ordem),
  };
  const { porId, pedidos, porReferencia } = estado;

  /* A chave de idempotência só serve ao criar; não precisa de estar no estado
     partilhado. Os índices guardam o id, e não o pedido: o painel troca o
     pedido por uma cópia quando lhe toca, e um índice com o objeto ficava com a
     versão antiga. */
  const porChave = new Map<string, string>();

  /* O produto com a marca da família oculta (ponto 45), como a base de dados o
     lê: para a loja é um arquivado, e o `cotarLinhas` recusa-o. */
  const marcado = (produto: Produto | undefined): Produto | undefined =>
    produto && comFamiliaOculta(produto, categoriasOcultas(estado.arvore));
  const produtoDe = (id: string) => marcado(porId.get(id));

  /* A regra é a de `regras.ts`, a mesma que a fonte da base de dados usa. */
  const cotar = (linhas: ReturnType<typeof EsquemaLinhaCesto.parse>[]): Cotacao =>
    cotarLinhas(linhas, produtoDe, estado.opcoesBolo);

  const ocupacaoEntre = (desde: Date, ate: Date): VagaOcupada[] => {
    const contagem = new Map<number, number>();
    for (const pedido of pedidos.values()) {
      const quando = pedido.levantamentoEm.getTime();
      if (pedido.entrega || !ATIVOS.has(pedido.estado) || quando < desde.getTime() || quando > ate.getTime()) continue;
      contagem.set(quando, (contagem.get(quando) ?? 0) + 1);
    }
    /* Os de exemplo enchem **até** ao limite, e nunca para lá dele: somados aos
       verdadeiros (os pedidos de exemplo do painel, ou um feito agora no site),
       uma hora já cheia ficava com 5 de 4, e o calendário mostrava uma vaga que
       não pode existir. */
    const limite = estado.configuracao.limitePorVaga;
    for (const { inicio, pedidos: n } of opcoes.ocupacaoExtra?.(desde, ate) ?? []) {
      const reais = contagem.get(inicio.getTime()) ?? 0;
      const extra = limite === null ? n : Math.max(0, Math.min(n, limite - reais));
      if (reais + extra > 0) contagem.set(inicio.getTime(), reais + extra);
    }
    return [...contagem].map(([quando, n]) => ({ inicio: new Date(quando), pedidos: n }));
  };

  const loja: FonteLoja = {
    async listarProdutos(filtro = {}) {
      const ocultas = categoriasOcultas(estado.arvore);
      return [...porId.values()].map((produto) => comFamiliaOculta(produto, ocultas)).filter(
        (produto) =>
          (filtro.incluirArquivados || (!produto.arquivado && !produto.familiaOculta)) &&
          (filtro.origem === undefined || produto.origem === filtro.origem) &&
          (filtro.familia === undefined || produto.familia === filtro.familia) &&
          (filtro.aVendaOnline === undefined || produto.aVendaOnline === filtro.aVendaOnline) &&
          (filtro.apareceNaEmenta === undefined || produto.apareceNaEmenta === filtro.apareceNaEmenta),
      );
    },

    async produtoPorId(id) {
      const produto = produtoDe(id);
      return produto && !produto.arquivado && !produto.familiaOculta ? produto : null;
    },

    async familias() {
      return arvoreDaLoja(estado.arvore);
    },

    async ordemDaEmenta() {
      /* Cópias: quem a recebe pode mexer-lhe (o painel move categorias num
         rascunho) sem mudar a da fonte. */
      const { cartas, categorias, subcategorias } = estado.ordem;
      return { cartas: [...cartas], categorias: [...categorias], subcategorias: [...subcategorias] };
    },

    async configuracaoDaCasa() {
      return estado.configuracao;
    },

    async definicoesLoja() {
      return estado.definicoes;
    },

    async ocupacao(desde, ate) {
      return ocupacaoEntre(desde, ate);
    },

    async opcoesDoBolo() {
      return estado.opcoesBolo;
    },

    async cotarCesto(entrada) {
      const lido = EsquemaLinhaCesto.array().max(50).safeParse(entrada);
      if (!lido.success) return { ok: false, erro: "dados-invalidos" };
      return { ok: true, cotacao: cotar(lido.data) };
    },

    async criarPedido(entrada, { agora, contaId }): Promise<ResultadoCriarPedido> {
      const { configuracao, definicoes } = estado;
      const lido = EsquemaEntradaPedido.safeParse(entrada);
      if (!lido.success) return { ok: false, erro: "dados-invalidos" };
      const dados = lido.data;
      if (dados.armadilha !== "") return { ok: false, erro: "recusado" };
      /* Sem base de dados o pedido acaba num email, e uma entrega precisa de ficar
         guardada para a casa lhe responder com o orçamento (#186): aqui não há entregas. */
      if (dados.entrega !== null) return { ok: false, erro: "entrega-indisponivel" };

      /* A mesma chave devolve o mesmo pedido, seja qual for o resto: é o que
         impede um duplo clique de pagar duas vezes. */
      const repetido = pedidos.get(porChave.get(dados.chaveIdempotencia) ?? "");
      if (repetido) return { ok: true, pedido: semHistoricoDoPainel(repetido) };

      const conferido = await conferirPedido(dados, agora, {
        definicoes,
        configuracao,
        opcoesBolo: estado.opcoesBolo,
        produtoDe,
        ocupacaoDaVaga: (vaga) => ocupacaoEntre(vaga, vaga),
      });
      if (!conferido.ok) return conferido;

      let referencia = gerarReferencia(agora);
      while (porReferencia.has(referencia)) referencia = gerarReferencia(agora);

      const pedido = pedidoNovo(dados, conferido, { id: randomUUID(), referencia, agora, contaId });

      pedidos.set(pedido.id, pedido);
      porReferencia.set(referencia, pedido.id);
      porChave.set(dados.chaveIdempotencia, pedido.id);
      estado.versao++;
      return { ok: true, pedido };
    },

    async pedidoPorReferencia(referencia) {
      const pedido = pedidos.get(porReferencia.get(referencia) ?? "");
      return pedido ? semHistoricoDoPainel(pedido) : null;
    },

    async aceitarProposta(referencia, versao, agora) {
      return decidirProposta(referencia, versao, agora, (pedido) => pedidoAceite(pedido, agora));
    },

    async recusarProposta(referencia, versao, agora) {
      return decidirProposta(referencia, versao, agora, (pedido) => ({
        ...pedido,
        estado: "cancelado",
        canceladoEm: agora,
        canceladoPor: "cliente",
      }));
    },
  };

  /* O aceite e a recusa: só na versão que o link assina, e só se ainda espera o aceite. */
  function decidirProposta(
    referencia: string,
    versao: number,
    agora: Date,
    mudar: (pedido: Pedido) => Pedido,
  ): ResultadoProposta {
    const pedido = pedidos.get(porReferencia.get(referencia) ?? "");
    if (!pedido) return { ok: false, erro: "nao-existe" };
    if (!propostaEmAberto(pedido, versao, agora)) {
      return { ok: false, erro: "estado-mudou", pedido: semHistoricoDoPainel(pedido) };
    }
    return { ok: true, pedido: semHistoricoDoPainel(guardarAlteracaoJson(estado, mudar(pedido))) };
  }

  const { enfileirar, ...emails } = criarEmailsJson(() => [...estado.pedidos.values()]);
  return { fonte: { ...loja, ...criarPainelJson(estado, ocupacaoEntre, enfileirar), ...emails }, estado };
}
