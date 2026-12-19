import "server-only";
import { cache } from "react";
import { fonteDoAmbiente, type FonteDeExemplo } from "./exemplo";
import { listarPelaOrdem } from "@/lib/ordenar";
import { protegerPainel } from "./papeis";
import { familiasComProdutos, type FamiliaComProdutos } from "@/lib/vista";
import type { FonteDeDados } from "./tipos";

/**
 * # A fronteira entre o frontend e os dados
 *
 * O frontend lê e escreve **só** por aqui (`docs/loja/divisao.md`). Do outro
 * lado está hoje o `json.ts`; amanhã está a base de dados, e esta lista de
 * funções não muda — é por isso que já são todas `async`.
 *
 * ⚠️ **`server-only`**: um componente de cliente que importe isto parte o
 * `build`. É de propósito. Os dados chegam ao browser por props, escolhidos
 * pela página; importados diretamente, levavam o catálogo inteiro no bundle
 * (era o que acontecia com o `ementa.json`). Os tipos, esses, importam-se de
 * `@/lib/dados/tipos`, que não traz dados nenhuns.
 *
 * Mudar uma assinatura daqui é **PR próprio, revisto pelo outro** — o
 * `CODEOWNERS` pede-o.
 */

/* O modo de teste (`LOJA_EM_TESTE=1`, ver `src/lib/modo-teste.ts`) liga os
   tempos de exemplo, para o calendário funcionar antes de a casa os dar; a
   cozinha já é a da casa. Quando vier a base de dados, é aqui que ela entra no
   lugar dos JSON. */
const fonte: FonteDeExemplo = fonteDoAmbiente();

/**
 * Já pela ordem da loja (#87): as categorias como a gerente as ordenou, e os
 * artigos de cada uma por ordem alfabética. Ordena-se aqui, e não na fonte,
 * para valer seja qual for a fonte — e para as páginas receberem a lista pronta
 * em vez de cada componente a ordenar à sua maneira. A ordem só se lê quando há
 * artigos da carta na lista (`listarPelaOrdem`).
 */
export const listarProdutos: FonteDeDados["listarProdutos"] = (filtro) => listarPelaOrdem(fonte, filtro);

export const produtoPorId: FonteDeDados["produtoPorId"] = (id) => fonte.produtoPorId(id);

export const ordemDaEmenta: FonteDeDados["ordemDaEmenta"] = () => fonte.ordemDaEmenta();

/** As famílias e as categorias, pela ordem da gerente (26/11). */
export const familias: FonteDeDados["familias"] = () => fonte.familias();

/**
 * O que a loja vende, arrumado pelas famílias e categorias da gerente, só com o
 * que tem produtos (`familiasComProdutos`): tudo o que se encomenda — os kits,
 * os bolos, as boxes e a carta que está à venda online. É o que desenha a
 * `/encomendas` e o menu «Encomendas» do cabeçalho: os dois leem a mesma coisa,
 * e um link do menu nunca aponta para uma secção que a página não tem.
 */
/* ⚠️ **Em `cache()`**: o layout (o menu) e a `/encomendas` pedem-no na mesma
   página, e cada chamada são três consultas. Com o `cache()` é uma vez por
   render, no build e em cada revalidação (revisão do Sobral ao #162). Não
   guarda nada entre pedidos: é a memória de um render, e o que a gerente grava
   entra no seguinte. */
export const familiasDaLoja = cache(async (): Promise<FamiliaComProdutos[]> => {
  const [arvore, encomendas, daCarta] = await Promise.all([
    fonte.familias(),
    listarProdutos({ origem: "encomendas" }),
    listarProdutos({ origem: "ementa", aVendaOnline: true }),
  ]);
  return familiasComProdutos(arvore, [...encomendas, ...daCarta]);
});

export const configuracaoDaCasa: FonteDeDados["configuracaoDaCasa"] = () =>
  fonte.configuracaoDaCasa();

export const definicoesLoja: FonteDeDados["definicoesLoja"] = () => fonte.definicoesLoja();

/** ⚠️ **Nunca em cache.** Uma vaga em cache é uma vaga vendida duas vezes. */
export const ocupacao: FonteDeDados["ocupacao"] = (desde, ate) => fonte.ocupacao(desde, ate);

/** O preço do cesto, calculado aqui. O browser manda ids e quantidades. */
export const cotarCesto: FonteDeDados["cotarCesto"] = (linhas) => fonte.cotarCesto(linhas);

/**
 * Cria o pedido `pendente`. O `agora` entra por argumento, como no motor de
 * horários, e o `contaId` vem da sessão — nunca do formulário.
 */
export const criarPedido: FonteDeDados["criarPedido"] = (entrada, contexto) =>
  fonte.criarPedido(entrada, contexto);

export const pedidoPorReferencia: FonteDeDados["pedidoPorReferencia"] = (referencia) =>
  fonte.pedidoPorReferencia(referencia);

/** As opções do bolo personalizado (`bolos-personalizados.md`), desligadas incluídas. */
export const opcoesDoBolo: FonteDeDados["opcoesDoBolo"] = () => fonte.opcoesDoBolo();

/**
 * O aceite e a recusa da proposta pelo link do email. ⚠️ Quem chama verifica primeiro a credencial
 * do link (`src/lib/proposta.ts`): aqui chega só a referência e a versão que ela assina.
 */
export const aceitarProposta: FonteDeDados["aceitarProposta"] = (referencia, versao, agora) =>
  fonte.aceitarProposta(referencia, versao, agora);

export const recusarProposta: FonteDeDados["recusarProposta"] = (referencia, versao, agora) =>
  fonte.recusarProposta(referencia, versao, agora);

// ——— O painel ———

/*
 * O papel verifica-se no `protegerPainel` (`papeis.ts`), antes de a fonte ser
 * chamada. Depois de gravar um produto, quem chama (a ação do servidor, #40)
 * revalida as páginas onde ele aparece: são estáticas, e sem isso o site mostra
 * o preço antigo durante horas (`painel-gerente.md` › Mudar um preço). A fonte
 * não sabe que páginas há; a ação sabe.
 */
const painel = protegerPainel(fonte);

/** Todos os produtos, arquivados incluídos. O balcão também os vê, para os esgotar. */
export const produtosDoPainel = painel.produtosDoPainel;
/** A casa como está gravada, para «Horários»: nunca com os valores de exemplo. */
export const configuracaoDoPainel = painel.configuracaoDoPainel;
export const criarProduto = painel.criarProduto;
export const editarProduto = painel.editarProduto;
/** «Arquivar» no painel: sai do site e continua no painel, para voltar. */
export const arquivarProduto = painel.arquivarProduto;
/**
 * «Eliminar» um arquivado, de vez (ponto 44). Apaga-se a sério só se nunca
 * esteve num pedido; senão fica na base, escondido de todas as leituras.
 */
export const eliminarProduto = painel.eliminarProduto;
/** Do balcão. Volta sozinho amanhã. */
export const marcarEsgotadoHoje = painel.marcarEsgotadoHoje;
/** Do balcão. Fica fora até alguém o voltar a pôr. */
export const tirarDeVenda = painel.tirarDeVenda;
export const guardarHorarios = painel.guardarHorarios;
export const guardarDefinicoes = painel.guardarDefinicoes;
/** Do balcão, para quando a cozinha está cheia. O fim calcula-o o `fimDaPausa` (`src/lib/painel.ts`). */
export const pausarLoja = painel.pausarLoja;
/** A ordem das categorias da ementa (#87). Só a gerente. Lê-se pelo `ordemDaEmenta`. */
export const guardarOrdemCategorias = painel.guardarOrdemCategorias;
/** As famílias e as categorias, a árvore inteira (26/11). Só a gerente. Lê-se pelo `familias`. */
export const guardarFamilias = painel.guardarFamilias;
/** As opções do bolo personalizado. Só a gerente. Lê-se pelo `opcoesDoBolo`. */
export const guardarOpcoesDoBolo = painel.guardarOpcoesDoBolo;
export const listarPedidos = painel.listarPedidos;
export const pedidoDoPainel = painel.pedidoDoPainel;
/** `pago → entregue`, condicional. Com dinheiro em falta, só com `faltaCobrada`. */
export const marcarEntregue = painel.marcarEntregue;
/** Regista o primeiro talão que a impressora confirmou. Condicional; reimprimir não o muda. */
export const marcarImpresso = painel.marcarImpresso;
/** Regista o talão de cancelamento. Só num cancelado que teve talão; condicional. */
export const marcarCancelamentoImpresso = painel.marcarCancelamentoImpresso;
/** O balcão até 5 minutos depois; a gerente sempre. */
export const desfazerEntregue = painel.desfazerEntregue;
/** O dinheiro de uma entrega: a equipa toda. Cancelar só passado o prazo, e sem a marca. */
export const marcarTransferenciaRecebida = painel.marcarTransferenciaRecebida;
export const cancelarSemPagamento = painel.cancelarSemPagamento;
export const precisaDeAtencao = painel.precisaDeAtencao;
/** As decisões da gerente (`pedidos.md`). Quem chama avisa o polling. */
export const tratarAviso = painel.tratarAviso;
export const reagendarPedido = painel.reagendarPedido;
export const editarPedido = painel.editarPedido;
export const preverEdicao = painel.preverEdicao;
export const cancelarPedido = painel.cancelarPedido;
export const reembolsarPedido = painel.reembolsarPedido;
/** Confirmar (equipa) ou propor preço e hora (gerente). Quem chama avisa o polling. */
export const responderPedido = painel.responderPedido;
/**
 * ⚠️ O número do polling. Quem o serve (a rota do painel, #39) põe-no em cache
 * com uma etiqueta, e cada ação que muda um pedido invalida-a (`revalidateTag`):
 * é o que deixa a base de dados dormir com o tablet aberto o dia inteiro.
 */
export const versaoPedidos = painel.versaoPedidos;

/**
 * ⚠️ **Só no modo de teste** (`null` sem ele): um pedido pago a chegar agora,
 * como se o Stripe o tivesse confirmado, para o balcão poder ser experimentado
 * sem pagamentos. Não é da `FonteDeDados` — na base de dados, só o `marcarPago`
 * (#42) põe um pedido a `pago` (regra 4).
 */
export const simularPedidoDeTeste = fonte.simularPedidoPago ?? null;

// Fila interna, nunca uma ação pública. Os chamadores só a usam depois de gravar.
export const emailsPendentes: FonteDeDados["emailsPendentes"] = opcoes => fonte.emailsPendentes(opcoes);
export const reservarEmail: FonteDeDados["reservarEmail"] = (id, agora) => fonte.reservarEmail(id, agora);
export const marcarEmailEnviado: FonteDeDados["marcarEmailEnviado"] = (reserva, agora) => fonte.marcarEmailEnviado(reserva, agora);
export const registarFalhaEmail: FonteDeDados["registarFalhaEmail"] = (reserva, codigo, definitiva) => fonte.registarFalhaEmail(reserva, codigo, definitiva);
export const pedidoDoEmail: FonteDeDados["pedidoDoEmail"] = id => fonte.pedidoDoEmail(id);

/** O ecrã dos emails que não saíram (Loja › Emails que não saíram). Só a gerente: mostra destinatários. */
export const emailsFalhados = async (limite: number, ctx: import("./tipos").ContextoPainel) => {
  if (ctx.papel !== "gerente") return { ok: false, erro: "sem-permissao" } as const;
  return { ok: true, valor: await fonte.emailsFalhados(limite) } as const;
};
