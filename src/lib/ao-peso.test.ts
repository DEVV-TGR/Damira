import { describe, expect, it } from "vitest";
import { encomendaAUnidade, quantidadeComVezes, quantidadeDaLinha } from "./ao-peso";
import { juntarAoCesto, estimativa, normalizarCesto, quantidadeEmTexto, totalDaLinha } from "./cesto";
import { talaoDoPedido } from "./talao";
import { pedidoDeExemplo } from "./talao-exemplo";

const item = { id: "ementa:mini", produtoId: "mini", varianteId: "unica", nome: "Mini", unidade: "kg" as const, encomendaEm: "un" as const, quantidade: 10, minimo: 1, passo: 1, precoCent: 1700 };

describe("ao kg, encomendado à unidade sem peso", () => {
  it("a escolha é da gerente e por defeito continua ao kg", () => {
    expect(encomendaAUnidade(item)).toBe(true);
    expect(encomendaAUnidade({ unidade: "kg" })).toBe(false);
    expect(encomendaAUnidade({ unidade: "un", encomendaEm: "un" })).toBe(false);
  });
  it("não calcula peso nem soma o valor destas linhas", () => {
    const cesto = normalizarCesto([item, { ...item, id: "pao", unidade: "un", precoCent: 200, quantidade: 2 }]);
    expect(estimativa(cesto)).toEqual({ somaCent: 400, semPreco: 0 });
    expect(quantidadeEmTexto(cesto[0], "pt")).toBe("10 un.");
    expect(quantidadeEmTexto(cesto[0], "en")).toBe("10 pcs");
    expect(totalDaLinha(1700, 1.5)).toBe(2550);
    expect(quantidadeEmTexto({ quantidade: 1.5, unidade: "kg" }, "pt")).toBe("1,5 kg");
  });
  it("o mais do cartão e a página somam peças inteiras na mesma configuração", () => {
    const paraJuntar = normalizarCesto([item])[0];
    const primeiro = juntarAoCesto([], paraJuntar);
    expect(primeiro[0].quantidade).toBe(1);
    const doCartao = juntarAoCesto(primeiro, paraJuntar);
    expect(doCartao[0].quantidade).toBe(2);
    const daPagina = juntarAoCesto(doCartao, paraJuntar, 10);
    expect(daPagina).toHaveLength(1);
    expect(daPagina[0].quantidade).toBe(12);
    expect(estimativa(daPagina).somaCent).toBe(0);
  });
  it("conserva os pedidos antigos com peso estimado, e distingue os novos", () => {
    expect(quantidadeDaLinha({ unidade: "kg", quantidade: 0.25, unidades: 10, totalCent: 425 })).toBe("10 un. (≈ 250 g)");
    expect(quantidadeDaLinha({ unidade: "kg", quantidade: 0.25, unidades: 10, totalCent: null })).toBe("10 un. (≈ 250 g)");
    expect(quantidadeComVezes({ unidade: "kg", quantidade: 10, unidades: 10, totalCent: null })).toBe("10 un. ×");
    expect(normalizarCesto([{ ...item, encomendaEm: undefined, pesoUnidadeG: 25 }])[0].encomendaEm).toBe("un");
  });
  it("o talão dá as unidades à cozinha e manda pesar e cobrar", () => {
    const agora = new Date("2026-10-08T09:00:00Z");
    const pedido = pedidoDeExemplo(agora, "hoje");
    pedido.linhas = pedido.linhas.map(l => l.unidade === "kg" ? { ...l, quantidade: 10, unidades: 10, totalCent: null } : l);
    const textos = talaoDoPedido(pedido, { agora, fundo: "bloco" }).map(l => l.texto.trim());
    expect(textos.some(t => t.startsWith("10 un. Bolo vegan"))).toBe(true);
    expect(textos).toContain("VENDA AO KG - PESAR E COBRAR PELO PESO REAL");
    expect(textos.join("\n")).not.toContain("≈");
  });
});
