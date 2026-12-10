import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("a 0025 conserva todo o catálogo que a gerente já preencheu", async () => {
  const cliente = new PGlite();
  try {
    const pasta = fileURLToPath(new URL("./migracoes/", import.meta.url));
    const diario = JSON.parse(await readFile(`${pasta}meta/_journal.json`, "utf8")) as { entries: { tag: string }[] };
    for (const { tag } of diario.entries.filter((e) => !e.tag.startsWith("0025_"))) {
      await cliente.exec(await readFile(`${pasta}${tag}.sql`, "utf8"));
    }
    await cliente.exec(`
      insert into familias (id, nome_pt, posicao) values ('bolos', 'Bolos da casa', 0);
      insert into categorias (id, nome_pt, posicao, familia_id) values ('bolos', 'Bolos', 0, 'bolos');
      insert into produtos (id, posicao, origem, familia, categoria_id, tipo, nome_pt,
        descricao_pt, unidade, quantidade_minima, multiplo, a_venda_online, aparece_na_ementa, alergenios, fotos)
      values ('bolo-da-casa', 0, 'encomendas', 'medida', 'bolos', 'simples', 'Bolo da casa',
        'Descrição gravada pela gerente', 'un', 2, 1, true, false, array['Ovos'], array['/foto-do-produto.webp']);
      insert into variantes (produto_id, id, posicao, preco_cent) values ('bolo-da-casa', 'unica', 0, null);
    `);
    const antes = await cliente.query<Record<string, unknown>>("select * from produtos");
    const variantes = await cliente.query("select * from variantes");
    await cliente.exec(await readFile(`${pasta}0025_bolo_cobertura.sql`, "utf8"));
    const depois = await cliente.query<Record<string, unknown>>("select * from produtos");
    expect(depois.rows).toEqual(antes.rows.map((p) => ({ ...p, bolo_personalizavel: true, bolo_cobertura: null })));
    expect((await cliente.query("select * from variantes")).rows).toEqual(variantes.rows);
  } finally {
    await cliente.close();
  }
});
