import { describe, expect, it } from "vitest";
import { comecaPelaProcura, correspondeAProcura } from "./vista";

const CATALOGO = ["Croissant simples", "Tronco de Natal", "Pastel de nata", "Tarte de maçã", "Pão de água", "Bolo-rei", "Bolo de chocolate"];
const procurar = (procura: string) => CATALOGO.filter((nome) => correspondeAProcura(nome, procura));

describe("a pesquisa procura o início das palavras", () => {
  it("uma letra não traz os nomes que só a têm no meio", () => {
    expect(procurar("t")).toEqual(["Tronco de Natal", "Tarte de maçã"]);
  });

  it("encontra o início de qualquer palavra do nome, não só da primeira", () => {
    expect(procurar("na")).toEqual(["Tronco de Natal", "Pastel de nata"]);
  });

  it("várias palavras, por qualquer ordem, têm de corresponder todas", () => {
    expect(procurar("choc bolo")).toEqual(["Bolo de chocolate"]);
    expect(procurar("bolo natal")).toEqual([]);
  });

  it("sem acentos nem maiúsculas, e o hífen separa palavras", () => {
    expect(procurar("PAO")).toEqual(["Pão de água"]);
    expect(procurar("maca")).toEqual(["Tarte de maçã"]);
    expect(procurar("rei")).toEqual(["Bolo-rei"]);
  });

  it("sem nada escrito, tudo corresponde", () => {
    expect(procurar("  ")).toEqual(CATALOGO);
  });
});

describe("primeiro os que começam pelo que se escreveu", () => {
  it("o nome começa pela procura", () => {
    expect(comecaPelaProcura("Tronco de Natal", "tr")).toBe(true);
    expect(comecaPelaProcura("Pastel de nata", "na")).toBe(false);
    expect(comecaPelaProcura("Pastel de nata", "")).toBe(false);
  });
});
