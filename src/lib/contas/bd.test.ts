import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { consentimentosMarketing, contas, contasIdentidades, linhasPedido, pedidos, produtos } from "@/db/esquema";
import { loteEmTransacao } from "@/db/lote";
import { baseDeTeste } from "@/db/teste";
import { criarContasBd } from "./bd";
import type { IdentidadeAoEntrar } from "./tipos";

/**
 * # As contas de cliente, sobre a base de dados
 *
 * Num PGlite com as migrações verdadeiras. O que as tabelas recusam prova-se no
 * `src/db/esquema-contas.test.ts`; aqui prova-se o que a fonte faz com elas:
 * entrar, encontrar os pedidos e registar as campanhas.
 */

const { db, cliente } = await baseDeTeste();
const fonte = criarContasBd(db, loteEmTransacao(db));

afterAll(() => cliente.close());
/* Um pedido tem de ter uma linha, e a linha aponta para um produto: um só, para todos. */
beforeAll(async () => {
  await cliente.exec(`
    insert into familias (id, nome_pt, posicao) values ('da-ementa', 'Da carta', 0);
    insert into categorias (id, nome_pt, posicao, familia_id) values ('casa-doces', 'Doces', 0, 'da-ementa');`);
  await db.insert(produtos).values({
    id: "nata", posicao: 1, origem: "ementa", familia: "ementa", nomePt: "Pastel de nata", carta: "casa",
    categoria: "doces", categoriaId: "casa-doces", tipo: "simples", unidade: "un", quantidadeMinima: 6,
    multiplo: 6, aVendaOnline: true, apareceNaEmenta: true,
  });
});
beforeEach(async () => {
  await cliente.exec(`
    delete from linhas_pedido; delete from pedidos; delete from consentimentos_marketing;
    delete from contas_identidades; delete from contas;`);
});

const AGORA = new Date("2026-12-02T10:00:00Z");
const DEPOIS = new Date("2026-12-09T10:00:00Z");

const GOOGLE: IdentidadeAoEntrar = {
  fornecedor: "google",
  sujeito: "109876543210",
  email: "Cliente@Example.com",
  emailVerificado: true,
  nome: "Cliente de Teste",
};

async function entrar(identidade: IdentidadeAoEntrar = GOOGLE, agora = AGORA) {
  const resultado = await fonte.entrar(identidade, agora);
  if (!resultado.ok) throw new Error(`não entrou: ${resultado.erro}`);
  return resultado;
}

let numero = 0;
/** Um levantamento confirmado, com o email e a conta que o teste quiser. */
async function pedido(email: string, contaId: string | null, criadoEm: Date) {
  numero += 1;
  const sufixo = String(numero).padStart(4, "0");
  const id = `6f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b${sufixo}`;
  await db.insert(pedidos).values({
    id,
    /* O alfabeto da referência não tem 0, 1, I nem O (`FORMATO_REFERENCIA`). */
    referencia: `DAM-0212-KQZ${"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[numero % 32]}`,
    estado: "confirmado",
    criadoEm,
    confirmadoEm: criadoEm,
    levantamentoEm: new Date(criadoEm.getTime() + 3 * 86_400_000),
    clienteNome: "Cliente de Teste",
    clienteEmail: email,
    clienteTelefone: "+351911222333",
    contaId,
    totalCent: 1260,
    modoPagamento: "na-loja",
    chaveIdempotencia: `2b7e1516-28ae-4d2a-8f15-0a1b2c3d${sufixo}`,
    procura: "cliente de teste",
    deTeste: false,
  });
  await db.insert(linhasPedido).values({
    pedidoId: id, posicao: 0, produtoId: "nata", varianteId: "1", nome: "Pastel de nata",
    unidade: "un", quantidade: 6, precoUnitarioCent: 210, totalCent: 1260,
  });
}

describe("entrar", () => {
  it("a primeira vez cria a conta, com o email em minúsculas, e diz que é nova", async () => {
    const { conta, nova } = await entrar();
    expect(nova).toBe(true);
    expect(conta).toMatchObject({ email: "cliente@example.com", nome: "Cliente de Teste", marketingAceiteEm: null, respondeuCampanhas: false });
    expect(await db.select().from(contasIdentidades)).toEqual([
      expect.objectContaining({ fornecedor: "google", sujeito: GOOGLE.sujeito, contaId: conta.id, emailVerificado: true }),
    ]);
  });

  it("voltar a entrar dá a mesma conta, já não nova, e regista a entrada", async () => {
    const primeira = await entrar();
    const segunda = await entrar(GOOGLE, DEPOIS);
    expect(segunda.nova).toBe(false);
    expect(segunda.conta.id).toBe(primeira.conta.id);
    const [linha] = await db.select().from(contas);
    expect(linha.ultimaEntradaEm).toEqual(DEPOIS);
  });

  it("quem mudou de email no Google continua na mesma conta, e a conta fica com o email novo", async () => {
    const primeira = await entrar();
    const segunda = await entrar({ ...GOOGLE, email: "Novo@Example.com" }, DEPOIS);
    expect(segunda.conta.id).toBe(primeira.conta.id);
    expect(segunda.conta.email).toBe("novo@example.com");
    expect(await db.select().from(contas)).toHaveLength(1);
  });

  it("o email antigo fica livre: quem o tiver depois entra numa conta nova, sem ver os pedidos de antes", async () => {
    const antiga = await entrar();
    await pedido("cliente@example.com", antiga.conta.id, AGORA);
    await entrar({ ...GOOGLE, email: "novo@example.com" }, DEPOIS);
    const outra = await entrar({ ...GOOGLE, sujeito: "outra-pessoa" }, DEPOIS);
    expect(outra.conta.id).not.toBe(antiga.conta.id);
    expect(outra.nova).toBe(true);
    expect(await fonte.pedidos(outra.conta, 50)).toEqual([]);
  });

  it("se o email novo já é de outra conta, fica o antigo e as duas continuam separadas", async () => {
    const uma = await entrar();
    const outra = await entrar({ ...GOOGLE, sujeito: "outra-pessoa", email: "outra@example.com" });
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const depois = await entrar({ ...GOOGLE, email: "outra@example.com" }, DEPOIS);
    expect(depois.conta.id).toBe(uma.conta.id);
    expect(depois.conta.email).toBe("cliente@example.com");
    expect((await fonte.conta(outra.conta.id))?.email).toBe("outra@example.com");
    expect(aviso).toHaveBeenCalledWith(expect.stringContaining("[contas]"), uma.conta.id);
    aviso.mockRestore();
  });

  it("outra identidade com o mesmo email confirmado junta-se à mesma conta", async () => {
    const google = await entrar();
    const facebook = await entrar({ ...GOOGLE, fornecedor: "facebook", sujeito: "555", email: "cliente@example.com" }, DEPOIS);
    expect(facebook.conta.id).toBe(google.conta.id);
    expect(facebook.nova).toBe(false);
    expect(await db.select().from(contasIdentidades)).toHaveLength(2);
  });

  it("duas entradas ao mesmo tempo dão uma conta só", async () => {
    const [uma, outra] = await Promise.all([entrar(), entrar()]);
    expect(uma.conta.id).toBe(outra.conta.id);
    expect(await db.select().from(contas)).toHaveLength(1);
    expect(await db.select().from(contasIdentidades)).toHaveLength(1);
  });

  it.each([
    ["sem o email confirmado pelo fornecedor", { emailVerificado: false }],
    ["sem email nenhum", { email: null }],
    ["com um email que não é email", { email: "sem-arroba" }],
  ] as const)("recusa entrar %s, e não grava nada", async (_, mudanca) => {
    expect(await fonte.entrar({ ...GOOGLE, ...mudanca }, AGORA)).toEqual({ ok: false, erro: "email-por-confirmar" });
    expect(await db.select().from(contas)).toHaveLength(0);
  });

  it("um nome que o fornecedor não deu fica vazio, e não em branco", async () => {
    const { conta } = await entrar({ ...GOOGLE, nome: "  " });
    expect(conta.nome).toBeNull();
  });
});

describe("os pedidos da conta", () => {
  it("os que têm a conta e os feitos sem sessão com o mesmo email, os mais recentes primeiro", async () => {
    const { conta } = await entrar();
    await pedido("outra@example.com", conta.id, new Date("2026-12-03T10:00:00Z"));
    await pedido("CLIENTE@example.com", null, new Date("2026-12-04T10:00:00Z"));
    await pedido("cliente@example.com", null, new Date("2026-12-01T10:00:00Z"));
    const lidos = await fonte.pedidos(conta, 20);
    expect(lidos.map((p) => p.criadoEm.toISOString())).toEqual([
      "2026-12-04T10:00:00.000Z",
      "2026-12-03T10:00:00.000Z",
      "2026-12-01T10:00:00.000Z",
    ]);
  });

  it("não mostra o pedido de outra conta, mesmo com o mesmo email escrito", async () => {
    const { conta } = await entrar();
    const { conta: outra } = await entrar({ ...GOOGLE, sujeito: "999", email: "outra@example.com" });
    await pedido("cliente@example.com", outra.id, AGORA);
    expect(await fonte.pedidos(conta, 20)).toEqual([]);
  });

  it("não mostra os pedidos de outros emails", async () => {
    const { conta } = await entrar();
    await pedido("vizinho@example.com", null, AGORA);
    expect(await fonte.pedidos(conta, 20)).toEqual([]);
  });

  it("respeita o limite", async () => {
    const { conta } = await entrar();
    for (const dia of [1, 2, 3]) await pedido("cliente@example.com", null, new Date(`2026-12-0${dia}T10:00:00Z`));
    expect(await fonte.pedidos(conta, 2)).toHaveLength(2);
  });
});

describe("as campanhas", () => {
  const TEXTO = "Quero receber novidades e campanhas da Damira por email.";

  it("aceitar grava a data e o registo com o texto que se viu", async () => {
    const { conta } = await entrar();
    const depois = await fonte.mudarCampanhas(conta.id, { aceitar: true, texto: TEXTO, origem: "criar-conta" }, AGORA);
    expect(depois).toMatchObject({ marketingAceiteEm: AGORA, respondeuCampanhas: true });
    expect(await db.select().from(consentimentosMarketing)).toEqual([
      expect.objectContaining({ contaId: conta.id, aceitou: true, texto: TEXTO, origem: "criar-conta", em: AGORA }),
    ]);
  });

  it("dizer que não também conta como resposta, e não aceita nada", async () => {
    const { conta } = await entrar();
    const depois = await fonte.mudarCampanhas(conta.id, { aceitar: false, texto: TEXTO, origem: "criar-conta" }, AGORA);
    expect(depois).toMatchObject({ marketingAceiteEm: null, respondeuCampanhas: true });
  });

  it("aceitar outra vez guarda a data do primeiro sim; retirar apaga-a e fica no registo", async () => {
    const { conta } = await entrar();
    await fonte.mudarCampanhas(conta.id, { aceitar: true, texto: TEXTO, origem: "criar-conta" }, AGORA);
    const outraVez = await fonte.mudarCampanhas(conta.id, { aceitar: true, texto: TEXTO, origem: "conta" }, DEPOIS);
    expect(outraVez?.marketingAceiteEm).toEqual(AGORA);
    const retirado = await fonte.mudarCampanhas(conta.id, { aceitar: false, texto: "", origem: "conta" }, DEPOIS);
    expect(retirado?.marketingAceiteEm).toBeNull();
    const registo = await db.select().from(consentimentosMarketing).where(eq(consentimentosMarketing.contaId, conta.id));
    expect(registo.map((r) => r.aceitou)).toEqual([true, true, false]);
  });
});
