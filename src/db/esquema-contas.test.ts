import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { consentimentosMarketing, contas, contasIdentidades, pedidos } from "./esquema";
import { baseDeTeste, recusado } from "./teste";

/**
 * # As contas de cliente que a base de dados faz cumprir (migração `0020`)
 *
 * O mesmo que o `esquema.test.ts`, para as tabelas das contas: o que é válido
 * entra, e cada regra recusa o que é para recusar, confirmada pelo nome. Quem
 * entra, como se junta a uma conta e o que a página da conta lê provam-se com a
 * fonte, no PR que liga a entrada.
 */

const { db, cliente } = await baseDeTeste();

afterAll(() => cliente.close());
beforeEach(() => cliente.exec("begin"));
afterEach(() => cliente.exec("rollback"));

/** O `recusado` dentro de um *savepoint*: uma escrita recusada aborta a transação inteira. */
async function recusa(escrita: Promise<unknown>) {
  await cliente.exec("savepoint tentativa");
  try {
    return await recusado(escrita);
  } finally {
    await cliente.exec("rollback to savepoint tentativa");
  }
}

const CRIADA = new Date("2026-12-02T10:00:00Z");
const ANTES = new Date("2026-12-01T10:00:00Z");

const CONTA = {
  email: "cliente@example.com",
  nome: "Cliente de Teste",
  criadaEm: CRIADA,
  ultimaEntradaEm: CRIADA,
} satisfies typeof contas.$inferInsert;

const TEXTO_CAIXA = "Quero receber novidades e campanhas da Damira por email.";

async function criarConta(mudanca: Partial<typeof contas.$inferInsert> = {}) {
  const [conta] = await db.insert(contas).values({ ...CONTA, ...mudanca }).returning();
  return conta;
}

/** Um levantamento pago na loja, já confirmado: o mínimo que um pedido precisa. */
const PEDIDO = {
  id: "6f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a60",
  referencia: "DAM-0212-4F7K",
  estado: "confirmado",
  criadoEm: CRIADA,
  confirmadoEm: CRIADA,
  levantamentoEm: new Date("2026-12-05T15:00:00Z"),
  clienteNome: "Cliente de Teste",
  clienteEmail: "Cliente@Example.com",
  clienteTelefone: "+351911222333",
  totalCent: 1260,
  modoPagamento: "na-loja",
  chaveIdempotencia: "2b7e1516-28ae-4d2a-8f15-0a1b2c3d4e5f",
  procura: "cliente de teste dam-0212-4f7k",
  deTeste: false,
} satisfies typeof pedidos.$inferInsert;

describe("as contas: o que é válido entra", () => {
  it("uma conta nasce com um id da base de dados e sem campanhas", async () => {
    const conta = await criarConta();
    expect(conta.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(conta.marketingAceiteEm).toBeNull();
  });

  it("a mesma conta entra pelo Google e pelo Facebook", async () => {
    const conta = await criarConta();
    await db.insert(contasIdentidades).values([
      { fornecedor: "google", sujeito: "1234567890", contaId: conta.id, emailVerificado: true, criadaEm: CRIADA },
      { fornecedor: "facebook", sujeito: "1234567890", contaId: conta.id, emailVerificado: true, criadaEm: CRIADA },
    ]);
    expect(await db.select().from(contasIdentidades).where(eq(contasIdentidades.contaId, conta.id))).toHaveLength(2);
  });

  it("aceitar e retirar as campanhas ficam os dois registados, com o texto que se viu", async () => {
    const conta = await criarConta();
    await db.insert(consentimentosMarketing).values([
      { contaId: conta.id, aceitou: true, texto: TEXTO_CAIXA, origem: "criar-conta", em: CRIADA },
      { contaId: conta.id, aceitou: false, texto: "", origem: "sair-da-lista", em: new Date("2026-12-10T10:00:00Z") },
    ]);
    const registo = await db.select().from(consentimentosMarketing).where(eq(consentimentosMarketing.contaId, conta.id));
    expect(registo.map((r) => r.aceitou).sort()).toEqual([false, true]);
  });

  it("um pedido aponta para a conta, e encontra-se pelo email sem olhar a maiúsculas", async () => {
    const conta = await criarConta();
    await db.insert(pedidos).values({ ...PEDIDO, contaId: conta.id });
    const pelaConta = await db.select().from(pedidos).where(eq(pedidos.contaId, conta.id));
    const peloEmail = await db.select().from(pedidos).where(sql`lower(${pedidos.clienteEmail}) = ${conta.email}`);
    expect(pelaConta).toHaveLength(1);
    expect(peloEmail).toHaveLength(1);
  });

  it("um pedido sem conta continua a entrar: a conta nunca é obrigatória", async () => {
    await db.insert(pedidos).values(PEDIDO);
    const [gravado] = await db.select().from(pedidos);
    expect(gravado.contaId).toBeNull();
  });
});

describe("as contas: cada regra recusa o que é para recusar", () => {
  it.each([
    ["um email com maiúsculas", { email: "Cliente@example.com" }, "contas_email_normalizado"],
    ["um email com espaços à volta", { email: " cliente@example.com" }, "contas_email_normalizado"],
    ["um email sem arroba", { email: "cliente.example.com" }, "contas_email_normalizado"],
    ["um nome em branco", { nome: "   " }, "contas_nome"],
    ["uma última entrada antes de a conta existir", { ultimaEntradaEm: ANTES }, "contas_datas"],
    ["campanhas aceites antes de a conta existir", { marketingAceiteEm: ANTES }, "contas_marketing"],
  ] as const)("conta: %s", async (_, mudanca, regra) => {
    expect(await recusa(db.insert(contas).values({ ...CONTA, ...mudanca }))).toBe(regra);
  });

  it("conta: o mesmo email duas vezes", async () => {
    await criarConta();
    expect(await recusa(db.insert(contas).values(CONTA))).toBe("contas_email_unico");
  });

  it.each([
    ["um fornecedor que não existe", { fornecedor: "apple" }, "contas_identidades_fornecedor"],
    ["um sujeito em branco", { sujeito: " " }, "contas_identidades_sujeito"],
  ] as const)("identidade: %s", async (_, mudanca, regra) => {
    const conta = await criarConta();
    const identidade = { fornecedor: "google", sujeito: "123", contaId: conta.id, emailVerificado: true, criadaEm: CRIADA, ...mudanca };
    expect(await recusa(db.insert(contasIdentidades).values(identidade))).toBe(regra);
  });

  it("identidade: a mesma pessoa do Google em duas contas", async () => {
    const uma = await criarConta();
    const outra = await criarConta({ email: "outra@example.com" });
    const identidade = { fornecedor: "google", sujeito: "123", emailVerificado: true, criadaEm: CRIADA };
    await db.insert(contasIdentidades).values({ ...identidade, contaId: uma.id });
    expect(await recusa(db.insert(contasIdentidades).values({ ...identidade, contaId: outra.id }))).toBe(
      "contas_identidades_fornecedor_sujeito_pk",
    );
  });

  it("identidade: de uma conta que não existe", async () => {
    const identidade = { fornecedor: "google", sujeito: "123", contaId: "nao-existe", emailVerificado: true, criadaEm: CRIADA };
    expect(await recusa(db.insert(contasIdentidades).values(identidade))).toBe("contas_identidades_conta_id_contas_id_fk");
  });

  it.each([
    ["aceitar sem o texto do que se aceitou", { aceitou: true, texto: " " }, "consentimentos_marketing_aceite_com_texto"],
    ["uma origem que não existe", { origem: "importado" }, "consentimentos_marketing_origem"],
    ["um texto comprido demais", { texto: "a".repeat(1001) }, "consentimentos_marketing_texto"],
  ] as const)("consentimento: %s", async (_, mudanca, regra) => {
    const conta = await criarConta();
    const consentimento = { contaId: conta.id, aceitou: true, texto: TEXTO_CAIXA, origem: "conta", em: CRIADA, ...mudanca };
    expect(await recusa(db.insert(consentimentosMarketing).values(consentimento))).toBe(regra);
  });

  it("consentimento: de uma conta que não existe", async () => {
    const consentimento = { contaId: "nao-existe", aceitou: true, texto: TEXTO_CAIXA, origem: "conta", em: CRIADA };
    expect(await recusa(db.insert(consentimentosMarketing).values(consentimento))).toBe(
      "consentimentos_marketing_conta_id_contas_id_fk",
    );
  });

  it("pedido: com uma conta que não existe", async () => {
    expect(await recusa(db.insert(pedidos).values({ ...PEDIDO, contaId: "nao-existe" }))).toBe("pedidos_conta_id_contas_id_fk");
  });

  it("conta: não se apaga enquanto tiver pedidos, identidades ou consentimentos", async () => {
    const conta = await criarConta();
    await db.insert(pedidos).values({ ...PEDIDO, contaId: conta.id });
    expect(await recusa(db.delete(contas).where(eq(contas.id, conta.id)))).toBe("pedidos_conta_id_contas_id_fk");
  });
});
