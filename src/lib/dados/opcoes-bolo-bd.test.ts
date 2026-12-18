import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { TZDate } from "@date-fns/tz";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { OPCOES_BOLO } from "@/data/bolos-personalizados";
import { opcoesBolo } from "@/db/esquema";
import { loteEmTransacao } from "@/db/lote";
import { catalogoDeTeste } from "@/db/teste";
import { criarFonteBd } from "./bd";
import { BOLO_DE_TESTE } from "./fontes-de-teste";
import { criarFonteJson } from "./json";
import type { ContextoPainel, OpcoesBolo } from "./tipos";

/**
 * # As opções do bolo personalizado na base de dados (#152)
 *
 * A tabela `opcoes_bolo` (migração `0016`) nasce vazia, e vazia quer dizer «as
 * de partida» — as do PDF da casa. A gerente grava-as inteiras no painel; a
 * primeira gravação cria a linha, as outras substituem-na. O configurador, a
 * cotação e o pedido passam a usar as gravadas.
 *
 * Os cenários do `criarPedido` com opções gravadas estão no
 * `pedidos-bd.test.ts`, que tem o modo de teste montado como no site.
 */

const modelo = await catalogoDeTeste();
afterAll(() => modelo.fechar());

/* Segunda, 5 de outubro de 2026, às 10h00 de Lisboa. */
const AGORA = new TZDate(2026, 9, 5, 10, 0, "Europe/Lisbon");
const DEPOIS = new TZDate(2026, 9, 6, 9, 0, "Europe/Lisbon");
const GERENTE: ContextoPainel = { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA };

async function montar() {
  const { db } = await modelo.copia();
  return { db, fonte: criarFonteBd(db, loteEmTransacao(db)) };
}

const linhaDoBolo = (bolo = BOLO_DE_TESTE) => ({ produtoId: "bolo-por-medida", varianteId: "unica", quantidade: 1, bolo });

/* A Red Velvet desligada: sai do site, e o servidor recusa-a. */
const semRedVelvet: OpcoesBolo = {
  ...OPCOES_BOLO,
  massas: OPCOES_BOLO.massas.map((m) => (m.id === "red-velvet" ? { ...m, ativa: false } : m)),
};

describe("ler as opções", () => {
  it("sem nada gravado, são as de partida (o PDF da casa), como antes da tabela", async () => {
    const { fonte, db } = await montar();
    expect(await fonte.opcoesDoBolo()).toEqual(OPCOES_BOLO);
    /* Ler não grava: a tabela continua vazia até a gerente gravar. */
    expect(await db.select().from(opcoesBolo)).toEqual([]);
  });

  it("um jsonb gravado que não passa no esquema é um erro, não um dado", async () => {
    const { fonte, db } = await montar();
    await db.execute(sql`insert into opcoes_bolo (opcoes, gravadas_em) values ('{"massas": []}'::jsonb, now())`);
    await expect(fonte.opcoesDoBolo()).rejects.toThrow(/opcoes_bolo/);
  });
});

describe("gravar as opções", () => {
  it("a primeira gravação cria a linha, e a loja passa a ler as gravadas", async () => {
    const { fonte, db } = await montar();
    const gravado = await fonte.guardarOpcoesDoBolo(semRedVelvet, GERENTE);
    expect(gravado).toEqual({ ok: true, valor: semRedVelvet });
    expect(await fonte.opcoesDoBolo()).toEqual(semRedVelvet);
    expect(await db.select().from(opcoesBolo)).toEqual([{ id: 1, opcoes: semRedVelvet, gravadasEm: AGORA }]);
  });

  it("a seguinte substitui-a: continua a haver uma linha só, com a hora nova", async () => {
    const { fonte, db } = await montar();
    await fonte.guardarOpcoesDoBolo(semRedVelvet, GERENTE);
    const comTamanho: OpcoesBolo = {
      ...semRedVelvet,
      tamanhos: [{ id: "1-kg", nome: "1 kg", ativa: true, precoCent: 3500 }],
    };
    expect(await fonte.guardarOpcoesDoBolo(comTamanho, { ...GERENTE, agora: DEPOIS })).toEqual({ ok: true, valor: comTamanho });
    expect(await db.select().from(opcoesBolo)).toEqual([{ id: 1, opcoes: comTamanho, gravadasEm: DEPOIS }]);
  });

  it("guarda com os valores por defeito do esquema já postos", async () => {
    const { fonte, db } = await montar();
    /* Sem `toppingsExtra` nem os campos de extra nos toppings: o esquema dá-lhes o de partida. */
    const semExtras: Partial<OpcoesBolo> = { ...OPCOES_BOLO };
    delete semExtras.toppingsExtra;
    const entrada = { ...semExtras, toppings: OPCOES_BOLO.toppings.map(({ id, nome, ativa, coberturas }) => ({ id, nome, ativa, coberturas })) };
    const gravado = await fonte.guardarOpcoesDoBolo(entrada, GERENTE);
    expect(gravado.ok && gravado.valor.toppingsExtra).toEqual({ maximo: 0 });
    const [linha] = await db.select().from(opcoesBolo);
    expect(linha.opcoes.toppings[0]).toMatchObject({ precoExtraCent: null, comoExtra: true });
  });

  it("recusa o que o esquema recusa, e não grava nada", async () => {
    const { fonte, db } = await montar();
    const semCoberturas = await fonte.guardarOpcoesDoBolo({ ...OPCOES_BOLO, coberturas: [] }, GERENTE);
    expect(semCoberturas).toMatchObject({ ok: false, erro: "dados-invalidos" });
    /* A lista positiva: uma massa com uma cobertura que não existe. */
    const desconhecida = await fonte.guardarOpcoesDoBolo(
      { ...OPCOES_BOLO, massas: [{ ...OPCOES_BOLO.massas[0], coberturas: ["nao-existe"] }] },
      GERENTE,
    );
    expect(desconhecida).toMatchObject({ ok: false, erro: "dados-invalidos" });
    expect(await fonte.guardarOpcoesDoBolo("nada", GERENTE)).toMatchObject({ ok: false, erro: "dados-invalidos" });
    expect(await db.select().from(opcoesBolo)).toEqual([]);
  });

  it("responde o mesmo que a fonte dos JSON", async () => {
    const { fonte } = await montar();
    const json = criarFonteJson();
    for (const entrada of [semRedVelvet, { ...OPCOES_BOLO, coberturas: [] }]) {
      expect(await fonte.guardarOpcoesDoBolo(entrada, GERENTE)).toEqual(await json.guardarOpcoesDoBolo(entrada, GERENTE));
      expect(await fonte.opcoesDoBolo()).toEqual(await json.opcoesDoBolo());
    }
  });
});

describe("a cotação confere o bolo contra as opções gravadas", () => {
  it("uma massa que a gerente desligou deixa de passar", async () => {
    const { fonte } = await montar();
    const antes = await fonte.cotarCesto([linhaDoBolo()]);
    expect(antes.ok && antes.cotacao.linhas[0].erro).toBeNull();
    await fonte.guardarOpcoesDoBolo(semRedVelvet, GERENTE);
    const depois = await fonte.cotarCesto([linhaDoBolo()]);
    expect(depois.ok && depois.cotacao.linhas[0].erro).toBe("bolo-invalido");
  });

  it("uma opção que a gerente juntou passa", async () => {
    const { fonte } = await montar();
    const comMassaNova: OpcoesBolo = {
      ...OPCOES_BOLO,
      massas: [...OPCOES_BOLO.massas, { id: "massa-nova", nome: "Massa nova", ativa: true, coberturas: ["butter-cream"] }],
    };
    const comNova = linhaDoBolo({ ...BOLO_DE_TESTE, massaId: "massa-nova" });
    const antes = await fonte.cotarCesto([comNova]);
    expect(antes.ok && antes.cotacao.linhas[0].erro).toBe("bolo-invalido");
    await fonte.guardarOpcoesDoBolo(comMassaNova, GERENTE);
    const depois = await fonte.cotarCesto([comNova]);
    expect(depois.ok && depois.cotacao.linhas[0]).toMatchObject({ erro: null, precoUnitarioCent: null });
  });

  it("um cesto sem bolo nem lê as opções", async () => {
    const { fonte, db } = await montar();
    /* Opções gravadas que rebentam ao ler: um cesto sem bolo cota na mesma,
       e um com bolo rebenta — é a prova de que só ele as lê. */
    await db.execute(sql`insert into opcoes_bolo (opcoes, gravadas_em) values ('{"massas": []}'::jsonb, now())`);
    const semBolo = await fonte.cotarCesto([{ produtoId: "box-aniversario", varianteId: "unica", quantidade: 1 }]);
    expect(semBolo.ok && semBolo.cotacao.valida).toBe(true);
    await expect(fonte.cotarCesto([linhaDoBolo()])).rejects.toThrow(/opcoes_bolo/);
  });
});
