import { describe, expect, it } from "vitest";
import type { Pedido } from "@/lib/dados/tipos";
import { emCurso, estadoDoCliente } from "./estado";

type Base = Pick<Pedido, "estado" | "entrega" | "canceladoPor" | "modoPagamento" | "confirmadoEm" | "linhas">;
type Linha = Pedido["linhas"][number];

const LINHA: Linha = {
  produtoId: "festa-premium",
  varianteId: "festa-premium",
  nome: "Kit festa premium",
  variante: null,
  escolhas: [],
  personalizacao: null,
  unidade: "un",
  quantidade: 1,
  precoUnitarioCent: 4500,
  totalCent: 4500,
  notas: null,
  precoDaProposta: false,
};
const NA_LOJA: Base = {
  estado: "confirmado",
  entrega: null,
  canceladoPor: null,
  modoPagamento: "na-loja",
  confirmadoEm: new Date(),
  linhas: [LINHA],
};
const ENTREGA = {
  rua: "Rua de Exemplo",
  porta: null,
  codigoPostal: "4445-000",
  localidade: "Ermesinde",
  distanciaM: 1850,
  custoCent: 350,
  ate: null,
  transferenciaPrazo: new Date(),
  transferenciaRecebidaEm: null,
  transferenciaRecebidaPor: null,
} satisfies Pedido["entrega"];

describe("o estado como o cliente o lê", () => {
  it.each([
    ["à espera da casa, com tudo com preço", { estado: "por-confirmar", confirmadoEm: null }, "a-espera-de-confirmacao"],
    ["com uma proposta por aceitar", { estado: "a-aguardar-aceite", confirmadoEm: null }, "proposta"],
    ["confirmado, a levantar na loja", {}, "confirmado"],
    ["levantado", { estado: "entregue" }, "entregue"],
    ["expirado", { estado: "expirado", confirmadoEm: null }, "expirado"],
    ["cancelado depois de confirmado", { estado: "cancelado", canceladoPor: "cliente" }, "cancelado"],
    ["recusado pela casa antes de confirmar", { estado: "cancelado", canceladoPor: "gerente", confirmadoEm: null }, "recusado"],
    ["pendente do pagamento online, que dorme", { estado: "pendente" }, "por-pagar"],
  ] as const)("%s", (_, mudanca, esperado) => {
    expect(estadoDoCliente({ ...NA_LOJA, ...mudanca })).toBe(esperado);
  });

  it("uma entrega confirmada espera pela transferência até a casa a marcar recebida", () => {
    const entrega = { ...NA_LOJA, modoPagamento: "transferencia" as const, entrega: ENTREGA };
    expect(estadoDoCliente(entrega)).toBe("aguarda-transferencia");
    expect(estadoDoCliente({ ...entrega, entrega: { ...ENTREGA, transferenciaRecebidaEm: new Date() } })).toBe("confirmado");
  });

  it("à espera da casa, espera um orçamento se há uma linha sem preço ou uma entrega", () => {
    const porConfirmar = { ...NA_LOJA, estado: "por-confirmar" as const, confirmadoEm: null };
    const semPreco = { ...LINHA, produtoId: "bolo-por-medida", precoUnitarioCent: null, totalCent: null };
    expect(estadoDoCliente({ ...porConfirmar, linhas: [LINHA, semPreco] })).toBe("a-espera-de-orcamento");
    expect(estadoDoCliente({ ...porConfirmar, modoPagamento: "transferencia", entrega: ENTREGA })).toBe("a-espera-de-orcamento");
  });

  it("uma linha à unidade pesa-se na loja: tem o preço do kg e não pede orçamento", () => {
    const aUnidade = { ...LINHA, unidade: "kg" as const, quantidade: 0.25, unidades: 10, precoUnitarioCent: 1700, totalCent: null };
    expect(estadoDoCliente({ ...NA_LOJA, estado: "por-confirmar", confirmadoEm: null, linhas: [aUnidade] })).toBe(
      "a-espera-de-confirmacao",
    );
  });

  it("em curso só o que ainda anda", () => {
    expect(["a-espera-de-orcamento", "a-espera-de-confirmacao", "proposta", "aguarda-transferencia", "confirmado"].every((e) => emCurso(e as never))).toBe(true);
    expect(["entregue", "expirado", "recusado", "cancelado"].some((e) => emCurso(e as never))).toBe(false);
  });
});
