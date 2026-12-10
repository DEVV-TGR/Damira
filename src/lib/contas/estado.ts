import { foiRecusado } from "@/lib/painel";
import type { Pedido } from "@/lib/dados/tipos";

/**
 * # O estado de um pedido, como o cliente o lê na conta
 *
 * ⚠️ **Não é um estado novo.** É o mesmo `estado` que o balcão e a gerente mudam
 * no painel, dito em palavras do cliente. A regra dos estados é do `pedidos.md`
 * (› Os estados, e › Não há «aceite» nem «pronta»): não se acrescentam passos da
 * cozinha que a casa não pediu, e a conta só lê.
 *
 * Duas leituras que o `estado` sozinho não dá:
 * - **uma entrega confirmada sem a transferência recebida** espera pelo
 *   pagamento (`pedidos.md` › O orçamento e o aceite): a «aguarda transferência»
 *   é um `confirmado` sem `transferenciaRecebidaEm`, e não um estado;
 * - **um cancelado que a casa nunca confirmou** foi recusado, e não cancelado
 *   (`foiRecusado`): é o que o email T16 também diz;
 * - **um `por-confirmar` espera por coisas diferentes**: com uma entrega ou uma
 *   linha sem preço (o bolo personalizado), a loja vai mandar um orçamento; sem
 *   nada disso, só o confirma (o «Confirmar» do balcão). Um só «Em análise» não
 *   dizia ao cliente o que vinha a seguir, e «À espera de orçamento» em todos
 *   prometia um orçamento que nunca chega (pedido da Andreia a 03/12, decidido a
 *   10/12). Uma linha «à unidade» tem o preço do kg e pesa-se na loja: não
 *   pede orçamento.
 *
 * ⚠️ **O `a-aguardar-aceite` diz-se do lado do cliente** («Aguarda a sua
 * resposta»): «Proposta enviada» é o que a loja fez, e «Proposta recebida» não
 * diz que falta ele responder (reunião de 09/12). O painel não muda.
 */
export const ESTADOS_DO_CLIENTE = [
  "a-espera-de-orcamento",
  "a-espera-de-confirmacao",
  "proposta",
  "aguarda-transferencia",
  "confirmado",
  "entregue",
  "expirado",
  "recusado",
  "cancelado",
  /* Os do pagamento online, que dorme (`pedidos.md` › Os estados que dormem). */
  "por-pagar",
] as const;

export type EstadoDoCliente = (typeof ESTADOS_DO_CLIENTE)[number];

export function estadoDoCliente(
  pedido: Pick<Pedido, "estado" | "entrega" | "canceladoPor" | "modoPagamento" | "confirmadoEm" | "linhas">,
): EstadoDoCliente {
  switch (pedido.estado) {
    case "por-confirmar":
      return pedido.entrega || pedido.linhas.some((linha) => linha.precoUnitarioCent === null)
        ? "a-espera-de-orcamento"
        : "a-espera-de-confirmacao";
    case "a-aguardar-aceite":
      return "proposta";
    case "confirmado":
      return pedido.entrega && pedido.entrega.transferenciaRecebidaEm === null ? "aguarda-transferencia" : "confirmado";
    case "pago":
      return "confirmado";
    case "entregue":
      return "entregue";
    case "expirado":
      return "expirado";
    case "cancelado":
      return foiRecusado(pedido) ? "recusado" : "cancelado";
    default:
      return "por-pagar";
  }
}

/**
 * Se o pedido ainda está a andar: os que vêm primeiro na conta, e os que mostram
 * o que falta fazer.
 */
export const emCurso = (estado: EstadoDoCliente): boolean =>
  estado === "a-espera-de-orcamento" ||
  estado === "a-espera-de-confirmacao" ||
  estado === "proposta" || estado === "aguarda-transferencia" || estado === "confirmado";
