import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { dadosDoEmail } from "@/lib/emails/emissor";
import { escreverEmail } from "@/lib/emails/modelos";
import { CASA_EXEMPLO } from "@/lib/emails/exemplo";
import { talaoDoPedido } from "@/lib/talao";
import { faltaParaEntregarCent, entregaGratis } from "@/lib/entregas";
import { TZDate } from "@date-fns/tz";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { casa, emailsPorEnviar, linhasPedido, pedidos, produtos, variantes, vagas } from "@/db/esquema";
import { loteEmTransacao } from "@/db/lote";
import { catalogoDeTeste } from "@/db/teste";
import { montarFonteBd, type OpcoesDaFonteBd } from "./bd";
import { expirarPedido, type LeituraDoPedido } from "./bd-pedidos";
import { comExemplo, fonteDoAmbiente } from "./exemplo";
import { PRAZO_DA_RESPOSTA_MS, PRAZO_DO_PEDIDO_MS } from "./regras";
import type { VagaOcupada } from "@/lib/horarios";
import { FORMATO_REFERENCIA, type EntradaPedido } from "./tipos";
import { DESTINO_PEDIDOS } from "@/lib/pedidos";
import { BOLO_DE_TESTE } from "./fontes-de-teste";

/**
 * # Os pedidos da loja na base de dados (#29, #41)
 *
 * O mesmo cenário dos testes do `criarPedido` dos JSON (`dados.test.ts` › criar o
 * pedido) — a mesma segunda-feira, o mesmo kit, o mesmo total —, contra um
 * PGlite com o catálogo importado. E o que só a base de dados garante: a última
 * vaga com uma leitura desatualizada, os limites por IP e por email, a limpeza
 * às 48 horas (e a dos pendentes do Stripe, aos 31 minutos) e o `de_teste`.
 *
 * Os produtos importados não têm tempos de produção (a casa ainda não os deu):
 * como no site, quem os dá é o modo de teste (`comExemplo`).
 */

const modelo = await catalogoDeTeste();
afterAll(() => modelo.fechar());

/* Segunda, 5 de outubro de 2026, às 10h00 de Lisboa. O Kit Premium de exemplo
   leva 2 dias de cozinha: o primeiro levantamento é quarta às 7h30. */
const AGORA = new TZDate(2026, 9, 5, 10, 0, "Europe/Lisbon");
const QUARTA_7H30 = new TZDate(2026, 9, 7, 7, 30, "Europe/Lisbon");
const QUINTA_7H30 = new TZDate(2026, 9, 8, 7, 30, "Europe/Lisbon");
const CONTEXTO = { agora: AGORA, ip: "203.0.113.1", contaId: null };
const EM_TESTE = { LOJA_EM_TESTE: "1" };

let chaves = 0;
/* Uma chave de idempotência nova a cada chamada: cada uma é um pedido novo. */
const novaChave = () => `4f1b2c3d-1111-4222-8333-${String(++chaves).padStart(12, "0")}`;

const entrada = (alteracoes: Partial<EntradaPedido> = {}): EntradaPedido => ({
  linhas: [{ produtoId: "festa-premium", varianteId: "20", quantidade: 1 }],
  levantamentoEm: QUARTA_7H30.toISOString(),
  cliente: { nome: "Márcia de Teste", email: "teste@example.com", telefone: "+351912345678" },
  chaveIdempotencia: novaChave(),
  armadilha: "",
  ...alteracoes,
});

/* O relógio das leituras sem `agora` (a `ocupacao`, que corre a limpeza). */
let relogio: Date = AGORA;
beforeEach(() => {
  relogio = AGORA;
});
afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * A fonte da base de dados com a leitura do modo de teste — como o site a monta
 * —, e com o que cada teste quiser trocar na leitura: o limite por vaga, ou uma
 * ocupação desatualizada.
 */
async function montar(
  troca: { limitePorVaga?: number | null; ocupacao?: (desde: Date, ate: Date) => Promise<VagaOcupada[]> } = {},
  opcoes: Partial<OpcoesDaFonteBd> = {},
) {
  const { db } = await modelo.copia();
  const fonte = montarFonteBd(db, loteEmTransacao(db), {
    deTeste: true,
    leitura: () => leitura,
    relogio: () => relogio,
    ...opcoes,
  });
  const exemplo = comExemplo(fonte, EM_TESTE);
  const leitura: LeituraDoPedido = {
    listarProdutos: exemplo.listarProdutos,
    definicoesLoja: fonte.definicoesLoja,
    opcoesDoBolo: fonte.opcoesDoBolo,
    /* Sem os pedidos de exemplo do calendário: cada teste sabe o que ocupa. */
    ocupacao: troca.ocupacao ?? fonte.ocupacao,
    async configuracaoDaCasa() {
      const config = await exemplo.configuracaoDaCasa();
      return "limitePorVaga" in troca ? { ...config, limitePorVaga: troca.limitePorVaga! } : config;
    },
  };
  return { fonte, db };
}

/* O produto passa a «Necessita de confirmação da loja», como a gerente o marca. */
const pedeConfirmacao = (db: Awaited<ReturnType<typeof montar>>["db"], id = "festa-premium") =>
  db.update(produtos).set({ pedeConfirmacao: true }).where(eq(produtos.id, id));

/**
 * Um pendente do Stripe, como os que ficaram de antes. ⚠️ O site já não os cria
 * (o pagamento online dorme, `pedidos.md`), mas a limpeza dos 31 minutos
 * continua a existir para eles: cria-se o pedido e passa-se a linha ao desenho
 * do Stripe.
 */
async function pendenteDoStripe(montada: Awaited<ReturnType<typeof montar>>, alteracoes: Partial<EntradaPedido> = {}) {
  const pedido = await criado(await montada.fonte.criarPedido(entrada(alteracoes), CONTEXTO));
  await montada.db
    .update(pedidos)
    .set({ estado: "pendente", modoPagamento: "total", confirmadoEm: null })
    .where(eq(pedidos.id, pedido.id));
  return pedido;
}

const criado = async (resultado: Awaited<ReturnType<Awaited<ReturnType<typeof montar>>["fonte"]["criarPedido"]>>) => {
  if (!resultado.ok) throw new Error(`devia ter criado o pedido: ${resultado.erro}`);
  return resultado.pedido;
};

describe("criar o pedido", () => {
  it.each([false, true])("guarda os emails da criação no mesmo lote (por confirmar: %s)", async (porConfirmar) => {
    const { fonte, db } = await montar();
    if (porConfirmar) await pedeConfirmacao(db);
    const dados = entrada();
    const pedido = await criado(await fonte.criarPedido(dados, CONTEXTO));
    await fonte.criarPedido(dados, CONTEXTO);
    const emails = await db.select().from(emailsPorEnviar);
    expect(emails).toHaveLength(2);
    expect(emails).toEqual(expect.arrayContaining([
      expect.objectContaining({ pedidoId: pedido.id, modelo: porConfirmar ? "criado-por-confirmar-cliente" : "criado-confirmado-cliente", destinatario: "teste@example.com", criadoEm: AGORA, enviadoEm: null, tentativas: 0 }),
      expect.objectContaining({ pedidoId: pedido.id, modelo: "criado-loja", enviadoEm: null }),
    ]));
    expect(emails.find((e) => e.modelo === "criado-loja")?.destinatario).toBe(DESTINO_PEDIDOS);
  });

  it("se não pode guardar a notificação, não deixa um pedido nem meia reserva", async () => {
    const { fonte, db } = await montar();
    await db.execute(sql`create function recusar_email() returns trigger language plpgsql as $$ begin raise exception 'fila indisponível'; end $$`);
    await db.execute(sql`create trigger recusar_email before insert on emails_por_enviar for each row execute function recusar_email()`);
    await expect(fonte.criarPedido(entrada(), CONTEXTO)).rejects.toThrow();
    expect(await db.select().from(pedidos)).toHaveLength(0);
    expect(await db.select().from(linhasPedido)).toHaveLength(0);
    expect(await db.select().from(vagas)).toHaveLength(0);
    expect(await fonte.versaoPedidos()).toBe(0);
  });
  it("cria o pedido confirmado, a pagar na loja, com o total do servidor, e guarda-o como a fonte dos JSON", async () => {
    const { fonte, db } = await montar();
    const pedido = await criado(await fonte.criarPedido(entrada(), CONTEXTO));

    expect(pedido).toMatchObject({
      estado: "confirmado",
      // 335,00 €, sem desconto: desligou a 09/12. Ler de volta o mesmo prova que passa o CHECK
      // da 0013; com o desconto gravado, prova-o o `esquema-pedidos.test.ts`.
      totalCent: 33500,
      descontoPercentagem: 0,
      descontoCent: 0,
      modoPagamento: "na-loja",
      pagoOnlineCent: 0,
      confirmadoEm: AGORA,
      expiraEm: null,
    });
    expect(pedido.referencia).toMatch(FORMATO_REFERENCIA);
    expect(pedido.referencia.startsWith("DAM-0510-")).toBe(true);
    expect(pedido.linhas[0]).toMatchObject({ nome: "Kit Premium", variante: "20 pessoas", precoUnitarioCent: 33500 });

    /* O que se lê de volta é exatamente o que se devolveu. */
    expect(await fonte.pedidoPorReferencia(pedido.referencia)).toEqual(pedido);

    const [linha] = await db.select().from(pedidos);
    expect(linha).toMatchObject({ deTeste: true, ip: "203.0.113.1", procura: `marcia de teste ${pedido.referencia.toLowerCase()}` });
  });

  it("ocupa a vaga e sobe a versão do painel, no mesmo lote", async () => {
    const { fonte, db } = await montar();
    await criado(await fonte.criarPedido(entrada(), CONTEXTO));
    expect(await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([{ inicio: QUARTA_7H30, pedidos: 1 }]);
    const [{ versao }] = await db.select({ versao: casa.versaoPedidos }).from(casa);
    expect(versao).toBe(1);
  });

  it("a referência leva o dia de Lisboa, não o de UTC", async () => {
    const { fonte } = await montar();
    // 23h30 UTC de segunda já é 00h30 de terça em Lisboa
    const agora = new Date("2026-10-05T23:30:00Z");
    const pedido = await criado(
      await fonte.criarPedido(entrada({ levantamentoEm: QUINTA_7H30.toISOString() }), { ...CONTEXTO, agora }),
    );
    expect(pedido.referencia.startsWith("DAM-0610-")).toBe(true);
  });

  it("a mesma chave devolve o mesmo pedido, e não ocupa duas vagas", async () => {
    const { fonte, db } = await montar();
    const pedido = entrada();
    const [primeiro, segundo] = await Promise.all([
      fonte.criarPedido(pedido, CONTEXTO),
      fonte.criarPedido(pedido, CONTEXTO),
    ]);
    expect((await criado(segundo)).id).toBe((await criado(primeiro)).id);
    expect(await db.select().from(pedidos)).toHaveLength(1);
    expect(await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([{ inicio: QUARTA_7H30, pedidos: 1 }]);
  });

  it("sem os tempos da casa nem o modo de teste, responde indisponível em vez de inventar", async () => {
    const { db } = await modelo.copia();
    const crua = montarFonteBd(db, loteEmTransacao(db), { deTeste: false });
    expect(await crua.criarPedido(entrada(), CONTEXTO)).toEqual({ ok: false, erro: "indisponivel" });
    expect(await db.select().from(pedidos)).toHaveLength(0);
  });

  it("recusa o que a fonte dos JSON recusa, sem gravar nada", async () => {
    const { fonte, db } = await montar();
    expect(await fonte.criarPedido(entrada({ armadilha: "x" }), CONTEXTO)).toEqual({ ok: false, erro: "recusado" });
    expect(
      await fonte.criarPedido(
        { ...entrada(), linhas: [{ produtoId: "festa-premium", varianteId: "20", quantidade: 1, preco: 1 }] },
        CONTEXTO,
      ),
    ).toEqual({ ok: false, erro: "dados-invalidos" });
    const terca = new TZDate(2026, 9, 6, 7, 30, "Europe/Lisbon").toISOString();
    expect(await fonte.criarPedido(entrada({ levantamentoEm: terca }), CONTEXTO)).toEqual({
      ok: false,
      erro: "indisponivel",
    });
    expect(await db.select().from(pedidos)).toHaveLength(0);
  });

  it("recusa a loja em pausa", async () => {
    const { fonte } = await montar();
    await fonte.pausarLoja(new Date(AGORA.getTime() + 30 * 60_000), { sessao: sessaoDeTeste, papel: "funcionario", agora: AGORA });
    expect(await fonte.criarPedido(entrada(), CONTEXTO)).toEqual({ ok: false, erro: "loja-em-pausa" });
  });

  it("um produto que necessita de confirmação: nasce por confirmar, com 48 h para a casa responder", async () => {
    const montada = await montar();
    await pedeConfirmacao(montada.db);
    const pedido = await criado(await montada.fonte.criarPedido(entrada(), CONTEXTO));
    expect(pedido).toMatchObject({
      estado: "por-confirmar",
      modoPagamento: "na-loja",
      totalCent: 33500,
      descontoCent: 0,
      confirmadoEm: null,
      expiraEm: new Date(AGORA.getTime() + 48 * 3_600_000),
    });
    /* Ocupa a vaga, como um confirmado (`pedidos.md` › Confirmar). */
    expect(await montada.fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([{ inicio: QUARTA_7H30, pedidos: 1 }]);
    expect(await montada.fonte.pedidoPorReferencia(pedido.referencia)).toEqual(pedido);
  });

  it("basta um produto para o pedido inteiro esperar", async () => {
    const montada = await montar();
    await pedeConfirmacao(montada.db, "box-aniversario");
    const pedido = await criado(
      await montada.fonte.criarPedido(
        entrada({
          linhas: [
            { produtoId: "festa-premium", varianteId: "20", quantidade: 1 },
            { produtoId: "box-aniversario", varianteId: "unica", quantidade: 1 },
          ],
        }),
        CONTEXTO,
      ),
    );
    expect(pedido.estado).toBe("por-confirmar");
    expect(await montada.db.select().from(pedidos)).toHaveLength(1);
  });

  it("o bolo por medida grava a linha com o preço por saber, e o total só da parte conhecida", async () => {
    const { fonte, db } = await montar();
    const pedido = await criado(
      await fonte.criarPedido(
        entrada({
          /* O bolo por medida leva cinco dias de cozinha: a quarta seguinte chega. */
          levantamentoEm: new TZDate(2026, 9, 14, 7, 30, "Europe/Lisbon").toISOString(),
          linhas: [
            { produtoId: "bolo-por-medida", varianteId: "unica", quantidade: 1, bolo: BOLO_DE_TESTE },
            { produtoId: "box-aniversario", varianteId: "unica", quantidade: 1 },
          ],
        }),
        CONTEXTO,
      ),
    );
    /* O total só da parte conhecida; o bolo entra quando a gerente fixar o preço. */
    expect(pedido).toMatchObject({ estado: "por-confirmar", totalCent: 3500, descontoPercentagem: 0, descontoCent: 0 });
    const linhas = await db.select().from(linhasPedido);
    expect(linhas.map((l) => [l.produtoId, l.precoUnitarioCent, l.totalCent])).toEqual([
      ["bolo-por-medida", null, null],
      ["box-aniversario", 3500, 3500],
    ]);
    expect(await fonte.pedidoPorReferencia(pedido.referencia)).toEqual(pedido);
  });

  it("confere o bolo contra as opções que a gerente gravou (#152), e escreve os nomes dela", async () => {
    const { fonte, db } = await montar();
    const gerente = { sessao: sessaoDeTeste, papel: "gerente" as const, agora: AGORA };
    const opcoes = await fonte.opcoesDoBolo();
    const linhas = [{ produtoId: "bolo-por-medida", varianteId: "unica", quantidade: 1, bolo: BOLO_DE_TESTE }];
    const levantamentoEm = new TZDate(2026, 9, 14, 7, 30, "Europe/Lisbon").toISOString();

    /* A Red Velvet desligada: o pedido é recusado, e nada fica gravado. */
    await fonte.guardarOpcoesDoBolo(
      { ...opcoes, massas: opcoes.massas.map((m) => (m.id === "red-velvet" ? { ...m, ativa: false } : m)) },
      gerente,
    );
    expect(await fonte.criarPedido(entrada({ levantamentoEm, linhas }), CONTEXTO)).toMatchObject({
      ok: false,
      erro: "artigo-invalido",
    });
    expect(await db.select().from(pedidos)).toHaveLength(0);

    /* Ligada outra vez, com outro nome: a linha do pedido leva o nome gravado. */
    await fonte.guardarOpcoesDoBolo(
      { ...opcoes, massas: opcoes.massas.map((m) => (m.id === "red-velvet" ? { ...m, nome: "Red Velvet da casa" } : m)) },
      gerente,
    );
    await criado(await fonte.criarPedido(entrada({ levantamentoEm, linhas }), CONTEXTO));
    const [linha] = await db.select().from(linhasPedido);
    expect(linha.escolhas.some((texto) => texto.includes("Red Velvet da casa"))).toBe(true);
  });

  it("sem o modo de teste, grava o pedido como verdadeiro", async () => {
    const { fonte, db } = await montar({}, { deTeste: false });
    await criado(await fonte.criarPedido(entrada(), CONTEXTO));
    const [linha] = await db.select().from(pedidos);
    expect(linha.deTeste).toBe(false);
  });
});

describe("ao kg, encomendado à unidade sem peso (03/12)", () => {
  const emUnidades = (db: Awaited<ReturnType<typeof montar>>["db"]) => db.update(produtos)
    .set({ encomendaEm: "un", quantidadeMinima: 2, multiplo: 1 }).where(eq(produtos.id, "vegan-tarte-de-maca"));
  const linha = (quantidade: number) => ({ produtoId: "vegan-tarte-de-maca", varianteId: "unica", quantidade });
  const comPreco = { produtoId: "festa-premium", varianteId: "20", quantidade: 1 };

  it("grava dez unidades sem peso nem total, e o total só da parte conhecida", async () => {
    const { fonte, db } = await montar();
    await emUnidades(db);
    const pedido = await criado(await fonte.criarPedido(entrada({ linhas: [linha(10), comPreco] }), CONTEXTO));
    expect(pedido).toMatchObject({ estado: "confirmado", totalCent: 33500, descontoCent: 0 });
    expect(pedido.linhas[0]).toMatchObject({ unidade: "kg", quantidade: 10, unidades: 10, precoUnitarioCent: 1700, totalCent: null });
    const [gravada] = await db.select().from(linhasPedido).where(eq(linhasPedido.posicao, 0));
    expect(gravada).toMatchObject({ quantidade: 10, unidades: 10, totalCent: null, precoUnitarioCent: 1700 });
    const lido = await fonte.pedidoPorReferencia(pedido.referencia);
    expect(lido?.linhas[0]).toMatchObject({ unidades: 10, totalCent: null });
    const talao = talaoDoPedido(pedido, { agora: AGORA, fundo: "bloco" }).map(l => l.texto).join("\n");
    expect(talao).toContain("10 un.");
    expect(talao).toContain("VENDA AO KG - PESAR E COBRAR PELO PESO REAL");
    expect(talao).not.toContain("≈");
    const fila = await db.select().from(emailsPorEnviar);
    for (const modelo of ["criado-confirmado-cliente", "criado-loja"] as const) {
      const l = fila.find(l => l.modelo === modelo)!;
      expect(l).toBeDefined();
      const dados = dadosDoEmail(pedido, l, { agora: AGORA, modoDeTeste: true });
      if ("saltar" in dados) throw new Error(dados.saltar);
      expect(dados.faltamPrecos).toBe(false);
      const email = escreverEmail(modelo, dados, CASA_EXEMPLO, "pt");
      for (const corpo of [email.texto, email.html]) {
        expect(corpo).toContain("10 un.");
        expect(corpo).toContain("Pesa-se na loja");
        expect(corpo).toContain("17,00");
        expect(corpo).toContain("335,00");
        expect(corpo).not.toContain("≈");
      }
    }

  });
  it("só com unidades confirma sem inventar valor, e o email não promete zero euros", async () => {
    const { fonte, db } = await montar();
    await emUnidades(db);
    const pedido = await criado(await fonte.criarPedido(entrada({ linhas: [linha(10)] }), CONTEXTO));
    expect(pedido).toMatchObject({ estado: "confirmado", totalCent: 0, descontoCent: 0 });
    const fila = await db.select().from(emailsPorEnviar);
    const dados = dadosDoEmail(pedido, fila.find(l => l.modelo === "criado-confirmado-cliente")!, { agora: AGORA, modoDeTeste: true });
    if ("saltar" in dados) throw new Error(dados.saltar);
    const email = escreverEmail("criado-confirmado-cliente", dados, CASA_EXEMPLO, "pt");
    for (const corpo of [email.texto, email.html]) {
      expect(corpo).toContain("A calcular na loja");
      expect(corpo).toContain("10 un.");
      expect(corpo).not.toContain("0,00");
    }
  });
  it("confirma e reagenda sem transformar unidades em kg ou fixar-lhes um valor", async () => {
    const { fonte, db } = await montar();
    await emUnidades(db);
    await pedeConfirmacao(db, "vegan-tarte-de-maca");
    const pedido = await criado(await fonte.criarPedido(entrada({ linhas: [linha(10), comPreco] }), CONTEXTO));
    const ctx = { sessao: sessaoDeTeste, papel: "gerente" as const, agora: AGORA };
    const confirmado = await fonte.responderPedido(pedido.id, { precos: [], levantamentoEm: null }, ctx);
    expect(confirmado).toMatchObject({ ok: true, valor: { estado: "confirmado", totalCent: 33500 } });
    const reagendado = await fonte.reagendarPedido(pedido.id, QUINTA_7H30.toISOString(), ctx);
    expect(reagendado.ok).toBe(true);
    const lido = await fonte.pedidoPorReferencia(pedido.referencia);
    expect(lido?.linhas[0]).toMatchObject({ unidades: 10, totalCent: null, quantidade: 10 });
    expect(lido?.totalCent).toBe(33500);
  });
  it("fixar o preço do kg numa proposta não inventa o valor de dez unidades", async () => {
    const { fonte, db } = await montar();
    await emUnidades(db);
    await db.update(variantes).set({ precoCent: null }).where(eq(variantes.produtoId, "vegan-tarte-de-maca"));
    const pedido = await criado(await fonte.criarPedido(entrada({ linhas: [linha(10), comPreco] }), CONTEXTO));
    expect(pedido.estado).toBe("por-confirmar");
    const r = await fonte.responderPedido(pedido.id, { precos: [{ posicao: 0, precoUnitarioCent: 1700 }], levantamentoEm: null }, { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA });
    expect(r).toMatchObject({ ok: true, valor: { estado: "a-aguardar-aceite", totalCent: 33500, descontoCent: 0 } });
    const lido = await fonte.pedidoPorReferencia(pedido.referencia);
    expect(lido?.linhas[0]).toMatchObject({ unidades: 10, quantidade: 10, precoUnitarioCent: 1700, totalCent: null, precoDaProposta: true });
    const [gravada] = await db.select().from(linhasPedido).where(eq(linhasPedido.posicao, 0));
    expect(gravada.totalCent).toBeNull();
  });
  it("recusa meia unidade, e o mínimo e o passo contam unidades", async () => {
    const { fonte, db } = await montar();
    await emUnidades(db);
    for (const [quantidade, erro] of [[1, "abaixo-do-minimo"], [2.5, "fora-do-multiplo"], [3, null]] as const) {
      const r = await fonte.cotarCesto([linha(quantidade)]);
      if (!r.ok) throw new Error("cotação inválida");
      expect(r.cotacao.linhas[0]).toMatchObject({ erro, totalCent: null });
    }
  });
  it("não ajuda a passar o mínimo da loja nem os 20 € da entrega", async () => {
    const { fonte, db } = await montar();
    await emUnidades(db);
    await db.update(casa).set({ valorMinimoCent: 2000 });
    expect(await fonte.criarPedido(entrada({ linhas: [linha(10)] }), CONTEXTO)).toMatchObject({ ok: false, erro: "abaixo-do-minimo-da-loja" });
    await db.update(casa).set({ valorMinimoCent: null });
    const r = await fonte.cotarCesto([linha(10)]);
    if (!r.ok) throw new Error("cotação inválida");
    expect(r.cotacao).toMatchObject({ subtotalCent: 0, totalCent: 0, semPreco: 0 });
    expect(faltaParaEntregarCent(r.cotacao)).toBe(2000);
    expect(entregaGratis(r.cotacao.subtotalCent)).toBe(false);
    expect(await fonte.criarPedido(entrada({ linhas: [linha(10)], entrega: { rua: "Rua de teste", porta: "1", codigoPostal: "4445-001", localidade: "Ermesinde" } }), CONTEXTO)).toMatchObject({ ok: false, erro: "entrega-abaixo-do-minimo" });
  });
  it("os limites de 20 e 200 euros só contam os valores conhecidos", async () => {
    const { fonte, db } = await montar();
    await emUnidades(db);
    for (const [precoCent, falta, gratis] of [[1999, 1, false], [19999, 0, false], [20000, 0, true]] as const) {
      await db.update(variantes).set({ precoCent }).where(eq(variantes.produtoId, "festa-premium"));
      const r = await fonte.cotarCesto([linha(1000), comPreco]);
      if (!r.ok) throw new Error("cotação inválida");
      expect(r.cotacao.subtotalCent).toBe(precoCent);
      expect(faltaParaEntregarCent(r.cotacao)).toBe(falta);
      expect(entregaGratis(r.cotacao.subtotalCent)).toBe(gratis);
    }
  });
  it("ao quilo mantém a conta de hoje", async () => {
    const { fonte } = await montar();
    const pedido = await criado(await fonte.criarPedido(entrada({ linhas: [linha(1.5)] }), CONTEXTO));
    expect(pedido.linhas[0]).toMatchObject({ unidade: "kg", quantidade: 1.5, totalCent: 2550 });
    expect(pedido.totalCent).toBe(2550);
    expect(pedido.linhas[0].unidades ?? null).toBeNull();
  });
});

describe("a última vaga decide-a a base de dados (regra 5)", () => {
  it("com limite 1, a segunda é recusada", async () => {
    const { fonte } = await montar({ limitePorVaga: 1 });
    await criado(await fonte.criarPedido(entrada(), CONTEXTO));
    expect(await fonte.criarPedido(entrada(), CONTEXTO)).toEqual({ ok: false, erro: "vaga-cheia" });
  });

  it("e recusa-a mesmo quando a leitura de antes dizia que havia vaga", async () => {
    /* Dois clientes ao mesmo tempo: os dois leram a vaga livre. O motor de
       horários deixa passar os dois; o `CHECK` deixa passar um. */
    const { fonte, db } = await montar({ limitePorVaga: 1, ocupacao: async () => [] });
    await criado(await fonte.criarPedido(entrada(), CONTEXTO));
    expect(await fonte.criarPedido(entrada(), CONTEXTO)).toEqual({ ok: false, erro: "vaga-cheia" });
    /* E o lote caiu inteiro: nem pedido, nem linhas, nem meia reserva. */
    expect(await db.select().from(pedidos)).toHaveLength(1);
    const [vaga] = await db.select().from(vagas);
    expect(vaga).toMatchObject({ ocupadas: 1, limite: 1 });
  });
});

describe("os limites de criar pedidos", () => {
  it("três em curso do mesmo email, e o quarto é recusado", async () => {
    const { fonte, db } = await montar({ limitePorVaga: null });
    for (let i = 0; i < 3; i++) {
      await criado(await fonte.criarPedido(entrada(), { ...CONTEXTO, ip: `203.0.113.${i + 10}` }));
    }
    expect(await fonte.criarPedido(entrada(), { ...CONTEXTO, ip: "203.0.113.99" })).toEqual({
      ok: false,
      erro: "demasiados-pedidos",
    });
    expect(await db.select().from(pedidos)).toHaveLength(3);
  });

  it("cinco em curso do mesmo IP, e o sexto é recusado - sem IP, não conta", async () => {
    const { fonte } = await montar({ limitePorVaga: null });
    const de = (i: number) => entrada({ cliente: { nome: "Outro", email: `c${i}@example.com`, telefone: "+351912345678" } });
    for (let i = 0; i < 5; i++) await criado(await fonte.criarPedido(de(i), CONTEXTO));
    expect(await fonte.criarPedido(de(5), CONTEXTO)).toEqual({ ok: false, erro: "demasiados-pedidos" });
    await criado(await fonte.criarPedido(de(6), { ...CONTEXTO, ip: null }));
  });

  it("os por confirmar contam, e os que expiraram deixam de contar", async () => {
    const montada = await montar({ limitePorVaga: null });
    await pedeConfirmacao(montada.db);
    for (let i = 0; i < 3; i++) await criado(await montada.fonte.criarPedido(entrada(), CONTEXTO));
    expect(await montada.fonte.criarPedido(entrada(), CONTEXTO)).toEqual({ ok: false, erro: "demasiados-pedidos" });
    const depois = new Date(AGORA.getTime() + PRAZO_DA_RESPOSTA_MS);
    await criado(
      await montada.fonte.criarPedido(entrada({ levantamentoEm: new TZDate(2026, 9, 9, 7, 30, "Europe/Lisbon").toISOString() }), {
        ...CONTEXTO,
        agora: depois,
      }),
    );
  });

  it("um entregue ou um cancelado deixa de contar", async () => {
    const { fonte, db } = await montar({ limitePorVaga: null });
    const feitos = [];
    for (let i = 0; i < 3; i++) feitos.push(await criado(await fonte.criarPedido(entrada(), CONTEXTO)));
    await db.update(pedidos).set({ estado: "entregue", entregueEm: AGORA }).where(eq(pedidos.id, feitos[0].id));
    await criado(await fonte.criarPedido(entrada(), CONTEXTO));
  });
});

describe("a limpeza: o por confirmar expira às 48 horas, e nem um segundo antes", () => {
  it("às 47 h 59 min 59 s continua à espera; às 48 h certas expira, com a causa, e liberta a vaga", async () => {
    const montada = await montar();
    await pedeConfirmacao(montada.db);
    const { fonte, db } = montada;
    const pedido = await criado(await fonte.criarPedido(entrada(), CONTEXTO));

    relogio = new Date(AGORA.getTime() + PRAZO_DA_RESPOSTA_MS - 1000);
    expect(await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([{ inicio: QUARTA_7H30, pedidos: 1 }]);
    expect((await fonte.pedidoPorReferencia(pedido.referencia))?.estado).toBe("por-confirmar");

    /* `agora >= expiraEm` já está expirado (`pedidos.md` › Expirar às 48 horas). */
    relogio = new Date(AGORA.getTime() + PRAZO_DA_RESPOSTA_MS);
    expect(await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([]);
    expect(await fonte.pedidoPorReferencia(pedido.referencia)).toMatchObject({
      estado: "expirado",
      causaExpiracao: "sem-resposta-da-casa",
    });
    const [{ versao }] = await db.select({ versao: casa.versaoPedidos }).from(casa);
    expect(versao).toBe(2);
  });

  it("um confirmado nunca expira, por mais tempo que passe", async () => {
    const { fonte } = await montar();
    const pedido = await criado(await fonte.criarPedido(entrada(), CONTEXTO));
    relogio = new Date(AGORA.getTime() + 30 * 24 * 3_600_000);
    await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30);
    expect((await fonte.pedidoPorReferencia(pedido.referencia))?.estado).toBe("confirmado");
  });

  it("criar um pedido também limpa: a vaga do que expirou fica livre", async () => {
    /* A vaga lê-se direto da tabela: a `ocupacao` também limpa, e esconderia
       uma limpeza que o `criarPedido` não fez. */
    const montada = await montar();
    await pedeConfirmacao(montada.db);
    await criado(await montada.fonte.criarPedido(entrada(), CONTEXTO));
    const depois = new Date(AGORA.getTime() + PRAZO_DA_RESPOSTA_MS);
    await criado(
      await montada.fonte.criarPedido(entrada({ levantamentoEm: new TZDate(2026, 9, 9, 7, 30, "Europe/Lisbon").toISOString() }), {
        ...CONTEXTO,
        agora: depois,
      }),
    );
    const [vaga] = await montada.db.select().from(vagas).where(eq(vagas.inicio, QUARTA_7H30));
    expect(vaga.ocupadas).toBe(0);
  });
});

describe("a limpeza dos pendentes do Stripe: aos 31 minutos, e nem um segundo antes", () => {
  it("aos 30 min 59 s continua a ocupar; aos 31 min 1 s expira e liberta a vaga", async () => {
    const montada = await montar();
    const { fonte, db } = montada;
    const pedido = await pendenteDoStripe(montada);

    relogio = new Date(AGORA.getTime() + 30 * 60_000 + 59_000);
    expect(await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([{ inicio: QUARTA_7H30, pedidos: 1 }]);
    expect((await fonte.pedidoPorReferencia(pedido.referencia))?.estado).toBe("pendente");

    relogio = new Date(AGORA.getTime() + 31 * 60_000 + 1000);
    expect(await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([]);
    expect((await fonte.pedidoPorReferencia(pedido.referencia))?.estado).toBe("expirado");
    const [vaga] = await db.select().from(vagas).where(eq(vagas.inicio, QUARTA_7H30));
    expect(vaga.ocupadas).toBe(0);
  });

  it("descontar duas vezes não desconta duas vezes", async () => {
    const montada = await montar();
    const { fonte, db } = montada;
    await pendenteDoStripe(montada);
    relogio = new Date(AGORA.getTime() + 40 * 60_000);
    await Promise.all([fonte.ocupacao(QUARTA_7H30, QUARTA_7H30), fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)]);
    const [vaga] = await db.select().from(vagas);
    expect(vaga.ocupadas).toBe(0);
    /* Uma subida da versão para criar, outra para expirar — e não três. */
    const [{ versao }] = await db.select({ versao: casa.versaoPedidos }).from(casa);
    expect(versao).toBe(2);
  });

  it("criar um pedido também limpa: a vaga do abandonado volta a estar livre", async () => {
    const montada = await montar({ limitePorVaga: 1 });
    const { fonte } = montada;
    await pendenteDoStripe(montada);
    const depois = new Date(AGORA.getTime() + PRAZO_DO_PEDIDO_MS + 1000);
    await criado(await fonte.criarPedido(entrada(), { ...CONTEXTO, agora: depois }));
  });
});

describe("se a limpeza falhar, o site continua a vender", () => {
  /* Um contador abaixo do que a limpeza desconta: o `CHECK vagas_ocupadas` recusa
     a instrução inteira. É o que acontecia com um comando de lançamento que
     descontasse os pedidos de teste e os deixasse pendentes. */
  async function comALimpezaAFalhar() {
    const montada = await montar();
    await pendenteDoStripe(montada);
    await montada.db.update(vagas).set({ ocupadas: 0 }).where(eq(vagas.inicio, QUARTA_7H30));
    relogio = new Date(AGORA.getTime() + 40 * 60_000);
    return { ...montada, log: vi.spyOn(console, "error").mockImplementation(() => {}) };
  }

  it("a ocupação responde na mesma, e o pedido fica pendente até a limpeza voltar a passar", async () => {
    const { fonte, db, log } = await comALimpezaAFalhar();
    await expect(fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).resolves.toEqual([]);
    const [pedido] = await db.select({ estado: pedidos.estado }).from(pedidos);
    expect(pedido.estado).toBe("pendente");
    expect(log).toHaveBeenCalledOnce();
  });

  it("criar um pedido também continua a funcionar", async () => {
    const { fonte } = await comALimpezaAFalhar();
    const depois = new Date(AGORA.getTime() + 40 * 60_000);
    await criado(await fonte.criarPedido(entrada({ levantamentoEm: QUINTA_7H30.toISOString() }), { ...CONTEXTO, agora: depois }));
  });

  it("o log diz a regra que falhou, e nunca a mensagem do erro, que traz os parâmetros", async () => {
    const { fonte, log } = await comALimpezaAFalhar();
    await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30);
    const escrito = log.mock.calls.flat().map(String).join(" ");
    expect(escrito).toContain("vagas_ocupadas");
    expect(escrito).not.toContain("update pedidos");
    expect(log.mock.calls[0]).toHaveLength(1);
  });
});

describe("expirar um pedido pelo id", () => {
  it("expira esse e só esse, e liberta a vaga dele, antes de passar o prazo", async () => {
    const montada = await montar();
    const { fonte, db } = montada;
    const este = await pendenteDoStripe(montada);
    const outro = await pendenteDoStripe(montada, { levantamentoEm: QUINTA_7H30.toISOString() });

    await expirarPedido(db, este.id);

    expect((await fonte.pedidoPorReferencia(este.referencia))?.estado).toBe("expirado");
    expect((await fonte.pedidoPorReferencia(outro.referencia))?.estado).toBe("pendente");
    expect(await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([]);
    expect(await fonte.ocupacao(QUINTA_7H30, QUINTA_7H30)).toEqual([{ inicio: QUINTA_7H30, pedidos: 1 }]);
  });

  it("duas vezes só desconta uma, e um pedido pago não se expira", async () => {
    const montada = await montar();
    const { fonte, db } = montada;
    const este = await pendenteDoStripe(montada);
    await pendenteDoStripe(montada);
    await expirarPedido(db, este.id);
    await expirarPedido(db, este.id);
    expect(await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30)).toEqual([{ inicio: QUARTA_7H30, pedidos: 1 }]);

    const pago = await pendenteDoStripe(montada);
    await db.update(pedidos).set({ estado: "pago", pagoEm: AGORA }).where(eq(pedidos.id, pago.id));
    await expirarPedido(db, pago.id);
    expect((await fonte.pedidoPorReferencia(pago.referencia))?.estado).toBe("pago");
  });
});

describe("a referência que já existe", () => {
  /* Quatro letras: o `gerarReferencia` pede quatro números ao acaso. */
  const sorteios = (valor: number) => [valor, valor, valor, valor];

  it("tenta outra, e o pedido nasce na mesma, sem meia reserva da tentativa falhada", async () => {
    const { fonte, db } = await montar();
    const acaso = vi.spyOn(Math, "random");
    sorteios(0).forEach((n) => acaso.mockReturnValueOnce(n));
    const primeiro = await criado(await fonte.criarPedido(entrada(), CONTEXTO));

    [...sorteios(0), ...sorteios(0.5)].forEach((n) => acaso.mockReturnValueOnce(n));
    const segundo = await criado(await fonte.criarPedido(entrada(), CONTEXTO));

    expect(segundo.referencia).not.toBe(primeiro.referencia);
    expect(segundo.referencia).toMatch(FORMATO_REFERENCIA);
    const [vaga] = await db.select().from(vagas).where(eq(vagas.inicio, QUARTA_7H30));
    expect(vaga.ocupadas).toBe(2);
  });

  it("ao fim de cinco colisões desiste com um erro, em vez de ficar às voltas", async () => {
    const { fonte } = await montar();
    vi.spyOn(Math, "random").mockReturnValue(0);
    await criado(await fonte.criarPedido(entrada(), CONTEXTO));
    await expect(fonte.criarPedido(entrada(), CONTEXTO)).rejects.toThrow("referências seguidas");
  });
});

describe("a fonte que o site monta", () => {
  it("com DATABASE_URL e o modo de teste, o pedido confere-se com os tempos de exemplo e grava-se como de teste", async () => {
    const { db } = await modelo.copia();
    const fonte = fonteDoAmbiente({ ...EM_TESTE, DATABASE_URL: "postgres://teste" }, AGORA, (_endereco, opcoes) =>
      montarFonteBd(db, loteEmTransacao(db), opcoes),
    );
    /* Uma quinta sem pedidos de exemplo a encher a hora: a vista do modo de
       teste soma-os à ocupação, e é por ela que o pedido se confere. */
    const resultado = await fonte.criarPedido(entrada({ levantamentoEm: QUINTA_7H30.toISOString() }), CONTEXTO);
    const pedido = await criado(resultado);
    const [linha] = await db.select().from(pedidos).where(eq(pedidos.id, pedido.id));
    expect(linha.deTeste).toBe(true);
  });

  it("com DATABASE_URL e sem o modo de teste, confere-se com a base de dados como está", async () => {
    const { db } = await modelo.copia();
    const fonte = fonteDoAmbiente({ DATABASE_URL: "postgres://teste" }, AGORA, (_endereco, opcoes) =>
      montarFonteBd(db, loteEmTransacao(db), opcoes),
    );
    expect(await fonte.criarPedido(entrada(), CONTEXTO)).toEqual({ ok: false, erro: "indisponivel" });
  });
});

describe("criar pedido com dias sem encomenda na base", () => {
  it("recusa o produto bloqueado e aceita o kit sem herdar o que leva", async () => {
    const { fonte, db } = await montar();
    await db.update(produtos).set({ diasSemEncomenda: [{ de: "2026-10-07", ate: "2026-10-07" }] }).where(eq(produtos.id, "bolo-de-cenoura"));
    await db.execute(sql`insert into variantes_leva (produto_id, variante_id, posicao, simples_id, quantidade) values ('festa-premium', '20', 0, 'bolo-de-cenoura', 12)`);
    expect(await fonte.criarPedido(entrada({ linhas: [{ produtoId: "bolo-de-cenoura", varianteId: "unica", quantidade: 12 }] }), CONTEXTO)).toMatchObject({ ok: false, erro: "indisponivel" });
    expect((await fonte.criarPedido(entrada(), CONTEXTO)).ok).toBe(true);
  });
});
