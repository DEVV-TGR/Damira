import { describe, expect, it } from "vitest";
import { CATALOGO_JSON } from "@/lib/dados/json";
import type { Familia, Produto } from "@/lib/dados/tipos";
import { categoriaDaAncoraVegan, familiasComProdutos } from "./vista";

/*
 * O que a `/encomendas` e o menu do cabeçalho desenham (26/11): as famílias e
 * as categorias da gerente, pela ordem dela, só com o que tem produtos.
 */

const produto = (id: string, categoriaId: string): Produto => ({
  ...CATALOGO_JSON.find((p) => p.origem === "encomendas")!,
  id,
  categoriaId,
});

const texto = (pt: string) => ({ pt, en: null });

const ARVORE: Familia[] = [
  { id: "natal", nome: texto("Natal"), categorias: [{ id: "bolos-de-natal", nome: texto("Bolos de Natal"), familiaId: "natal", seccoes: [] }] },
  { id: "vazia", nome: texto("Vazia"), categorias: [{ id: "sem-nada", nome: texto("Sem nada"), familiaId: "vazia", seccoes: [] }] },
  {
    id: "festas",
    nome: texto("Kit Festas"),
    categorias: [
      { id: "festas", nome: texto("Kit Festas"), familiaId: "festas", seccoes: [] },
      { id: "festas-vazia", nome: texto("Vazia"), familiaId: "festas", seccoes: [] },
    ],
  },
];

describe("familiasComProdutos", () => {
  it("segue a ordem da gerente e deixa de fora o que está vazio", () => {
    const seccoes = familiasComProdutos(ARVORE, [produto("kit-a", "festas"), produto("bolo-rei", "bolos-de-natal")]);
    expect(seccoes.map((s) => s.familia.id)).toEqual(["natal", "festas"]);
    expect(seccoes[1].categorias.map((c) => c.categoria.id)).toEqual(["festas"]);
    expect(seccoes[0].categorias[0].produtos.map((p) => p.id)).toEqual(["bolo-rei"]);
  });

  it("um produto numa categoria que não está na árvore não aparece", () => {
    expect(familiasComProdutos(ARVORE, [produto("perdido", "arquivada")])).toEqual([]);
  });
});

describe("categoriaDaAncoraVegan", () => {
  const vegan = (id: string, categoriaId: string, eVegan = true): Produto => ({ ...produto(id, categoriaId), vegan: eVegan });
  const arvore: Familia[] = [
    {
      id: "da-ementa",
      nome: texto("Da carta"),
      categorias: [
        { id: "casa-doces", nome: texto("Doces"), familiaId: "da-ementa", seccoes: [] },
        { id: "vegan-doces", nome: texto("Doces vegan"), familiaId: "da-ementa", seccoes: [] },
      ],
    },
  ];

  it("fica na primeira categoria toda vegan, mesmo com uma mista antes", () => {
    const seccoes = familiasComProdutos(arvore, [
      vegan("pastel", "casa-doces", false),
      vegan("bolo-vegan", "casa-doces"),
      vegan("brownie", "vegan-doces"),
    ]);
    expect(categoriaDaAncoraVegan(seccoes)).toBe("vegan-doces");
  });

  it("sem nenhuma toda vegan, a primeira que tenha algum; sem nenhum, nada", () => {
    const mista = familiasComProdutos(arvore, [vegan("pastel", "casa-doces", false), vegan("bolo-vegan", "casa-doces")]);
    expect(categoriaDaAncoraVegan(mista)).toBe("casa-doces");
    expect(categoriaDaAncoraVegan(familiasComProdutos(arvore, [vegan("pastel", "casa-doces", false)]))).toBeNull();
  });

  it("com uma família `vegan` (a do ar), é ela a âncora e nenhuma categoria a repete", () => {
    const comFamilia: Familia[] = [
      { id: "vegan", nome: texto("Vegan"), categorias: [{ id: "doces", nome: texto("Doces"), familiaId: "vegan", seccoes: [] }] },
    ];
    expect(categoriaDaAncoraVegan(familiasComProdutos(comFamilia, [vegan("croissant", "doces")]))).toBeNull();
  });
});
