import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * # O diário das migrações, por ordem
 *
 * O migrador do Drizzle só aplica uma migração se o `when` dela no
 * `_journal.json` for **maior** do que o `created_at` da última que a base já
 * tem. Uma migração renomeada à mão para ir depois de outras que entraram no
 * `main` entretanto fica com o `when` antigo, e o `npm run bd:migrar` no
 * `production` **salta-a sem erro**. Os outros testes não dão por isso: o
 * PGlite começa vazio e corre tudo por ordem. Aconteceu com as contas (#232),
 * que nasceram `0020` e tiveram de passar a `0024`, a `0025`, a `0026` e depois a `0028`.
 *
 * A saída é gerar outra vez com o `drizzle-kit generate`, nunca mudar o nome.
 */

const PASTA = fileURLToPath(new URL("./migracoes", import.meta.url));

type Entrada = { idx: number; when: number; tag: string };
const { entries } = JSON.parse(await readFile(`${PASTA}/meta/_journal.json`, "utf8")) as { entries: Entrada[] };

describe("o diário das migrações", () => {
  it("cada migração tem um `when` mais recente do que a anterior", () => {
    for (let i = 1; i < entries.length; i++) {
      expect(entries[i].when, entries[i].tag).toBeGreaterThan(entries[i - 1].when);
    }
  });

  it("os números seguem-se, e o nome de cada uma começa pelo seu número", () => {
    entries.forEach((e, i) => {
      expect(e.idx).toBe(i);
      expect(e.tag.startsWith(`${String(i).padStart(4, "0")}_`), e.tag).toBe(true);
    });
  });

  it("cada SQL da pasta está no diário, e cada entrada tem o seu SQL", async () => {
    const ficheiros = (await readdir(PASTA)).filter((f) => f.endsWith(".sql")).sort();
    expect(ficheiros).toEqual(entries.map((e) => `${e.tag}.sql`));
  });
});
