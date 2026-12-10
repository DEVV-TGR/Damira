import { describe, expect, it } from "vitest";
import { PERGUNTAS_FREQUENTES, dadosEstruturadosDasPerguntas, pedacosDaResposta } from "./perguntas-frequentes";

describe("perguntas frequentes", () => {
  it("não repete âncoras entre temas e perguntas", () => {
    /* Temas e perguntas vivem no mesmo documento: um `id` repetido deixa uma
       das âncoras a apontar para o sítio errado. Já aconteceu com «revenda». */
    const ids = PERGUNTAS_FREQUENTES.flatMap((g) => [g.id, ...g.perguntas.map((p) => p.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("põe todas as perguntas no FAQPage", () => {
    const total = PERGUNTAS_FREQUENTES.reduce((n, g) => n + g.perguntas.length, 0);
    expect(dadosEstruturadosDasPerguntas("https://exemplo.pt").mainEntity).toHaveLength(total);
  });

  it("liga o email sem o ponto final da frase, e o telefone", () => {
    expect(pedacosDaResposta("Escreva para encomendas@damira.pt. Ou ligue +351 229 730 939.")).toEqual([
      { tipo: "texto", texto: "Escreva para " },
      { tipo: "email", texto: "encomendas@damira.pt", href: "mailto:encomendas@damira.pt" },
      { tipo: "texto", texto: ". Ou ligue " },
      { tipo: "telefone", texto: "+351 229 730 939", href: "tel:+351229730939" },
      { tipo: "texto", texto: "." },
    ]);
  });
});
