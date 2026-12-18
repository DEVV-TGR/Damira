import { describe, expect, it } from "vitest";
import { DIAS_SEM_ENTREGA, diaComEntregas, diasEmTexto, ENTREGA_GRATIS_CENT, entregaGratis, faltaParaEntregarCent, MINIMO_ENTREGA_CENT, totalAPagarCent } from "./entregas";

describe("totalAPagarCent", () => {
  it("num levantamento é o total dos produtos", () => {
    expect(totalAPagarCent({ totalCent: 4_500, entrega: null })).toBe(4_500);
  });

  it("numa entrega soma a taxa ao total, que já vem com o desconto", () => {
    expect(totalAPagarCent({ totalCent: 4_050, entrega: { custoCent: 500 } })).toBe(4_550);
  });

  it("uma entrega grátis é zero de taxa, não “não se sabe”", () => {
    expect(totalAPagarCent({ totalCent: 4_050, entrega: { custoCent: 0 } })).toBe(4_050);
  });

  it("sem taxa fixada não há total: nunca a lê como zero", () => {
    expect(totalAPagarCent({ totalCent: 4_050, entrega: { custoCent: null } })).toBeNull();
  });
});

describe("entregaGratis (a partir de 200 € em produtos, 18/12)", () => {
  it("a 199,99 € paga-se a entrega; a 200,00 € já é grátis", () => {
    expect(ENTREGA_GRATIS_CENT).toBe(20_000);
    expect(entregaGratis(10_000)).toBe(false);
    expect(entregaGratis(19_999)).toBe(false);
    expect(entregaGratis(20_000)).toBe(true);
    expect(entregaGratis(25_000)).toBe(true);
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

  it("conta os cêntimos que faltam", () => {
    expect(faltaParaEntregarCent({ subtotalCent: 1_440, semPreco: 0 })).toBe(560);
  });

  it("com uma linha por orçar não falta nada: o bolo personalizado passa dos 20 €", () => {
    expect(faltaParaEntregarCent({ subtotalCent: 0, semPreco: 1 })).toBe(0);
    expect(faltaParaEntregarCent({ subtotalCent: 300, semPreco: 1 })).toBe(0);
  });
});

describe("os dias sem entregas (18/12)", () => {
  it("nem a 23 nem a 24 de dezembro; a 22 e a 26 entrega-se", () => {
    expect(DIAS_SEM_ENTREGA).toEqual(["2026-12-23", "2026-12-24"]);
    expect(diaComEntregas("2026-12-23")).toBe(false);
    expect(diaComEntregas("2026-12-24")).toBe(false);
    expect(diaComEntregas("2026-12-22")).toBe(true);
    expect(diaComEntregas("2026-12-26")).toBe(true);
  });

  it("escreve os dias agrupados por mês, nas duas línguas", () => {
    expect(diasEmTexto(DIAS_SEM_ENTREGA, "pt")).toBe("23 e 24 de dezembro");
    expect(diasEmTexto(DIAS_SEM_ENTREGA, "en")).toBe("23 and 24 December");
    expect(diasEmTexto(["2027-01-01", "2026-12-31", "2026-12-24"], "pt")).toBe("24 e 31 de dezembro e 1 de janeiro");
    expect(diasEmTexto(["2026-12-24"], "pt")).toBe("24 de dezembro");
  });
});
