import { describe, expect, it } from "vitest";
import { kgDeUnidades, pesoDaUnidade, pesoEmTexto, quantidadeComVezes, quantidadeDaLinha, totalAoPesoCent } from "./ao-peso";
import { normalizarCesto, quantidadeEmTexto, totalDaLinha } from "./cesto";
import { talaoDoPedido } from "./talao";
import { pedidoDeExemplo } from "./talao-exemplo";

/* Pedido da Andreia (03/12): os clientes pedem unidades de produtos que se pagam ao kg. */
describe("encomendar à unidade o que se paga ao kg", () => {
  it("só ao kg, e só com peso", () => {
    expect(pesoDaUnidade({ unidade: "kg", pesoUnidadeG: 25 })).toBe(25);
    expect(pesoDaUnidade({ unidade: "kg", pesoUnidadeG: null })).toBeNull();
    expect(pesoDaUnidade({ unidade: "kg" })).toBeNull();
    expect(pesoDaUnidade({ unidade: "un", pesoUnidadeG: 25 })).toBeNull();
  });

  it("as contas em gramas inteiras, e um só arredondamento", () => {
    expect(kgDeUnidades(10, 25)).toBe(0.25);
    expect(kgDeUnidades(7, 33)).toBe(0.231);
    /* 10 × 25 g a 17 €/kg = 4,25 €; 7 × 33 g a 17 €/kg = 3,927 € → 3,93 €. */
    expect(totalAoPesoCent(1700, 10, 25)).toBe(425);
    expect(totalAoPesoCent(1700, 7, 33)).toBe(393);
  });

  it("o cesto faz a mesma conta que o servidor", () => {
    expect(totalDaLinha(1700, 10, 25)).toBe(425);
    expect(totalDaLinha(1700, 1.5)).toBe(2550);
    expect(totalDaLinha(1700, 1.5, null)).toBe(2550);
  });

  it("escreve-se em unidades, com o peso aproximado", () => {
    expect(pesoEmTexto(0.25)).toBe("250 g");
    expect(pesoEmTexto(1.5)).toBe("1,5 kg");
    expect(quantidadeEmTexto({ quantidade: 10, unidade: "kg", pesoUnidadeG: 25 }, "pt")).toBe("10 un. (≈ 250 g)");
    expect(quantidadeEmTexto({ quantidade: 10, unidade: "kg", pesoUnidadeG: 25 }, "en")).toBe("10 pcs (≈ 250 g)");
    expect(quantidadeEmTexto({ quantidade: 1.5, unidade: "kg" }, "pt")).toBe("1,5 kg");
    expect(quantidadeDaLinha({ unidade: "kg", quantidade: 0.25, unidades: 10 })).toBe("10 un. (≈ 250 g)");
    expect(quantidadeDaLinha({ unidade: "kg", quantidade: 1.5 })).toBe("1,5 kg");
    expect(quantidadeComVezes({ unidade: "un", quantidade: 12 })).toBe("12 ×");
    expect(quantidadeComVezes({ unidade: "kg", quantidade: 0.25, unidades: 10 })).toBe("10 un. (≈ 250 g) ×");
  });

  it("o peso sobrevive no cesto guardado, e só ao kg", () => {
    const item = { id: "ementa:mini", produtoId: "mini", varianteId: "unica", nome: "Mini", unidade: "kg", quantidade: 10, minimo: 10, passo: 5, precoCent: 1700 };
    expect(normalizarCesto([{ ...item, pesoUnidadeG: 25 }])[0].pesoUnidadeG).toBe(25);
    expect(normalizarCesto([{ ...item, unidade: "un", pesoUnidadeG: 25 }])[0].pesoUnidadeG).toBeUndefined();
    expect(normalizarCesto([{ ...item, pesoUnidadeG: "25" }])[0].pesoUnidadeG).toBeUndefined();
  });

  it("o talão diz as unidades à cozinha, e manda pesar", () => {
    const agora = new Date("2026-10-08T09:00:00Z");
    const pedido = pedidoDeExemplo(agora, "hoje");
    const comUnidades = {
      ...pedido,
      linhas: pedido.linhas.map((l) => (l.unidade === "kg" ? { ...l, quantidade: 0.25, unidades: 10, totalCent: 425 } : l)),
    };
    const textos = talaoDoPedido(comUnidades, { agora, fundo: "bloco" }).map((l) => l.texto.trim());
    expect(textos.some((t) => t.startsWith("10 un. (≈ 250 g) Bolo vegan"))).toBe(true);
    expect(textos).toContain("VENDA AO KG - PESAR E COBRAR PELO PESO REAL");
  });
});
