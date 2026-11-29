import { describe, expect, it } from "vitest";
import { totalAPagarCent } from "./entregas";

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
