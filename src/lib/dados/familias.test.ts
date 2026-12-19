import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { describe, expect, it } from "vitest";
import { fonteDaLoja } from "./fontes-de-teste";
import { protegerPainel } from "./papeis";
import { EsquemaProduto, type ContextoPainel, type EntradaFamilias, type Familia, type FonteDeDados } from "./tipos";

/*
 * As famílias e as categorias da gerente (pedido de 26/11). Corre nas duas
 * voltas — contra os JSON e contra a base de dados (`vitest.config.mts`) —,
 * porque a regra é a mesma e as duas fontes gravam-na cada uma à sua maneira.
 */

const AGORA = new Date("2026-11-26T18:00:00Z");
const GERENTE: ContextoPainel = { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA };
const BALCAO: ContextoPainel = { sessao: sessaoDeTeste, papel: "funcionario", agora: AGORA };

const fonte = async (): Promise<FonteDeDados> => {
  const base = await fonteDaLoja();
  return { ...base, ...protegerPainel(base) };
};

/** A árvore como o painel a manda: ids das que existem, só o nome das novas. */
const comoEntrada = (arvore: Familia[]): EntradaFamilias["familias"] =>
  arvore.map((f) => ({
    id: f.id,
    nome: f.nome.pt,
    categorias: f.categorias.map((c) => ({
      id: c.id,
      nome: c.nome.pt,
      seccoes: c.seccoes.map((x) => ({ id: x.id, nome: x.nome.pt })),
    })),
  }));

const gravar = async (f: FonteDeDados, familias: EntradaFamilias["familias"]) => {
  const resultado = await f.guardarFamilias({ familias }, GERENTE);
  if (!resultado.ok) throw new Error(`recusado: ${JSON.stringify(resultado)}`);
  return resultado.valor;
};

/* O Natal não vem de partida (27/11): cria-o a gerente, como aqui, no fim. */
const comNatal = async (f: FonteDeDados) =>
  gravar(f, [...comoEntrada(await f.familias()), { nome: "Natal", categorias: [] }]);

describe("as famílias de partida", () => {
  it("são as secções da /encomendas, com as âncoras de hoje, e sem o Natal", async () => {
    const f = await fonte();
    const arvore = await f.familias();
    expect(arvore.map((familia) => familia.id)).toEqual(["festas", "kits-bolo", "boxes", "da-ementa"]);
    /* A gerente cria-o, e fica vazio e no fim, com o id tirado do nome. */
    const comEle = await comNatal(f);
    expect(comEle.at(-1)).toMatchObject({ id: "natal", nome: { pt: "Natal", en: null }, categorias: [] });
    expect(arvore.find((familia) => familia.id === "festas")?.categorias.map((c) => c.id)).toEqual(["festas"]);
    expect(arvore.find((familia) => familia.id === "da-ementa")?.categorias.map((c) => c.id)).toContain("vegan-doces");
  });

  it("cada produto sai com a categoria onde aparece, e ela existe", async () => {
    const f = await fonte();
    const existentes = new Set((await f.familias()).flatMap((familia) => familia.categorias.map((c) => c.id)));
    const produtos = await f.listarProdutos();
    expect(produtos.length).toBeGreaterThan(0);
    for (const produto of produtos) expect(existentes).toContain(produto.categoriaId);
    expect(produtos.find((p) => p.id === "bolo-por-medida")?.categoriaId).toBe("kits-bolo");
  });
});

describe("a gerente grava a árvore", () => {
  it("reordena as famílias e as categorias dentro delas", async () => {
    const f = await fonte();
    const antes = comoEntrada(await comNatal(f));
    const carta = antes.find((familia) => familia.id === "da-ementa")!;
    const nova = [
      { ...antes.find((familia) => familia.id === "natal")! },
      { ...carta, categorias: [...carta.categorias].reverse() },
      ...antes.filter((familia) => familia.id !== "natal" && familia.id !== "da-ementa"),
    ];
    const gravada = await gravar(f, nova);
    expect(gravada.map((familia) => familia.id)).toEqual(["natal", "da-ementa", "festas", "kits-bolo", "boxes"]);
    expect(gravada[1].categorias.map((c) => c.id)).toEqual(carta.categorias.map((c) => c.id).reverse());
    /* E é o que se lê a seguir. */
    expect(await f.familias()).toEqual(gravada);
  });

  it("cria uma família e categorias novas, com um id tirado do nome", async () => {
    const f = await fonte();
    const antes = comoEntrada(await comNatal(f));
    const gravada = await gravar(f, [
      ...antes.map((familia) =>
        familia.id === "natal" ? { ...familia, categorias: [{ nome: "Bolos de Natal" }, { nome: "Doces" }] } : familia,
      ),
      { nome: "Páscoa", categorias: [] },
    ]);
    const natal = gravada.find((familia) => familia.id === "natal")!;
    expect(natal.categorias.map((c) => [c.id, c.nome.pt])).toEqual([
      ["bolos-de-natal", "Bolos de Natal"],
      /* «Doces» já existe na carta como `casa-doces`; o id novo não o pisa, e o
         nome repete-se porque é noutra família. */
      ["doces", "Doces"],
    ]);
    expect(gravada.at(-1)).toMatchObject({ id: "pascoa", nome: { pt: "Páscoa", en: null }, categorias: [] });
  });

  it("um produto vai para uma categoria do Natal, e a categoria anda com os produtos", async () => {
    const f = await fonte();
    const antes = comoEntrada(await comNatal(f));
    const gravada = await gravar(
      f,
      antes.map((familia) => (familia.id === "natal" ? { ...familia, categorias: [{ nome: "Bolos de Natal" }] } : familia)),
    );
    const idNatal = gravada.find((familia) => familia.id === "natal")!.categorias[0].id;

    const atual = (await f.produtosDoPainel(GERENTE)).find((p) => p.id === "bolo-de-cenoura")!;
    const entrada = EsquemaProduto.omit({ id: true, arquivado: true, foraDeVenda: true, esgotadoNoDia: true }).parse({
      ...atual,
      alergenios: atual.alergenios ?? [],
      categoriaId: idNatal,
    });
    const editado = await f.editarProduto("bolo-de-cenoura", entrada, GERENTE);
    expect(editado.ok && editado.valor.categoriaId).toBe(idNatal);
    expect((await f.produtoPorId("bolo-de-cenoura"))?.categoriaId).toBe(idNatal);

    /* Uma categoria que não existe recusa-se, com o campo certo. */
    expect(await f.editarProduto("bolo-de-cenoura", { ...entrada, categoriaId: "nao-existe" }, GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["categoriaId"],
    });

    /* Mover a categoria para outra família leva o produto com ela. */
    const depois = comoEntrada(await f.familias());
    const natal = depois.find((familia) => familia.id === "natal")!;
    const movida = await gravar(
      f,
      depois.map((familia) =>
        familia.id === "natal"
          ? { ...familia, categorias: [] }
          : familia.id === "boxes"
            ? { ...familia, categorias: [...familia.categorias, ...natal.categorias] }
            : familia,
      ),
    );
    expect(movida.find((familia) => familia.id === "boxes")!.categorias.map((c) => c.id)).toContain(idNatal);
    expect((await f.produtoPorId("bolo-de-cenoura"))?.categoriaId).toBe(idNatal);
  });

  it("apaga o que está vazio, e uma família com produtos só com destino para eles", async () => {
    const f = await fonte();
    const antes = comoEntrada(await comNatal(f));
    /* O Natal está vazio: sai. */
    const semNatal = await gravar(
      f,
      antes.filter((familia) => familia.id !== "natal"),
    );
    expect(semNatal.map((familia) => familia.id)).not.toContain("natal");

    /* Os kits de festa têm produtos: sem destino para eles, recusa-se. */
    const semFestas = comoEntrada(semNatal).filter((familia) => familia.id !== "festas");
    expect(await f.guardarFamilias({ familias: semFestas }, GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["destinos"],
    });
    /* Um destino que também sai, ou que não existe, também. */
    expect(
      await f.guardarFamilias({ familias: semFestas, destinos: { festas: "nao-existe" } }, GERENTE),
    ).toMatchObject({ ok: false, campos: ["destinos"] });
    expect((await f.familias()).map((familia) => familia.id)).toContain("festas");

    /* Com destino, os produtos passam para as boxes e a família sai. */
    const kits = (await f.produtosDoPainel(GERENTE)).filter((p) => p.categoriaId === "festas").map((p) => p.id);
    expect(kits.length).toBeGreaterThan(0);
    const gravada = await f.guardarFamilias({ familias: semFestas, destinos: { festas: "boxes" } }, GERENTE);
    expect(gravada.ok).toBe(true);
    expect((await f.familias()).map((familia) => familia.id)).not.toContain("festas");
    const depois = await f.produtosDoPainel(GERENTE);
    for (const id of kits) expect(depois.find((p) => p.id === id)?.categoriaId).toBe("boxes");
  });

  it("os arquivados também passam para o destino", async () => {
    const f = await fonte();
    const [primeiro] = (await f.produtosDoPainel(GERENTE)).filter((p) => p.categoriaId === "boxes");
    await f.arquivarProduto(primeiro.id, true, GERENTE);
    const semBoxes = comoEntrada(await f.familias()).filter((familia) => familia.id !== "boxes");
    const gravada = await f.guardarFamilias({ familias: semBoxes, destinos: { boxes: "kits-bolo" } }, GERENTE);
    expect(gravada.ok).toBe(true);
    const arquivado = (await f.produtosDoPainel(GERENTE)).find((p) => p.id === primeiro.id);
    expect(arquivado).toMatchObject({ arquivado: true, categoriaId: "kits-bolo" });
  });

  it("recusa nomes repetidos, ids que não existem, e quem não é gerente", async () => {
    const f = await fonte();
    const antes = comoEntrada(await comNatal(f));
    const recusa = (campo: string) => ({ ok: false, erro: "dados-invalidos", campos: [campo] });

    expect(await f.guardarFamilias({ familias: [...antes, { nome: "kit festas", categorias: [] }] }, GERENTE)).toEqual(
      recusa("familias"),
    );
    expect(
      await f.guardarFamilias(
        {
          familias: antes.map((familia) =>
            familia.id === "natal" ? { ...familia, categorias: [{ nome: "Doces" }, { nome: "doces" }] } : familia,
          ),
        },
        GERENTE,
      ),
    ).toEqual(recusa("categorias"));
    expect(await f.guardarFamilias({ familias: [...antes, { id: "inventada", nome: "X", categorias: [] }] }, GERENTE)).toEqual(
      recusa("familias"),
    );
    expect(await f.guardarFamilias({ familias: [] }, GERENTE)).toEqual(recusa("familias"));
    expect(await f.guardarFamilias({ familias: antes }, BALCAO)).toEqual({ ok: false, erro: "sem-permissao" });
    /* Nada disto mudou a árvore. */
    expect(comoEntrada(await f.familias())).toEqual(antes);
  });

  it("um nome mudado perde o inglês, e um que fica guarda-o", async () => {
    const f = await fonte();
    const antes = comoEntrada(await comNatal(f));
    const gravada = await gravar(
      f,
      antes.map((familia) => (familia.id === "festas" ? { ...familia, nome: "Festas" } : familia)),
    );
    expect(gravada.find((familia) => familia.id === "festas")?.nome).toEqual({ pt: "Festas", en: null });
    expect(gravada.find((familia) => familia.id === "boxes")?.nome.en).toBe("Boxes for special days");
  });
});

describe("as secções (27/11)", () => {
  /* «Da carta › Doces» com duas secções novas, «Da casa» e «Vegan». */
  const comSeccoes = async (f: FonteDeDados) => {
    const arvore = comoEntrada(await f.familias()).map((familia) => ({
      ...familia,
      categorias: familia.categorias.map((c) =>
        c.id === "casa-doces" ? { ...c, seccoes: [{ nome: "Da casa" }, { nome: "Vegan" }] } : c,
      ),
    }));
    return gravar(f, arvore);
  };
  const entradaDe = async (f: FonteDeDados, id: string, mudanca: Record<string, unknown>) => {
    const atual = (await f.produtosDoPainel(GERENTE)).find((p) => p.id === id)!;
    return EsquemaProduto.omit({ id: true, arquivado: true, foraDeVenda: true, esgotadoNoDia: true }).parse({
      ...atual,
      alergenios: atual.alergenios ?? [],
      ...mudanca,
    });
  };

  it("nascem vazias e criam-se dentro da categoria, pela ordem da gerente", async () => {
    const f = await fonte();
    expect((await f.familias()).flatMap((familia) => familia.categorias.flatMap((c) => c.seccoes))).toEqual([]);
    const gravada = await comSeccoes(f);
    const doces = gravada.flatMap((familia) => familia.categorias).find((c) => c.id === "casa-doces")!;
    expect(doces.seccoes.map((x) => [x.id, x.nome.pt])).toEqual([
      ["da-casa", "Da casa"],
      ["vegan", "Vegan"],
    ]);
  });

  it("um produto vai para uma secção da categoria dele, e nunca de outra", async () => {
    const f = await fonte();
    await comSeccoes(f);
    const editado = await f.editarProduto(
      "bolo-de-cenoura",
      await entradaDe(f, "bolo-de-cenoura", { categoriaId: "casa-doces", seccaoId: "vegan" }),
      GERENTE,
    );
    expect(editado.ok && editado.valor.seccaoId).toBe("vegan");
    expect((await f.produtoPorId("bolo-de-cenoura"))?.seccaoId).toBe("vegan");

    /* A secção de outra categoria recusa-se, com o campo certo. */
    expect(
      await f.editarProduto(
        "bolo-de-cenoura",
        await entradaDe(f, "bolo-de-cenoura", { categoriaId: "boxes", seccaoId: "vegan" }),
        GERENTE,
      ),
    ).toEqual({ ok: false, erro: "dados-invalidos", campos: ["seccaoId"] });

    /* Sem secção, volta a aparecer logo debaixo da categoria. */
    const sem = await f.editarProduto(
      "bolo-de-cenoura",
      await entradaDe(f, "bolo-de-cenoura", { categoriaId: "casa-doces", seccaoId: null }),
      GERENTE,
    );
    expect(sem.ok && sem.valor.seccaoId).toBeUndefined();
  });

  it("apagar uma secção deixa os produtos na categoria, e uma secção não muda de categoria", async () => {
    const f = await fonte();
    await comSeccoes(f);
    await f.editarProduto(
      "bolo-de-cenoura",
      await entradaDe(f, "bolo-de-cenoura", { categoriaId: "casa-doces", seccaoId: "vegan" }),
      GERENTE,
    );
    const semVegan = comoEntrada(await f.familias()).map((familia) => ({
      ...familia,
      categorias: familia.categorias.map((c) =>
        c.id === "casa-doces" ? { ...c, seccoes: (c.seccoes ?? []).filter((x) => x.id !== "vegan") } : c,
      ),
    }));
    expect((await f.guardarFamilias({ familias: semVegan }, GERENTE)).ok).toBe(true);
    const produto = await f.produtoPorId("bolo-de-cenoura");
    expect(produto?.categoriaId).toBe("casa-doces");
    expect(produto?.seccaoId).toBeUndefined();

    /* A «Da casa» posta noutra categoria recusa-se. */
    const trocada = comoEntrada(await f.familias()).map((familia) => ({
      ...familia,
      categorias: familia.categorias.map((c) =>
        c.id === "casa-doces"
          ? { ...c, seccoes: [] }
          : c.id === "casa-salgados"
            ? { ...c, seccoes: [{ id: "da-casa", nome: "Da casa" }] }
            : c,
      ),
    }));
    expect(await f.guardarFamilias({ familias: trocada }, GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["seccoes"],
    });
  });

  it("apagar a categoria com destino leva os produtos sem secção", async () => {
    const f = await fonte();
    await comSeccoes(f);
    await f.editarProduto(
      "bolo-de-cenoura",
      await entradaDe(f, "bolo-de-cenoura", { categoriaId: "casa-doces", seccaoId: "vegan" }),
      GERENTE,
    );
    const semDoces = comoEntrada(await f.familias()).map((familia) => ({
      ...familia,
      categorias: familia.categorias.filter((c) => c.id !== "casa-doces"),
    }));
    const gravada = await f.guardarFamilias({ familias: semDoces, destinos: { "casa-doces": "casa-salgados" } }, GERENTE);
    expect(gravada.ok).toBe(true);
    const produto = await f.produtoPorId("bolo-de-cenoura");
    expect(produto?.categoriaId).toBe("casa-salgados");
    expect(produto?.seccaoId).toBeUndefined();
  });
});

describe("o olhinho: ocultar uma família (ponto 45, 03/12)", () => {
  const comOlho = (arvore: Familia[], id: string, oculta: boolean | undefined) =>
    comoEntrada(arvore).map((f) => (f.id === id && oculta !== undefined ? { ...f, oculta } : f));

  it("a família e os produtos dela saem da loja, e não se encomendam; o painel vê-os marcados", async () => {
    const f = await fonte();
    const antes = await f.produtosDoPainel(GERENTE);
    expect(antes.find((p) => p.id === "festa-premium")?.familiaOculta).toBeUndefined();

    const arvore = await gravar(f, comOlho(await f.familias(), "festas", true));
    expect(arvore.find((x) => x.id === "festas")?.oculta).toBe(true);
    expect((await f.familias()).find((x) => x.id === "festas")?.oculta).toBe(true);

    /* A loja: não aparece, não tem página, e o cesto recusa-o. */
    expect((await f.listarProdutos({})).some((p) => p.id === "festa-premium")).toBe(false);
    expect(await f.produtoPorId("festa-premium")).toBeNull();
    const cotada = await f.cotarCesto([{ produtoId: "festa-premium", varianteId: "20", quantidade: 1 }]);
    expect(cotada.ok && cotada.cotacao.linhas[0].erro).toBe("fora-de-venda");

    /* O painel: continua lá, marcado, e o produto não mudou. */
    const noPainel = (await f.produtosDoPainel(GERENTE)).find((p) => p.id === "festa-premium")!;
    expect(noPainel).toMatchObject({ familiaOculta: true, arquivado: false });
    expect((await f.listarProdutos({ incluirArquivados: true })).find((p) => p.id === "festa-premium")?.familiaOculta).toBe(true);
    /* As outras famílias ficam como estavam. */
    expect((await f.listarProdutos({})).some((p) => p.origem === "ementa")).toBe(true);
  });

  it("gravar sem o olhinho deixa-o como estava; abri-lo devolve tudo", async () => {
    const f = await fonte();
    await gravar(f, comOlho(await f.familias(), "festas", true));
    /* Renomear outra coisa, sem mandar `oculta`, não reabre a família. */
    await gravar(f, comOlho(await f.familias(), "festas", undefined));
    expect((await f.familias()).find((x) => x.id === "festas")?.oculta).toBe(true);

    await gravar(f, comOlho(await f.familias(), "festas", false));
    expect((await f.familias()).find((x) => x.id === "festas")?.oculta).toBeUndefined();
    expect(await f.produtoPorId("festa-premium")).not.toBeNull();
    const cotada = await f.cotarCesto([{ produtoId: "festa-premium", varianteId: "20", quantidade: 1 }]);
    expect(cotada.ok && cotada.cotacao.linhas[0].erro).toBeNull();
  });

  it("só a gerente mexe no olhinho", async () => {
    const f = await fonte();
    const entrada = { familias: comOlho(await f.familias(), "festas", true) };
    expect(await f.guardarFamilias(entrada, BALCAO)).toMatchObject({ ok: false, erro: "sem-permissao" });
  });
});
