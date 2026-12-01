import { describe, expect, it } from "vitest";
import { faltaParaEntregarCent, MINIMO_ENTREGA_CENT, totalAPagarCent } from "./entregas";

describe("totalAPagarCent", () => {
  it("num levantamento é o total dos produtos", () => {
    expect(totalAPagarCent({ totalCent: 4_500, entrega: null })).toBe(4_500);
  });

  it("numa entrega soma a taxa ao total, que já vem com o desconto", () => {
    expect(totalAPagarCent({ totalCent: 4_050, entrega: { custoCent: 500 } })).toBe(4_550);
  });

  it("uma entrega grátis é zero de taxa, não «não se sabe»", () => {
    expect(totalAPagarCent({ totalCent: 4_050, entrega: { custoCent: 0 } })).toBe(4_050);
  });

  it("sem taxa fixada não há total: nunca a lê como zero", () => {
    expect(totalAPagarCent({ totalCent: 4_050, entrega: { custoCent: null } })).toBeNull();
  });
});

describe("faltaParaEntregarCent (o mínimo de 20 € para entregar, 01/12)", () => {
  it("o mínimo são 20 €", () => {
    expect(MINIMO_ENTREGA_CENT).toBe(2_000);
  });

  it("a 19,99 € falta um cêntimo; a 20,00 € já não falta nada", () => {
    expect(faltaParaEntregarCent({ subtotalCent: 1_999, semPreco: 0 })).toBe(1);
    expect(faltaParaEntregarCent({ subtotalCent: 2_000, semPreco: 0 })).toBe(0);
    expect(faltaParaEntregarCent({ subtotalCent: 5_000, semPreco: 0 })).toBe(0);
  });

  it("diz quanto falta, para o checkout o escrever", () => {
    expect(faltaParaEntregarCent({ subtotalCent: 1_440, semPreco: 0 })).toBe(560);
  });

  it("com uma linha por orçar não falta nada: o bolo personalizado passa dos 20 €", () => {
    expect(faltaParaEntregarCent({ subtotalCent: 0, semPreco: 1 })).toBe(0);
    expect(faltaParaEntregarCent({ subtotalCent: 300, semPreco: 1 })).toBe(0);
  });
});
