import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, describe, expect, it } from "vitest";

/**
 * # A migração `0017` (entregas), sobre uma base de dados que já tem pedidos
 *
 * O `esquema-pedidos.test.ts` prova as regras numa base vazia. O `production` não é
 * assim: quando a `0017` chega, já lá estão os pedidos de levantamento — na loja,
 * confirmados, por confirmar, cancelados —, e nenhum pode deixar de ser válido nem
 * mudar. Aqui a base fica na `0016`, ganha pedidos, e só depois apanha a `0017`,
 * como no `npm run bd:migrar` e no SQL Editor da Neon.
 */

const MIGRACOES = fileURLToPath(new URL("./migracoes", import.meta.url));

/* Uma cópia da pasta das migrações que acaba na `0016`: o migrador do Drizzle
   aplica o que está no `_journal.json`, e nada mais. */
const pasta = await mkdtemp(join(tmpdir(), "migracoes-"));
await cp(MIGRACOES, pasta, { recursive: true });
const diario = join(pasta, "meta", "_journal.json");
const lido = JSON.parse(await readFile(diario, "utf8")) as { entries: { tag: string }[] };
lido.entries = lido.entries.slice(0, lido.entries.findIndex((e) => e.tag.startsWith("0017_")));
await writeFile(diario, JSON.stringify(lido));

const cliente = new PGlite();
const db = drizzle(cliente);

afterAll(async () => {
  await cliente.close();
  await rm(pasta, { recursive: true, force: true });
});

/* As colunas que todos os pedidos têm, e um valor para cada linha. */
const COLUNAS = `id, referencia, estado, criado_em, levantamento_em, confirmado_em, expira_em,
  cancelado_em, cancelado_por, entregue_em, cliente_nome, cliente_email, cliente_telefone,
  total_cent, modo_pagamento, chave_idempotencia, procura, de_teste`;
const linha = (n: number, estado: string, resto: string) =>
  `('00000000-0000-4000-8000-00000000000${n}', 'DAM-2911-AAA${n + 2}', '${estado}',
    '2026-11-27 10:00+00', '2026-11-30 10:00+00', ${resto},
    'Cliente', 'cliente@example.com', '+351911222333', 1260, 'na-loja',
    '00000000-0000-4000-9000-00000000000${n}', 'cliente', true)`;

describe("a 0017 numa base com pedidos", () => {
  it("os pedidos de antes ficam levantamentos, com o custo de entrega a zero e nada mudado", async () => {
    await migrate(db, { migrationsFolder: pasta });
    /* SQL e não o `db.insert`: o Drizzle já conhece as colunas novas e escrevia-as
       numa tabela que ainda não as tem. */
    await cliente.exec(`insert into pedidos (${COLUNAS}) values
      ${linha(1, "confirmado", "'2026-11-27 10:00+00', null, null, null, null")},
      ${linha(2, "por-confirmar", "null, '2026-11-29 10:00+00', null, null, null")},
      ${linha(3, "cancelado", "null, '2026-11-29 10:00+00', '2026-11-27 11:00+00', 'gerente', null")},
      ${linha(4, "entregue", "'2026-11-27 10:00+00', null, null, null, '2026-11-30 10:05+00'")};`);
    const antes = await cliente.query<Record<string, unknown>>(`select * from pedidos order by id`);

    await migrate(db, { migrationsFolder: MIGRACOES });

    const depois = await cliente.query<Record<string, unknown>>(`select * from pedidos order by id`);
    expect(depois.rows).toHaveLength(4);
    depois.rows.forEach((pedido, i) => {
      /* As colunas de antes, com os mesmos valores. */
      expect(pedido).toMatchObject(antes.rows[i]);
      /* E as novas: um levantamento, sem morada, sem transferência. */
      expect(pedido).toMatchObject({
        entrega_rua: null,
        entrega_porta: null,
        entrega_codigo_postal: null,
        entrega_localidade: null,
        entrega_distancia_m: null,
        entrega_cent: 0,
        entrega_ate: null,
        transferencia_prazo: null,
        transferencia_recebida_em: null,
        transferencia_recebida_por: null,
      });
    });
  });

  it("as duas restrições dos modos voltam a existir, já com a transferência", async () => {
    /* Largam-se e voltam a criar-se: se a segunda metade faltasse, entrava qualquer modo. */
    const { rows } = await cliente.query<{ conname: string }>(
      `select conname from pg_constraint
        where conrelid = 'pedidos'::regclass and conname in ('pedidos_modo_pagamento', 'pedidos_estado_do_modo')
        order by conname`,
    );
    expect(rows.map((r) => r.conname)).toEqual(["pedidos_estado_do_modo", "pedidos_modo_pagamento"]);
    /* SQL direto, sem o Drizzle à volta: o erro vem do PGlite, e confere-se pela regra. */
    await expect(
      cliente.exec(`update pedidos set modo_pagamento = 'mbway' where id = '00000000-0000-4000-8000-000000000001'`),
    ).rejects.toThrow(/"pedidos_modo_pagamento"/);
  });
});
