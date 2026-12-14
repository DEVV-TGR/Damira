import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import type { Pedido } from "@/lib/dados/tipos";
import { FUSO } from "@/lib/horarios";
import { aplicarDesconto } from "@/lib/desconto";
import { diaDeLisboa } from "@/lib/painel";
import { type Fundo, type Linha, talaoDeCancelamento, talaoDeCarateres, talaoDoPedido } from "@/lib/talao";

/**
 * # Os pedidos do teste de impressão
 *
 * Para a página `/painel/talao`, que leva o talão à impressora verdadeira antes
 * de os pedidos do site chegarem ao balcão. Inventados de propósito e com ar
 * de inventados — o repositório é público, e nada aqui pode ser um cliente a
 * sério.
 *
 * Escolhidos para pôr à prova o que pode correr mal no papel: o bloco
 * invertido do «HOJE», um nome de artigo que não cabe numa linha, uma nota,
 * observações compridas, os acentos, o «€» e o NIF. São pedidos como os de
 * agora: `confirmado`, a pagar na loja (`pedidos.md`).
 */

/**
 * - `hoje`: o bloco invertido, um nome comprido, uma nota, observações e o desconto da loja;
 * - `amanha`: o mesmo para amanhã, com NIF;
 * - `bolo`: o bolo personalizado, com as escolhas e as duas linhas das fotos;
 * - `entrega`: uma entrega ao domicílio, com a morada, o intervalo, a taxa e a
 *   transferência por receber.
 */
export type Exemplo = "hoje" | "amanha" | "bolo" | "entrega";

/** Os campos de uma linha que os exemplos não usam. */
const SEM_PERSONALIZACAO = { personalizacao: null, precoDaProposta: false } as const;

/** As 14:30 de Lisboa (ou a `hora` dada), `dias` depois de hoje — o «HOJE · QUINTA 14:30» da mensagem do Gonçalo. */
function asDuasEMeia(agora: Date, dias: number, hora = 14, minuto = hora === 14 ? 30 : 0): Date {
  const [ano, mes, dia] = diaDeLisboa(agora).split("-").map(Number);
  return addDays(new TZDate(ano, mes - 1, dia, hora, minuto, 0, FUSO), dias);
}

/** O bolo personalizado (#51): o que se escolheu vai em texto, as fotos só se anunciam. */
const LINHAS_DO_BOLO: Pedido["linhas"] = [
  {
    produtoId: "bolo-por-medida",
    varianteId: "bolo-por-medida",
    nome: "Bolo personalizado",
    variante: "20 pessoas",
    escolhas: ["Massa: Chocolate", "Recheio: Doce de ovos", "Cobertura: Pasta de açúcar", "Topping: Foto impressa"],
    personalizacao: {
      variancias: [],
      opcoes: [],
      extras: [],
      leva: [],
      bolo: { fotos: { referencia: ["exemplo-1", "exemplo-2"], imprimir: "exemplo-3" } },
    },
    unidade: "un",
    quantidade: 1,
    precoUnitarioCent: 6_500,
    totalCent: 6_500,
    notas: "Escrever “Parabéns, Tomé!”",
    precoDaProposta: true,
  },
];

export function pedidoDeExemplo(agora: Date, exemplo: Exemplo): Pedido {
  const [, mes, dia] = diaDeLisboa(agora).split("-");
  const amanha = exemplo === "amanha" || exemplo === "bolo";
  const kit: Pedido["linhas"] = [
    {
      produtoId: "premium",
      varianteId: "premium",
      nome: "Kit Premium de Festa com salgados, doces e bolo de aniversário",
      variante: "70 pessoas",
      escolhas: [],
      unidade: "un",
      quantidade: 1,
      precoUnitarioCent: 18_500,
      totalCent: 18_500,
      notas: "Escrever “Parabéns, Leonor!” no bolo",
      ...SEM_PERSONALIZACAO,
    },
    {
      produtoId: "salgados-fritos",
      varianteId: "salgados-fritos",
      nome: "Salgados fritos",
      variante: null,
      escolhas: ["Rissol de leitão"],
      unidade: "un",
      quantidade: 24,
      precoUnitarioCent: 95,
      totalCent: 2_280,
      notas: null,
      ...SEM_PERSONALIZACAO,
    },
    {
      produtoId: "bolo-vegan",
      varianteId: "bolo-vegan",
      nome: "Bolo vegan de chocolate",
      variante: null,
      escolhas: [],
      unidade: "kg",
      quantidade: 1.5,
      precoUnitarioCent: 1_700,
      totalCent: 2_550,
      notas: null,
      ...SEM_PERSONALIZACAO,
    },
  ];
  const linhas = exemplo === "bolo" ? LINHAS_DO_BOLO : exemplo === "entrega" ? kit.slice(0, 2) : kit;
  /* Os exemplos têm todos preço; o `?? 0` só cala o tipo, que admite linhas
     sem preço nos pedidos por confirmar. O desconto é o da loja, com a conta
     do servidor (`src/lib/desconto.ts`). */
  const desconto = aplicarDesconto(linhas.reduce((soma, l) => soma + (l.totalCent ?? 0), 0));
  const entrega = exemplo === "entrega";
  return {
    id: `exemplo-${exemplo}`,
    referencia: `DAM-${dia}${mes}-T3ST`,
    estado: "confirmado",
    criadoEm: agora,
    levantamentoEm: asDuasEMeia(agora, amanha ? 1 : 0),
    cliente: {
      nome: "Cliente de Teste",
      email: "teste@exemplo.pt",
      telefone: "+351900000000",
      nif: amanha ? "999999990" : null,
      contaId: null,
    },
    linhas,
    observacoes:
      exemplo === "bolo"
        ? null
        : "Vem buscar a avó, que não sobe escadas - levar à porta, por favor. Pão de Ló sem açúcar à parte.",
    totalCent: desconto.totalCent,
    descontoPercentagem: desconto.descontoPercentagem,
    descontoCent: desconto.descontoCent,
    modoPagamento: entrega ? "transferencia" : "na-loja",
    entrega: entrega
      ? {
          rua: "Rua de Exemplo",
          porta: "123, 2.º Esq.",
          codigoPostal: "4000-000",
          localidade: "Porto",
          distanciaM: 3_200,
          /* 207,80 € em produtos: a partir de 100 € a entrega é grátis (`ENTREGA_GRATIS_CENT`). */
          custoCent: 0,
          ate: asDuasEMeia(agora, 0, 16),
          transferenciaPrazo: null,
          transferenciaRecebidaEm: null,
          transferenciaRecebidaPor: null,
        }
      : null,
    pagoOnlineCent: 0,
    reembolsadoCent: 0,
    reembolsos: [],
    avisosTratados: [],
    chegouTarde: false,
    pagoEm: null,
    confirmadoEm: agora,
    expiraEm: null,
    aceiteEm: null,
    causaExpiracao: null,
    impressoEm: null,
    registo: [], versao: 1, alteradoEm: null, talaoAlteracaoEm: null,
    talaoCancelamentoEm: null,
    entregueEm: null,
    canceladoEm: null,
    canceladoPor: null,
    reagendadoEm: null,
    reagendadoDe: null,
    propostaVersao: 0,
    propostaEm: null,
    levantamentoAnteriorEm: null,
  };
}

/** O que a página de teste imprime: os pedidos de exemplo, o cancelamento e a folha dos carateres. */
export const TESTES = ["hoje", "amanha", "bolo", "entrega", "cancelamento", "carateres"] as const;
export type Teste = (typeof TESTES)[number];

export function linhasDeTeste(teste: Teste, fundo: Fundo, agora: Date): Linha[] {
  if (teste === "carateres") return talaoDeCarateres();
  if (teste === "cancelamento") return talaoDeCancelamento(pedidoDeExemplo(agora, "hoje"), { agora, fundo });
  return talaoDoPedido(pedidoDeExemplo(agora, teste), { agora, fundo });
}
