import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { TZDate } from "@date-fns/tz";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { casa, emailsPorEnviar, pedidos, registoPedidos, reembolsos, vagas } from "@/db/esquema";
import { porDevolverCent } from "@/lib/painel";
import { criarPedidosDoPainelBd } from "./bd-painel-pedidos";
import { executarEmissor } from "@/lib/emails/executar";
import { criarEmailsBd } from "./bd-emails";
import { limparExpirados } from "./bd-pedidos";
import { baseComPedidos, idDeTeste as u, type CasaDeTeste } from "./fontes-de-teste";
import type { ContextoPainel, Pedido } from "./tipos";

/**
 * # O que só a base de dados garante, nos pedidos do painel (#31)
 *
 * O contrato está no `pedidos-painel.test.ts`, que corre contra as duas fontes.
 * Aqui fica o que a fonte dos JSON não tem como provar: os contadores certos
 * depois de cada mudança, duas ações ao mesmo tempo, e a decisão ser da base de
 * dados mesmo quando a leitura de antes estava desatualizada.
 */

/* Quarta, 7 de outubro de 2026, às 10h00 de Lisboa. */
const AGORA = new TZDate(2026, 9, 7, 10, 0, "Europe/Lisbon");
const GERENTE: ContextoPainel = { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA };
const BALCAO: ContextoPainel = { sessao: sessaoDeTeste, papel: "funcionario", agora: AGORA };
const lisboa = (dia: number, h: number, m = 0) => new TZDate(2026, 9, dia, h, m, "Europe/Lisbon");
const QUINTA = lisboa(8, 15);
const SEXTA = lisboa(9, 11);

const pedido = (nome: string, alteracoes: Partial<Pedido> = {}): Pedido => ({
  id: u(nome),
  referencia: `DAM-0710-${nome.toUpperCase().padEnd(4, "A").slice(0, 4)}`,
  estado: "pago",
  criadoEm: lisboa(6, 9),
  levantamentoEm: QUINTA,
  cliente: { nome: "Cliente de Teste", email: "teste@example.com", telefone: "+351910000001", nif: null, contaId: null },
  linhas: [
    {
      produtoId: "festa-premium",
      varianteId: "20",
      nome: "Kit Premium",
      variante: "20 pessoas",
      escolhas: [],
      personalizacao: null,
      unidade: "un",
      quantidade: 1,
      precoUnitarioCent: 33500,
      totalCent: 33500,
      notas: null,
      precoDaProposta: false,
    },
  ],
  observacoes: null,
  totalCent: 33500,
  modoPagamento: "total",
  entrega: null,
  pagoOnlineCent: 33500,
  descontoPercentagem: 0, descontoCent: 0,
  reembolsadoCent: 0,
  chegouTarde: false,
  propostaVersao: 0, propostaEm: null, levantamentoAnteriorEm: null,
  pagoEm: lisboa(6, 9, 5),
  impressoEm: null,
  registo: [], versao: 1, alteradoEm: null, talaoAlteracaoEm: null,
  talaoCancelamentoEm: null,
  entregueEm: null,
  canceladoEm: null,
  canceladoPor: null,
  reembolsos: [],
  avisosTratados: [],
  reagendadoEm: null,
  reagendadoDe: null,
  confirmadoEm: null,
  expiraEm: null,
  aceiteEm: null,
  causaExpiracao: null,
  ...alteracoes,
});

async function montar(lista: Pedido[], casaDeTeste?: CasaDeTeste) {
  const { db, fonte } = await baseComPedidos(lista, casaDeTeste);
  const ocupadas = async (inicio: Date) =>
    (await db.select().from(vagas).where(eq(vagas.inicio, inicio)))[0]?.ocupadas ?? 0;
  const versao = async () => (await db.select({ versao: casa.versaoPedidos }).from(casa))[0].versao;
  return { db, fonte, ocupadas, versao };
}

describe("duas ações ao mesmo tempo", () => {
  it("dois tablets a entregar entregam uma vez, e a versão sobe uma vez", async () => {
    const { fonte, versao } = await montar([pedido("a")]);
    const antes = await versao();
    const [um, outro] = await Promise.all([
      fonte.marcarEntregue(u("a"), false, BALCAO),
      fonte.marcarEntregue(u("a"), false, { ...BALCAO, agora: lisboa(7, 10, 1) }),
    ]);
    expect(um.ok && outro.ok).toBe(true);
    expect(await versao()).toBe(antes + 1);
  });

  it("dois aparelhos a registar o mesmo talão gravam a primeira hora, uma vez", async () => {
    const { fonte, versao } = await montar([pedido("a")]);
    const antes = await versao();
    const [um, outro] = await Promise.all([
      fonte.marcarImpresso(u("a"), BALCAO),
      fonte.marcarImpresso(u("a"), { ...BALCAO, agora: lisboa(7, 10, 1) }),
    ]);
    expect(um.ok && outro.ok).toBe(true);
    expect(um.ok && outro.ok && um.valor.impressoEm?.getTime() === outro.valor.impressoEm?.getTime()).toBe(true);
    expect(await versao()).toBe(antes + 1);
  });

  it("dois a cancelar libertam a vaga uma vez", async () => {
    const { fonte, ocupadas } = await montar([pedido("a"), pedido("b")]);
    const [um, outro] = await Promise.all([
      fonte.cancelarPedido(u("a"), 0, "loja", GERENTE),
      fonte.cancelarPedido(u("a"), 0, "loja", GERENTE),
    ]);
    expect([um.ok, outro.ok].sort()).toEqual([false, true]);
    expect(await ocupadas(QUINTA)).toBe(1);
  });

  it("dois reembolsos que juntos passam o pago: o segundo não existe", async () => {
    const { fonte, db } = await montar([pedido("a")]);
    const resultados = await Promise.all([
      fonte.reembolsarPedido(u("a"), 20000, GERENTE),
      fonte.reembolsarPedido(u("a"), 20000, GERENTE),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.select().from(reembolsos)).toHaveLength(1);
    const [{ reservado }] = await db.select({ reservado: pedidos.reembolsoReservadoCent }).from(pedidos);
    expect(reservado).toBe(20000);
  });
});

describe("a decisão é da base de dados, mesmo com a leitura desatualizada", () => {
  it("o teto do reembolso: quem passa do pago bate no CHECK, e responde o mesmo", async () => {
    const { fonte, db } = await montar([pedido("a")]);
    /* O reservado já vai quase no fim, e a lista de reembolsos ainda não o diz. */
    await db.update(pedidos).set({ reembolsoReservadoCent: 33000 });
    expect(await fonte.reembolsarPedido(u("a"), 1000, GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["valorCent"],
    });
    expect(await fonte.cancelarPedido(u("a"), 1000, "loja", GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["reembolsoCent"],
    });
    expect(await db.select().from(reembolsos)).toHaveLength(0);
  });

  it("a última vaga ao reagendar: o CHECK recusa, e nada se mexe", async () => {
    const { db, fonte, ocupadas } = await montar(
      [pedido("a"), pedido("b", { levantamentoEm: SEXTA })],
      { limitePorVaga: 1 },
    );
    const desatualizada = criarPedidosDoPainelBd(db, { catalogo: fonte.produtosDoPainel, minimo: async () => null,
      configuracao: fonte.configuracaoDoPainel,
      ocupacao: async () => [],
    });
    expect(await desatualizada.reagendarPedido(u("a"), SEXTA.toISOString(), GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["levantamentoEm"],
    });
    expect(await ocupadas(QUINTA)).toBe(1);
    expect(await ocupadas(SEXTA)).toBe(1);
    const [lido] = await db.select().from(pedidos).where(eq(pedidos.id, u("a")));
    expect(lido.levantamentoEm).toEqual(QUINTA);
    expect(lido.reagendadoEm).toBeNull();
  });

  it("outro aparelho moveu o pedido a meio: estado-mudou, e não desconta a vaga errada", async () => {
    const { db, fonte, ocupadas } = await montar([pedido("a"), pedido("b")]);
    const SABADO = lisboa(10, 11);
    const aMeio = criarPedidosDoPainelBd(db, { catalogo: fonte.produtosDoPainel, minimo: async () => null,
      configuracao: async (ctx) => {
        await fonte.reagendarPedido(u("a"), SABADO.toISOString(), ctx);
        return fonte.configuracaoDoPainel(ctx);
      },
      ocupacao: fonte.ocupacao,
    });
    expect(await aMeio.reagendarPedido(u("a"), SEXTA.toISOString(), GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
    expect(await ocupadas(QUINTA)).toBe(1);
    expect(await ocupadas(SABADO)).toBe(1);
    expect(await ocupadas(SEXTA)).toBe(0);
  });
});

describe("os contadores", () => {
  it("reagendar liberta a vaga antiga e ocupa a nova, numa mudança só", async () => {
    const { fonte, ocupadas, versao } = await montar([pedido("a")]);
    const antes = await versao();
    expect((await fonte.reagendarPedido(u("a"), SEXTA.toISOString(), GERENTE)).ok).toBe(true);
    expect(await ocupadas(QUINTA)).toBe(0);
    expect(await ocupadas(SEXTA)).toBe(1);
    expect(await versao()).toBe(antes + 1);
  });

  it("reagendar para a mesma hora não grava nada, nem mexe na vaga, mesmo com ela cheia", async () => {
    const { fonte, ocupadas, versao } = await montar([pedido("a")], { limitePorVaga: 1 });
    const antes = await versao();
    const resultado = await fonte.reagendarPedido(u("a"), QUINTA.toISOString(), GERENTE);
    expect(resultado.ok && resultado.valor).toMatchObject({ reagendadoEm: null, reagendadoDe: null });
    expect(await ocupadas(QUINTA)).toBe(1);
    expect(await versao()).toBe(antes);
  });

  it("baixar o limite e depois cancelar nunca falha: descontar não mexe no limite", async () => {
    const { db, fonte, ocupadas } = await montar([pedido("a"), pedido("b")], { limitePorVaga: 2 });
    await db.update(casa).set({ limitePorVaga: 1 });
    expect((await fonte.cancelarPedido(u("a"), 0, "loja", GERENTE)).ok).toBe(true);
    expect(await ocupadas(QUINTA)).toBe(1);
  });

  it("os 5 minutos do balcão incluem o último instante", async () => {
    const { fonte } = await montar([pedido("a", { estado: "entregue", entregueEm: AGORA })]);
    expect((await fonte.desfazerEntregue(u("a"), { ...BALCAO, agora: lisboa(7, 10, 5) })).ok).toBe(true);
  });

  it("entregar e desfazer não mexem na vaga", async () => {
    const { fonte, ocupadas } = await montar([pedido("a")]);
    await fonte.marcarEntregue(u("a"), false, BALCAO);
    expect(await ocupadas(QUINTA)).toBe(1);
    await fonte.desfazerEntregue(u("a"), BALCAO);
    expect(await ocupadas(QUINTA)).toBe(1);
  });
});

describe("o reembolso", () => {
  it("nasce pendente: o estado vem do webhook, e o reembolsado só soma os concluídos", async () => {
    const { db, fonte, ocupadas } = await montar([pedido("a")]);
    const resultado = await fonte.cancelarPedido(u("a"), 10000, "loja", GERENTE);
    if (!resultado.ok) throw new Error("devia cancelar");
    expect(resultado.valor).toMatchObject({
      estado: "cancelado",
      descontoPercentagem: 0, descontoCent: 0,
      reembolsadoCent: 0,
      reembolsos: [expect.objectContaining({ valorCent: 10000, estado: "pendente", pedidoEm: AGORA })],
    });
    expect(porDevolverCent(resultado.valor)).toBe(23500);
    expect(await ocupadas(QUINTA)).toBe(0);
    /* O contador bate com a soma dos pendentes e concluídos (`base-de-dados.md`). */
    const [{ reservado }] = await db.select({ reservado: pedidos.reembolsoReservadoCent }).from(pedidos);
    expect(reservado).toBe(10000);
  });

  it("cancelar sem reembolso não cria reembolso nenhum", async () => {
    const { db, fonte } = await montar([pedido("a")]);
    await fonte.cancelarPedido(u("a"), 0, "loja", GERENTE);
    expect(await db.select().from(reembolsos)).toHaveLength(0);
  });

  it("um pendente ou um expirado não se reembolsa", async () => {
    const { fonte } = await montar([
      pedido("a", { estado: "pendente", pagoEm: null, pagoOnlineCent: 0, chegouTarde: false }),
    ]);
    expect(await fonte.reembolsarPedido(u("a"), 1, GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
  });
});

describe("o aviso de reembolso falhado trata-se por reembolso", () => {
  const falhado = (id: string) => ({ id, valorCent: 1000, estado: "falhado" as const, pedidoEm: lisboa(6, 12) });
  const entregue = { estado: "entregue" as const, entregueEm: lisboa(6, 20) };

  it("aparece mesmo depois do levantamento, e sai quando é tratado", async () => {
    const { fonte, versao } = await montar([pedido("a", { ...entregue, levantamentoEm: lisboa(6, 15), reembolsos: [falhado("r1")] })]);
    expect(await fonte.precisaDeAtencao(GERENTE)).toMatchObject({ valor: [{ tipo: "reembolso-falhado", pedidoId: u("a") }] });
    const antes = await versao();
    const tratado = await fonte.tratarAviso(u("a"), "reembolso-falhado", GERENTE);
    expect(tratado.ok && tratado.valor.avisosTratados).toEqual(["reembolso-falhado"]);
    expect(await fonte.precisaDeAtencao(GERENTE)).toEqual({ ok: true, valor: [] });
    expect(await versao()).toBe(antes + 1);
  });

  it("⚠️ um segundo reembolso falhado volta a avisar: o primeiro, tratado, não o esconde", async () => {
    const { db, fonte } = await montar([pedido("a", { ...entregue, reembolsos: [falhado("r1")] })]);
    await fonte.tratarAviso(u("a"), "reembolso-falhado", GERENTE);
    await db.insert(reembolsos).values({ ...falhado("r2"), pedidoId: u("a") });
    expect(await fonte.precisaDeAtencao(GERENTE)).toMatchObject({ valor: [{ tipo: "reembolso-falhado" }] });
    const lido = await fonte.pedidoDoPainel(u("a"), GERENTE);
    expect(lido.ok && lido.valor.avisosTratados).toEqual([]);
  });

  it("tratar duas vezes o mesmo aviso não sobe a versão nem o repete", async () => {
    const { fonte, versao } = await montar([pedido("a", { chegouTarde: true })]);
    await fonte.tratarAviso(u("a"), "chegou-tarde", GERENTE);
    const antes = await versao();
    const segunda = await fonte.tratarAviso(u("a"), "chegou-tarde", GERENTE);
    expect(segunda.ok && segunda.valor.avisosTratados).toEqual(["chegou-tarde"]);
    expect(await versao()).toBe(antes);
  });
});

describe("listar", () => {
  it("o cursor não salta nem repete pedidos à mesma hora, mesmo com um novo a entrar", async () => {
    const { db, fonte } = await montar(["a", "b", "c", "d"].map((nome) => pedido(nome)));
    const vistos: string[] = [];
    let cursor: string | null = null;
    do {
      const pagina: Awaited<ReturnType<typeof fonte.listarPedidos>> = await fonte.listarPedidos({ limite: 1, cursor }, BALCAO);
      if (!pagina.ok) throw new Error("devia listar");
      vistos.push(...pagina.valor.pedidos.map((p) => p.id));
      cursor = pagina.valor.seguinte;
      /* Um pedido que entra a meio, antes do que já se viu, não desloca as páginas. */
      if (vistos.length === 2) {
        await db.execute(sql`update pedidos set levantamento_em = ${lisboa(7, 15).toISOString()}::timestamptz where id = ${u("d")}::uuid`);
      }
    } while (cursor !== null);
    expect(vistos).toEqual([u("a"), u("b"), u("c")]);
  });

  it("o arquivo pagina do último para trás, com empates pelo id", async () => {
    const { fonte } = await montar([pedido("a"), pedido("b"), pedido("c", { criadoEm: lisboa(6, 12) })]);
    const primeira = await fonte.listarPedidos({ ordem: "recentes", limite: 2 }, GERENTE);
    if (!primeira.ok) throw new Error("devia listar");
    expect(primeira.valor.pedidos.map((p) => p.id)).toEqual([u("c"), u("a")]);
    const segunda = await fonte.listarPedidos({ ordem: "recentes", limite: 2, cursor: primeira.valor.seguinte }, GERENTE);
    expect(segunda.ok && segunda.valor.pedidos.map((p) => p.id)).toEqual([u("b")]);
    expect(segunda.ok && segunda.valor.seguinte).toBeNull();
  });

  it("um % ou um _ na procura são texto, e não coringas", async () => {
    const { fonte } = await montar([pedido("a")]);
    for (const texto of ["%%", "__", "c_iente"]) {
      const resultado = await fonte.listarPedidos({ texto }, BALCAO);
      expect(resultado.ok && resultado.valor.pedidos).toEqual([]);
    }
    const certo = await fonte.listarPedidos({ texto: "cliente de" }, BALCAO);
    expect(certo.ok && certo.valor.pedidos).toHaveLength(1);
  });

  it("não faz uma consulta por pedido: as linhas, os reembolsos e o registo vêm em lote", async () => {
    const { db, fonte } = await montar(["a", "b", "c", "d", "e", "f"].map((nome) => pedido(nome)));
    const consultas = vi.spyOn(db, "select");
    await fonte.listarPedidos({}, BALCAO);
    expect(consultas).toHaveBeenCalledTimes(4);
  });
});

describe("um id que não é um uuid vem de um browser a inventar", () => {
  it("diz que não existe, em todas, sem rebentar na coluna", async () => {
    const { fonte } = await montar([pedido("a")]);
    const inventado = "1; drop table pedidos";
    for (const tentativa of [
      fonte.pedidoDoPainel(inventado, GERENTE),
      fonte.marcarEntregue(inventado, false, GERENTE),
      fonte.marcarImpresso(inventado, GERENTE),
      fonte.marcarCancelamentoImpresso(inventado, GERENTE),
      fonte.desfazerEntregue(inventado, GERENTE),
      fonte.tratarAviso(inventado, "chegou-tarde", GERENTE),
      fonte.reagendarPedido(inventado, SEXTA.toISOString(), GERENTE),
      fonte.cancelarPedido(inventado, 0, "loja", GERENTE),
      fonte.reembolsarPedido(inventado, 1, GERENTE),
    ]) {
      expect(await tentativa).toEqual({ ok: false, erro: "nao-existe" });
    }
  });

  it("um uuid que não está na base de dados também", async () => {
    const { fonte } = await montar([]);
    expect(await fonte.marcarEntregue(u("zz"), false, GERENTE)).toEqual({ ok: false, erro: "nao-existe" });
    expect(await fonte.desfazerEntregue(u("zz"), GERENTE)).toEqual({ ok: false, erro: "nao-existe" });
  });
});

describe("a resposta e o aceite deixam o email por enviar, na mesma instrução (#119)", () => {
  const porConfirmar = (nome: string) => {
    const base = pedido(nome);
    return {
      ...base,
      estado: "por-confirmar" as const,
      modoPagamento: "na-loja" as const,
      pagoOnlineCent: 0,
      pagoEm: null,
      confirmadoEm: null,
      expiraEm: new Date("2099-01-01T00:00:00Z"),
      linhas: [base.linhas[0], { ...base.linhas[0], nome: "Bolo por medida", precoUnitarioCent: null, totalCent: null }],
    };
  };
  const modelos = async (db: Awaited<ReturnType<typeof montar>>["db"]) =>
    (await db.select().from(emailsPorEnviar)).map((e) => `${e.modelo} → ${e.destinatario}`).sort();

  it("propor, aceitar: o email da proposta ao cliente, e os dois do aceite", async () => {
    const { db, fonte, versao } = await montar([porConfirmar("a")]);
    const antes = await versao();
    const proposta = await fonte.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null }, GERENTE);
    expect(proposta.ok).toBe(true);
    expect(await modelos(db)).toEqual(["resposta-cliente → teste@example.com"]);
    expect(await versao()).toBe(antes + 1);

    const referencia = proposta.ok ? proposta.valor.referencia : "";
    expect((await fonte.aceitarProposta(referencia, 1, lisboa(7, 11))).ok).toBe(true);
    const depois = await modelos(db);
    expect(depois).toContain("aceite-cliente → teste@example.com");
    expect(depois.filter((m) => m.startsWith("aceite-loja → "))).toHaveLength(1);
    /* Um segundo aceite não muda nada, e não manda outra vez. */
    await fonte.aceitarProposta(referencia, 1, lisboa(7, 12));
    expect(await modelos(db)).toHaveLength(3);
  });

  it("a limpeza expira a proposta passadas as 24 horas, e o pedido sem resposta às 48, cada um com o seu email", async () => {
    const semResposta = { ...porConfirmar("b"), referencia: "DAM-0710-BBBB", expiraEm: lisboa(7, 9) };
    const { db, fonte, ocupadas } = await montar([porConfirmar("a"), semResposta]);
    const proposta = await fonte.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null }, GERENTE);
    const vaga = proposta.ok ? proposta.valor.levantamentoEm : new Date();
    const antes = await ocupadas(vaga);
    const limpeza = new Date(AGORA.getTime() + 25 * 3_600_000);
    await limparExpirados(db, limpeza);
    /* Os emails nascem com o `agora` da limpeza, e não com o relógio da base de dados (regra 3). */
    const criados = (await db.select().from(emailsPorEnviar)).filter((e) => e.modelo !== "resposta-cliente");
    expect(criados.map((e) => e.criadoEm)).toEqual([limpeza, limpeza]);
    const [a, b2] = await Promise.all([fonte.pedidoDoPainel(u("a"), GERENTE), fonte.pedidoDoPainel(u("b"), GERENTE)]);
    expect(a.ok && a.valor).toMatchObject({ estado: "expirado", causaExpiracao: "sem-aceite-do-cliente" });
    expect(b2.ok && b2.valor).toMatchObject({ estado: "expirado", causaExpiracao: "sem-resposta-da-casa" });
    expect(await ocupadas(vaga)).toBe(antes - 2);
    expect(await modelos(db)).toEqual(
      ["expirado-cliente → teste@example.com", "proposta-expirada-cliente → teste@example.com", "resposta-cliente → teste@example.com"].sort(),
    );
  });

  it("recusar liberta a vaga e avisa o cliente", async () => {
    const { db, fonte, ocupadas } = await montar([porConfirmar("a")]);
    const proposta = await fonte.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null }, GERENTE);
    const referencia = proposta.ok ? proposta.valor.referencia : "";
    const vaga = proposta.ok ? proposta.valor.levantamentoEm : new Date();
    expect(await ocupadas(vaga)).toBe(1);
    expect((await fonte.recusarProposta(referencia, 1, lisboa(7, 11))).ok).toBe(true);
    expect(await ocupadas(vaga)).toBe(0);
    expect(await modelos(db)).toContain("proposta-recusada-cliente → teste@example.com");
  });

  it("com desconto, a proposta recalcula-o com a percentagem do pedido, e a base aceita (0013)", async () => {
    /* O pedido nasceu com 10 %: só o kit tinha preço (335,00 € → 33,50 € de desconto). A gerente
       fixa o bolo a 45,00 €: o subtotal passa a 380,00 €, o desconto a 38,00 €, e paga-se 342,00 €.
       Se o UPDATE mudasse o total sem o desconto, o CHECK pedidos_desconto recusava-o. */
    const comDesconto = { ...porConfirmar("a"), totalCent: 30150, descontoPercentagem: 10, descontoCent: 3350 };
    const { db, fonte } = await montar([comDesconto]);
    const proposta = await fonte.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null }, GERENTE);
    expect(proposta.ok && proposta.valor).toMatchObject({ totalCent: 34200, descontoPercentagem: 10, descontoCent: 3800 });
    const [gravado] = await db.select().from(pedidos);
    expect(gravado).toMatchObject({ totalCent: 34200, descontoPercentagem: 10, descontoCent: 3800 });
  });

  it("a percentagem é a do pedido, e não a de agora: um pedido de 20 % fica com 20 %", async () => {
    /* Se a loja mudar ou desligar o desconto, quem encomendou com ele mantém-no na resposta. */
    const de20 = { ...porConfirmar("a"), totalCent: 26800, descontoPercentagem: 20, descontoCent: 6700 };
    const { fonte } = await montar([de20]);
    const proposta = await fonte.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null }, GERENTE);
    expect(proposta.ok && proposta.valor).toMatchObject({ totalCent: 30400, descontoPercentagem: 20, descontoCent: 7600 });
  });

  /* A mensagem da gerente (#213) vai no mesmo `UPDATE` que a resposta: gravada com ela, ou nada. */
  it("confirmar com uma nota grava-a com a confirmação e põe um só email na fila", async () => {
    const base = porConfirmar("a");
    const { db, fonte } = await montar([{ ...base, linhas: [base.linhas[0]] }]);
    const resposta = await fonte.responderPedido(u("a"), { precos: [], levantamentoEm: null, observacoesDaLoja: "Levante no balcão.\n\nObrigada." }, GERENTE);
    expect(resposta.ok && resposta.valor).toMatchObject({ estado: "confirmado", observacoesDaLoja: "Levante no balcão.\n\nObrigada." });
    const [gravado] = await db.select({ nota: pedidos.observacoesDaLoja, estado: pedidos.estado }).from(pedidos);
    expect(gravado).toEqual({ nota: "Levante no balcão.\n\nObrigada.", estado: "confirmado" });
    expect(await modelos(db)).toEqual(["confirmado-cliente → teste@example.com"]);
  });

  it("rever só a nota de uma proposta sobe a versão e põe outra proposta na fila; apagá-la grava null", async () => {
    const { db, fonte } = await montar([porConfirmar("a")]);
    await fonte.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null, observacoesDaLoja: "Decoração incluída." }, GERENTE);
    const revista = await fonte.responderPedido(u("a"), { precos: [], levantamentoEm: null, observacoesDaLoja: "Decoração e velas incluídas." }, GERENTE);
    expect(revista.ok && revista.valor).toMatchObject({ estado: "a-aguardar-aceite", propostaVersao: 2, observacoesDaLoja: "Decoração e velas incluídas." });
    expect(await modelos(db)).toEqual(["resposta-cliente → teste@example.com", "resposta-cliente → teste@example.com"]);

    const apagada = await fonte.responderPedido(u("a"), { precos: [], levantamentoEm: null, observacoesDaLoja: null }, GERENTE);
    expect(apagada.ok && apagada.valor).toMatchObject({ propostaVersao: 3, observacoesDaLoja: null });
    const [gravado] = await db.select({ nota: pedidos.observacoesDaLoja }).from(pedidos);
    expect(gravado.nota).toBeNull();
  });

  it("duas respostas ao mesmo tempo gravam uma nota, uma versão e um email", async () => {
    const { db, fonte } = await montar([porConfirmar("a")]);
    const preco = { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null };
    const resultados = await Promise.all([
      fonte.responderPedido(u("a"), { ...preco, observacoesDaLoja: "Do tablet" }, GERENTE),
      fonte.responderPedido(u("a"), { ...preco, observacoesDaLoja: "Do telemóvel" }, GERENTE),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    const vencedora = resultados.find((r) => r.ok);
    const [gravado] = await db.select({ nota: pedidos.observacoesDaLoja, versao: pedidos.propostaVersao }).from(pedidos);
    expect(gravado).toEqual({ nota: vencedora?.ok ? vencedora.valor.observacoesDaLoja : "", versao: 1 });
    expect(await modelos(db)).toEqual(["resposta-cliente → teste@example.com"]);
  });

  it("uma resposta depois do prazo não grava a nota", async () => {
    const { db, fonte } = await montar([{ ...porConfirmar("a"), expiraEm: lisboa(7, 9) }]);
    const tarde = { ...GERENTE, agora: lisboa(7, 10) };
    expect(await fonte.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null, observacoesDaLoja: "Tarde" }, tarde))
      .toMatchObject({ ok: false, erro: "estado-mudou" });
    const [gravado] = await db.select({ nota: pedidos.observacoesDaLoja }).from(pedidos);
    expect(gravado.nota).toBeNull();
    expect(await modelos(db)).toEqual([]);
  });

  it("o “sim” do balcão deixa a confirmação ao cliente", async () => {
    const base = porConfirmar("a");
    const { db, fonte } = await montar([{ ...base, linhas: [base.linhas[0]] }]);
    expect((await fonte.responderPedido(u("a"), { precos: [], levantamentoEm: null }, BALCAO)).ok).toBe(true);
    expect(await modelos(db)).toEqual(["confirmado-cliente → teste@example.com"]);
  });
});

describe("cancelar, recusar e reagendar deixam os emails por enviar, na mesma instrução (ponto 5)", () => {
  const naLoja = (nome: string, alteracoes: Partial<Pedido> = {}): Pedido =>
    pedido(nome, {
      estado: "confirmado", modoPagamento: "na-loja", pagoOnlineCent: 0, pagoEm: null, confirmadoEm: lisboa(6, 9),
      ...alteracoes,
    });
  const porConfirmar = (nome: string) =>
    naLoja(nome, { estado: "por-confirmar", confirmadoEm: null, expiraEm: new Date("2099-01-01T00:00:00Z") });
  const fila = async (db: Awaited<ReturnType<typeof montar>>["db"]) =>
    (await db.select().from(emailsPorEnviar)).map((e) => ({ modelo: e.modelo, para: e.destinatario, criadoEm: e.criadoEm }));

  it("a casa recusa um por-confirmar: o T16 ao cliente", async () => {
    const { db, fonte } = await montar([porConfirmar("a")]);
    expect((await fonte.cancelarPedido(u("a"), 0, "loja", GERENTE)).ok).toBe(true);
    expect(await fila(db)).toEqual([{ modelo: "recusado-cliente", para: "teste@example.com", criadoEm: AGORA }]);
  });

  it("a casa desiste de uma proposta por aceitar: também é recusar", async () => {
    const aguarda = naLoja("a", {
      estado: "a-aguardar-aceite", confirmadoEm: null, expiraEm: new Date("2099-01-01T00:00:00Z"),
      propostaVersao: 1, propostaEm: lisboa(7, 9),
    });
    const { db, fonte } = await montar([aguarda]);
    expect((await fonte.cancelarPedido(u("a"), 0, "loja", GERENTE)).ok).toBe(true);
    expect((await fila(db)).map((e) => e.modelo)).toEqual(["recusado-cliente"]);
  });

  it("o cliente desiste antes da resposta, ou cancela um confirmado: o T11", async () => {
    const { db, fonte } = await montar([porConfirmar("a"), { ...naLoja("b"), referencia: "DAM-0710-BBBB" }]);
    expect((await fonte.cancelarPedido(u("a"), 0, "cliente", GERENTE)).ok).toBe(true);
    expect((await fonte.cancelarPedido(u("b"), 0, "cliente", GERENTE)).ok).toBe(true);
    expect((await fila(db)).map((e) => e.modelo)).toEqual(["cancelado-cliente", "cancelado-cliente"]);
    const [a] = await db.select().from(pedidos).where(eq(pedidos.id, u("a")));
    expect(a.canceladoPor).toBe("cliente");
  });

  it("a casa cancela um confirmado: o T12, o mesmo modelo com canceladoPor loja", async () => {
    const { db, fonte } = await montar([naLoja("a")]);
    expect((await fonte.cancelarPedido(u("a"), 0, "loja", GERENTE)).ok).toBe(true);
    expect((await fila(db)).map((e) => e.modelo)).toEqual(["cancelado-cliente"]);
    const [a] = await db.select().from(pedidos).where(eq(pedidos.id, u("a")));
    expect(a.canceladoPor).toBe("loja");
  });

  it("confirmado por outro aparelho entre a leitura e a escrita: já não é recusa, é o T12", async () => {
    const { db, fonte } = await montar([porConfirmar("a")]);
    const original = db.execute.bind(db);
    /* A primeira instrução crua é a do cancelar: o balcão confirma mesmo antes dela. */
    const confirmadoAntes = async (consulta: Parameters<typeof db.execute>[0]) => {
      await db.update(pedidos).set({ estado: "confirmado", confirmadoEm: lisboa(7, 9, 59) }).where(eq(pedidos.id, u("a")));
      return original(consulta);
    };
    /* O Drizzle devolve uma consulta preguiçosa; aqui basta o que se espera dela. */
    vi.spyOn(db, "execute").mockImplementationOnce(confirmadoAntes as unknown as typeof db.execute);
    expect((await fonte.cancelarPedido(u("a"), 0, "loja", GERENTE)).ok).toBe(true);
    expect((await fila(db)).map((e) => e.modelo)).toEqual(["cancelado-cliente"]);
  });

  it("com o Stripe, que dorme, cancelar não põe email nenhum na fila", async () => {
    const { db, fonte } = await montar([pedido("a")]);
    expect((await fonte.cancelarPedido(u("a"), 0, "loja", GERENTE)).ok).toBe(true);
    expect(await fila(db)).toEqual([]);
  });

  it("uma iniciativa que não existe não cancela nem grava email", async () => {
    const { db, fonte, ocupadas } = await montar([naLoja("a")]);
    expect(await fonte.cancelarPedido(u("a"), 0, "balcao", GERENTE)).toEqual({
      ok: false, erro: "dados-invalidos", campos: ["iniciativa"],
    });
    expect(await fila(db)).toEqual([]);
    expect(await ocupadas(QUINTA)).toBe(1);
  });

  it("reagendar um confirmado: a hora de antes, o T09 ao cliente e o aviso à loja", async () => {
    const { db, fonte, ocupadas } = await montar([naLoja("a")]);
    const mudado = await fonte.reagendarPedido(u("a"), SEXTA.toISOString(), GERENTE);
    expect(mudado.ok && mudado.valor).toMatchObject({ levantamentoEm: SEXTA, reagendadoDe: QUINTA, reagendadoEm: AGORA });
    const emails = await fila(db);
    expect(emails).toHaveLength(2);
    expect(emails).toContainEqual({ modelo: "reagendado-cliente", para: "teste@example.com", criadoEm: AGORA });
    expect(emails.find((e) => e.modelo === "reagendado-loja")).toMatchObject({ criadoEm: AGORA });
    expect(emails.find((e) => e.modelo === "reagendado-loja")?.para).not.toBe("teste@example.com");
    expect([await ocupadas(QUINTA), await ocupadas(SEXTA)]).toEqual([0, 1]);
  });

  it("reagendar para a mesma hora não avisa ninguém", async () => {
    const { db, fonte } = await montar([naLoja("a")]);
    expect((await fonte.reagendarPedido(u("a"), QUINTA.toISOString(), GERENTE)).ok).toBe(true);
    expect(await fila(db)).toEqual([]);
  });

  it("reagendar com o Stripe guarda a hora de antes, sem emails", async () => {
    const { db, fonte } = await montar([pedido("a")]);
    const mudado = await fonte.reagendarPedido(u("a"), SEXTA.toISOString(), GERENTE);
    expect(mudado.ok && mudado.valor.reagendadoDe).toEqual(QUINTA);
    expect(await fila(db)).toEqual([]);
  });

  it("um reagendamento recusado pela última vaga não deixa email nenhum", async () => {
    const { db, fonte } = await montar([naLoja("a"), { ...naLoja("b"), referencia: "DAM-0710-BBBB", levantamentoEm: SEXTA }], {
      limitePorVaga: 1,
    });
    const desatualizada = criarPedidosDoPainelBd(db, { catalogo: fonte.produtosDoPainel, minimo: async () => null, configuracao: fonte.configuracaoDoPainel, ocupacao: async () => [] });
    expect((await desatualizada.reagendarPedido(u("a"), SEXTA.toISOString(), GERENTE)).ok).toBe(false);
    expect(await fila(db)).toEqual([]);
  });

  it("dois reagendamentos seguidos: o emissor só manda os do último, com a hora de antes dele", async () => {
    const { db, fonte } = await montar([naLoja("a")]);
    expect((await fonte.reagendarPedido(u("a"), SEXTA.toISOString(), GERENTE)).ok).toBe(true);
    const depois = lisboa(7, 11);
    const SABADO = lisboa(10, 11);
    expect((await fonte.reagendarPedido(u("a"), SABADO.toISOString(), { ...GERENTE, agora: depois })).ok).toBe(true);

    const buscar = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"id":"inventado"}', { status: 200 }));
    const resumo = await executarEmissor({ agora: depois, limite: 10 }, {
      fonte: criarEmailsBd(db),
      ambiente: { VERCEL_ENV: "preview", EMAILS_SO_PARA: "ensaio@example.com", RESEND_API_KEY: "chave-inventada", LOJA_EM_TESTE: "1" },
      casa: { nome: "Casa", morada: "Rua Exemplo", localidade: "Localidade", telefone: "+351 229 730 939", email: "casa@example.com" },
      buscar, esperar: async () => {}, decorrido: () => 0, corte: new Date(0),
    });
    expect(resumo).toMatchObject({ enviados: 2, saltados: 2, falhados: 0 });
    const textos = buscar.mock.calls.map((c) => JSON.parse(c[1]!.body as string).text as string);
    /* O «antes» é sexta (a hora do primeiro reagendamento, que o cliente recebeu primeiro), e
       nunca quinta, a de origem: o email do primeiro reagendamento ficou ultrapassado. */
    for (const texto of textos) {
      expect(texto).toMatch(/sexta/i);
      expect(texto).toMatch(/s[áa]bado/i);
      expect(texto).not.toMatch(/quinta/i);
    }
  });
});

describe("a instrução da edição", () => {
  const confirmado = (nome: string, alteracoes: Partial<Pedido> = {}) => pedido(nome, {
    estado: "confirmado", modoPagamento: "na-loja", pagoOnlineCent: 0, pagoEm: null, confirmadoEm: AGORA, ...alteracoes,
  });
  const entrada = (versao: number, quantidade: number, hora = QUINTA) => ({
    versao, iniciativa: "loja", linhas: [{ linhaId: 0, quantidade }], levantamentoEm: hora.toISOString(),
  });

  it("a edição move a vaga e grava o registo e o T17 só quando há alterações", async () => {
    const { db, fonte, ocupadas, versao } = await montar([confirmado("a")]);
    const id = u("a");
    const inicial = await versao();
    expect(await fonte.editarPedido(id, entrada(1, 1), BALCAO)).toMatchObject({ valor: { mudou: false } });
    expect(await versao()).toBe(inicial);
    expect(await db.select().from(emailsPorEnviar)).toHaveLength(0);
    expect(await db.select().from(registoPedidos)).toHaveLength(0);
    expect((await fonte.editarPedido(id, entrada(1, 4), BALCAO)).ok).toBe(true);
    const resultado = await fonte.editarPedido(id, entrada(2, 2, SEXTA), BALCAO);
    expect(resultado).toMatchObject({ valor: { pedido: { versao: 3, reagendadoDe: QUINTA, reagendadoEm: new Date(+AGORA + 1), levantamentoEm: SEXTA } } });
    expect(await ocupadas(QUINTA)).toBe(0);
    expect(await ocupadas(SEXTA)).toBe(1);
    expect(await versao()).toBe(inicial + 2);
    expect((await db.select().from(emailsPorEnviar)).map(e => e.modelo)).toEqual(["alterado-cliente", "alterado-cliente"]);
    expect(await db.select().from(registoPedidos)).toHaveLength(2);
    const troca = { ...entrada(3, 0, SEXTA), linhas: [{ linhaId: 0, quantidade: 0 },
      { nova: { produtoId: "bolo-de-cenoura", varianteId: "unica", quantidade: 12 } }] };
    expect(await fonte.editarPedido(id, troca, BALCAO)).toMatchObject({ valor: { pedido: { linhas: [{ posicao: 1 }] } } });
  });

  it("uma vaga cheia recusa a edição depois da pré-visualização e reverte tudo", async () => {
    const p = confirmado("a");
    const { db, fonte, ocupadas, versao } = await montar([p, confirmado("b", { levantamentoEm: SEXTA })], { limitePorVaga: 1 });
    const inicial = await versao();
    const e = entrada(1, 2, SEXTA);
    const leituraAntiga = criarPedidosDoPainelBd(db, {
      catalogo: fonte.produtosDoPainel, minimo: async () => null,
      configuracao: fonte.configuracaoDoPainel, ocupacao: async () => [],
    });
    expect((await leituraAntiga.preverEdicao(p.id, e, BALCAO)).ok).toBe(true);
    const r = await leituraAntiga.editarPedido(p.id, e, BALCAO);
    expect(r).toMatchObject({ ok: false, erro: "vaga-cheia" });
    expect(await fonte.pedidoDoPainel(p.id, BALCAO)).toMatchObject({ valor: { linhas: [{ quantidade: 1 }], levantamentoEm: QUINTA, versao: 1, registo: [] } });
    expect(await db.select().from(emailsPorEnviar)).toHaveLength(0);
    expect(await ocupadas(QUINTA)).toBe(1);
    expect(await ocupadas(SEXTA)).toBe(1);
    expect(await versao()).toBe(inicial);
  });

  it("um por-confirmar editado guarda o prazo e o registo, sem email", async () => {
    const p = confirmado("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: SEXTA });
    const { db, fonte } = await montar([p]);
    expect(await fonte.editarPedido(p.id, entrada(1, 2), BALCAO)).toMatchObject({ valor: { pedido: { estado: "por-confirmar", expiraEm: SEXTA, registo: [{ acao: "editado" }] } } });
    expect(await db.select().from(emailsPorEnviar)).toHaveLength(0);
    expect(await fonte.editarPedido(p.id, entrada(2, 3), { ...BALCAO, agora: SEXTA })).toMatchObject({ erro: "estado-mudou" });
  });
});

it("uma impressão entre leitura e escrita deixa só a versão da impressão", async () => {
  const p = pedido("a", { estado: "confirmado", modoPagamento: "na-loja", pagoOnlineCent: 0, pagoEm: null, confirmadoEm: AGORA });
  const { db, fonte, versao } = await montar([p]);
  const inicial = await versao();
  const aMeio = criarPedidosDoPainelBd(db, {
    catalogo: fonte.produtosDoPainel, minimo: async () => null, ocupacao: fonte.ocupacao,
    configuracao: async ctx => {
      await fonte.marcarImpresso(p.id, ctx);
      return fonte.configuracaoDoPainel(ctx);
    },
  });
  const e = { versao: 1, iniciativa: "cliente", linhas: [{ linhaId: 0, quantidade: 3 }], levantamentoEm: SEXTA.toISOString() };
  expect(await aMeio.editarPedido(p.id, e, BALCAO)).toEqual({ ok: false, erro: "pedido-mudou" });
  expect(await fonte.pedidoDoPainel(p.id, BALCAO)).toMatchObject({ valor: { versao: 2, levantamentoEm: QUINTA, alteradoEm: null, registo: [] } });
  expect(await versao()).toBe(inicial + 1);
  expect(await db.select().from(emailsPorEnviar)).toHaveLength(0);
});
