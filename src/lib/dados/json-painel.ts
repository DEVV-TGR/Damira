import type { EnfileirarEmailJson } from "./json-emails";
import { planearEdicao } from "./edicao";
import { fimDaEntregaReagendada, naJanelaDeEntrega } from "@/lib/entregas";
import { validarLevantamento, type VagaOcupada } from "@/lib/horarios";
import { avisosDosPedidos, eRecusa, diaDeLisboa, faltaPagarCent, porDevolverCent } from "@/lib/painel";
import {
  pagoOnline,
  EsquemaDefinicoes,
  EsquemaEntradaProduto,
  EsquemaFiltroPedidos,
  EsquemaHorarios,
  EsquemaOpcoesBolo,
  EsquemaOrdemCategorias,
  EsquemaProduto,
  EsquemaResposta,
  AVISOS_TRATAVEIS,
  INICIATIVAS_CANCELAMENTO,
  type AvisoTratavel,
  type ContextoPainel,
  type ConfiguracaoDaCasa,
  type IniciativaCancelamento,
  type DefinicoesLoja,
  type Familia,
  type FontePainel,
  type OpcoesBolo,
  type OrdemEmenta,
  type Pedido,
  type Produto,
  type ResultadoPainel,
} from "./tipos";
import {
  comPecasPartilhadas,
  emId,
  criarRegisto,
  cancelamentoSoGerente,
  cancelavelSemPagamento,
  estadoAntesDeEntregue,
  invalido,
  livre,
  naoExiste,
  paraProcura,
  pedidoRespondido,
  datasDaResposta,
  planearResposta,
  podeCancelar,
  podeMarcarTransferencia,
  compostosQueLevam,
  podeResponder,
  prepararProduto,
  REAGENDAVEIS,
} from "./regras";
import { categoriaDoProduto } from "@/db/categorias";
import { arvoreDaLoja, categoriaDe, categoriasOcultas, comFamiliaOculta, planearFamilias, type ArvoreGravada } from "./familias";

/**
 * # O painel sobre os JSON — em memória, como os pedidos
 *
 * A metade de escrita da implementação provisória. Mexe no **mesmo estado** que
 * a fonte da loja (`json.ts`): um preço mudado aqui é o preço que o
 * `cotarCesto` cobra a seguir, e um horário gravado aqui é o que o calendário
 * mostra. É o que deixa construir e testar o painel antes da base de dados.
 *
 * ⚠️ **Não persiste.** O próximo arranque volta aos JSON, e dois processos da
 * Vercel não se veem. A gerente não pode preencher produtos a sério nisto — é
 * para isso que vem a implementação do Sobral (#31).
 *
 * ⚠️ **Não verifica o papel.** Quem pode chamar cada função decide-o o
 * `index.ts`, antes de chegar aqui.
 */

/** O que a fonte da loja e o painel partilham. Mutável de propósito. */
export type EstadoJson = {
  porId: Map<string, Produto>;
  configuracao: ConfiguracaoDaCasa;
  definicoes: DefinicoesLoja;
  /** A ordem da ementa; as categorias, como a gerente as deixou (#87). */
  ordem: OrdemEmenta;
  pedidos: Map<string, Pedido>;
  /** Referência → id do pedido. */
  porReferencia: Map<string, string>;
  /** Sobe a cada pedido criado ou alterado (`versaoPedidos`). */
  versao: number;
  /** As opções do bolo personalizado, como a gerente as deixou. */
  opcoesBolo: OpcoesBolo;
  /** As famílias e as categorias (26/11), arquivadas incluídas, como estão «gravadas». */
  arvore: ArvoreGravada;
};

/* «Márcia», «marcia» e «MARCIA» são a mesma pessoa ao telefone. */

const CINCO_MINUTOS = 5 * 60_000;


const centValido = (valor: unknown, maximo: number, podeSerZero: boolean): valor is number =>
  typeof valor === "number" && Number.isInteger(valor) && valor >= (podeSerZero ? 0 : 1) && valor <= maximo;

/** Como o gatilho da 0026, cada escrita invalida a cópia do pedido que o painel abriu. */
export function guardarAlteracaoJson(estado: EstadoJson, pedido: Pedido): Pedido {
  const alterado = { ...pedido, versao: pedido.versao + 1 };
  estado.pedidos.set(alterado.id, alterado);
  estado.versao++;
  return alterado;
}

export function criarPainelJson(
  estado: EstadoJson,
  /** A mesma ocupação do calendário (com os pedidos de exemplo, no modo de teste). */
  ocupacaoEntre: (desde: Date, ate: Date) => VagaOcupada[],
  enfileirar: EnfileirarEmailJson,
): FontePainel {
  const gravarPedido = (pedido: Pedido): ResultadoPainel<Pedido> => ({
    ok: true, valor: guardarAlteracaoJson(estado, pedido),
  });

  /* Na base de dados, o reembolso pede-se ao Stripe e fica `pendente` até o
     webhook dizer (`pagamentos.md`). Aqui, sem Stripe, conclui-se logo — e o
     painel diz que é simulado. */
  const comReembolso = (pedido: Pedido, valorCent: number, agora: Date): Pedido =>
    valorCent === 0
      ? pedido
      : {
          ...pedido,
          reembolsos: [
            ...pedido.reembolsos,
            { id: `reembolso-${pedido.id}-${pedido.reembolsos.length + 1}`, valorCent, estado: "concluido", pedidoEm: agora },
          ],
          reembolsadoCent: pedido.reembolsadoCent + valorCent,
        };

  /* Troca o produto por uma cópia alterada. Nunca se muda o objeto que já foi
     entregue a alguém: quem o leu antes continua a ter o que leu. */
  const alterar = (id: string, mudanca: Partial<Produto>): ResultadoPainel<Produto> => {
    const atual = estado.porId.get(id);
    if (!atual) return naoExiste;
    /* `safeParse`: um valor errado responde `dados-invalidos`, e nunca rebenta
       para o browser (`robustez.md` › Erros). */
    const lido = EsquemaProduto.safeParse({ ...atual, ...mudanca });
    if (!lido.success) return invalido(lido.error);
    estado.porId.set(id, lido.data);
    return { ok: true, valor: lido.data };
  };

  /* ⚠️ Uma categoria que não está na ordem (#87) ficava órfã: fora da `/ementa`,
     que só mostra as categorias da ordem, e sem a gerente a poder lá pôr, porque
     a ordem só aceita uma permutação das que existem. Recusa-se à entrada. */
  const foraDaOrdem = (categoria: string | null) =>
    categoria !== null && !estado.ordem.categorias.includes(categoria);
  const categoriaDesconhecida: ResultadoPainel<never> = {
    ok: false,
    erro: "dados-invalidos",
    campos: ["categoria"],
  };

  /* A categoria escolhida no editor (26/11) tem de existir e estar em uso: a
     mesma regra do `bd.ts`. */
  const categoriaEscolhidaInvalida = (categoriaId: string | undefined) =>
    categoriaId !== undefined && !estado.arvore.categorias.some((c) => c.id === categoriaId && !c.arquivada);
  const categoriaEscolhidaRecusada: ResultadoPainel<never> = {
    ok: false,
    erro: "dados-invalidos",
    campos: ["categoriaId"],
  };
  /* A secção (27/11) tem de ser da categoria escolhida e estar em uso: a mesma
     regra do `bd.ts`. */
  const seccaoEscolhidaInvalida = (categoriaId: string | undefined, seccaoId: string | null | undefined) =>
    seccaoId !== undefined &&
    seccaoId !== null &&
    (categoriaId === undefined ||
      !estado.arvore.seccoes.some((x) => x.id === seccaoId && x.categoriaId === categoriaId && !x.arquivada));
  const seccaoEscolhidaRecusada: ResultadoPainel<never> = { ok: false, erro: "dados-invalidos", campos: ["seccaoId"] };
  /* Sem categoria escolhida, sem secção: uma secção é sempre de uma categoria.
     Sem secção é a ausência (`undefined`), como o `bd.ts` a lê. */
  const seccaoGravada = (categoriaId: string | undefined, seccaoId: string | null | undefined) =>
    categoriaId === undefined ? undefined : (seccaoId ?? undefined);

  /* Sem categoria escolhida, a que sai da família, da carta e da categoria — e,
     se ainda não existir, nasce no fim da família dela, como o `categoriaNova`
     da base de dados. Devolve o produto já com ela. */
  const comCategoria = (produto: Produto, escolhida: string | undefined): Produto => {
    if (escolhida !== undefined) return { ...produto, categoriaId: escolhida };
    const derivada = categoriaDoProduto(produto);
    if (!estado.arvore.categorias.some((c) => c.id === derivada.id)) {
      const naFamilia = estado.arvore.categorias.filter((c) => c.familiaId === derivada.familiaId);
      estado.arvore = {
        ...estado.arvore,
        categorias: [
          ...estado.arvore.categorias,
          {
            id: derivada.id,
            nome: { pt: derivada.nomePt, en: derivada.nomeEn ?? null },
            familiaId: derivada.familiaId,
            posicao: Math.max(-1, ...naFamilia.map((c) => c.posicao)) + 1,
            arquivada: false,
          },
        ],
      };
    }
    return { ...produto, categoriaId: derivada.id };
  };

  /* As variâncias e os extras partilhados mudam em todos os que os têm: na base
     de dados é a mesma linha; aqui são cópias, e atualizam-se à mão. */
  const partilhar = (gravado: Produto) => {
    for (const outro of estado.porId.values()) {
      if (outro.id === gravado.id) continue;
      const mudado = comPecasPartilhadas(outro, gravado);
      if (mudado) estado.porId.set(outro.id, mudado);
    }
  };

  function comPosicoes(pedido: Pedido): Pedido {
    return { ...pedido, linhas: pedido.linhas.map((l, i) => ({ ...l, posicao: l.posicao ?? i })),
      registo: [...pedido.registo].sort((a, b) => a.em.getTime() - b.em.getTime()) };
  }

  function catalogoDoPainel() {
    const ocultas = categoriasOcultas(estado.arvore);
    return [...estado.porId.values()].map(p => comFamiliaOculta(p, ocultas));
  }

  function edicao(id: string, entrada: unknown, ctx: ContextoPainel, gravar: boolean) {
    const pedido = estado.pedidos.get(id);
    if (!pedido) return naoExiste;
    const casa = estado.configuracao;
    const plano = planearEdicao(comPosicoes(pedido), entrada, ctx, catalogoDoPainel(), casa, estado.definicoes.valorMinimoCent, gravar);
    if (!plano.ok || !plano.valor.mudou || !gravar) return plano;
    const depois = plano.valor.pedido;
    const hora = depois.levantamentoEm;
    if (!pedido.entrega && +hora !== +pedido.levantamentoEm && casa.limitePorVaga !== null &&
        (ocupacaoEntre(hora, hora)[0]?.pedidos ?? 0) >= casa.limitePorVaga) return { ok: false, erro: "vaga-cheia" } as const;

    // Sem await entre a fila e o pedido: outro pedido só pode ver a mudança completa.
    if (pedido.estado === "confirmado") enfileirar(depois, "alterado-cliente", depois.alteradoEm!);
    return { ok: true, valor: { ...plano.valor, pedido: guardarAlteracaoJson(estado, depois) } } as const;
  }

  return {
    editarPedido: async (id, entrada, ctx) => edicao(id, entrada, ctx, true),
    preverEdicao: async (id, entrada, ctx) => edicao(id, entrada, ctx, false),
    /* Nos JSON não há nada gravado: a configuração é a do estado em memória
       (com os valores de exemplo dentro, no modo de teste sem base de dados —
       e nada disso sobrevive a um arranque). */
    async configuracaoDoPainel() {
      return estado.configuracao;
    },

    async produtosDoPainel() {
      /* Marcados, para o painel os mostrar esbatidos (ponto 45). */
      return catalogoDoPainel();
    },

    async criarProduto(entrada) {
      const lido = EsquemaEntradaProduto.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      if (foraDaOrdem(lido.data.categoria)) return categoriaDesconhecida;
      if (categoriaEscolhidaInvalida(lido.data.categoriaId)) return categoriaEscolhidaRecusada;
      if (seccaoEscolhidaInvalida(lido.data.categoriaId, lido.data.seccaoId)) return seccaoEscolhidaRecusada;
      const preparado = prepararProduto(lido.data, [...estado.porId.values()], null);
      if (!preparado.ok) return preparado.resultado;
      const id = livre(emId(lido.data.nome.pt) || "produto", (candidato) => estado.porId.has(candidato));
      const produto = {
        ...comCategoria(
          EsquemaProduto.parse({
            ...lido.data,
            id,
            ...preparado.campos,
            arquivado: false,
            foraDeVenda: false,
            esgotadoNoDia: null,
          }),
          lido.data.categoriaId,
        ),
        seccaoId: seccaoGravada(lido.data.categoriaId, lido.data.seccaoId),
      };
      estado.porId.set(id, produto);
      partilhar(produto);
      return { ok: true, valor: produto };
    },

    async editarProduto(id, entrada) {
      const atual = estado.porId.get(id);
      if (!atual) return naoExiste;
      const lido = EsquemaEntradaProduto.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      if (foraDaOrdem(lido.data.categoria)) return categoriaDesconhecida;
      if (categoriaEscolhidaInvalida(lido.data.categoriaId)) return categoriaEscolhidaRecusada;
      if (seccaoEscolhidaInvalida(lido.data.categoriaId, lido.data.seccaoId)) return seccaoEscolhidaRecusada;
      const catalogo = [...estado.porId.values()];
      const preparadosQueLevam = compostosQueLevam(id, catalogo);
      const preparado = prepararProduto(lido.data, catalogo, atual);
      if (!preparado.ok) return preparado.resultado;
      /* Sem categoria na entrada, sai outra vez da carta e da categoria: a
         mesma regra do `bd.ts`. */
      const semCategoria = EsquemaProduto.safeParse({ ...atual, ...lido.data, ...preparado.campos, categoriaId: undefined });
      if (!semCategoria.success) return invalido(semCategoria.error);
      const { categoriaId } = comCategoria(semCategoria.data, lido.data.categoriaId);
      const resultado = alterar(id, {
        ...lido.data,
        ...preparado.campos,
        categoriaId,
        seccaoId: seccaoGravada(lido.data.categoriaId, lido.data.seccaoId),
      });
      if (resultado.ok) {
        partilhar(resultado.valor);
        for (const composto of preparadosQueLevam) {
          const atualComposto = estado.porId.get(composto.id);
          if (atualComposto) estado.porId.set(composto.id, { ...atualComposto, alergeniosRevistos: false });
        }
      }
      return resultado;
    },

    async arquivarProduto(id, arquivado) {
      return alterar(id, { arquivado });
    },

    /* «Eliminar» (ponto 44), com as recusas da base de dados. Aqui não há chave
       estrangeira: o produto sai do mapa nos dois casos, e os pedidos guardam a
       cópia do nome. `apagado` diz o que a base de dados faria, para o painel e
       as fotos se comportarem igual. */
    async eliminarProduto(id) {
      const atual = estado.porId.get(id);
      if (!atual) return naoExiste;
      if (!atual.arquivado) return { ok: false, erro: "dados-invalidos", campos: ["arquivado"] };
      const emKit = [...estado.porId.values()].some((p) => p.variantes.some((v) => v.leva.some((l) => l.produtoId === id)));
      if (emKit) return { ok: false, erro: "dados-invalidos", campos: ["kits"] };
      const emPedido = [...estado.pedidos.values()].some((pedido) => pedido.linhas.some((l) => l.produtoId === id));
      estado.porId.delete(id);
      return { ok: true, valor: { apagado: !emPedido, produto: atual } };
    },

    async marcarEsgotadoHoje(id, esgotado, { agora }) {
      return alterar(id, { esgotadoNoDia: esgotado ? diaDeLisboa(agora) : null });
    },

    async tirarDeVenda(id, fora) {
      return alterar(id, { foraDeVenda: fora });
    },

    async guardarHorarios(entrada) {
      const lido = EsquemaHorarios.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      estado.configuracao = lido.data;
      return { ok: true, valor: estado.configuracao };
    },

    async guardarDefinicoes(entrada) {
      const lido = EsquemaDefinicoes.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      estado.definicoes = { ...estado.definicoes, ...lido.data };
      return { ok: true, valor: estado.definicoes };
    },

    async guardarOpcoesDoBolo(entrada) {
      const lido = EsquemaOpcoesBolo.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      const mudou = JSON.stringify(estado.opcoesBolo) !== JSON.stringify(lido.data);
      /* Um objeto novo: quem leu as opções antes (um configurador aberto) fica
         com as que leu, e o servidor confere o bolo contra as de agora. */
      estado.opcoesBolo = lido.data;
      if (mudou) {
        for (const bolo of estado.porId.values()) {
          if (bolo.familia === "medida") estado.porId.set(bolo.id, { ...bolo, alergeniosRevistos: false });
        }
      }
      return { ok: true, valor: estado.opcoesBolo };
    },

    async guardarFamilias(entrada) {
      const usadas = new Set([...estado.porId.values()].map(categoriaDe));
      const planeado = planearFamilias(entrada, estado.arvore, usadas);
      if (!planeado.ok) return planeado;
      const { plano } = planeado;
      /* Os produtos das secções que saem ficam na categoria, sem secção. */
      const seccoesQueSaem = new Set(plano.apagarSeccoes);
      for (const produto of estado.porId.values()) {
        if (produto.seccaoId && seccoesQueSaem.has(produto.seccaoId)) {
          estado.porId.set(produto.id, { ...produto, seccaoId: undefined });
        }
      }
      /* Os produtos das que saem passam para o destino, arquivados incluídos, e
         sem secção. */
      for (const { de, para } of plano.moverProdutos) {
        for (const produto of estado.porId.values()) {
          if (categoriaDe(produto) === de) {
            estado.porId.set(produto.id, { ...produto, categoriaId: para, seccaoId: undefined });
          }
        }
      }
      /* As arquivadas ficam como estavam; as que saem apagam-se ou arquivam-se. */
      const apagadas = new Set([...plano.apagarFamilias, ...plano.apagarCategorias]);
      const tocadas = new Set([...plano.familias, ...plano.categorias].map((l) => l.id));
      estado.arvore = {
        familias: [
          ...plano.familias,
          ...estado.arvore.familias
            .filter((f) => !tocadas.has(f.id) && !apagadas.has(f.id))
            .map((f) => (plano.arquivarFamilias.includes(f.id) ? { ...f, arquivada: true } : f)),
        ],
        categorias: [
          ...plano.categorias,
          ...estado.arvore.categorias.filter((c) => c.arquivada && !tocadas.has(c.id)),
        ],
        seccoes: [
          ...plano.seccoes,
          ...estado.arvore.seccoes.filter(
            (x) => x.arquivada && !seccoesQueSaem.has(x.id) && !plano.seccoes.some((n) => n.id === x.id),
          ),
        ],
      };
      const valor: Familia[] = arvoreDaLoja(estado.arvore);
      return { ok: true, valor };
    },

    async guardarOrdemCategorias(entrada) {
      /* Um campo só: seja o que for que falhe, é a lista que se marca. */
      const recusada: ResultadoPainel<never> = { ok: false, erro: "dados-invalidos", campos: ["categorias"] };
      const lido = EsquemaOrdemCategorias.safeParse(entrada);
      if (!lido.success) return recusada;
      /* Uma permutação das que existem, e nada mais: uma que falte saía da
         ementa sem ninguém dar por isso, e uma inventada era uma secção vazia.
         Criar categorias é outra conversa, e passa pelo produto. */
      const atuais = new Set(estado.ordem.categorias);
      const nova = lido.data.categorias;
      if (nova.length !== atuais.size || nova.some((categoria) => !atuais.has(categoria))) return recusada;
      /* Um objeto novo, como nos produtos: quem leu a ordem antes fica com a
         que leu. */
      estado.ordem = { ...estado.ordem, categorias: [...nova] };
      return { ok: true, valor: estado.ordem };
    },

    async pausarLoja(ate, { agora }) {
      /* Uma pausa que já acabou não é pausa: é um relógio errado algures. */
      if (ate !== null && (Number.isNaN(ate.getTime()) || ate.getTime() <= agora.getTime())) {
        return { ok: false, erro: "dados-invalidos", campos: ["pausaAte"] };
      }
      estado.definicoes = { ...estado.definicoes, pausaAte: ate };
      return { ok: true, valor: estado.definicoes };
    },

    async listarPedidos(entrada) {
      const lido = EsquemaFiltroPedidos.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      const filtro = lido.data;
      /* Aqui o cursor é a posição na lista. Na base de dados será outra coisa
         (o último visto, por índice); o browser não sabe e não precisa. */
      if (filtro.cursor !== null && !/^\d+$/.test(filtro.cursor)) {
        return { ok: false, erro: "dados-invalidos", campos: ["cursor"] };
      }
      const texto = filtro.texto ? paraProcura(filtro.texto) : null;
      const encontrados = [...estado.pedidos.values()]
        .filter(
          (p) =>
            (!filtro.estados || filtro.estados.includes(p.estado)) &&
            (!filtro.levantamentoDesde || p.levantamentoEm >= filtro.levantamentoDesde) &&
            (!filtro.levantamentoAte || p.levantamentoEm <= filtro.levantamentoAte) &&
            (!texto || paraProcura(p.referencia).includes(texto) || paraProcura(p.cliente.nome).includes(texto)),
        )
        .sort((a, b) =>
          filtro.ordem === "recentes"
            ? b.criadoEm.getTime() - a.criadoEm.getTime() || a.id.localeCompare(b.id)
            : a.levantamentoEm.getTime() - b.levantamentoEm.getTime() || a.id.localeCompare(b.id),
        );
      const inicio = filtro.cursor === null ? 0 : Number(filtro.cursor);
      const fim = inicio + filtro.limite;
      return {
        ok: true,
        valor: {
          pedidos: encontrados.slice(inicio, fim).map(comPosicoes),
          seguinte: fim < encontrados.length ? String(fim) : null,
        },
      };
    },

    async pedidoDoPainel(id) {
      const pedido = estado.pedidos.get(id);
      return pedido ? { ok: true, valor: comPosicoes(pedido) } : naoExiste;
    },

    async marcarEntregue(id, faltaCobrada, { agora }) {
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      /* O segundo toque — ou o outro dispositivo — encontra-o já entregue, e
         isso não é um erro: o que se queria aconteceu. Na base de dados é um
         `UPDATE … WHERE estado = 'pago'`, nunca ler e depois escrever. */
      if (pedido.estado === "entregue") return { ok: true, valor: pedido };
      /* Pago na loja, o dinheiro entra no mesmo toque em que o pedido sai do
         balcão: não há falta a perguntar (`pedidos.md` › Os estados). */
      /* Como na base de dados: pago na loja, ou uma entrega por transferência, que se dá por
         entregue com a transferência ainda por receber. Sem base de dados nem há entregas. */
      const naLoja = pedido.estado === "confirmado" && (pedido.modoPagamento === "na-loja" || pedido.modoPagamento === "transferencia");
      if (pedido.estado !== "pago" && !naLoja) return { ok: false, erro: "estado-mudou" };
      if (!naLoja && faltaPagarCent(pedido) > 0 && !faltaCobrada) return { ok: false, erro: "falta-cobrar" };
      return gravarPedido({ ...pedido, estado: "entregue", entregueEm: agora });
    },

    async marcarImpresso(id, { agora }, edicao) {
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      /* Só a primeira, como na base de dados: reimprimir não a muda. */
      if (edicao && !pedido.registo.some(r => r.acao === "editado" && +r.em === +edicao)) {
        return { ok: false, erro: "dados-invalidos" };
      }
      const marca = edicao && (!pedido.talaoAlteracaoEm || edicao > pedido.talaoAlteracaoEm) ? edicao : pedido.talaoAlteracaoEm;
      if (pedido.impressoEm && marca === pedido.talaoAlteracaoEm) return { ok: true, valor: pedido };
      return gravarPedido({ ...pedido, impressoEm: pedido.impressoEm ?? agora, talaoAlteracaoEm: marca });
    },

    async marcarCancelamentoImpresso(id, { agora }) {
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (pedido.talaoCancelamentoEm) return { ok: true, valor: pedido };
      /* Como o `CHECK` da base de dados: só num cancelado que teve o primeiro talão. */
      if (pedido.estado !== "cancelado" || !pedido.impressoEm) return { ok: false, erro: "estado-mudou" };
      return gravarPedido({ ...pedido, talaoCancelamentoEm: agora });
    },

    async desfazerEntregue(id, { papel, agora }) {
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (pedido.estado !== "entregue" || pedido.entregueEm === null) return { ok: false, erro: "estado-mudou" };
      if (papel === "funcionario" && agora.getTime() - pedido.entregueEm.getTime() > CINCO_MINUTOS) {
        return { ok: false, erro: "fora-do-prazo" };
      }
      return gravarPedido({ ...pedido, estado: estadoAntesDeEntregue(pedido), entregueEm: null });
    },

    /* Sem base de dados não há entregas (`criarPedido` recusa-as); as mesmas regras, para os
       pedidos de exemplo e para os testes do contrato. */
    async marcarTransferenciaRecebida(id, { papel, agora }) {
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (pedido.entrega?.transferenciaRecebidaEm) return { ok: true, valor: pedido };
      if (!podeMarcarTransferencia(pedido) || !pedido.entrega) return { ok: false, erro: "estado-mudou" };
      return gravarPedido({
        ...pedido,
        entrega: { ...pedido.entrega, transferenciaRecebidaEm: agora, transferenciaRecebidaPor: papel },
      });
    },

    async cancelarSemPagamento(id, ctx) {
      const { agora } = ctx;
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (pedido.estado === "cancelado" && pedido.registo.some(r => r.acao === "cancelado-sem-pagamento")) {
        return { ok: true, valor: pedido };
      }
      const pode = cancelavelSemPagamento(pedido, agora);
      if (pode === "ainda-no-prazo") return { ok: false, erro: "ainda-no-prazo" };
      if (pode === "nao") return { ok: false, erro: "estado-mudou" };
      const registo = criarRegisto(ctx, "loja", "cancelado-sem-pagamento");
      enfileirar(pedido, "cancelado-sem-pagamento-cliente", agora);
      return gravarPedido({ ...pedido, estado: "cancelado", canceladoEm: agora, canceladoPor: "loja",
        registo: [...pedido.registo, registo],
      });
    },

    async precisaDeAtencao({ agora }) {
      return { ok: true, valor: avisosDosPedidos([...estado.pedidos.values()], estado.configuracao, agora) };
    },

    async versaoPedidos() {
      return estado.versao;
    },

    async tratarAviso(id, tipo: AvisoTratavel) {
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (!AVISOS_TRATAVEIS.includes(tipo)) return { ok: false, erro: "dados-invalidos", campos: ["tipo"] };
      if (pedido.avisosTratados.includes(tipo)) return { ok: true, valor: pedido };
      return gravarPedido({ ...pedido, avisosTratados: [...pedido.avisosTratados, tipo] });
    },

    async reagendarPedido(id, entrada, { agora }) {
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (!REAGENDAVEIS.includes(pedido.estado)) return { ok: false, erro: "estado-mudou" };
      const novo = typeof entrada === "string" ? new Date(entrada) : null;
      if (!novo || Number.isNaN(novo.getTime())) return { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
      /* A mesma hora não é um reagendamento: nada a gravar (o mesmo que a base de dados). */
      if (novo.getTime() === pedido.levantamentoEm.getTime()) return { ok: true, valor: pedido };
      /* Uma hora da loja, com vaga, no futuro: o motor do calendário, com o
         horário da loja no lugar do da cozinha — a gerente sabe se a cozinha
         consegue; o que não pode é marcar para uma hora fechada ou cheia. */
      const casa = estado.configuracao;
      const ate = pedido.entrega && fimDaEntregaReagendada(pedido.levantamentoEm, novo, pedido.entrega.ate);
      if (pedido.entrega && !naJanelaDeEntrega(novo, ate)) {
        return { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
      }
      const ocupadas = pedido.entrega ? [] : ocupacaoEntre(novo, novo);
      const validacao = validarLevantamento([], novo, agora, { ...casa, cozinha: casa.loja }, ocupadas);
      if (!validacao.ok) return { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
      return gravarPedido({
        ...pedido, levantamentoEm: novo, reagendadoDe: pedido.levantamentoEm, reagendadoEm: agora,
        entrega: pedido.entrega && { ...pedido.entrega, ate },
      });
    },

    async cancelarPedido(id, reembolsoCent, iniciativa, ctx) {
      const { agora } = ctx;
      if (!INICIATIVAS_CANCELAMENTO.includes(iniciativa as IniciativaCancelamento)) {
        return { ok: false, erro: "dados-invalidos", campos: ["iniciativa"] };
      }
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (ctx.papel !== "gerente" && cancelamentoSoGerente(pedido)) return { ok: false, erro: "sem-permissao" };
      if (!podeCancelar(pedido, agora)) return { ok: false, erro: "estado-mudou" };
      if (!centValido(reembolsoCent, porDevolverCent(pedido), true)) {
        return { ok: false, erro: "dados-invalidos", campos: ["reembolsoCent"] };
      }
      const de = iniciativa as IniciativaCancelamento;
      const recusa = eRecusa(pedido, de);
      const cancelado: Pedido = {
        ...pedido,
        estado: "cancelado",
        canceladoEm: agora,
        canceladoPor: de,
        registo: [...pedido.registo, criarRegisto(ctx, de, recusa ? "recusado" : "cancelado")],
      };
      if (!pagoOnline(pedido.modoPagamento)) enfileirar(pedido, recusa ? "recusado-cliente" : "cancelado-cliente", agora);
      return gravarPedido(comReembolso(cancelado, reembolsoCent, agora));
    },

    async responderPedido(id, entrada, ctx) {
      const { agora, papel } = ctx;
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (!podeResponder(pedido, agora)) return { ok: false, erro: "estado-mudou" };
      const lido = EsquemaResposta.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      const datas = datasDaResposta(lido.data);
      if (!datas.ok) return datas;
      const planeado = planearResposta(
        pedido,
        { ...lido.data, levantamentoEm: datas.levantamentoEm, entrega: datas.entrega },
        papel,
        agora,
      );
      if (!planeado.ok) return planeado;
      const { plano } = planeado;
      if (plano.levantamentoEm.getTime() !== pedido.levantamentoEm.getTime()) {
        /* A hora nova, como no reagendar: da loja, com vaga, no futuro. Uma entrega não ocupa
           vaga, por isso não a encontra cheia. */
        const casa = estado.configuracao;
        const ocupadas = pedido.entrega ? [] : ocupacaoEntre(plano.levantamentoEm, plano.levantamentoEm);
        const validacao = validarLevantamento([], plano.levantamentoEm, agora, { ...casa, cozinha: casa.loja }, ocupadas);
        if (!validacao.ok) return { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
      }
      /* Quem confirmou ou mandou a proposta, o balcão ou a gerente, como na base de dados (0027). */
      const respondido = pedidoRespondido(pedido, plano, agora);
      const registo = criarRegisto(ctx, null, plano.tipo === "confirmar" ? "confirmado" : "respondido");
      return gravarPedido({ ...respondido, registo: [...respondido.registo, registo] });
    },

    async reembolsarPedido(id, valorCent, { agora }) {
      const pedido = estado.pedidos.get(id);
      if (!pedido) return naoExiste;
      if (!["pago", "entregue", "cancelado"].includes(pedido.estado)) return { ok: false, erro: "estado-mudou" };
      if (!centValido(valorCent, porDevolverCent(pedido), false)) {
        return { ok: false, erro: "dados-invalidos", campos: ["valorCent"] };
      }
      return gravarPedido(comReembolso(pedido, valorCent, agora));
    },
  };
}
