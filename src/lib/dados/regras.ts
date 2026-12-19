import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import type { z } from "zod";
import { FUSO, validarLevantamento, type VagaOcupada } from "@/lib/horarios";
import { artigosParaHorarios } from "./artigos-horarios";
import { linhasDoBolo, ROTULOS_PT, validarBolo } from "@/lib/bolo-personalizado";
import { encomendaAUnidade, pesaNaLoja } from "@/lib/ao-peso";
import { aplicarDesconto, DESCONTO_PERCENTAGEM } from "@/lib/desconto";
import { diaComEntregas, entregaGratis, faltaParaEntregarCent, naJanelaDeEntrega } from "@/lib/entregas";
import { avaliarMorada, type Geocodificar, type MoradaEntrega } from "@/lib/zona-entrega";
import type {
  ConfiguracaoDaCasa,
  Cotacao,
  ErroCriarPedido,
  DefinicoesLoja,
  EsquemaEntradaPedido,
  EsquemaEntradaProduto,
  LinhaCesto,
  LinhaCotada,
  Pedido,
  Produto,
  ResultadoCriarPedido,
  Personalizacao,
  ResultadoPainel,
  Variancia,
  Variante,
  OpcoesBolo,
} from "./tipos";
import { EsquemaRegistoPedido, type RegistoPedido, type ContextoPainel, type IniciativaCancelamento, pagoOnline } from "./tipos";

/**
 * # As regras da fronteira, num sítio só
 *
 * O que as duas implementações da `FonteDeDados` — a dos JSON (`json.ts`) e a
 * da base de dados (`bd.ts`) — têm de decidir da mesma maneira. Duas cópias de
 * uma regra são duas regras no dia em que alguém só muda uma; por isso vivem
 * aqui, sem dados e sem base de dados: recebem o que precisam por argumento.
 */

/* Um passo de 0,5 kg em vírgula flutuante: 1,5 / 0,5 dá 3 certinho, mas não é
   preciso esperar muito por um 0,1 + 0,2. */
const EPSILON = 1e-9;
export const noMultiplo = (quantidade: number, minimo: number, multiplo: number) => {
  const passos = (quantidade - minimo) / multiplo;
  return Math.abs(passos - Math.round(passos)) < EPSILON;
};

type LinhaACotar = Pick<LinhaCesto, "produtoId" | "varianteId" | "quantidade" | "bolo"> & {
  escolhas?: readonly string[];
  variancias?: readonly { produtoId?: string | null; varianciaId: string; escolhaId: string }[];
  opcoes?: readonly string[];
  extras?: readonly { id: string; quantidade: number }[];
};

/** O preço de uma unidade e a cópia do que se escolheu, ou porque não bate. */
type Personalizado =
  | { ok: true; acrescimoCent: number; personalizacao: Personalizacao; texto: string[] }
  | { ok: false };

const quantidadeEmTexto = (n: number) => String(n).replace(".", ",");

/**
 * **A personalização de uma linha, conferida e com preço** (#88, `pedidos.md`
 * › Personalização). Recusa só o que não é conteúdo: uma variância sem escolha
 * ou com duas, uma peça que o produto não tem ou está desligada, um extra
 * acima do máximo. Num composto, as variâncias são as dos simples que o grupo
 * leva, e nada mais.
 *
 * ⚠️ **Os cestos de antes da #88 mandam o sabor pelo nome** (`escolhas`). Sem
 * `variancias`, procura-se esse nome nas escolhas da única variância do produto
 * — que é o que a `0011` fez dos sabores.
 */
export function personalizar(
  produto: Produto,
  variante: Variante,
  linha: LinhaACotar,
  produtoDe: (id: string) => Produto | undefined,
): Personalizado {
  const falha: Personalizado = { ok: false };
  let pedidas = [...(linha.variancias ?? [])].map((v) => ({ ...v, produtoId: v.produtoId ?? null }));
  const nomes = linha.escolhas ?? [];
  if (nomes.length > 0) {
    if (pedidas.length > 0 || nomes.length !== 1 || produto.variancias.length !== 1) return falha;
    const [variancia] = produto.variancias;
    const escolha = variancia.escolhas.find((e) => e.nome.pt === nomes[0]);
    if (!escolha) return falha;
    pedidas = [{ produtoId: null, varianciaId: variancia.id, escolhaId: escolha.id }];
  }

  /* As perguntas a responder: as do próprio simples, ou as dos simples de dentro. */
  const perguntas: { produtoId: string | null; produto: Produto; variancia: Variancia }[] =
    produto.tipo === "simples"
      ? produto.variancias.map((variancia) => ({ produtoId: null, produto, variancia }))
      : variante.leva.flatMap((l) => {
          const simples = produtoDe(l.produtoId);
          return (simples?.variancias ?? []).map((variancia) => ({ produtoId: l.produtoId, produto: simples!, variancia }));
        });
  if (pedidas.length !== perguntas.length) return falha;

  const personalizacao: Personalizacao = { variancias: [], opcoes: [], extras: [], leva: [] };
  const texto: string[] = [];
  let acrescimoCent = 0;
  for (const pergunta of perguntas) {
    const resposta = pedidas.filter(
      (p) => p.produtoId === pergunta.produtoId && p.varianciaId === pergunta.variancia.id,
    );
    if (resposta.length !== 1) return falha;
    const escolha = pergunta.variancia.escolhas.find((e) => e.id === resposta[0].escolhaId && e.ativa);
    if (!escolha) return falha;
    /* Num composto, a variância de dentro diz o que é, e não muda o preço: o
       preço é o do grupo (`pedidos.md` › Personalização). */
    if (produto.tipo === "simples") acrescimoCent += escolha.acrescimoCent;
    personalizacao.variancias.push({
      produto: pergunta.produtoId === null ? null : pergunta.produto.nome.pt,
      nome: pergunta.variancia.nome.pt,
      escolha: escolha.nome.pt,
      acrescimoCent: produto.tipo === "simples" ? escolha.acrescimoCent : 0,
    });
    if (produto.tipo === "simples") texto.push(`${pergunta.variancia.nome.pt}: ${escolha.nome.pt}`);
  }

  const opcoes = linha.opcoes ?? [];
  if (new Set(opcoes).size !== opcoes.length) return falha;
  for (const id of opcoes) {
    const opcao = produto.opcoes.find((o) => o.id === id && o.ativa);
    if (!opcao) return falha;
    personalizacao.opcoes.push(opcao.nome.pt);
    texto.push(`SEM ${opcao.nome.pt}`);
  }

  const extras = linha.extras ?? [];
  if (new Set(extras.map((e) => e.id)).size !== extras.length) return falha;
  for (const pedido of extras) {
    const extra = produto.extras.find((e) => e.id === pedido.id && e.ativo);
    if (!extra || pedido.quantidade > extra.maximo) return falha;
    acrescimoCent += extra.precoCent * pedido.quantidade;
    personalizacao.extras.push({ nome: extra.nome.pt, quantidade: pedido.quantidade, precoCent: extra.precoCent });
    texto.push(`+ ${pedido.quantidade} × ${extra.nome.pt}`);
  }

  if (produto.tipo === "composto") {
    for (const l of variante.leva) {
      const simples = produtoDe(l.produtoId);
      const nome = simples?.nome.pt ?? l.produtoId;
      personalizacao.leva.push({ nome, quantidade: l.quantidade });
      const escolhidas = personalizacao.variancias.filter((v) => v.produto === nome).map((v) => v.escolha);
      texto.push(
        `${l.quantidade === null ? "" : `${quantidadeEmTexto(l.quantidade)} × `}${nome}${escolhidas.length ? ` - ${escolhidas.join(", ")}` : ""}`,
      );
    }
  }
  return { ok: true, acrescimoCent, personalizacao, texto };
}

/**
 * O preço do cesto, calculado no servidor (regra 1 do `AGENTS.md`). As linhas
 * já vêm validadas pelo `EsquemaLinhaCesto`; o produto de cada uma vem de quem
 * chama — do `Map` dos JSON, ou de uma consulta à base de dados. Um produto
 * arquivado ou tirado de venda tem de vir na mesma: é aqui que se recusa.
 *
 * ⚠️ **Num composto, os simples de dentro também têm de vir** (para as
 * variâncias deles), mesmo fora de venda: entrar só em kits é para isso.
 *
 * O preço da unidade (#88): o do tamanho ou do grupo, mais, num simples, as
 * variâncias e os extras. Tirar não desconta, e num composto o que vem dentro
 * não soma. Um preço sob orçamento põe a linha sob orçamento.
 */
export function cotarLinhas(
  linhas: readonly LinhaACotar[],
  produtoDe: (id: string) => Produto | undefined,
  /** As opções do bolo personalizado. Sem elas, um bolo personalizado é recusado. */
  opcoesBolo?: OpcoesBolo,
  /** A percentagem do desconto da loja; por defeito a de agora (`src/lib/desconto.ts`). */
  percentagem: number = DESCONTO_PERCENTAGEM,
): Cotacao {
  const cotadas = linhas.map((linha): LinhaCotada => cotarUma(linha, produtoDe, opcoesBolo).cotada);
  const validas = cotadas.filter((linha) => linha.erro === null);
  /* O desconto aplica-se aqui, no servidor, sobre a parte com preço (regra 1): a
     cotação que o checkout mostra e o pedido que se grava saem da mesma conta. */
  const valores = aplicarDesconto(validas.reduce((soma, linha) => soma + (linha.totalCent ?? 0), 0), percentagem);
  return {
    linhas: cotadas,
    ...valores,
    semPreco: validas.filter((linha) => linha.precoUnitarioCent === null).length,
    valida: validas.length === cotadas.length,
  };
}

function cotarUma(
  linha: LinhaACotar,
  produtoDe: (id: string) => Produto | undefined,
  opcoesBolo?: OpcoesBolo,
): { cotada: LinhaCotada; personalizado?: Extract<Personalizado, { ok: true }> } {
  const base = { produtoId: linha.produtoId, varianteId: linha.varianteId, quantidade: linha.quantidade };
  const falha = (erro: LinhaCotada["erro"]) => ({
    cotada: { ...base, precoUnitarioCent: null, totalCent: null, detalhe: [], erro },
  });

  const produto = produtoDe(linha.produtoId);
  if (!produto) return falha("produto-desconhecido");
  const variante = produto.variantes.find((v) => v.id === linha.varianteId && v.ativa);
  if (!variante) return falha("variante-desconhecida");
  /* Uma família oculta (ponto 45) é, para a loja, um arquivado. */
  if (!produto.aVendaOnline || produto.arquivado || produto.familiaOculta || produto.foraDeVenda) return falha("fora-de-venda");
  /* O bolo personalizado (o «bolo por medida», #51) monta-se no configurador e
     confere-se contra as opções da casa (`validarBolo`). ⚠️ **Não leva peças da
     #88** — variâncias, opções, extras, sabor pelo nome —: o bolo é todo do
     configurador, e o preço final é da gerente. Nenhum outro produto traz bolo. */
  const ehBolo = produto.familia === "medida";
  if (ehBolo) {
    const pecas = (linha.escolhas?.length ?? 0) + (linha.variancias?.length ?? 0) + (linha.opcoes?.length ?? 0) + (linha.extras?.length ?? 0);
    if (pecas > 0 || !linha.bolo || !opcoesBolo || validarBolo(opcoesBolo, linha.bolo, produto.boloCobertura, produto.boloPersonalizavel) !== null) return falha("bolo-invalido");
  } else if (linha.bolo) {
    return falha("bolo-invalido");
  }
  const personalizado = personalizar(produto, variante, linha, produtoDe);
  if (!personalizado.ok) return falha("escolha-invalida");
  if (ehBolo && linha.bolo && opcoesBolo) {
    /* O texto é o do configurador, com os nomes da casa; as fotos ficam na
       cópia da linha, em dois campos (`bolos-personalizados.md` › As duas fotos). */
    personalizado.texto = linhasDoBolo(opcoesBolo, linha.bolo, ROTULOS_PT);
    personalizado.personalizacao.bolo = {
      fotos: { referencia: [...linha.bolo.fotosReferencia], imprimir: linha.bolo.fotoImprimir },
    };
  }
  /* Num produto ao kg pedido à unidade (03/12, `ao-peso.ts`), a quantidade
     são unidades, inteiras, e o mínimo e o múltiplo também. */
  const emUnidades = encomendaAUnidade(produto);
  if (emUnidades && !Number.isInteger(linha.quantidade)) return falha("fora-do-multiplo");
  if (linha.quantidade < produto.quantidadeMinima - EPSILON) return falha("abaixo-do-minimo");
  if (!noMultiplo(linha.quantidade, produto.quantidadeMinima, produto.multiplo)) {
    return falha("fora-do-multiplo");
  }

  const preco = variante.precoCent === null ? null : variante.precoCent + personalizado.acrescimoCent;
  return {
    personalizado,
    cotada: {
      ...base,
      precoUnitarioCent: preco,
      /* À unidade não sabemos o peso: guarda-se o preço do kg, nunca um valor inventado. */
      totalCent:
        preco === null || emUnidades ? null : Math.round(preco * linha.quantidade),
      ...(emUnidades ? { encomendaEm: "un" as const } : {}),
      detalhe: personalizado.texto,
      erro: null,
    },
  };
}

/**
 * Os ids dos produtos de que um cesto precisa para se cotar: os das linhas e,
 * nos compostos, os simples que cada grupo leva. Quem lê da base de dados pede
 * os dois numa consulta cada, nunca um por produto (`robustez.md`).
 */
export const simplesLevados = (produtos: readonly Produto[]): string[] => [
  ...new Set(produtos.flatMap((p) => p.variantes.flatMap((v) => v.leva.map((l) => l.produtoId)))),
];

/**
 * O que um composto leva tem de existir e ser **simples** — não há kits dentro
 * de kits (`painel-gerente.md`). Fora de venda pode: é para isso que serve.
 */
export const levaInvalida = (variantes: readonly Pick<Variante, "leva">[], produtoDe: (id: string) => Produto | undefined) =>
  variantes.some((v) => v.leva.some((l) => produtoDe(l.produtoId)?.tipo !== "simples"));

// ——— Gravar um produto (o painel da gerente) ———

/** Os campos que falharam, para o formulário do painel os marcar. */
export const invalido = (erro: z.ZodError): ResultadoPainel<never> => ({
  ok: false,
  erro: "dados-invalidos",
  campos: [...new Set(erro.issues.flatMap((issue) => (issue.path.length > 0 ? [String(issue.path[0])] : [])))],
});

export const naoExiste: ResultadoPainel<never> = { ok: false, erro: "nao-existe" };

/**
 * O «necessita de confirmação da loja» de partida: ligado só num produto **sem
 * preço** — nenhuma variante com preço, que é «sob orçamento» e nunca zero.
 * Um preço que ninguém deu não se confirma sozinho; um que a casa escreveu,
 * sim, até a gerente dizer o contrário. Calcula-se em vez de se escrever à mão
 * em 107 produtos, e é a mesma conta para os JSON e para a migração da base de
 * dados.
 */
export const pedeConfirmacaoInicial = (produto: { variantes: readonly { precoCent: number | null }[] }): boolean =>
  produto.variantes.every((variante) => variante.precoCent === null);

/* «Bolo de Bolacha» → `bolo-de-bolacha`. Os acentos saem, porque o id vai no
   URL e um `pão` partilhado por mensagem chega como `p%C3%A3o`. */
export const emId = (texto: string): string =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");

/* O primeiro livre de `base`, `base-2`, `base-3`… */
export const livre = (base: string, ocupados: (id: string) => boolean): string => {
  if (!ocupados(base)) return base;
  let n = 2;
  while (ocupados(`${base}-${n}`)) n++;
  return `${base}-${n}`;
};

type EntradaLida = z.output<typeof EsquemaEntradaProduto>;

/* Uma variante nova ganha id a partir do que a distingue: o número de pessoas,
   o rótulo, ou `unica` se for a única. As que já tinham id guardam-no. */
export const comIds = (variantes: EntradaLida["variantes"]): Produto["variantes"] => {
  const usados = new Set(variantes.flatMap((v) => (v.id ? [v.id] : [])));
  return variantes.map((variante) => {
    if (variante.id) return { ...variante, id: variante.id };
    const base =
      variante.pessoas !== null
        ? String(variante.pessoas)
        : variante.rotulo
          ? emId(variante.rotulo.pt) || "variante"
          : "unica";
    const id = livre(base, (candidato) => usados.has(candidato));
    usados.add(id);
    return { ...variante, id };
  });
};

/* O id de uma peça nova: o nome em `kebab`, o primeiro livre. */
const idNovo = (nome: string, recurso: string, ocupado: (id: string) => boolean) =>
  livre(emId(nome) || recurso, ocupado);

/**
 * As peças da #88 com ids: as que já os tinham guardam-nos, as novas ganham-nos
 * a partir do nome.
 *
 * ⚠️ **As variâncias e os extras são de todo o catálogo** (o «ligar»), por isso
 * um id novo tem de estar livre em todo ele, e um id que venha do browser tem
 * de existir — em qualquer produto. Um que não exista em lado nenhum era o
 * browser a inventar ids, e devolve o campo a marcar. As opções e as escolhas
 * são só da sua peça.
 */
export function pecasComIds(
  entrada: Pick<EntradaLida, "variancias" | "opcoes" | "extras">,
  existentes: { variancias: (id: string) => boolean; extras: (id: string) => boolean },
): { ok: true; pecas: Pick<Produto, "variancias" | "opcoes" | "extras"> } | { ok: false; campo: string } {
  if (entrada.variancias.some((v) => v.id !== undefined && !existentes.variancias(v.id))) {
    return { ok: false, campo: "variancias" };
  }
  if (entrada.extras.some((e) => e.id !== undefined && !existentes.extras(e.id))) {
    return { ok: false, campo: "extras" };
  }
  const usadas = new Set<string>();
  const variancias = entrada.variancias.map((v) => {
    const id = v.id ?? idNovo(v.nome.pt, "variancia", (c) => usadas.has(c) || existentes.variancias(c));
    usadas.add(id);
    const escolhasUsadas = new Set(v.escolhas.flatMap((e) => (e.id ? [e.id] : [])));
    const escolhas = v.escolhas.map((e) => {
      const idEscolha = e.id ?? idNovo(e.nome.pt, "escolha", (c) => escolhasUsadas.has(c));
      escolhasUsadas.add(idEscolha);
      return { ...e, id: idEscolha };
    });
    return { ...v, id, escolhas };
  });
  const usados = new Set<string>();
  const extras = entrada.extras.map((e) => {
    const id = e.id ?? idNovo(e.nome.pt, "extra", (c) => usados.has(c) || existentes.extras(c));
    usados.add(id);
    return { ...e, id };
  });
  const opcoesUsadas = new Set(entrada.opcoes.flatMap((o) => (o.id ? [o.id] : [])));
  const opcoes = entrada.opcoes.map((o) => {
    const id = o.id ?? idNovo(o.nome.pt, "opcao", (c) => opcoesUsadas.has(c));
    opcoesUsadas.add(id);
    return { ...o, id };
  });
  return { ok: true, pecas: { variancias, opcoes, extras } };
}

/**
 * O que muda nos **outros** produtos quando um grava uma variância ou um extra
 * partilhado: a mesma peça, com o mesmo id, passa a ser a nova em todos. Só
 * para a fonte dos JSON — na base de dados é a mesma linha, e muda sozinha.
 */
export function comPecasPartilhadas(outro: Produto, gravado: Pick<Produto, "variancias" | "extras">): Produto | null {
  let mudou = false;
  const variancias = outro.variancias.map((v) => {
    const nova = gravado.variancias.find((g) => g.id === v.id);
    if (nova) mudou = true;
    return nova ?? v;
  });
  const extras = outro.extras.map((e) => {
    const novo = gravado.extras.find((g) => g.id === e.id);
    if (novo) mudou = true;
    return novo ?? e;
  });
  return mudou ? { ...outro, variancias, extras, alergeniosRevistos: false } : null;
}

/**
 * Tudo o que se confere e completa antes de gravar um produto, nas duas
 * fontes: os ids das variantes e das peças, e o que um grupo leva. `catalogo`
 * é o catálogo inteiro, arquivados incluídos; `atual`, o produto que se edita.
 */
export function prepararProduto(
  lido: EntradaLida,
  catalogo: readonly Produto[],
  atual: Produto | null,
):
  | { ok: true; campos: Pick<Produto, "variantes" | "variancias" | "opcoes" | "extras"> & Partial<Pick<Produto, "tipo" | "alergeniosRevistos">> }
  | { ok: false; resultado: ResultadoPainel<never> } {
  const recusa = (campo: string) => ({
    ok: false as const,
    resultado: { ok: false as const, erro: "dados-invalidos" as const, campos: [campo] },
  });
  /* Um id de variante que o produto não tem não se aceita: era o browser a
     inventar ids, e são eles que os cestos guardam. Uma variante que falte
     na entrada sai. */
  const existentes = new Set(atual?.variantes.map((v) => v.id) ?? []);
  if (lido.variantes.some((v) => v.id !== undefined && !existentes.has(v.id))) return recusa("variantes");
  const mudouBolo = atual && (atual.boloPersonalizavel !== lido.boloPersonalizavel || atual.boloCobertura !== lido.boloCobertura);
  if (lido.familia === "medida") {
    // Os campos ocultos do editor não podem dar preço ou peças a um bolo sob orçamento.
    /* A variante de um bolo que já existia conserva o id: os cestos guardados
       apontam para ele, e trocá-lo dava `variante-desconhecida` a quem já
       tinha o bolo no cesto. */
    const varianteId = (atual?.familia === "medida" ? atual.variantes[0]?.id : undefined) ?? "unica";
    return { ok: true, campos: {
      tipo: "simples",
      variantes: [{ id: varianteId, rotulo: null, pessoas: null, precoCent: null, composicao: [], ativa: true, leva: [] }],
      variancias: [], opcoes: [], extras: [],
      ...(mudouBolo ? { alergeniosRevistos: false } : {}),
    } };
  }
  const porId = new Map(catalogo.map((p) => [p.id, p]));
  /* Um simples que está num kit não passa a composto: ficava um kit dentro de
     um kit. Tira-se primeiro do kit (`painel-gerente.md`). */
  if (atual && lido.tipo === "composto" && compostosQueLevam(atual.id, catalogo).length > 0) return recusa("tipo");
  if (levaInvalida(lido.variantes, (id) => (id === atual?.id ? undefined : porId.get(id)))) return recusa("variantes");
  const variancias = new Set(catalogo.flatMap((p) => p.variancias.map((v) => v.id)));
  const extras = new Set(catalogo.flatMap((p) => p.extras.map((e) => e.id)));
  const pecas = pecasComIds(lido, { variancias: (id) => variancias.has(id), extras: (id) => extras.has(id) });
  if (!pecas.ok) return recusa(pecas.campo);
  return { ok: true, campos: { variantes: comIds(lido.variantes), ...pecas.pecas, ...(mudouBolo ? { alergeniosRevistos: false } : {}) } };
}

/**
 * Antes de arquivar um simples, o painel avisa em que compostos ele está
 * (`painel-gerente.md`): arquivar não o tira de lá, porque um kit não muda
 * sozinho.
 */
export const compostosQueLevam = (id: string, catalogo: readonly Produto[]): Produto[] =>
  catalogo.filter((p) => !p.arquivado && p.variantes.some((v) => v.leva.some((l) => l.produtoId === id)));

// ——— O pedido ———

/**
 * **O prazo de um pedido por pagar: 31 minutos**, contados de quando nasceu
 * (`pedidos.md`, decidido a 02/11). É também o `expires_at` da sessão do Stripe
 * (`pagamentos.md`): um prazo só, para a vaga nunca sair enquanto alguém a pode
 * pagar. O Stripe exige pelo menos 30 minutos; o minuto a mais cobre os
 * segundos entre criar o pedido e criar a sessão.
 */
export const PRAZO_DO_PEDIDO_MS = 31 * 60_000;

/**
 * **O prazo da casa para responder a um `por-confirmar`: 48 horas corridas**,
 * contadas de quando nasceu (`pedidos.md` › Expirar às 48 horas, §1 da
 * política). Corridas quer dizer instantes e não hora de parede: soma-se ao
 * instante, e numa mudança de hora o cliente lê uma hora a mais ou a menos.
 */
export const PRAZO_DA_RESPOSTA_MS = 48 * 3_600_000;

/**
 * O prazo do cliente para aceitar a proposta da casa: 24 horas, a contar da proposta (decidido pela
 * Andreia a 25/11, `pedidos.md` › Em aberto, 2). Passado ele, a proposta expira, a vaga liberta-se
 * e o cliente recebe o email. Uma proposta revista começa outra vez as 24 horas.
 */
export const PRAZO_DO_ACEITE_MS = 24 * 3_600_000;

/**
 * O prazo do cliente para transferir o dinheiro de uma entrega: 24 horas **depois de aceitar**, e
 * nunca depois da hora da entrega (#186, etapa 4). Conta-se do aceite, e não da proposta: um
 * prazo fixado ao propor podia já ter passado quando o cliente aceitasse, e o email com o IBAN
 * dizia «até ontem». As 24 h são as do cenário 14 do `fluxo-do-pedido.md`, e a Andreia confirmou-as
 * a 29/11. Mudar é mudar este número.
 *
 * Passado o prazo, nada acontece sozinho: a casa **pode** cancelar por falta de pagamento.
 */
export const PRAZO_DA_TRANSFERENCIA_MS = 24 * 3_600_000;

export const prazoDaTransferencia = (pedido: Pick<Pedido, "levantamentoEm">, aceiteEm: Date): Date =>
  new Date(Math.min(aceiteEm.getTime() + PRAZO_DA_TRANSFERENCIA_MS, pedido.levantamentoEm.getTime()));

/**
 * Se a transferência de uma entrega se pode marcar como recebida: aceite (`confirmado`) ou já
 * `entregue`, e ainda por marcar (`marcarTransferenciaRecebida`). A base de dados decide o mesmo no
 * `WHERE`; isto é para a fonte provisória e para o painel saber que botão mostrar.
 */
export const podeMarcarTransferencia = (pedido: Pick<Pedido, "estado" | "modoPagamento" | "entrega">): boolean =>
  pedido.modoPagamento === "transferencia" &&
  (pedido.estado === "confirmado" || pedido.estado === "entregue") &&
  pedido.entrega?.transferenciaRecebidaEm === null;

/**
 * Se uma entrega se pode cancelar por falta de pagamento (`cancelarSemPagamento`): aceite, sem a
 * transferência marcada e com o prazo dela acabado. Sem prazo — antes do aceite — não há falta de
 * pagamento. Devolve o motivo, para o painel dizer até quando o cliente ainda tem.
 */
export const cancelavelSemPagamento = (
  pedido: Pick<Pedido, "estado" | "modoPagamento" | "entrega">,
  agora: Date,
): "sim" | "ainda-no-prazo" | "nao" => {
  const entrega = pedido.entrega;
  if (pedido.estado !== "confirmado" || pedido.modoPagamento !== "transferencia" || !entrega) return "nao";
  if (entrega.transferenciaRecebidaEm !== null || entrega.transferenciaPrazo === null) return "nao";
  return entrega.transferenciaPrazo.getTime() <= agora.getTime() ? "sim" : "ainda-no-prazo";
};

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * A referência de balcão, `DAM-DDMM-XXXX`, sem letras que se confundem ao
 * telefone. ⚠️ O dia é o **de Lisboa**, e o `agora` entra por argumento: entre a
 * meia-noite e a uma da manhã de verão, o dia UTC é o anterior (regra 3 do
 * AGENTS.md). Única na base de dados: quem a gera tenta outra se colidir.
 */
export const gerarReferencia = (agora: Date): string => {
  let sufixo = "";
  for (let i = 0; i < 4; i++) sufixo += ALFABETO[Math.floor(Math.random() * ALFABETO.length)];
  return `DAM-${format(agora, "ddMM", { in: tz(FUSO) })}-${sufixo}`;
};

type DadosDoPedido = z.output<typeof EsquemaEntradaPedido>;

/** O que passou a conferência: o que falta para o pedido nascer é a referência e o id. */
export type PedidoConferido = {
  ok: true;
  levantamentoEm: Date;
  linhas: Pedido["linhas"];
  /** Só a parte conhecida, já com o desconto: uma linha sem preço nunca se soma como zero. */
  totalCent: number;
  descontoPercentagem: number;
  descontoCent: number;
  /**
   * Se o pedido espera pela casa: basta **um** produto que necessite de
   * confirmação, ou uma linha sem preço, para o pedido inteiro esperar
   * (`pedidos.md` › Confirmar).
   */
  porConfirmar: boolean;
};

/**
 * Tudo o que se confere antes de um pedido nascer, pela ordem em que se responde:
 * a pausa, os artigos, o preço, o mínimo, o calendário. É uma conferência e não
 * uma garantia: quem decide a última vaga é a base de dados (regra 5), e quem
 * chama trata disso.
 *
 * Os dados vêm de quem chama (`ocupacaoDaVaga` só é pedida se tudo o resto
 * passou, por ser a única que pode ir à base de dados outra vez).
 */
export async function conferirPedido(
  dados: DadosDoPedido,
  agora: Date,
  fontes: {
    definicoes: DefinicoesLoja;
    configuracao: ConfiguracaoDaCasa;
    produtoDe: (id: string) => Produto | undefined;
    ocupacaoDaVaga: (vaga: Date) => VagaOcupada[] | Promise<VagaOcupada[]>;
    /** Sem elas, um bolo personalizado é recusado. */
    opcoesBolo?: OpcoesBolo;
  },
): Promise<PedidoConferido | Extract<ResultadoCriarPedido, { ok: false }>> {
  const { definicoes, configuracao, produtoDe, ocupacaoDaVaga } = fontes;
  if (definicoes.pausaAte && agora.getTime() < definicoes.pausaAte.getTime()) {
    return { ok: false, erro: "loja-em-pausa" };
  }

  const cotacao = cotarLinhas(dados.linhas, produtoDe, fontes.opcoesBolo);
  if (!cotacao.valida) return { ok: false, erro: "artigo-invalido", linhas: cotacao.linhas };
  /* ⚠️ Com uma linha por orçar, a parte conhecida não diz quanto o pedido vai
     custar — o bolo por medida sozinho dava zero. O mínimo só se confere quando
     se sabem todos os preços; com uma linha por orçar, decide a gerente, ao
     responder. */
  /* Sobre o subtotal, antes do desconto: o desconto não põe ninguém abaixo do mínimo. */
  if (definicoes.valorMinimoCent !== null && cotacao.semPreco === 0 && cotacao.subtotalCent < definicoes.valorMinimoCent) {
    return { ok: false, erro: "abaixo-do-minimo-da-loja" };
  }
  /* O mínimo para entregar (20 €, `MINIMO_ENTREGA_CENT`): pela mesma conta, antes do desconto e
     só com todos os preços sabidos. Confere-se antes do mapa: a morada não sai para um serviço
     de fora quando o pedido já não pode ser entregue. */
  if (dados.entrega && faltaParaEntregarCent(cotacao) > 0) {
    return { ok: false, erro: "entrega-abaixo-do-minimo" };
  }

  /* Sem a cozinha ou sem um tempo de produção, não há calendário — e um pedido
     sem calendário é uma promessa sem data. */
  const produtos = dados.linhas.map((linha) => produtoDe(linha.produtoId)!);
  if (configuracao.cozinha === null || produtos.some((p) => p.tempoProducao === null)) {
    return { ok: false, erro: "indisponivel" };
  }
  const cesto = artigosParaHorarios(produtos, agora, true, dados.linhas.map((linha) => linha.quantidade));
  const levantamentoEm = new Date(dados.levantamentoEm);
  const validacao = validarLevantamento(
    cesto,
    levantamentoEm,
    agora,
    { ...configuracao, cozinha: configuracao.cozinha },
    /* ⚠️ **Uma entrega não ocupa uma vaga de levantamento** (#186): a hora dela é a
       pretendida, e quem a fixa é o orçamento. Confere-se a cozinha e a antecedência,
       que valem para entregar como para levantar, mas não a vaga — uma loja cheia às
       10h00 não diz nada sobre levar um bolo a casa às 10h00. E não há um máximo de
       entregas por dia: a casa gere-as ao orçamentar (a Andreia, 29/11). */
    dados.entrega ? [] : await ocupacaoDaVaga(levantamentoEm),
  );
  if (!validacao.ok) return { ok: false, erro: validacao.motivo };
  /* A hora de uma entrega cabe também no horário das entregas (7h00–19h00, a Andreia a 29/11),
     que não é o da loja: uma vaga das 19h30 serve para levantar e não para levar a casa. É a
     hora pretendida, mas o calendário só a oferece dentro dele, e o servidor confere outra vez. */
  if (dados.entrega && !naJanelaDeEntrega(levantamentoEm)) {
    return { ok: false, erro: "entrega-fora-de-horas" };
  }
  /* E num dia com entregas (`DIAS_SEM_ENTREGA`, a Andreia a 18/12: nem a 23 nem a 24 de
     dezembro). O calendário já não oferece esses dias a quem escolheu a entrega; isto é para
     quem tinha a página aberta de antes. Só um pedido novo: o que já existe não muda. */
  if (dados.entrega && !diaComEntregas(format(levantamentoEm, "yyyy-MM-dd", { in: tz(FUSO) }))) {
    return { ok: false, erro: "entrega-dia-sem-entregas" };
  }

  return {
    ok: true,
    levantamentoEm,
    totalCent: cotacao.totalCent,
    descontoPercentagem: cotacao.descontoPercentagem,
    descontoCent: cotacao.descontoCent,
    /* O servidor trata uma linha sem preço como «necessita de confirmação»,
       diga a caixa o que disser (`pedidos.md` › Confirmar). */
    porConfirmar: cotacao.semPreco > 0 || produtos.some((p) => p.pedeConfirmacao),
    linhas: dados.linhas.map((linha) => fotografarLinha(linha, produtoDe, fontes.opcoesBolo)!),
  };
}

export function fotografarLinha(linha: DadosDoPedido["linhas"][number], produtoDe: (id: string) => Produto | undefined,
  opcoesBolo?: OpcoesBolo): Pedido["linhas"][number] | null {
  const { cotada, personalizado } = cotarUma(linha, produtoDe, opcoesBolo);
  if (cotada.erro || !personalizado) return null;
  const produto = produtoDe(linha.produtoId)!;
  const variante = produto.variantes.find((v) => v.id === linha.varianteId)!;
  return {
    produtoId: produto.id,
    varianteId: variante.id,
    /* Em português: a língua do pedido ainda não está decidida (`pedidos.md`
       não tem `locale`). */
    nome: produto.nome.pt,
    variante: variante.rotulo?.pt ?? null,
    escolhas: personalizado.texto,
    personalizacao: personalizado.personalizacao,
    unidade: produto.unidade,
    /* Sem peso estimado: a cozinha recebe a contagem, e o total fica por saber. */
    quantidade: linha.quantidade,
    ...(encomendaAUnidade(produto) ? { unidades: linha.quantidade } : {}),
    /* `null` numa linha sem preço, até a gerente o fixar. */
    precoUnitarioCent: cotada.precoUnitarioCent,
    totalCent: cotada.totalCent,
    notas: linha.notas,
    precoDaProposta: false,
  };
}

/** A morada de uma entrega que passou na zona, com a distância que o servidor mediu. */
export type EntregaMedida = MoradaEntrega & { distanciaM: number };

/**
 * A zona de uma entrega, decidida no servidor antes de o pedido nascer (#186,
 * `pedidos.md` › Entrega ao domicílio). Um levantamento passa sem perguntar nada.
 *
 * ⚠️ **A distância é medida aqui, e nunca lida do browser** (regra 1, aplicada à
 * morada): o cliente manda a rua, e é o servidor que a põe no mapa. Sem
 * geocodificador no contexto não há entregas. A distância guarda-se arredondada ao
 * metro, mas a comparação com o raio é feita antes, sem arredondar (`dentroDoRaio`).
 */
export async function medirEntrega(
  entrega: z.output<typeof EsquemaEntradaPedido>["entrega"],
  geocodificar: Geocodificar | undefined,
): Promise<{ ok: true; entrega: EntregaMedida | null } | { ok: false; erro: ErroCriarPedido }> {
  if (entrega === null) return { ok: true, entrega: null };
  if (!geocodificar) return { ok: false, erro: "entrega-indisponivel" };
  const { morada, zona } = await avaliarMorada(entrega, geocodificar);
  switch (zona.tipo) {
    case "dentro":
      return { ok: true, entrega: { ...morada!, distanciaM: Math.round(zona.distanciaM) } };
    case "fora":
      return { ok: false, erro: "entrega-fora" };
    case "inconclusiva":
      return { ok: false, erro: "entrega-inconclusiva" };
    case "falha-servico":
      return { ok: false, erro: "entrega-falha-servico" };
    /* O esquema da entrada já conferiu os campos; chegar aqui é uma morada que só o
       `lerMorada` recusa (espaços no meio de um código postal, por exemplo). */
    case "morada-invalida":
      return { ok: false, erro: "dados-invalidos" };
  }
}

/**
 * O pedido no momento em que nasce (`pedidos.md` › Os estados). Um levantamento
 * paga-se na loja: `confirmado` se não há nada a confirmar, com o `confirmadoEm`
 * de agora; senão `por-confirmar`, com 48 horas para a casa responder.
 *
 * ⚠️ **Uma entrega nasce sempre `por-confirmar`**, mesmo que todos os produtos
 * sejam de confirmação imediata: é a casa que sabe se chega lá, a que horas e por
 * quanto (§1 e §3 da política). Paga-se por transferência, e o custo fica `null`
 * até ao orçamento. Tudo o que vem depois fica a vazio, e o `pendente` do Stripe
 * dorme com ele: nenhum pedido lá nasce.
 */
export const pedidoNovo = (
  dados: DadosDoPedido,
  conferido: PedidoConferido,
  {
    id,
    referencia,
    agora,
    contaId,
    entrega = null,
  }: { id: string; referencia: string; agora: Date; contaId: string | null; entrega?: EntregaMedida | null },
): Pedido => {
  const porConfirmar = conferido.porConfirmar || entrega !== null;
  return {
    id,
    referencia,
    estado: porConfirmar ? "por-confirmar" : "confirmado",
    criadoEm: agora,
    levantamentoEm: conferido.levantamentoEm,
    cliente: { ...dados.cliente, contaId },
    linhas: conferido.linhas,
    observacoes: dados.observacoes,
    /* A mensagem da loja só nasce com a resposta da gerente (#213). */
    observacoesDaLoja: null,
    totalCent: conferido.totalCent,
    descontoPercentagem: conferido.descontoPercentagem,
    descontoCent: conferido.descontoCent,
    modoPagamento: entrega ? "transferencia" : "na-loja",
    entrega: entrega && {
      ...entrega,
      custoCent: null,
      ate: null,
      transferenciaPrazo: null,
      transferenciaRecebidaEm: null,
      transferenciaRecebidaPor: null,
    },
    pagoOnlineCent: 0,
    reembolsadoCent: 0,
    chegouTarde: false,
    pagoEm: null,
    impressoEm: null,
    registo: [], versao: 1, alteradoEm: null, talaoAlteracaoEm: null,
    talaoCancelamentoEm: null,
    entregueEm: null,
    canceladoEm: null,
    canceladoPor: null,
    reembolsos: [],
    avisosTratados: [],
    reagendadoEm: null,
    reagendadoDe: null,
    confirmadoEm: porConfirmar ? null : agora,
    expiraEm: porConfirmar ? new Date(agora.getTime() + PRAZO_DA_RESPOSTA_MS) : null,
    aceiteEm: null,
    causaExpiracao: null,
    propostaVersao: 0,
    propostaEm: null,
    levantamentoAnteriorEm: null,
  };
};

// ——— O painel ———

/**
 * Os pedidos pagos na loja que a gerente pode cancelar: os que esperam pela casa
 * ou pelo cliente, e os confirmados por levantar (`pedidos.md` › Os estados). O
 * `pago` do Stripe também se cancela, com reembolso; o resto já acabou.
 * O prazo já passado vale mesmo antes de a limpeza gravar a expiração.
 */
export const CANCELAVEIS_NA_LOJA: readonly Pedido["estado"][] = ["por-confirmar", "a-aguardar-aceite", "confirmado"];

// Há dinheiro a devolver: o papel sozinho não decide a permissão.
export const cancelamentoSoGerente = (pedido: Pedido) =>
  pagoOnline(pedido.modoPagamento) || !!pedido.entrega?.transferenciaRecebidaEm;

export function criarRegisto(ctx: ContextoPainel, iniciativa: IniciativaCancelamento | null,
  acao: RegistoPedido["acao"], antes: RegistoPedido["antes"] = null, depois: RegistoPedido["depois"] = null): RegistoPedido {
  return EsquemaRegistoPedido.parse({ acao, iniciativa, antes, depois,
    em: ctx.agora, papel: ctx.papel, sessaoId: ctx.sessao.id, dispositivo: ctx.sessao.dispositivo });
}

export const podeCancelar = (pedido: Pick<Pedido, "estado" | "modoPagamento" | "expiraEm">, agora: Date): boolean =>
  (pedido.estado === "pago" || (!pagoOnline(pedido.modoPagamento) && CANCELAVEIS_NA_LOJA.includes(pedido.estado))) &&
  /* Os dois que esperam têm prazo — a casa (48 h) e o cliente (24 h) —, e passado ele já expiraram,
     mesmo antes de a limpeza o gravar: não aparecem como ativos nem se cancelam. */
  ((pedido.estado !== "por-confirmar" && pedido.estado !== "a-aguardar-aceite") ||
    (pedido.expiraEm !== null && pedido.expiraEm.getTime() > agora.getTime()));

/**
 * Quem a gerente reagenda: o `pago` e o `confirmado`. Mudar a hora de um que
 * ainda espera pela casa é responder-lhe, e passa pelo aceite do cliente
 * (`pedidos.md` › Confirmar).
 */
export const REAGENDAVEIS: readonly Pedido["estado"][] = ["pago", "confirmado"];

/**
 * Para onde volta um «entregue» desfeito: para o estado de onde veio — `pago`
 * no Stripe, `confirmado` na loja. Os efeitos da primeira confirmação não se
 * repetem (`pedidos.md` › Os estados).
 */
export const estadoAntesDeEntregue = (pedido: Pick<Pedido, "modoPagamento">): Pedido["estado"] =>
  pagoOnline(pedido.modoPagamento) ? "pago" : "confirmado";

/**
 * O texto por onde o painel procura um pedido: o nome e a referência, sem
 * acentos e em minúsculas. Escreve-se uma vez, ao criar, e é o que deixa
 * encontrar «a encomenda da Márcia» escrevendo `marcia`
 * (`base-de-dados.md` › Os pedidos).
 */
export const textoDeProcura = (nome: string, referencia: string): string => paraProcura(`${nome} ${referencia}`);

/** Sem acentos e em minúsculas: a mesma conta no que se guarda e no que se procura. */
export const paraProcura = (texto: string): string => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// ——— A resposta da casa e o aceite do cliente ———

/**
 * Quem pode receber a resposta da casa: o que ainda espera por ela, e o que espera o aceite (uma
 * proposta revista). Um `por-confirmar` com o prazo passado já não se responde, mesmo antes de a
 * limpeza gravar a expiração (`pedidos.md` › Expirar às 48 horas).
 */
export const podeResponder = (pedido: Pick<Pedido, "estado" | "modoPagamento" | "expiraEm">, agora: Date): boolean =>
  /* Pago na loja, ou uma entrega por transferência (o orçamento, #186 etapa 4): o Stripe
     nunca espera pela casa. */
  !pagoOnline(pedido.modoPagamento) &&
  (pedido.estado === "a-aguardar-aceite" || pedido.estado === "por-confirmar") &&
  /* Os dois têm prazo: as 48 h da casa, ou as 24 h do cliente. Passado, já não se responde. */
  pedido.expiraEm !== null &&
  pedido.expiraEm.getTime() > agora.getTime();

/** A proposta ainda se pode aceitar ou recusar: espera o aceite, na versão do link, e dentro das 24 h. */
export const propostaEmAberto = (pedido: Pick<Pedido, "estado" | "propostaVersao" | "expiraEm">, versao: number, agora: Date) =>
  pedido.estado === "a-aguardar-aceite" &&
  pedido.propostaVersao === versao &&
  pedido.expiraEm !== null &&
  pedido.expiraEm.getTime() > agora.getTime();

/** O plano da resposta: o que muda no pedido, já validado, igual para as duas fontes. */
export type PlanoResposta = {
  observacoesDaLoja: string | null;
  tipo: "confirmar" | "propor";
  linhas: Pedido["linhas"];
  /** Já com o desconto, recalculado com a percentagem com que o pedido nasceu. */
  totalCent: number;
  descontoCent: number;
  levantamentoEm: Date;
  levantamentoAnteriorEm: Date | null;
  /** As posições cujo preço a casa fixou agora. */
  fixadas: number[];
  /** Até quando o cliente pode aceitar a proposta; `null` no «sim» da casa. */
  expiraEm: Date | null;
  /** O orçamento de uma entrega: o custo e o fim do intervalo. `null` num levantamento. */
  entrega: { custoCent: number; ate: Date | null } | null;
};

/**
 * Decide o que a resposta faz, sem tocar em nada: confirma (sem nada novo), propõe (preço ou hora
 * novos) ou recusa a entrada. A hora nova valida-a quem chama, com a ocupação das vagas.
 *
 * - Só se fixa o preço de uma linha sem preço, ou de uma já fixada numa proposta: o preço que o
 *   cliente viu ao pedir não muda por aqui.
 * - Depois de responder, nenhuma linha fica sem preço: um pedido confirmado, ou uma proposta,
 *   com um «a fixar» não diz ao cliente quanto vai pagar.
 * - Propor é da gerente; o balcão só dá o «sim» (`pedidos.md` › O aceite do cliente).
 */
export function planearResposta(
  pedido: Pedido,
  entrada: {
    precos: { posicao: number; precoUnitarioCent: number }[];
    levantamentoEm: Date | null;
    entrega?: { custoCent: number; ate: Date | null } | null;
    observacoesDaLoja?: string | null;
  },
  papel: "funcionario" | "gerente",
  agora: Date,
): { ok: true; plano: PlanoResposta } | { ok: false; erro: "dados-invalidos" | "sem-permissao"; campos?: string[] } {
  if (entrada.observacoesDaLoja !== undefined && papel !== "gerente") return { ok: false, erro: "sem-permissao" };
  const observacoesDaLoja = entrada.observacoesDaLoja === undefined
    ? pedido.observacoesDaLoja ?? null
    : entrada.observacoesDaLoja?.trim() || null;
  const mudouObservacoes = observacoesDaLoja !== (pedido.observacoesDaLoja ?? null);
  /* O orçamento é da entrega, e só dela: uma entrega sem custo não diz ao cliente quanto paga, e
     um custo num levantamento era cobrar uma viagem que ninguém faz. */
  const orcamento = entrada.entrega ?? null;
  if ((pedido.entrega === null) !== (orcamento === null)) return { ok: false, erro: "dados-invalidos", campos: ["entrega"] };

  const posicoes = entrada.precos.map((p) => p.posicao);
  if (new Set(posicoes).size !== posicoes.length) return { ok: false, erro: "dados-invalidos", campos: ["precos"] };

  const linhas = pedido.linhas.map((linha) => ({ ...linha }));
  for (const { posicao, precoUnitarioCent } of entrada.precos) {
    const linha = linhas[posicao];
    if (!linha || (linha.precoUnitarioCent !== null && !linha.precoDaProposta)) {
      return { ok: false, erro: "dados-invalidos", campos: ["precos"] };
    }
    /* Ao quilo pede-se meio quilo: o total arredonda ao cêntimo, e o dinheiro fica inteiro. */
    linhas[posicao] = {
      ...linha,
      precoUnitarioCent,
      totalCent: pesaNaLoja(linha) ? null : Math.round(precoUnitarioCent * linha.quantidade),
      precoDaProposta: true,
    };
  }
  if (linhas.some((linha) => linha.precoUnitarioCent === null || (linha.totalCent === null && !pesaNaLoja(linha)))) return { ok: false, erro: "dados-invalidos", campos: ["precos"] };
  /* A partir de 200 € em produtos a entrega é grátis (`ENTREGA_GRATIS_CENT`): conta-se aqui, com
     os preços que a gerente acabou de fixar, e não no checkout, onde um bolo personalizado ainda
     não tem preço. O subtotal é antes do desconto, como no mínimo de 20 €. */
  if (orcamento && orcamento.custoCent !== 0 && entregaGratis(linhas.reduce((soma, linha) => soma + (linha.totalCent ?? 0), 0))) {
    return { ok: false, erro: "dados-invalidos", campos: ["entrega"] };
  }

  const novaHora =
    entrada.levantamentoEm !== null && entrada.levantamentoEm.getTime() !== pedido.levantamentoEm.getTime();
  const levantamentoEm = novaHora ? entrada.levantamentoEm! : pedido.levantamentoEm;
  if (orcamento && !naJanelaDeEntrega(levantamentoEm, orcamento.ate)) {
    return { ok: false, erro: "dados-invalidos", campos: ["entrega"] };
  }
  /* ⚠️ Numa entrega por responder o custo é `null`, e fixá-lo é sempre novo: uma entrega nunca
     se confirma com um «sim», passa sempre pelo aceite do cliente (§3 da política). */
  const novoOrcamento =
    orcamento !== null &&
    (orcamento.custoCent !== pedido.entrega?.custoCent ||
      (orcamento.ate?.getTime() ?? null) !== (pedido.entrega?.ate?.getTime() ?? null));
  /* Rever só a mensagem de uma proposta também invalida o link antigo. Num `por-confirmar`, uma
     nota informativa confirma sem proposta: não muda o preço nem a hora que o cliente pediu. O que
     mude o pedido vai pelos campos próprios (e o painel di-lo por baixo da nota). */
  const propoe = entrada.precos.length > 0 || novaHora || novoOrcamento || (pedido.estado === "a-aguardar-aceite" && mudouObservacoes);
  /* Um «sim» só confirma o que ainda esperava pela casa; responder outra vez a uma proposta sem
     mudar nada não é uma resposta. */
  if (!propoe && pedido.estado !== "por-confirmar") return { ok: false, erro: "dados-invalidos", campos: ["precos"] };
  if (propoe && papel !== "gerente") return { ok: false, erro: "sem-permissao" };

  /* As 24 horas do cliente, mas nunca depois do levantamento: aceitar às 9h30 um pedido das 10h00
     confirmava-o quando a cozinha já não o faz, e às 12h00 confirmava-o para uma hora passada. Uma
     proposta sem tempo nenhum para aceitar não se envia. (A margem antes da produção é o n.º 1 do
     «Em aberto», da Andreia.) */
  const expiraEm = propoe ? new Date(Math.min(agora.getTime() + PRAZO_DO_ACEITE_MS, levantamentoEm.getTime())) : null;
  if (expiraEm && expiraEm.getTime() <= agora.getTime()) {
    return { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
  }

  return {
    ok: true,
    plano: {
      observacoesDaLoja,
      tipo: propoe ? "propor" : "confirmar",
      linhas,
      /* A percentagem é a do pedido, e não a de agora: fixar o preço de um bolo
         depois de a loja desligar o desconto não o tira a quem encomendou com ele. */
      ...descontoDoPlano(linhas, pedido.descontoPercentagem),
      levantamentoEm,
      levantamentoAnteriorEm: horaAnterior(pedido, novaHora ? entrada.levantamentoEm! : null),
      fixadas: entrada.precos.map((p) => p.posicao),
      expiraEm,
      entrega: orcamento,
    },
  };
}

/**
 * As datas da resposta, de texto ISO para `Date`, iguais nas duas fontes. Um texto que não é data
 * devolve o campo errado, para o painel o assinalar.
 */
export function datasDaResposta(dados: {
  levantamentoEm: string | null;
  entrega: { custoCent: number; ate: string | null } | null;
}):
  | { ok: true; levantamentoEm: Date | null; entrega: { custoCent: number; ate: Date | null } | null }
  | { ok: false; erro: "dados-invalidos"; campos: string[] } {
  const data = (texto: string | null) => (texto === null ? null : new Date(texto));
  const levantamentoEm = data(dados.levantamentoEm);
  if (levantamentoEm && Number.isNaN(levantamentoEm.getTime())) {
    return { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
  }
  const ate = data(dados.entrega?.ate ?? null);
  if (ate && Number.isNaN(ate.getTime())) return { ok: false, erro: "dados-invalidos", campos: ["entrega"] };
  return { ok: true, levantamentoEm, entrega: dados.entrega && { custoCent: dados.entrega.custoCent, ate } };
}

function descontoDoPlano(linhas: Pedido["linhas"], percentagem: number) {
  const { totalCent, descontoCent } = aplicarDesconto(
    linhas.reduce((soma, linha) => soma + (linha.totalCent ?? 0), 0),
    percentagem,
  );
  return { totalCent, descontoCent };
}

/**
 * A hora que o cliente pediu, guardada enquanto a proposta a muda: a primeira, mesmo que a proposta
 * seja revista várias vezes. Se a revisão voltar à hora pedida, deixa de haver mudança de hora —
 * senão a página dizia «10h30, em vez das 10h30».
 */
function horaAnterior(pedido: Pedido, nova: Date | null): Date | null {
  if (nova === null) return pedido.levantamentoAnteriorEm;
  const pedida = pedido.levantamentoAnteriorEm ?? pedido.levantamentoEm;
  return nova.getTime() === pedida.getTime() ? null : pedida;
}

/** O pedido depois da resposta, como as duas fontes o gravam. */
export const pedidoRespondido = (pedido: Pedido, plano: PlanoResposta, agora: Date): Pedido =>
  plano.tipo === "confirmar"
    ? { ...pedido, observacoesDaLoja: plano.observacoesDaLoja, estado: "confirmado", confirmadoEm: agora }
    : {
        ...pedido,
        estado: "a-aguardar-aceite",
        observacoesDaLoja: plano.observacoesDaLoja,
        linhas: plano.linhas,
        totalCent: plano.totalCent,
        descontoCent: plano.descontoCent,
        levantamentoEm: plano.levantamentoEm,
        levantamentoAnteriorEm: plano.levantamentoAnteriorEm,
        propostaVersao: pedido.propostaVersao + 1,
        propostaEm: agora,
        /* O prazo do cliente substitui as 48 h da casa: ela já respondeu. */
        expiraEm: plano.expiraEm,
        entrega:
          pedido.entrega && plano.entrega
            ? { ...pedido.entrega, custoCent: plano.entrega.custoCent, ate: plano.entrega.ate }
            : pedido.entrega,
      };

/**
 * O pedido depois do aceite, como as duas fontes o gravam: confirmado, e numa entrega com o prazo
 * da transferência a contar daqui (`prazoDaTransferencia`).
 */
export const pedidoAceite = (pedido: Pedido, agora: Date): Pedido => ({
  ...pedido,
  estado: "confirmado",
  aceiteEm: agora,
  confirmadoEm: agora,
  entrega: pedido.entrega && { ...pedido.entrega, transferenciaPrazo: prazoDaTransferencia(pedido, agora) },
});
