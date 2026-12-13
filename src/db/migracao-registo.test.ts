import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("a 0026 conserva o cancelamento antigo durante a passagem entre deploys", async () => {
  const pasta = new URL("./migracoes/", import.meta.url);
  const diario = JSON.parse(await readFile(new URL("meta/_journal.json", pasta), "utf8")) as {
    entries: { idx: number; tag: string }[];
  };
  const cliente = new PGlite();
  try {
    for (const { tag } of diario.entries.filter(({ idx }) => idx < 26)) {
      await cliente.exec(await readFile(new URL(`${tag}.sql`, pasta), "utf8"));
    }
    await cliente.exec(`
      insert into pedidos (referencia, estado, criado_em, levantamento_em, cliente_nome, cliente_email,
        cliente_telefone, total_cent, modo_pagamento, chave_idempotencia, procura, de_teste, cancelado_em, cancelado_por)
      values ('DAM-1312-AAAA', 'cancelado', '2026-12-10 09:00+00', '2026-12-14 10:00+00',
        'Cliente de teste', 'teste@example.com', '+351910000001', 1200, 'na-loja', gen_random_uuid(),
        'cliente de teste', true, '2026-12-11 09:00+00', 'gerente')
    `);
    const antes = await cliente.query<Record<string, unknown>>("select * from pedidos");
    await cliente.exec(await readFile(new URL("0026_registo_e_versao.sql", pasta), "utf8"));
    const depois = await cliente.query("select * from pedidos");
    expect(depois.rows).toEqual([{ ...antes.rows[0], versao: 1, alterado_em: null, talao_alteracao_em: null }]);
    expect((await cliente.query("select * from registo_pedidos")).rows).toEqual([]);
  } finally {
    await cliente.close();
  }
});
