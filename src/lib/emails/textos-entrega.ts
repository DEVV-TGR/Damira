import type { TextoModelo } from "./textos";

type ModeloEntrega = "criado-loja" | "criado-por-confirmar-cliente" | "resposta-cliente" | "aceite-cliente";

const criadoLoja: TextoModelo = {
  assunto: "Por confirmar · Entrega ao domicílio · {referencia}",
  corpo: `Pedido de entrega ao domicílio por confirmar

DATA E HORA PRETENDIDAS
{levantamento}
{moradaEntrega}

Dentro da zona de entrega. Confirme a disponibilidade e indique a taxa e a hora no orçamento.

PRODUTOS ENCOMENDADOS
{linhasLoja}

Valor conhecido dos produtos: {valor}{indicativo}

CLIENTE
{nomeCompleto}
{email}
{telefoneCliente}

OBSERVAÇÕES
{observacoes}

{assinatura}`,
};

export const TEXTOS_ENTREGA = {
  pt: {
    "criado-loja": criadoLoja,
    "criado-por-confirmar-cliente": {
      assunto: "Recebemos o seu pedido de entrega {referencia} 🎂",
      corpo: `{saudacao}

Recebemos o seu pedido de entrega. Vamos avaliar a disponibilidade e responder por email.

DATA E HORA PRETENDIDAS
{levantamento}
{moradaEntrega}

PRODUTOS ENCOMENDADOS
{linhas}

{rodapePendente}`,
    },
    "resposta-cliente": {
      assunto: "Temos uma proposta de entrega para o seu pedido {referencia} 🎂",
      corpo: `{saudacao}

Consulte a proposta de entrega e diga-nos se pretende avançar.

ENTREGA AO DOMICÍLIO
{levantamento}
{moradaEntrega}

RESUMO DO PEDIDO
{linhas}

Produtos: {valor}
Taxa de entrega: {taxaEntrega}
Total a pagar: {montanteEntrega}

Se aceitar, recebe por email os dados para pagar por transferência bancária.

Consultar e aceitar proposta:
{linkAceitar}

Pode recusar a proposta sem custo.

{rodapePendente}`,
    },
    "aceite-cliente": {
      assunto: "Dados de pagamento do seu pedido {referencia} 🎂",
      corpo: `{saudacao}

Aceitou a proposta de entrega. Pague por transferência bancária até ao prazo abaixo.

DADOS PARA TRANSFERÊNCIA
Beneficiário: {beneficiario}
IBAN: {iban}
Montante: {montanteEntrega}
Referência: {referencia}
Prazo: {prazoTransferencia}

ENTREGA AO DOMICÍLIO
{levantamento}
{moradaEntrega}

{rodapePendente}`,
    },
  },
  en: {
    "criado-loja": criadoLoja,
    "criado-por-confirmar-cliente": {
      assunto: "We received your delivery request {referencia} 🎂",
      corpo: `{saudacao}

We received your delivery request. We’ll check availability and reply by email.

REQUESTED DATE AND TIME
{levantamento}
{moradaEntrega}

PRODUCTS ORDERED
{linhas}

{rodapePendente}`,
    },
    "resposta-cliente": {
      assunto: "We have a delivery quote for your order {referencia} 🎂",
      corpo: `{saudacao}

Review the delivery quote and let us know if you would like to proceed.

HOME DELIVERY
{levantamento}
{moradaEntrega}

ORDER SUMMARY
{linhas}

Products: {valor}
Delivery fee: {taxaEntrega}
Total to pay: {montanteEntrega}

If you accept, we’ll email you the details to pay by bank transfer.

View and accept the quote:
{linkAceitar}

You can decline the quote at no cost.

{rodapePendente}`,
    },
    "aceite-cliente": {
      assunto: "Payment details for your order {referencia} 🎂",
      corpo: `{saudacao}

You accepted the delivery quote. Please pay by bank transfer by the deadline below.

BANK TRANSFER DETAILS
Beneficiary: {beneficiario}
IBAN: {iban}
Amount: {montanteEntrega}
Reference: {referencia}
Deadline: {prazoTransferencia}

HOME DELIVERY
{levantamento}
{moradaEntrega}

{rodapePendente}`,
    },
  },
} satisfies Record<"pt" | "en", Record<ModeloEntrega, TextoModelo>>;

export function temTextoDeEntrega(modelo: string): modelo is ModeloEntrega {
  return Object.hasOwn(TEXTOS_ENTREGA.pt, modelo);
}
