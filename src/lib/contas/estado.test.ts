import { describe, expect, it } from "vitest";
import type { Pedido } from "@/lib/dados/tipos";
import { emCurso, estadoDoCliente } from "./estado";

type Base = Pick<Pedido, "estado" | "entrega" | "canceladoPor" | "modoPagamento" | "confirmadoEm">;

const NA_LOJA: Base = { estado: "confirmado", entrega: null, canceladoPor: null, modoPagamento: "na-loja", confirmadoEm: new Date() };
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
    ["à espera da casa", { estado: "por-confirmar", confirmadoEm: null }, "em-analise"],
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

  it("em curso só o que ainda anda", () => {
    expect(["em-analise", "proposta", "aguarda-transferencia", "confirmado"].every((e) => emCurso(e as never))).toBe(true);
    expect(["entregue", "expirado", "recusado", "cancelado"].some((e) => emCurso(e as never))).toBe(false);
  });
});
