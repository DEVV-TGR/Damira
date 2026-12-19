import type { LinhaEmail, Pedido } from "@/lib/dados/tipos";
export const agora = new Date("2026-10-24T09:00:00Z");
export function pedidoDeEmail(): Pedido {
  return {
    id: "00000000-0000-4000-8000-000000000001", referencia: "DAM-2410-AAAA",
    estado: "por-confirmar", criadoEm: agora, levantamentoEm: new Date("2026-10-27T10:00:00Z"),
    cliente: { nome: "Pessoa Exemplo", email: "pessoa@example.com", telefone: "+351912000000", nif: null, contaId: null },
    linhas: [{ produtoId: "festa-premium", varianteId: "unica", nome: "Nome guardado", variante: "Grande",
      escolhas: ["Baunilha"], personalizacao: null, unidade: "kg", quantidade: 2, precoUnitarioCent: 1700,
      totalCent: 3400, notas: "Nota guardada", precoDaProposta: false }],
    totalCent: 3400, observacoes: null, modoPagamento: "na-loja", entrega: null, pagoOnlineCent: 0,
    descontoPercentagem: 0, descontoCent: 0,
    reembolsadoCent: 0, reembolsos: [], avisosTratados: [], chegouTarde: false,
    pagoEm: null, confirmadoEm: null, expiraEm: new Date("2026-10-26T09:00:00Z"), aceiteEm: null, causaExpiracao: null,
    registo: [], versao: 1, alteradoEm: null, talaoAlteracaoEm: null,
    impressoEm: null, talaoCancelamentoEm: null, entregueEm: null, canceladoEm: null, canceladoPor: null, reagendadoEm: null, reagendadoDe: null,
    propostaVersao: 0, propostaEm: null, levantamentoAnteriorEm: null,
  };
}
export const linhaDeEmail = (): LinhaEmail => ({
  id: "00000000-0000-4000-8000-000000000002", pedidoId: pedidoDeEmail().id,
  modelo: "criado-por-confirmar-cliente", destinatario: "pessoa@example.com", criadoEm: agora,
  tentativas: 0, ultimaTentativaEm: null, ultimoErro: null, enviadoEm: null,
});

