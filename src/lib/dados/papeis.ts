import type { AvisoTratavel, ContextoPainel, FontePainel, Papel, ResultadoPainel } from "./tipos";

/**
 * # Quem pode chamar cada função do painel
 *
 * ⚠️ **Esconder um botão não é proteger** (regra 8 do AGENTS.md). O papel
 * verifica-se aqui, **antes** de a fonte ser chamada — por isso a implementação
 * sobre a base de dados não o pode esquecer: com o papel errado, nem chega a
 * ser chamada. O `index.ts` embrulha a fonte com isto; os testes também.
 *
 * O `papel` do contexto sai da sessão do painel (#33), nunca do formulário.
 */

const SO_GERENTE: readonly Papel[] = ["gerente"];
/* O balcão esgota, tira de venda e pausa (`painel-balcao.md`); não mexe em
   preços, produtos, horários nem definições. */
const EQUIPA: readonly Papel[] = ["funcionario", "gerente"];

const SEM_PERMISSAO = { ok: false, erro: "sem-permissao" } as const;

/* As funções do painel recebem o contexto em último lugar. */
type Escrita<A extends unknown[], T> = (...args: [...A, ContextoPainel]) => Promise<ResultadoPainel<T>>;

function exigirPapel<A extends unknown[], T>(papeis: readonly Papel[], escrita: Escrita<A, T>): Escrita<A, T> {
  return async (...args) => {
    const ctx = args[args.length - 1] as ContextoPainel;
    return papeis.includes(ctx.papel) ? escrita(...args) : SEM_PERMISSAO;
  };
}

export function protegerPainel(fonte: FontePainel): FontePainel {
  return {
    /* Ler os produtos é dos dois: o balcão precisa deles para os esgotar. */
    produtosDoPainel: (ctx) => fonte.produtosDoPainel(ctx),
    configuracaoDoPainel: (ctx) => fonte.configuracaoDoPainel(ctx),
    criarProduto: exigirPapel(SO_GERENTE, (entrada: unknown, ctx) => fonte.criarProduto(entrada, ctx)),
    editarProduto: exigirPapel(SO_GERENTE, (id: string, entrada: unknown, ctx) =>
      fonte.editarProduto(id, entrada, ctx),
    ),
    arquivarProduto: exigirPapel(SO_GERENTE, (id: string, arquivado: boolean, ctx) =>
      fonte.arquivarProduto(id, arquivado, ctx),
    ),
    /* De vez, e com as fotos: só a gerente (ponto 44). */
    eliminarProduto: exigirPapel(SO_GERENTE, (id: string, ctx) => fonte.eliminarProduto(id, ctx)),
    marcarEsgotadoHoje: exigirPapel(EQUIPA, (id: string, esgotado: boolean, ctx) =>
      fonte.marcarEsgotadoHoje(id, esgotado, ctx),
    ),
    tirarDeVenda: exigirPapel(EQUIPA, (id: string, fora: boolean, ctx) => fonte.tirarDeVenda(id, fora, ctx)),
    guardarHorarios: exigirPapel(SO_GERENTE, (entrada: unknown, ctx) => fonte.guardarHorarios(entrada, ctx)),
    guardarDefinicoes: exigirPapel(SO_GERENTE, (entrada: unknown, ctx) => fonte.guardarDefinicoes(entrada, ctx)),
    pausarLoja: exigirPapel(EQUIPA, (ate: Date | null, ctx) => fonte.pausarLoja(ate, ctx)),
    /* Muda o site inteiro, como um preço: é da gerente (#87). */
    guardarOrdemCategorias: exigirPapel(SO_GERENTE, (entrada: unknown, ctx) =>
      fonte.guardarOrdemCategorias(entrada, ctx),
    ),
    /* As famílias e as categorias desenham a loja inteira (26/11): da gerente. */
    guardarFamilias: exigirPapel(SO_GERENTE, (entrada: unknown, ctx) => fonte.guardarFamilias(entrada, ctx)),
    /* As opções do bolo personalizado mudam o que o site vende: da gerente. */
    guardarOpcoesDoBolo: exigirPapel(SO_GERENTE, (entrada: unknown, ctx) =>
      fonte.guardarOpcoesDoBolo(entrada, ctx),
    ),
    /* Os pedidos têm nomes e telefones: mesmo as leituras pedem um papel válido. */
    listarPedidos: exigirPapel(EQUIPA, (filtro: unknown, ctx) => fonte.listarPedidos(filtro, ctx)),
    pedidoDoPainel: exigirPapel(EQUIPA, (id: string, ctx) => fonte.pedidoDoPainel(id, ctx)),
    marcarEntregue: exigirPapel(EQUIPA, (id: string, faltaCobrada: boolean, ctx) =>
      fonte.marcarEntregue(id, faltaCobrada, ctx),
    ),
    /* Quem estiver ao pé da impressora: o balcão imprime, e regista que saiu. */
    marcarImpresso: (id, ctx, edicao) => exigirPapel(EQUIPA, (id: string, edicao: Date | undefined, ctx: ContextoPainel) => fonte.marcarImpresso(id, ctx, edicao))(id, edicao, ctx),
    marcarCancelamentoImpresso: exigirPapel(EQUIPA, (id: string, ctx) => fonte.marcarCancelamentoImpresso(id, ctx)),
    /* Os dois papéis entram; os 5 minutos do balcão verifica-os a fonte, porque
       dependem do pedido. */
    desfazerEntregue: exigirPapel(EQUIPA, (id: string, ctx) => fonte.desfazerEntregue(id, ctx)),
    /* O dinheiro de uma entrega (`pedidos.md` › O orçamento e o aceite): quem foi ao banco é quem
       marca, e quem vê o prazo passar é quem cancela — o balcão também. As condições (sem a marca,
       com o prazo acabado) verifica-as a fonte, porque dependem do pedido. */
    marcarTransferenciaRecebida: exigirPapel(EQUIPA, (id: string, ctx) => fonte.marcarTransferenciaRecebida(id, ctx)),
    cancelarSemPagamento: exigirPapel(EQUIPA, (id: string, ctx) => fonte.cancelarSemPagamento(id, ctx)),
    precisaDeAtencao: exigirPapel(SO_GERENTE, (ctx) => fonte.precisaDeAtencao(ctx)),
    /* Dar por tratado e usar o reagendamento antigo continuam a ser ações da gerente. */
    tratarAviso: exigirPapel(SO_GERENTE, (id: string, tipo: AvisoTratavel, ctx) => fonte.tratarAviso(id, tipo, ctx)),
    reagendarPedido: exigirPapel(SO_GERENTE, (id: string, levantamentoEm: unknown, ctx) =>
      fonte.reagendarPedido(id, levantamentoEm, ctx),
    ),
    editarPedido: exigirPapel(EQUIPA, (id: string, entrada: unknown, ctx) => fonte.editarPedido(id, entrada, ctx)),
    preverEdicao: exigirPapel(EQUIPA, (id: string, entrada: unknown, ctx) => fonte.preverEdicao(id, entrada, ctx)),
    cancelarPedido: exigirPapel(EQUIPA, (id: string, reembolsoCent: number, iniciativa: unknown, ctx) =>
      fonte.cancelarPedido(id, reembolsoCent, iniciativa, ctx),
    ),
    reembolsarPedido: exigirPapel(SO_GERENTE, (id: string, valorCent: number, ctx) =>
      fonte.reembolsarPedido(id, valorCent, ctx),
    ),
    /* Os dois entram: o «sim» pode dá-lo o balcão. Propor um preço ou uma hora é só da gerente, e
       quem o verifica é a fonte, porque depende do que vem na resposta (`planearResposta`). */
    responderPedido: exigirPapel(EQUIPA, (id: string, entrada: unknown, ctx) => fonte.responderPedido(id, entrada, ctx)),
    /* Pública de propósito: é um número, servido da cache (`painel.md`). */
    versaoPedidos: () => fonte.versaoPedidos(),
  };
}
