/**
 * Os textos dos emails de uma entrega ao domicílio (#186). Escolhem-se em vez dos de
 * `textos.ts` quando o pedido tem morada (`dados.entrega`): o modelo é o mesmo na fila — a
 * fronteira grava `aceite-cliente` numa entrega como num levantamento —, e é o emissor, com o
 * pedido como está, que sabe qual dos dois escreve.
 *
 * - O T05 (`resposta-cliente`) e o T07 (`aceite-cliente`) são os do PDF da Andreia (24/11,
 *   «Diagrama e template Damira»); o T08 (`transferencia-recebida-cliente`) vive em `textos.ts`,
 *   porque só existe para as entregas.
 * - Os outros escrevemo-los nós, e a Andreia aprovou-os a 30/11: o aviso de entrada (escrito
 *   pelo Gonçalo no #185) e o do aceite à loja, a entrada do cliente, o lembrete, o
 *   reagendamento e o cancelamento de uma entrega já paga.
 * - Os modelos que aqui não estão e cujo texto geral fala do levantamento (`{levantamento}`)
 *   **falham numa entrega** (`modelos.ts`), em vez de mandarem o cliente buscar à loja o que a
 *   casa lhe leva a casa. Hoje são os que uma entrega nunca recebe: confirmar sem proposta, que
 *   a fonte recusa, e a entrada confirmada sem proposta.
 */
import type { TextoModelo } from "./textos";
import type { DadosEmailPedido, ModeloEmail } from "./tipos";

type ModeloEntrega =
  | "criado-loja" | "criado-por-confirmar-cliente" | "resposta-cliente" | "aceite-cliente" | "aceite-loja"
  | "alterado-cliente" | "reagendado-cliente" | "reagendado-loja" | "lembrete-loja" | "cancelado-cliente";

/** Blocos curtos, como os `BLOCOS` de `textos.ts`. */
export const BLOCOS_ENTREGA = {
  pt: {
    // Entre o desconto e o total, como no PDF: a taxa não leva desconto (`pedidos.md`).
    taxa: "Taxa de entrega: {taxaEntrega}",
    // A zero: «grátis», e porquê quando foi a regra dos 200 € (`ENTREGA_GRATIS_CENT`).
    gratis: "grátis",
    gratisAPartir: "grátis (pedido a partir de {valor})",
    rodape: `Referência da encomenda: {referencia}

Para alterar ou cancelar a sua encomenda, entre em contacto connosco através do {telefoneCasa}.

{assinatura}`,
  },
  en: {
    taxa: "Delivery fee: {taxaEntrega}",
    gratis: "free",
    gratisAPartir: "free (orders from {valor})",
    rodape: `Order reference: {referencia}

To change or cancel your order, please contact us on {telefoneCasa}.

{assinatura}`,
  },
} as const;

// A loja recebe sempre português: o mesmo texto serve as duas línguas do cliente.
const LOJA = {
  "criado-loja": {
    assunto: "Pedido {referencia} - {estadoAssunto} · ENTREGA · {nomeCompleto}",
    corpo: `PEDIDO {referencia} - {estado} · ENTREGA AO DOMICÍLIO
Entrou pelo site: {criado} (hora de Lisboa){avisoPrazo}

ENTREGA AO DOMICÍLIO
{levantamento} (hora de Lisboa) - pretendida
Morada: {moradaEntrega}
{distanciaEntrega}

Dentro da zona de entrega. Responde-se no painel, em “Por confirmar”, com um orçamento: a taxa de entrega e a hora (ou um intervalo). O cliente aceita no link do email e paga por transferência.

CLIENTE
Nome:      {nomeCompleto}
Email:     {email}
Telefone:  {telefoneCliente}
NIF:       {nif}

O QUE LEVA
{linhasLoja}

OBSERVAÇÕES
{observacoes}

PAGAMENTO
{pagamentoEntregaLoja}{blocoIndicativo}`,
  },
  "aceite-loja": {
    assunto: "Pedido {referencia} - ACEITE pelo cliente · ENTREGA · {nomeCompleto} · {dataCurta}",
    corpo: `PEDIDO {referencia} - ACEITE PELO CLIENTE · ENTREGA AO DOMICÍLIO
Aceite: {aceite} (hora de Lisboa)

O cliente aceitou o orçamento e recebeu por email os dados para a transferência. O pedido está confirmado e o talão sai no balcão, mas ainda não está pago: quando o dinheiro chegar, marca-se “Transferência recebida” no painel.
Prazo da transferência: {prazoTransferencia} (hora de Lisboa)

ENTREGA AO DOMICÍLIO
{levantamento} (hora de Lisboa)
Morada: {moradaEntrega}

CLIENTE
Nome:      {nomeCompleto}
Email:     {email}
Telefone:  {telefoneCliente}
NIF:       {nif}

O QUE LEVA
{linhasLoja}

{total}`,
  },
  "reagendado-loja": {
    assunto: "Pedido {referencia} - ENTREGA REAGENDADA para {dataCurta} · {nomeCompleto}",
    corpo: `PEDIDO {referencia} - ENTREGA REAGENDADA
Antes: {anterior}
Agora: {levantamento}
Combinado com o cliente. Registado pela gerente: {reagendado}.

Sai um talão de alteração no balcão: o da hora antiga já não vale.

ENTREGA AO DOMICÍLIO
Morada: {moradaEntrega}
Transferência: {estadoTransferencia}

CLIENTE
Nome:      {nomeCompleto}
Email:     {email}
Telefone:  {telefoneCliente}
NIF:       {nif}

O QUE LEVA
{linhasLoja}

{total}`,
  },
  "lembrete-loja": {
    assunto: "⏰ Pedido {referencia} (entrega) ainda sem resposta - expira {expiraCurta}",
    corpo: `PEDIDO {referencia} - ENTREGA AO DOMICÍLIO, AINDA POR CONFIRMAR
Entrou: {criado}
Expira: {expira} (hora de Lisboa)

Ninguém respondeu ainda a este pedido. Se continuar sem resposta até à hora acima, expira, e o cliente é avisado de que a loja não respondeu a tempo.

Entrega pretendida: {levantamento}
Morada: {moradaEntrega}
Cliente: {nomeCompleto} · {telefoneCliente}

O QUE LEVA
{linhasLembrete}

Responde-se no painel, em “Por confirmar”, com a taxa de entrega.`,
  },
} satisfies Record<Extract<ModeloEntrega, `${string}-loja`>, TextoModelo>;

export const TEXTOS_ENTREGA = {
  pt: {
    ...LOJA,
    "criado-por-confirmar-cliente": {
      assunto: "O seu pedido {referencia} está em análise 🎂",
      corpo: `{saudacao}

Recebemos a sua encomenda!

A nossa equipa irá analisar o seu pedido. Receberá um email com uma proposta, habitualmente no prazo de 24 horas, com a taxa de entrega e o total a pagar.

ENTREGA AO DOMICÍLIO
{levantamento}
Morada: {moradaEntrega}
A data e a hora são as que pediu: confirmamo-las na proposta.

PRODUTOS ENCOMENDADOS
{linhas}

{total}
Taxa de entrega: Indicada na proposta
Pagamento: Depois de aceite a proposta, o pagamento é efetuado por transferência bancária. Receberá os dados por email.{blocoIndicativo}

Importante: A sua encomenda aguarda confirmação da nossa equipa.

{rodapePendente}`,
    },
    // O T05 da Andreia.
    "resposta-cliente": {
      assunto: "Temos uma proposta para o seu pedido {referencia} 🎂",
      corpo: `{saudacao}

Já temos uma resposta para o seu pedido! Consulte abaixo os detalhes da nossa proposta e confirme se pretende avançar com a encomenda.

RESUMO DO PEDIDO
{linhas}

{total}

OBSERVAÇÕES DA LOJA
{observacoesLoja}

ENTREGA AO DOMICÍLIO
{levantamento}
Morada: {moradaEntrega}

Pagamento: Após a aceitação da proposta, receberá os dados necessários para efetuar o pagamento por transferência bancária.{blocoIndicativo}

Consultar e aceitar proposta:
{linkAceitar}

Importante: Para avançarmos com a sua encomenda, é necessário aceitar a proposta apresentada. A encomenda ficará confirmada após a receção do pagamento.

Caso prefira não avançar com a encomenda, poderá recusar a proposta sem qualquer custo.

{rodapePendente}`,
    },
    // O T07 da Andreia. ⚠️ O único email com o IBAN; a página do orçamento nunca o mostra.
    "aceite-cliente": {
      assunto: "O seu pedido {referencia} aguarda pagamento 🎂",
      corpo: `{saudacao}

Agradecemos a sua confirmação! Para finalizarmos a sua encomenda, basta efetuar o pagamento por transferência bancária.

ENTREGA AO DOMICÍLIO
{levantamento}
Morada: {moradaEntrega}

PRODUTOS ENCOMENDADOS
{linhas}

{total}{blocoIndicativo}

OBSERVAÇÕES DA LOJA
{observacoesLoja}

DADOS PARA PAGAMENTO
Beneficiário: {beneficiario}
IBAN: {iban}
Montante: {montanteEntrega}
Referência da transferência: {referencia}
Prazo de pagamento: {prazoTransferencia}

Importante: A sua encomenda ficará confirmada após a receção do pagamento. Caso o pagamento não seja recebido dentro do prazo indicado, a encomenda poderá ser cancelada.

Receberá um email assim que o pagamento for confirmado.

{rodapePendente}`,
    },
    "alterado-cliente": {
      assunto: "O seu pedido {referencia} foi atualizado 🎂",
      corpo: `{saudacao}

Atualizámos a sua encomenda.

O QUE MUDOU
{alteracoes}

ENTREGA AO DOMICÍLIO
{levantamento}
Morada: {moradaEntrega}

PRODUTOS ENCOMENDADOS
{linhas}

{total}

Se houver uma diferença a acertar, contacte a nossa equipa.

{rodapeEntrega}`,
    },
    "reagendado-cliente": {
      assunto: "O seu pedido {referencia} tem uma nova data de entrega 🎂",
      corpo: `{saudacao}

Conforme combinado, atualizámos a data de entrega da sua encomenda.

ENTREGA INICIALMENTE PREVISTA
{anterior}

NOVA ENTREGA
{levantamento}
Morada: {moradaEntrega}

As restantes informações da sua encomenda mantêm-se inalteradas.

{rodapeEntrega}`,
    },
    /* Só com a transferência já recebida (`textoDaEntrega`): sem ela, o texto geral — «não será
       necessário efetuar qualquer pagamento» — é verdade. Não se promete a devolução toda: com
       menos de 24 horas a casa decide caso a caso (`pedidos.md` › Em aberto, n.º 3). */
    "cancelado-cliente": {
      assunto: "O seu pedido {referencia} foi cancelado",
      corpo: `{saudacao}

Conforme solicitado, a sua encomenda foi cancelada.

Como já recebemos a sua transferência bancária, a nossa equipa vai entrar em contacto consigo para tratar da devolução.

Referência da encomenda: {referencia}

Esperamos voltar a recebê-lo em breve!
{nomeRemetente}`,
      corpoGerente: `{saudacao}

Lamentamos informar que, excecionalmente, não nos será possível preparar a sua encomenda, pelo que tivemos de proceder ao seu cancelamento.

Como já recebemos a sua transferência bancária, a nossa equipa vai entrar em contacto consigo para tratar da devolução do valor transferido.

Pedimos desculpa pelo inconveniente e agradecemos a sua compreensão.

Referência da encomenda: {referencia}

Esperamos poder recebê-lo numa próxima oportunidade.
{nomeRemetente}`,
    },
  },
  en: {
    ...LOJA,
    "criado-por-confirmar-cliente": {
      assunto: "Your order {referencia} is being reviewed 🎂",
      corpo: `{saudacao}

We have received your order!

Our team will review your request. You will receive an email with a quote, usually within 24 hours, including the delivery fee and the total to pay.

HOME DELIVERY
{levantamento}
Address: {moradaEntrega}
This is the date and time you asked for: we will confirm them in the quote.

PRODUCTS ORDERED
{linhas}

{total}
Delivery fee: Shown in the quote
Payment: Once you accept the quote, payment is made by bank transfer. We will email you the details.{blocoIndicativo}

Important: Your order is awaiting confirmation from our team.

{rodapePendente}`,
    },
    "resposta-cliente": {
      assunto: "We have a proposal for your order {referencia} 🎂",
      corpo: `{saudacao}

We have an answer for your order! Please see the details of our proposal below and let us know whether you would like to go ahead.

ORDER SUMMARY
{linhas}

{total}

NOTES FROM THE SHOP
{observacoesLoja}

HOME DELIVERY
{levantamento}
Address: {moradaEntrega}

Payment: Once you accept the proposal, you will receive the details to pay by bank transfer.{blocoIndicativo}

View and accept the proposal:
{linkAceitar}

Important: To go ahead with your order, you need to accept this proposal. Your order will be confirmed once payment is received.

If you would rather not go ahead, you can decline the proposal at no cost.

{rodapePendente}`,
    },
    "aceite-cliente": {
      assunto: "Your order {referencia} is awaiting payment 🎂",
      corpo: `{saudacao}

Thank you for confirming! To complete your order, please pay by bank transfer.

HOME DELIVERY
{levantamento}
Address: {moradaEntrega}

PRODUCTS ORDERED
{linhas}

{total}{blocoIndicativo}

NOTES FROM THE SHOP
{observacoesLoja}

PAYMENT DETAILS
Beneficiary: {beneficiario}
IBAN: {iban}
Amount: {montanteEntrega}
Transfer reference: {referencia}
Payment deadline: {prazoTransferencia}

Important: Your order will be confirmed once payment is received. If payment is not received by the deadline, the order may be cancelled.

We will email you as soon as the payment is confirmed.

{rodapePendente}`,
    },
    "alterado-cliente": {
      assunto: "Your order {referencia} has been updated 🎂",
      corpo: `{saudacao}

We have updated your order.

WHAT CHANGED
{alteracoes}

HOME DELIVERY
{levantamento}
Address: {moradaEntrega}

PRODUCTS ORDERED
{linhas}

{total}

If there is a balance to settle, please contact our team.

{rodapeEntrega}`,
    },
    "reagendado-cliente": {
      assunto: "Your order {referencia} has a new delivery date 🎂",
      corpo: `{saudacao}

As agreed, we have updated the delivery date of your order.

ORIGINAL DELIVERY
{anterior}

NEW DELIVERY
{levantamento}
Address: {moradaEntrega}

All other details of your order remain unchanged.

{rodapeEntrega}`,
    },
    "cancelado-cliente": {
      assunto: "Your order {referencia} has been cancelled",
      corpo: `{saudacao}

As requested, your order has been cancelled.

As we have already received your bank transfer, our team will contact you to arrange the refund.

Order reference: {referencia}

We hope to see you again soon!
{nomeRemetente}`,
      corpoGerente: `{saudacao}

We are sorry to let you know that, exceptionally, we are unable to prepare your order, so we have had to cancel it.

As we have already received your bank transfer, our team will contact you to arrange the refund of the amount transferred.

We apologise for the inconvenience and thank you for your understanding.

Order reference: {referencia}

We hope to welcome you on another occasion.
{nomeRemetente}`,
    },
  },
} satisfies Record<"pt" | "en", Record<ModeloEntrega, TextoModelo>>;

/**
 * Os modelos que só existem numa entrega: o texto geral (`textos.ts`) já é o de entrega, e a
 * guarda de `modelos.ts` deixa-os passar.
 */
export const SO_DE_ENTREGA: readonly ModeloEmail[] = ["transferencia-recebida-cliente", "cancelado-sem-pagamento-cliente"];

/**
 * O texto de entrega de um modelo, ou `null` para usar o geral. O cancelamento só muda com a
 * transferência recebida: antes dela, o geral («nada a pagar») é verdade numa entrega também.
 */
export function textoDaEntrega(
  modelo: ModeloEmail,
  lingua: "pt" | "en",
  entrega: NonNullable<DadosEmailPedido["entrega"]>,
): TextoModelo | null {
  if (!Object.hasOwn(TEXTOS_ENTREGA[lingua], modelo)) return null;
  if (modelo === "cancelado-cliente" && !entrega.transferenciaRecebida) return null;
  return TEXTOS_ENTREGA[lingua][modelo as ModeloEntrega];
}
