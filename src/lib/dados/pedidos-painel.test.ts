import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { TZDate } from "@date-fns/tz";
import { describe, expect, it } from "vitest";
import { edicoesDe, historicoDe, rotuloRegisto, foiRecusado, porDevolverCent } from "@/lib/painel";
import { talaoDoPedido } from "@/lib/talao";
import { fonteComPedidos, idDeTeste as u, type CasaDeTeste } from "./fontes-de-teste";
import { protegerPainel } from "./papeis";
import type { ContextoPainel, FonteDeDados, Papel, Pedido } from "./tipos";

/*
 * Os pedidos no painel, vistos como o `index.ts` os expõe. São a especificação
 * da implementação sobre a base de dados (#31), e correm contra as duas fontes
 * (`vitest.config.mts`). Os ids têm a forma de um uuid por causa da coluna; é o
 * `u("a")`, para os testes continuarem a ler-se com «a» e «b».
 */

/* Quarta, 7 de outubro de 2026, às 10h00 de Lisboa. */
const AGORA = new TZDate(2026, 9, 7, 10, 0, "Europe/Lisbon");
const GERENTE: ContextoPainel = { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA };
const BALCAO: ContextoPainel = { sessao: sessaoDeTeste, papel: "funcionario", agora: AGORA };
const lisboa = (dia: number, h: number, m = 0) => new TZDate(2026, 9, dia, h, m, "Europe/Lisbon");

const pedido = (nome: string, alteracoes: Partial<Pedido> = {}): Pedido => ({
  id: u(nome),
  referencia: `DAM-0710-${nome.toUpperCase().padEnd(4, "A").slice(0, 4)}`,
  estado: "pago",
  criadoEm: lisboa(6, 9),
  levantamentoEm: lisboa(8, 15),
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

/* Um pedido pago na loja, como o site os cria desde o #132: confirmado ao nascer,
   sem nada pago online. */
const naLoja = (nome: string, alteracoes: Partial<Pedido> = {}): Pedido =>
  pedido(nome, {
    estado: "confirmado",
    modoPagamento: "na-loja",
    pagoOnlineCent: 0,
    pagoEm: null,
    confirmadoEm: lisboa(6, 9),
    expiraEm: null,
    aceiteEm: null,
    causaExpiracao: null,
    ...alteracoes,
  });

const fonte = async (pedidos: Pedido[], casa?: CasaDeTeste): Promise<FonteDeDados> => {
  const base = await fonteComPedidos(pedidos, casa);
  return { ...base, ...protegerPainel(base) };
};

const ids = (resultado: Awaited<ReturnType<FonteDeDados["listarPedidos"]>>) =>
  resultado.ok ? resultado.valor.pedidos.map((p) => p.id) : resultado;

describe("quem vê os pedidos", () => {
  it("só a gerente vê o “precisa de atenção”", async () => {
    const f = await fonte([pedido("a", { chegouTarde: true })]);
    expect(await f.precisaDeAtencao(BALCAO)).toEqual({ ok: false, erro: "sem-permissao" });
    expect(await f.precisaDeAtencao(GERENTE)).toEqual({
      ok: true,
      valor: [{ tipo: "chegou-tarde", pedidoId: u("a"), referencia: "DAM-0710-AAAA" }],
    });
  });

  it("um papel que não existe não lê pedidos - têm nomes e telefones", async () => {
    const f = await fonte([pedido("a")]);
    const intruso = { sessao: sessaoDeTeste, papel: "cliente" as Papel, agora: AGORA };
    expect(await f.listarPedidos({}, intruso)).toEqual({ ok: false, erro: "sem-permissao" });
    expect(await f.pedidoDoPainel(u("a"), intruso)).toEqual({ ok: false, erro: "sem-permissao" });
  });
});

describe("a leitura dos pedidos da 0026", () => {
  it("lê a iniciativa antiga como loja e devolve a edição e o talão guardados", async () => {
    const antigo = naLoja("a", { estado: "cancelado", canceladoEm: AGORA, versao: 4,
      alteradoEm: lisboa(6, 12), talaoAlteracaoEm: lisboa(6, 11) });
    const f = await fonteComPedidos([{ ...antigo, canceladoPor: "gerente" }]);
    expect(await f.pedidoPorReferencia(antigo.referencia)).toMatchObject({
      canceladoPor: "loja", versao: 4, alteradoEm: lisboa(6, 12), talaoAlteracaoEm: lisboa(6, 11),
    });
  });
});

describe("listar e procurar", () => {
  const varios = () =>
    fonte([
      pedido("c", { levantamentoEm: lisboa(9, 10), criadoEm: lisboa(6, 8) }),
      pedido("a", { levantamentoEm: lisboa(7, 15), criadoEm: lisboa(6, 10) }),
      pedido("b", { levantamentoEm: lisboa(8, 11), criadoEm: lisboa(6, 12), estado: "entregue", entregueEm: lisboa(6, 13) }),
      pedido("d", { levantamentoEm: lisboa(20, 11), estado: "cancelado", canceladoEm: lisboa(6, 20), canceladoPor: "loja" }),
    ]);

  it("filtra por estado e por dia de levantamento, o mais cedo primeiro", async () => {
    const f = await varios();
    expect(ids(await f.listarPedidos({ estados: ["pago"] }, BALCAO))).toEqual([u("a"), u("c")]);
    expect(ids(await f.listarPedidos({ levantamentoDesde: lisboa(8, 0), levantamentoAte: lisboa(9, 23) }, BALCAO))).toEqual(
      [u("b"), u("c")],
    );
  });

  it("o arquivo lê-se do último criado para trás", async () => {
    const f = await varios();
    expect(ids(await f.listarPedidos({ estados: ["entregue", "cancelado", "pago"], ordem: "recentes", limite: 3 }, GERENTE))).toEqual(
      /* «d» foi criado às 9h00 do dia 6, entre o «a» (10h00) e o «c» (8h00). */
      [u("b"), u("a"), u("d")],
    );
  });

  it("pagina com um cursor que o browser devolve sem o ler", async () => {
    const f = await varios();
    const primeira = await f.listarPedidos({ limite: 3 }, GERENTE);
    if (!primeira.ok) throw new Error("devia listar");
    expect(primeira.valor.pedidos).toHaveLength(3);
    expect(primeira.valor.seguinte).not.toBeNull();
    const segunda = await f.listarPedidos({ limite: 3, cursor: primeira.valor.seguinte }, GERENTE);
    expect(segunda.ok && segunda.valor).toMatchObject({ seguinte: null });
    expect(ids(segunda)).toEqual([u("d")]);
  });

  it("um cursor inventado ou uma procura de uma letra são recusados", async () => {
    const f = await varios();
    expect(await f.listarPedidos({ cursor: "abc" }, BALCAO)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["cursor"],
    });
    expect(await f.listarPedidos({ texto: "a" }, BALCAO)).toMatchObject({ ok: false, campos: ["texto"] });
  });

  it("procura pela referência ou pelo nome, sem maiúsculas nem acentos", async () => {
    const f = await fonte([
      pedido("marc", { cliente: { ...pedido("x").cliente, nome: "Márcia Sousa" } }),
      pedido("4f7k", { referencia: "DAM-0710-4F7K" }),
    ]);
    expect(ids(await f.listarPedidos({ texto: "marcia" }, BALCAO))).toEqual([u("marc")]);
    expect(ids(await f.listarPedidos({ texto: "4f7k" }, BALCAO))).toEqual([u("4f7k")]);
  });

  it("um pedido que não existe diz que não existe", async () => {
    expect(await (await fonte([])).pedidoDoPainel("nao-existe", BALCAO)).toEqual({ ok: false, erro: "nao-existe" });
  });
});

describe("entregar", () => {
  it("um entregue continua a ocupar a vaga: o “desfazer” nunca esbarra no limite", async () => {
    const f = await fonte([pedido("a")]);
    await f.marcarEntregue(u("a"), false, BALCAO);
    expect(await f.ocupacao(lisboa(8, 15), lisboa(8, 15))).toEqual([{ inicio: lisboa(8, 15), pedidos: 1 }]);
  });

  it("passa a entregue com a hora, e um segundo toque não faz nada de novo", async () => {
    const f = await fonte([pedido("a")]);
    const primeiro = await f.marcarEntregue(u("a"), false, BALCAO);
    expect(primeiro.ok && primeiro.valor).toMatchObject({ estado: "entregue", entregueEm: AGORA });
    const depois = { ...BALCAO, agora: lisboa(7, 10, 1) };
    const segundo = await f.marcarEntregue(u("a"), false, depois);
    expect(segundo.ok && segundo.valor.entregueEm).toEqual(AGORA);
  });

  it("um pedido cancelado não se entrega", async () => {
    const f = await fonte([pedido("a", { estado: "cancelado", canceladoEm: lisboa(6, 20), canceladoPor: "loja" })]);
    expect(await f.marcarEntregue(u("a"), false, BALCAO)).toEqual({ ok: false, erro: "estado-mudou" });
  });

  it("com dinheiro em falta, só depois de confirmar que se cobrou", async () => {
    const comSinal = pedido("a", { modoPagamento: "sinal", pagoOnlineCent: 10050 });
    const f = await fonte([comSinal]);
    expect(await f.marcarEntregue(u("a"), false, BALCAO)).toEqual({ ok: false, erro: "falta-cobrar" });
    expect((await f.marcarEntregue(u("a"), true, BALCAO)).ok).toBe(true);
  });
});

describe("o talão impresso (#47)", () => {
  it("o balcão regista a primeira impressão, com a hora, e a versão do polling sobe", async () => {
    const f = await fonte([naLoja("a")]);
    const antes = await f.versaoPedidos();
    const resultado = await f.marcarImpresso(u("a"), BALCAO);
    expect(resultado.ok && resultado.valor.impressoEm).toEqual(AGORA);
    expect(await f.versaoPedidos()).not.toBe(antes);
  });

  it("um reimprimir não muda a primeira hora, nem a versão", async () => {
    const f = await fonte([naLoja("a")]);
    await f.marcarImpresso(u("a"), BALCAO);
    const antes = await f.versaoPedidos();
    const outra = await f.marcarImpresso(u("a"), { ...BALCAO, agora: lisboa(7, 11) });
    expect(outra.ok && outra.valor).toMatchObject({ versao: 2, impressoEm: AGORA });
    expect(await f.versaoPedidos()).toBe(antes);
  });

  it("um pedido que não existe diz que não existe", async () => {
    expect(await (await fonte([])).marcarImpresso(u("zz"), BALCAO)).toEqual({ ok: false, erro: "nao-existe" });
  });
});

describe("o talão de cancelamento (0018)", () => {
  const cancelado = (alteracoes: Partial<Pedido> = {}) =>
    naLoja("a", { estado: "cancelado", canceladoEm: lisboa(6, 20), canceladoPor: "loja", ...alteracoes });

  it("num cancelado que teve talão, regista a primeira hora, e um reimprimir não a muda", async () => {
    const f = await fonte([cancelado({ impressoEm: lisboa(6, 10) })]);
    const primeiro = await f.marcarCancelamentoImpresso(u("a"), BALCAO);
    expect(primeiro.ok && primeiro.valor.talaoCancelamentoEm).toEqual(AGORA);
    const antes = await f.versaoPedidos();
    const outro = await f.marcarCancelamentoImpresso(u("a"), { ...BALCAO, agora: lisboa(7, 11) });
    expect(outro.ok && outro.valor.talaoCancelamentoEm).toEqual(AGORA);
    expect(await f.versaoPedidos()).toBe(antes);
  });

  it("um cancelado que nunca teve talão, ou um pedido que não foi cancelado, diz que o estado mudou", async () => {
    expect(await (await fonte([cancelado()])).marcarCancelamentoImpresso(u("a"), BALCAO)).toEqual({
      ok: false,
      erro: "estado-mudou",
    });
    expect(await (await fonte([naLoja("a", { impressoEm: lisboa(6, 10) })])).marcarCancelamentoImpresso(u("a"), BALCAO)).toEqual({
      ok: false,
      erro: "estado-mudou",
    });
  });
});

describe("desfazer o entregue", () => {
  const entregue = () => pedido("a", { estado: "entregue", entregueEm: AGORA });

  it("o balcão desfaz nos 5 minutos, e o pedido volta a pago", async () => {
    const f = await fonte([entregue()]);
    const resultado = await f.desfazerEntregue(u("a"), { ...BALCAO, agora: lisboa(7, 10, 4) });
    expect(resultado.ok && resultado.valor).toMatchObject({ estado: "pago", entregueEm: null });
  });

  it("depois dos 5 minutos, o balcão já não; a gerente sim, a qualquer hora", async () => {
    const f = await fonte([entregue()]);
    expect(await f.desfazerEntregue(u("a"), { ...BALCAO, agora: lisboa(7, 10, 6) })).toEqual({
      ok: false,
      erro: "fora-do-prazo",
    });
    expect((await f.desfazerEntregue(u("a"), { ...GERENTE, agora: lisboa(8, 18) })).ok).toBe(true);
  });

  it("não se desfaz o que não foi entregue", async () => {
    expect(await (await fonte([pedido("a")])).desfazerEntregue(u("a"), GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
  });
});

describe("a versão do polling", () => {
  it("muda quando um pedido muda, e não pede papel", async () => {
    const f = await fonte([pedido("a")]);
    const antes = await f.versaoPedidos();
    await f.marcarEntregue(u("a"), false, BALCAO);
    const depoisDeEntregar = await f.versaoPedidos();
    expect(depoisDeEntregar).not.toBe(antes);
    await f.desfazerEntregue(u("a"), BALCAO);
    expect(await f.versaoPedidos()).not.toBe(depoisDeEntregar);
  });

  it("um toque que não muda nada não muda a versão", async () => {
    const f = await fonte([pedido("a", { estado: "cancelado", canceladoEm: lisboa(6, 20), canceladoPor: "loja" })]);
    const antes = await f.versaoPedidos();
    await f.marcarEntregue(u("a"), false, BALCAO);
    expect(await f.versaoPedidos()).toBe(antes);
  });
});

describe("as decisões da gerente", () => {
  it("só a gerente decide: o balcão não cancela, não reembolsa, não muda datas nem trata avisos", async () => {
    const f = await fonte([pedido("a", { chegouTarde: true })]);
    for (const tentativa of [
      await f.cancelarPedido(u("a"), 0, "loja", BALCAO),
      await f.reembolsarPedido(u("a"), 100, BALCAO),
      await f.reagendarPedido(u("a"), lisboa(9, 10).toISOString(), BALCAO),
      await f.tratarAviso(u("a"), "chegou-tarde", BALCAO),
    ]) {
      expect(tentativa).toEqual({ ok: false, erro: "sem-permissao" });
    }
  });

  it("aceitar um pago que chegou tarde tira-o da atenção, e o facto fica", async () => {
    const f = await fonte([pedido("a", { chegouTarde: true })]);
    const tratado = await f.tratarAviso(u("a"), "chegou-tarde", GERENTE);
    expect(tratado.ok && tratado.valor).toMatchObject({ chegouTarde: true, avisosTratados: ["chegou-tarde"] });
    expect(await f.precisaDeAtencao(GERENTE)).toEqual({ ok: true, valor: [] });
  });

  it("cancelar com reembolso total: cancelado, reembolsado e a vaga livre", async () => {
    const f = await fonte([pedido("a")]);
    const resultado = await f.cancelarPedido(u("a"), 33500, "loja", GERENTE);
    if (!resultado.ok) throw new Error("devia cancelar");
    expect(resultado.valor).toMatchObject({
      estado: "cancelado",
      canceladoPor: "loja",
      reembolsos: [expect.objectContaining({ valorCent: 33500 })],
    });
    expect(porDevolverCent(resultado.valor)).toBe(0);
    expect(await f.ocupacao(lisboa(8, 15), lisboa(8, 15))).toEqual([]);
  });

  it("cancelar sem reembolso, e nunca reembolsar mais do que foi pago", async () => {
    const f = await fonte([pedido("a"), pedido("b")]);
    expect((await f.cancelarPedido(u("a"), 0, "loja", GERENTE)).ok).toBe(true);
    expect(await f.cancelarPedido(u("b"), 33501, "loja", GERENTE)).toEqual({ ok: false, erro: "dados-invalidos", campos: ["reembolsoCent"] });
    expect(await f.cancelarPedido(u("b"), 10.5, "loja", GERENTE)).toMatchObject({ ok: false });
  });

  it("um reembolso parcial sem cancelar, e o que sobra para devolver diminui", async () => {
    const f = await fonte([pedido("a", { estado: "entregue", entregueEm: AGORA })]);
    expect((await f.reembolsarPedido(u("a"), 3500, GERENTE)).ok).toBe(true);
    const segundo = await f.reembolsarPedido(u("a"), 30000, GERENTE);
    expect(segundo.ok && porDevolverCent(segundo.valor)).toBe(0);
    expect(await f.reembolsarPedido(u("a"), 1, GERENTE)).toMatchObject({ ok: false, campos: ["valorCent"] });
  });

  it("cancelar um pedido que já não está pago diz que mudou", async () => {
    const f = await fonte([pedido("a", { estado: "entregue", entregueEm: AGORA })]);
    expect(await f.cancelarPedido(u("a"), 0, "loja", GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
  });

  it("mudar o levantamento para uma hora da loja, no futuro", async () => {
    const f = await fonte([pedido("a")]);
    const resultado = await f.reagendarPedido(u("a"), lisboa(9, 11).toISOString(), GERENTE);
    expect(resultado.ok && resultado.valor).toMatchObject({ levantamentoEm: lisboa(9, 11), reagendadoEm: AGORA });
  });

  it("não se muda para uma hora fechada, para o passado, nem para uma vaga cheia", async () => {
    const f = await fonte([pedido("a"), pedido("b", { levantamentoEm: lisboa(9, 11) })]);
    expect((await f.reagendarPedido(u("a"), lisboa(9, 23).toISOString(), GERENTE)).ok).toBe(false);
    expect((await f.reagendarPedido(u("a"), lisboa(6, 11).toISOString(), GERENTE)).ok).toBe(false);
    expect((await f.reagendarPedido(u("a"), "amanhã", GERENTE)).ok).toBe(false);
    const g = await fonte([pedido("a"), pedido("b", { levantamentoEm: lisboa(9, 11) })], { limitePorVaga: 1 });
    expect(await g.reagendarPedido(u("a"), lisboa(9, 11).toISOString(), GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["levantamentoEm"],
    });
  });
});


describe("os pedidos pagos na loja", () => {
  it("avisa quando o dia de um confirmado fecha à loja", async () => {
    const f = await fonte([naLoja("a")]);
    const casa = await f.configuracaoDaCasa();
    expect((await f.guardarHorarios({ ...casa, diasFechados: [{ data: "2026-10-08", fecha: "loja" }] }, GERENTE)).ok).toBe(true);
    expect(await f.precisaDeAtencao(GERENTE)).toEqual({
      ok: true,
      valor: [{ tipo: "dia-fechado", pedidoId: u("a"), referencia: "DAM-0710-AAAA", data: "2026-10-08" }],
    });
  });

  it("mostra possíveis duplicados confirmados e permite tratar o aviso", async () => {
    const f = await fonte([
      naLoja("a"),
      naLoja("b", { confirmadoEm: lisboa(6, 9, 9) }),
    ]);
    expect(await f.precisaDeAtencao(GERENTE)).toEqual({
      ok: true,
      valor: [{ tipo: "possivel-duplicado", pedidoIds: [u("a"), u("b")], referencias: ["DAM-0710-AAAA", "DAM-0710-BAAA"] }],
    });
    await f.tratarAviso(u("a"), "possivel-duplicado", GERENTE);
    expect(await f.precisaDeAtencao(GERENTE)).toEqual({ ok: true, valor: [] });
  });

  it.each([0, -1])("não cancela um por confirmar no prazo ou depois dele (%i ms)", async (desvio) => {
    const f = await fonte([naLoja("a", {
      estado: "por-confirmar", confirmadoEm: null, expiraEm: new Date(AGORA.getTime() + desvio),
    })]);
    expect(await f.cancelarPedido(u("a"), 0, "loja", GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
    const resultado = await f.pedidoDoPainel(u("a"), GERENTE);
    expect(resultado.ok && resultado.valor.canceladoEm).toBeNull();
  });

  it("cancela um por confirmar até ao último milissegundo antes do prazo", async () => {
    const f = await fonte([naLoja("a", {
      estado: "por-confirmar", confirmadoEm: null, expiraEm: new Date(AGORA.getTime() + 1),
    })]);
    expect((await f.cancelarPedido(u("a"), 0, "loja", GERENTE)).ok).toBe(true);
  });

  it("o balcão entrega um confirmado com um toque: paga-se na loja, nesse toque", async () => {
    /* `entregue` quer dizer «levantou e pagou» (`pedidos.md` › Os estados): não
       há «dinheiro em falta» a perguntar, porque nada se pagou antes. */
    const f = await fonte([naLoja("a")]);
    const entregue = await f.marcarEntregue(u("a"), false, BALCAO);
    expect(entregue.ok && entregue.valor).toMatchObject({ estado: "entregue", entregueEm: AGORA });
    const outra = await f.marcarEntregue(u("a"), false, { ...BALCAO, agora: lisboa(7, 10, 1) });
    expect(outra.ok && outra.valor.entregueEm).toEqual(AGORA);
  });

  it("desfazer o entregue volta a confirmado, e não a pago", async () => {
    const f = await fonte([naLoja("a", { estado: "entregue", entregueEm: lisboa(7, 9, 58) })]);
    const desfeito = await f.desfazerEntregue(u("a"), BALCAO);
    expect(desfeito.ok && desfeito.valor).toMatchObject({ estado: "confirmado", entregueEm: null, confirmadoEm: lisboa(6, 9) });
  });

  it("um por confirmar não se entrega nem muda de hora: a casa ainda não disse que o faz", async () => {
    const f = await fonte([naLoja("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: lisboa(8, 9) })]);
    expect(await f.marcarEntregue(u("a"), true, BALCAO)).toEqual({ ok: false, erro: "estado-mudou" });
    expect(await f.reagendarPedido(u("a"), lisboa(9, 11).toISOString(), GERENTE)).toEqual({
      ok: false,
      erro: "estado-mudou",
    });
  });

  it("a gerente cancela um confirmado sem reembolso, e a vaga fica livre", async () => {
    const quando = lisboa(8, 15);
    const f = await fonte([naLoja("a")]);
    expect(await f.ocupacao(quando, quando)).toEqual([{ inicio: quando, pedidos: 1 }]);
    /* Nada se pagou online: não há nada a devolver. */
    expect(await f.cancelarPedido(u("a"), 100, "loja", GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["reembolsoCent"],
    });
    const cancelado = await f.cancelarPedido(u("a"), 0, "loja", GERENTE);
    expect(cancelado.ok && cancelado.valor).toMatchObject({ estado: "cancelado", canceladoEm: AGORA, canceladoPor: "loja" });
    expect(cancelado.ok && cancelado.valor.reembolsos).toEqual([]);
    expect(await f.ocupacao(quando, quando)).toEqual([]);
  });

  it("e cancela um que ainda espera pela casa ou pelo cliente", async () => {
    const f = await fonte([
      naLoja("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: lisboa(8, 9) }),
      naLoja("b", { estado: "a-aguardar-aceite", confirmadoEm: null, expiraEm: lisboa(8, 9), propostaVersao: 1, propostaEm: lisboa(7, 9) }),
    ]);
    for (const nome of ["a", "b"]) {
      const cancelado = await f.cancelarPedido(u(nome), 0, "loja", GERENTE);
      expect(cancelado.ok && cancelado.valor.estado).toBe("cancelado");
    }
  });

  it("a gerente muda a hora de um confirmado, e a hora de antes fica (0015)", async () => {
    const f = await fonte([naLoja("a")]);
    const mudado = await f.reagendarPedido(u("a"), lisboa(9, 11).toISOString(), GERENTE);
    expect(mudado.ok && mudado.valor).toMatchObject({
      estado: "confirmado", levantamentoEm: lisboa(9, 11), reagendadoEm: AGORA, reagendadoDe: lisboa(8, 15),
    });
    /* Uma segunda vez: a hora de antes é a do reagendamento anterior, e não a primeira de todas. */
    const outraVez = await f.reagendarPedido(u("a"), lisboa(9, 12).toISOString(), { ...GERENTE, agora: lisboa(7, 11) });
    expect(outraVez.ok && outraVez.valor).toMatchObject({ levantamentoEm: lisboa(9, 12), reagendadoDe: lisboa(9, 11) });
  });

  it("reagendar para a mesma hora não é reagendar: nada muda", async () => {
    const f = await fonte([naLoja("a")]);
    const mesma = await f.reagendarPedido(u("a"), lisboa(8, 15).toISOString(), GERENTE);
    expect(mesma.ok && mesma.valor).toMatchObject({ levantamentoEm: lisboa(8, 15), reagendadoEm: null, reagendadoDe: null });
    expect(await f.ocupacao(lisboa(8, 15), lisboa(8, 15))).toEqual([{ inicio: lisboa(8, 15), pedidos: 1 }]);
  });

  it("cancelar guarda de quem foi a iniciativa, e recusa outra que não as do contrato", async () => {
    const f = await fonte([naLoja("a"), naLoja("b")]);
    const doCliente = await f.cancelarPedido(u("a"), 0, "cliente", GERENTE);
    expect(doCliente.ok && doCliente.valor).toMatchObject({ estado: "cancelado", canceladoPor: "cliente" });
    for (const iniciativa of ["gerente", "balcao", undefined, null, 1]) {
      expect(await f.cancelarPedido(u("b"), 0, iniciativa, GERENTE)).toEqual({
        ok: false, erro: "dados-invalidos", campos: ["iniciativa"],
      });
    }
    const b = await f.pedidoDoPainel(u("b"), GERENTE);
    expect(b.ok && b.valor.estado).toBe("confirmado");
  });

  it("recusar é a casa a cancelar o que nunca confirmou: fica cancelado, sem confirmadoEm", async () => {
    const f = await fonte([naLoja("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: lisboa(8, 9) })]);
    const recusado = await f.cancelarPedido(u("a"), 0, "loja", GERENTE);
    expect(recusado.ok && recusado.valor).toMatchObject({ estado: "cancelado", canceladoPor: "loja", confirmadoEm: null });
    expect(recusado.ok && foiRecusado(recusado.valor)).toBe(true);
  });

  it("um entregue ou um expirado não se cancela por aqui", async () => {
    const f = await fonte([
      naLoja("a", { estado: "entregue", entregueEm: lisboa(7, 9) }),
      naLoja("b", { estado: "expirado", confirmadoEm: null, expiraEm: lisboa(7, 9), causaExpiracao: "sem-resposta-da-casa" }),
    ]);
    expect(await f.cancelarPedido(u("a"), 0, "loja", GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
    expect(await f.cancelarPedido(u("b"), 0, "loja", GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
  });
});

describe("a resposta da casa e o aceite do cliente (pedidos.md › O aceite do cliente)", () => {
  /* Um pedido com um bolo por medida: espera pela casa, com uma linha sem preço. */
  const comBolo = (nome: string, alteracoes: Partial<Pedido> = {}) => {
    const base = naLoja(nome, { estado: "por-confirmar", confirmadoEm: null, expiraEm: lisboa(8, 9) });
    return {
      ...base,
      linhas: [
        base.linhas[0],
        { ...base.linhas[0], nome: "Bolo por medida", variante: null,
          precoUnitarioCent: null, totalCent: null },
      ],
      ...alteracoes,
    };
  };
  const SEM_NADA = { precos: [], levantamentoEm: null };
  const PRECO_DO_BOLO = { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: null };

  it("o balcão confirma um por-confirmar sem nada novo", async () => {
    const f = await fonte([naLoja("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: lisboa(8, 9) })]);
    const resposta = await f.responderPedido(u("a"), SEM_NADA, BALCAO);
    expect(resposta.ok && resposta.valor).toMatchObject({ estado: "confirmado", confirmadoEm: AGORA, propostaVersao: 0 });
  });

  it("regista quem confirmou e quem mandou a proposta, e o talão não o diz (0027, 18/12)", async () => {
    const f = await fonte([
      naLoja("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: lisboa(8, 9) }),
      comBolo("b"),
    ]);
    const noBalcao = await f.responderPedido(u("a"), SEM_NADA, BALCAO);
    if (!noBalcao.ok) throw new Error(noBalcao.erro);
    expect(noBalcao.valor.registo).toMatchObject([{ acao: "confirmado", papel: "funcionario", iniciativa: null, em: AGORA }]);
    expect(historicoDe(noBalcao.valor).find(e => e.o === "confirmado")?.rotulo).toBe("Confirmado no balcão");
    const papel = talaoDoPedido(noBalcao.valor, { agora: AGORA, fundo: "bloco" }).map(l => l.texto).join(" ");
    expect(papel).not.toContain("Confirmado");

    const proposta = await f.responderPedido(u("b"), PRECO_DO_BOLO, GERENTE);
    if (!proposta.ok) throw new Error(proposta.erro);
    expect(proposta.valor.registo.map(rotuloRegisto)).toEqual(["Proposta enviada pela gerente"]);
  });

  describe("observações da gerente (#213)", () => {
    it("confirma com uma nota sem mudar as observações do cliente", async () => {
      const f = await fonte([naLoja("a", { estado: "por-confirmar", confirmadoEm: null,
        expiraEm: lisboa(8, 9), observacoes: "Sem velas" })]);
      const resposta = await f.responderPedido(u("a"), { ...SEM_NADA, observacoesDaLoja: "  Levante no balcão.\nObrigada.  " }, GERENTE);
      expect(resposta.ok && resposta.valor).toMatchObject({ estado: "confirmado", propostaVersao: 0,
        observacoes: "Sem velas", observacoesDaLoja: "Levante no balcão.\nObrigada." });
      const relido = await f.pedidoDoPainel(u("a"), GERENTE);
      expect(relido.ok && relido.valor.observacoesDaLoja).toBe("Levante no balcão.\nObrigada.");
    });

    it("guarda a nota com o orçamento de qualquer produto", async () => {
      const f = await fonte([comBolo("a")]);
      const resposta = await f.responderPedido(u("a"), { ...PRECO_DO_BOLO, observacoesDaLoja: "Decoração incluída." }, GERENTE);
      expect(resposta.ok && resposta.valor).toMatchObject({ estado: "a-aguardar-aceite", propostaVersao: 1,
        totalCent: 38000, observacoesDaLoja: "Decoração incluída." });
    });

    it("rever só a nota sobe a versão; omitir o campo mantém a mensagem", async () => {
      const f = await fonte([comBolo("a")]);
      await f.responderPedido(u("a"), { ...PRECO_DO_BOLO, observacoesDaLoja: "Primeira nota" }, GERENTE);
      const revista = await f.responderPedido(u("a"), { ...SEM_NADA, observacoesDaLoja: "Nova nota" }, GERENTE);
      expect(revista.ok && revista.valor).toMatchObject({ estado: "a-aguardar-aceite", propostaVersao: 2,
        observacoesDaLoja: "Nova nota" });
      const outra = await f.responderPedido(u("a"), { ...PRECO_DO_BOLO, precos: [{ posicao: 1, precoUnitarioCent: 4600 }] }, GERENTE);
      expect(outra.ok && outra.valor).toMatchObject({ propostaVersao: 3, observacoesDaLoja: "Nova nota" });
    });

    it("apagar a nota numa revisão grava null e invalida a versão anterior", async () => {
      const f = await fonte([comBolo("a")]);
      await f.responderPedido(u("a"), { ...PRECO_DO_BOLO, observacoesDaLoja: "Primeira nota" }, GERENTE);
      const resposta = await f.responderPedido(u("a"), { ...SEM_NADA, observacoesDaLoja: "   " }, GERENTE);
      expect(resposta.ok && resposta.valor).toMatchObject({ propostaVersao: 2, observacoesDaLoja: null });
    });

    it("não reenvia uma proposta com a mesma nota", async () => {
      const f = await fonte([comBolo("a")]);
      await f.responderPedido(u("a"), { ...PRECO_DO_BOLO, observacoesDaLoja: "Nota" }, GERENTE);
      expect(await f.responderPedido(u("a"), { ...SEM_NADA, observacoesDaLoja: " Nota " }, GERENTE))
        .toMatchObject({ ok: false, erro: "dados-invalidos" });
    });
  });

  it("o balcão não escreve observações, mesmo ao confirmar sem alterar preços", async () => {
    const f = await fonte([naLoja("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: lisboa(8, 9) })]);
    expect(await f.responderPedido(u("a"), { ...SEM_NADA, observacoesDaLoja: "Nota" }, BALCAO))
      .toEqual({ ok: false, erro: "sem-permissao" });
  });

  it("recusa observações com mais de 1000 caracteres antes de responder", async () => {
    const f = await fonte([comBolo("a")]);
    expect(await f.responderPedido(u("a"), { ...PRECO_DO_BOLO, observacoesDaLoja: "a".repeat(1001) }, GERENTE))
      .toMatchObject({ ok: false, erro: "dados-invalidos", campos: ["observacoesDaLoja"] });
    const relido = await f.pedidoDoPainel(u("a"), GERENTE);
    expect(relido.ok && relido.valor.estado).toBe("por-confirmar");
  });

  it("não confirma com uma linha ainda sem preço", async () => {
    const f = await fonte([comBolo("a")]);
    expect(await f.responderPedido(u("a"), SEM_NADA, GERENTE)).toMatchObject({ ok: false, campos: ["precos"] });
  });

  it("o balcão não fixa preços: a proposta é da gerente", async () => {
    const f = await fonte([comBolo("a")]);
    expect(await f.responderPedido(u("a"), PRECO_DO_BOLO, BALCAO)).toEqual({ ok: false, erro: "sem-permissao" });
  });

  it("a gerente propõe o preço do bolo: fica à espera do cliente, com o total refeito", async () => {
    const f = await fonte([comBolo("a")]);
    const resposta = await f.responderPedido(u("a"), PRECO_DO_BOLO, GERENTE);
    expect(resposta.ok && resposta.valor).toMatchObject({
      estado: "a-aguardar-aceite",
      propostaVersao: 1,
      propostaEm: AGORA,
      totalCent: 33500 + 4500,
      levantamentoAnteriorEm: null,
    });
    expect(resposta.ok && resposta.valor.linhas[1]).toMatchObject({ precoUnitarioCent: 4500, totalCent: 4500, precoDaProposta: true });
    expect(resposta.ok && resposta.valor.linhas[0].precoDaProposta).toBe(false);
  });

  it("não muda o preço que o cliente viu ao pedir", async () => {
    const f = await fonte([comBolo("a")]);
    const resposta = await f.responderPedido(u("a"), { precos: [{ posicao: 0, precoUnitarioCent: 1 }], levantamentoEm: null }, GERENTE);
    expect(resposta).toMatchObject({ ok: false, campos: ["precos"] });
  });

  it("uma hora nova guarda a que o cliente pediu", async () => {
    /* Ler a ocupação limpa os expirados com a hora real (`bd-pedidos.ts`): o prazo fica no futuro
       de verdade, e não só no do teste. */
    const f = await fonte([naLoja("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: new Date("2099-01-01T00:00:00Z") })]);
    const resposta = await f.responderPedido(u("a"), { precos: [], levantamentoEm: lisboa(9, 11).toISOString() }, GERENTE);
    expect(resposta.ok && resposta.valor).toMatchObject({
      estado: "a-aguardar-aceite",
      levantamentoEm: lisboa(9, 11),
      levantamentoAnteriorEm: lisboa(8, 15),
    });
  });

  it("o prazo do cliente nunca passa da hora de levantamento", async () => {
    /* Levanta amanhã às 9h00: menos de 24 horas depois da proposta. */
    const f = await fonte([comBolo("a", { levantamentoEm: lisboa(8, 9) })]);
    const proposta = await f.responderPedido(u("a"), PRECO_DO_BOLO, GERENTE);
    expect(proposta.ok && proposta.valor.expiraEm).toEqual(lisboa(8, 9));
  });

  it("não envia uma proposta sem tempo nenhum para a aceitar", async () => {
    /* O levantamento já passou (o prazo da casa ainda não): não há prazo que caiba. */
    const f = await fonte([comBolo("a", { levantamentoEm: lisboa(7, 9) })]);
    expect(await f.responderPedido(u("a"), PRECO_DO_BOLO, GERENTE)).toMatchObject({
      ok: false,
      erro: "dados-invalidos",
      campos: ["levantamentoEm"],
    });
  });

  it("uma proposta fora de prazo já não é ativa: não se cancela", async () => {
    const f = await fonte([
      comBolo("a", { estado: "a-aguardar-aceite", propostaVersao: 1, propostaEm: lisboa(6, 9), expiraEm: lisboa(7, 9) }),
    ]);
    expect(await f.cancelarPedido(u("a"), 0, "loja", GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
  });

  it("rever a proposta de volta à hora pedida deixa de mudar a hora", async () => {
    /* Em 2099: mudar a hora lê a ocupação, que limpa os expirados com a hora real, e as 24 horas
       da proposta têm de estar no futuro de verdade. */
    const em2099 = (dia: number, h: number) => new TZDate(2099, 9, dia, h, 0, "Europe/Lisbon");
    const ctx: ContextoPainel = { sessao: sessaoDeTeste, papel: "gerente", agora: em2099(7, 10) };
    const f = await fonte([
      comBolo("a", { criadoEm: em2099(6, 9), levantamentoEm: em2099(8, 15), expiraEm: em2099(8, 9) }),
    ]);
    await f.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4500 }], levantamentoEm: em2099(9, 11).toISOString() }, ctx);
    const revista = await f.responderPedido(u("a"), { precos: [], levantamentoEm: em2099(8, 15).toISOString() }, ctx);
    expect(revista.ok && revista.valor).toMatchObject({ levantamentoEm: em2099(8, 15), levantamentoAnteriorEm: null, propostaVersao: 2 });
  });

  it("a proposta dá 24 horas ao cliente, e depois delas já não se aceita nem recusa", async () => {
    const f = await fonte([comBolo("a")]);
    const proposta = await f.responderPedido(u("a"), PRECO_DO_BOLO, GERENTE);
    expect(proposta.ok && proposta.valor.expiraEm).toEqual(new Date(AGORA.getTime() + 24 * 3_600_000));
    const referencia = proposta.ok ? proposta.valor.referencia : "";
    const tarde = new Date(AGORA.getTime() + 24 * 3_600_000);
    expect(await f.aceitarProposta(referencia, 1, tarde)).toMatchObject({ ok: false, erro: "estado-mudou" });
    expect(await f.recusarProposta(referencia, 1, tarde)).toMatchObject({ ok: false, erro: "estado-mudou" });
    const aTempo = await f.aceitarProposta(referencia, 1, new Date(tarde.getTime() - 60_000));
    expect(aTempo.ok).toBe(true);
  });

  it("recusa um preço absurdo como dado inválido, sem chegar a gravar", async () => {
    const f = await fonte([comBolo("a")]);
    const resposta = await f.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 1_000_001 }], levantamentoEm: null }, GERENTE);
    expect(resposta).toMatchObject({ ok: false, erro: "dados-invalidos" });
  });

  it("não responde a quem já passou o prazo", async () => {
    const f = await fonte([comBolo("a", { expiraEm: lisboa(7, 9) })]);
    expect(await f.responderPedido(u("a"), PRECO_DO_BOLO, GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
  });

  it("o cliente aceita a versão do link, e uma segunda vez não muda nada", async () => {
    const f = await fonte([comBolo("a")]);
    const proposta = await f.responderPedido(u("a"), PRECO_DO_BOLO, GERENTE);
    const referencia = proposta.ok ? proposta.valor.referencia : "";
    const aceite = await f.aceitarProposta(referencia, 1, AGORA);
    expect(aceite.ok && aceite.pedido).toMatchObject({ estado: "confirmado", aceiteEm: AGORA, confirmadoEm: AGORA, versao: 3 });
    const outraVez = await f.aceitarProposta(referencia, 1, AGORA);
    expect(outraVez).toMatchObject({ ok: false, erro: "estado-mudou", pedido: { estado: "confirmado", versao: 3 } });
  });

  it("uma proposta revista não se aceita pelo link antigo", async () => {
    const f = await fonte([comBolo("a")]);
    await f.responderPedido(u("a"), PRECO_DO_BOLO, GERENTE);
    const revista = await f.responderPedido(u("a"), { precos: [{ posicao: 1, precoUnitarioCent: 4000 }], levantamentoEm: null }, GERENTE);
    expect(revista.ok && revista.valor).toMatchObject({ estado: "a-aguardar-aceite", propostaVersao: 2, totalCent: 33500 + 4000 });
    const referencia = revista.ok ? revista.valor.referencia : "";
    expect(await f.aceitarProposta(referencia, 1, AGORA)).toMatchObject({ ok: false, erro: "estado-mudou" });
    const aceite = await f.aceitarProposta(referencia, 2, AGORA);
    expect(aceite.ok && aceite.pedido.estado).toBe("confirmado");
  });

  it("o cliente recusa: cancelado por ele, sem custos", async () => {
    const f = await fonte([comBolo("a")]);
    const proposta = await f.responderPedido(u("a"), PRECO_DO_BOLO, GERENTE);
    const referencia = proposta.ok ? proposta.valor.referencia : "";
    const recusa = await f.recusarProposta(referencia, 1, AGORA);
    expect(recusa.ok && recusa.pedido).toMatchObject({ estado: "cancelado", canceladoPor: "cliente", canceladoEm: AGORA });
    expect(await f.aceitarProposta(referencia, 1, AGORA)).toMatchObject({ ok: false, erro: "estado-mudou" });
  });

  it("uma referência que não existe", async () => {
    const f = await fonte([]);
    expect(await f.aceitarProposta("DAM-0710-ZZZZ", 1, AGORA)).toEqual({ ok: false, erro: "nao-existe" });
  });
});

describe("a gerente pode combinar um dia bloqueado", () => {
  it("reagenda e propõe outra hora sem impor os bloqueios à gerente, nas duas fontes", async () => {
    const confirmado = pedido("a", { estado: "confirmado", modoPagamento: "na-loja", pagoEm: null, pagoOnlineCent: 0, confirmadoEm: lisboa(6, 9) });
    const porConfirmar = pedido("b", { expiraEm: new Date("2099-10-08T09:00:00Z"), estado: "por-confirmar", modoPagamento: "na-loja", pagoEm: null, pagoOnlineCent: 0, confirmadoEm: null });
    const f = await fonteComPedidos([confirmado, porConfirmar]);
    const produto = (await f.produtosDoPainel(GERENTE)).find(p => p.id === "festa-premium")!;
    const entrada: Partial<typeof produto> = { ...produto };
    delete entrada.id;
    delete entrada.arquivado;
    delete entrada.foraDeVenda;
    delete entrada.esgotadoNoDia;
    const gravado = await f.editarProduto(produto.id, { ...entrada, alergenios: [], diasSemEncomenda: [{ de: "2026-10-09", ate: "2026-10-09" }] }, GERENTE);
    expect(gravado.ok).toBe(true);
    expect((await f.reagendarPedido(confirmado.id, lisboa(9, 11).toISOString(), GERENTE)).ok).toBe(true);
    expect((await f.responderPedido(porConfirmar.id, { precos: [], levantamentoEm: lisboa(9, 11).toISOString() }, GERENTE)).ok).toBe(true);
  });
});

describe("editar no balcão", () => {
  const entrada = (p: Pedido, quantidade = 2) => ({
    versao: p.versao, iniciativa: "cliente", linhas: [{ linhaId: 0, quantidade }],
    levantamentoEm: p.levantamentoEm.toISOString(),
  });

  it.each([0, 10])("guarda a fotografia da linha antiga e cota a nova, com %i por cento gravado", async percentagem => {
    const p = naLoja("a", { descontoPercentagem: percentagem, descontoCent: 335 * percentagem, totalCent: 33500 - 335 * percentagem });
    const f = await fonte([p]);
    const produto = (await f.produtosDoPainel(GERENTE)).find(produto => produto.id === "festa-premium")!;
    const dados: Partial<typeof produto> = { ...produto };
    delete dados.id;
    delete dados.arquivado;
    delete dados.foraDeVenda;
    delete dados.esgotadoNoDia;
    const variante = produto.variantes[0];
    const precoNovo = 12345;
    expect((await f.editarProduto(produto.id, { ...dados, alergenios: [], variantes: produto.variantes.map(v =>
      v.id === variante.id ? { ...v, precoCent: precoNovo } : v) }, GERENTE)).ok).toBe(true);
    const alteracao = { ...entrada(p), totalCent: 1, linhas: [
      { linhaId: 0, quantidade: 2 }, { nova: { produtoId: produto.id, varianteId: variante.id, quantidade: 1 } },
    ] };
    const previa = await f.preverEdicao(p.id, { ...alteracao, iniciativa: undefined }, BALCAO);
    expect(previa).toMatchObject({ ok: true, valor: { mudou: true, pedido: { registo: [] } } });
    expect(await f.pedidoDoPainel(p.id, BALCAO)).toMatchObject({ valor: { versao: 1, registo: [] } });
    const r = await f.editarPedido(p.id, alteracao, BALCAO);
    const subtotal = 67000 + precoNovo;
    expect(r).toMatchObject({ ok: true, valor: { avisos: previa.ok ? previa.valor.avisos : [],
      pedido: { versao: 2, totalCent: subtotal - Math.round(subtotal * percentagem / 100),
        linhas: [{ posicao: 0, precoUnitarioCent: 33500 }, { posicao: 1, precoUnitarioCent: precoNovo }],
        registo: [{ acao: "editado", papel: "funcionario", iniciativa: "cliente", sessaoId: BALCAO.sessao.id,
          dispositivo: BALCAO.sessao.dispositivo, antes: { totalCent: p.totalCent }, depois: { linhas: [{ quantidade: 2 }, { quantidade: 1 }] } }],
      } } });
    expect(await f.listarPedidos({}, BALCAO)).toMatchObject({ valor: { pedidos: [{ registo: [{ acao: "editado" }] }] } });
    expect(await f.emailsPendentes({ agora: AGORA, limite: 10 })).toMatchObject([{ pedidoId: p.id, modelo: "alterado-cliente" }]);
  });

  it("distingue as duas iniciativas e só regista como impresso o talão da edição recebida", async () => {
    const p = naLoja("a", { impressoEm: lisboa(7, 9) });
    const f = await fonte([p]);
    const primeira = await f.editarPedido(p.id, entrada(p, 2), BALCAO);
    if (!primeira.ok) throw new Error(primeira.erro);
    const segundoContexto = { ...GERENTE, agora: AGORA };
    const segunda = await f.editarPedido(p.id, { ...entrada(primeira.valor.pedido, 3), iniciativa: "loja" }, segundoContexto);
    if (!segunda.ok) throw new Error(segunda.erro);
    const atual = segunda.valor.pedido;
    const marca = new Date(+AGORA + 1);
    expect(atual.alteradoEm).toEqual(marca);
    const rotulos = ["Editado no balcão · a pedido do cliente", "Editado pela gerente · por iniciativa da loja"];
    expect(edicoesDe(atual).map(rotuloRegisto)).toEqual(rotulos);
    expect(historicoDe(atual).filter(e => e.o === "editado").map(e => e.rotulo)).toEqual(rotulos);
    const papel = talaoDoPedido(atual, { agora: segundoContexto.agora, fundo: "bloco" }).map(l => l.texto.trim()).join(" ");
    expect(papel).toContain("ALTERAÇÃO DE PEDIDO");
    expect(papel).toContain("Substitui o talão anterior");
    expect(papel).toContain("Editado no balcão");
    expect(papel).toContain("Editado pela gerente");
    expect(await f.marcarImpresso(p.id, BALCAO, AGORA)).toMatchObject({ ok: true, valor: { talaoAlteracaoEm: new Date(+AGORA) } });
    expect(await f.marcarImpresso(p.id, segundoContexto, marca)).toMatchObject({ ok: true, valor: { talaoAlteracaoEm: marca } });
    expect(await f.marcarImpresso(p.id, BALCAO, AGORA)).toMatchObject({ ok: true, valor: { talaoAlteracaoEm: marca } });
  });

  it("recusa linhas omissas, repetidas ou desconhecidas, iniciativa vazia e papel inválido", async () => {
    const p = naLoja("a");
    const f = await fonte([p]);
    const e = entrada(p);
    for (const linhas of [[], [...e.linhas, ...e.linhas], [{ linhaId: 7, quantidade: 1 }], [{ linhaId: 0, quantidade: 0 }]]) {
      expect(await f.editarPedido(p.id, { ...e, linhas }, BALCAO)).toMatchObject({ ok: false, erro: "dados-invalidos", campos: ["linhas"] });
    }
    expect(await f.editarPedido(p.id, { ...e, iniciativa: null }, BALCAO)).toMatchObject({ erro: "dados-invalidos" });
    expect(await f.editarPedido(p.id, e, { ...BALCAO, papel: "cliente" as Papel })).toMatchObject({ erro: "sem-permissao" });
    expect(await f.pedidoDoPainel(p.id, BALCAO)).toMatchObject({ valor: { registo: [], versao: 1 } });
  });

  it("um orçamento pode sair, mas não entrar; as posições que ficam sobrevivem à edição seguinte", async () => {
    const p = naLoja("a", { estado: "por-confirmar", confirmadoEm: null, expiraEm: lisboa(8, 12) });
    const bolo = { ...p.linhas[0], produtoId: "bolo-por-medida", varianteId: "unica", precoUnitarioCent: null, totalCent: null };
    p.linhas = [bolo, ...p.linhas];
    const f = await fonte([p]);
    const e = { ...entrada(p), linhas: [{ linhaId: 0, quantidade: 0 }, { linhaId: 1, quantidade: 1 }] };
    expect(await f.editarPedido(p.id, { ...e, linhas: [...e.linhas, { nova: { produtoId: bolo.produtoId, varianteId: "unica", quantidade: 1 } }] }, BALCAO)).toMatchObject({ erro: "sob-orcamento" });
    expect(await f.editarPedido(p.id, e, BALCAO)).toMatchObject({ valor: { pedido: { estado: "por-confirmar", expiraEm: p.expiraEm, linhas: [{ posicao: 1 }] } } });
    expect(await f.editarPedido(p.id, { ...e, versao: 2, linhas: [{ linhaId: 1, quantidade: 3 }] }, BALCAO)).toMatchObject({ valor: { pedido: { totalCent: 100500 } } });
  });

  it("só uma edição da mesma versão grava; a impressão e a entrega também invalidam a edição aberta", async () => {
    const p = naLoja("a");
    const f = await fonte([p]);
    const e = entrada(p);
    const duas = await Promise.all([f.editarPedido(p.id, e, BALCAO), f.editarPedido(p.id, e, GERENTE)]);
    expect(duas.filter(r => r.ok)).toHaveLength(1);
    expect(duas.find(r => !r.ok)).toMatchObject({ erro: "pedido-mudou" });
    await f.marcarImpresso(p.id, BALCAO);
    expect(await f.editarPedido(p.id, { ...e, versao: 2 }, BALCAO)).toMatchObject({ erro: "pedido-mudou" });
    await f.marcarEntregue(p.id, true, BALCAO);
    expect(await f.editarPedido(p.id, { ...e, versao: 3 }, BALCAO)).toMatchObject({ erro: "pedido-mudou" });
    expect(await f.editarPedido(p.id, { ...e, versao: 4 }, BALCAO)).toMatchObject({ erro: "estado-mudou" });
  });

  it("o balcão cancela ou recusa e o histórico sobrevive à sessão", async () => {
    const a = naLoja("a");
    const b = naLoja("b", { estado: "por-confirmar", expiraEm: lisboa(8, 12), confirmadoEm: null });
    const f = await fonte([a, b]);
    for (const [p, acao] of [[a, "cancelado"], [b, "recusado"]] as const) {
      expect(await f.cancelarPedido(p.id, 0, null, BALCAO)).toMatchObject({ erro: "dados-invalidos" });
      expect(await f.cancelarPedido(p.id, 0, "loja", BALCAO)).toMatchObject({ ok: true });
      expect(await f.pedidoDoPainel(p.id, GERENTE)).toMatchObject({ valor: { registo: [{ acao, iniciativa: "loja",
        papel: "funcionario", sessaoId: BALCAO.sessao.id, dispositivo: BALCAO.sessao.dispositivo, antes: null, depois: null }] } });
    }
  });
});

describe("avisos e limites de cada linha na edição", () => {
  it("o produto arquivado só se mantém ou se tira; um produto ao kg pode mudar de unidades sem inventar peso", async () => {
    const p = naLoja("a");
    const kg = { ...p.linhas[0], produtoId: "bolo-de-cenoura", unidade: "kg" as const, quantidade: 12, unidades: 12,
      precoUnitarioCent: 1700, totalCent: null };
    p.linhas.push(kg);
    const f = await fonte([p]);
    await f.arquivarProduto("festa-premium", true, GERENTE);
    const e = { versao: 1, iniciativa: "cliente", levantamentoEm: p.levantamentoEm.toISOString(),
      linhas: [{ linhaId: 0, quantidade: 1 }, { linhaId: 1, quantidade: 24, unidades: 24 }] };
    expect(await f.editarPedido(p.id, { ...e, linhas: [{ linhaId: 0, quantidade: 2 }, e.linhas[1]] }, BALCAO)).toMatchObject({ erro: "dados-invalidos" });
    expect(await f.editarPedido(p.id, e, BALCAO)).toMatchObject({ valor: { pedido: { totalCent: 33500,
      linhas: [{ quantidade: 1 }, { unidades: 24, quantidade: 24, precoUnitarioCent: 1700, totalCent: null }] } } });
  });

  it("os bloqueios de produção, do produto e do mínimo da loja são avisos e deixam gravar", async () => {
    const p = naLoja("a", { levantamentoEm: lisboa(7, 11) });
    const f = await fonte([p]);
    const produto = (await f.produtosDoPainel(GERENTE)).find(produto => produto.id === "festa-premium")!;
    const dados: Partial<typeof produto> = { ...produto };
    delete dados.id;
    delete dados.arquivado;
    delete dados.foraDeVenda;
    delete dados.esgotadoNoDia;
    expect((await f.editarProduto(produto.id, { ...dados, alergenios: [], diasSemEncomenda: [{ de: "2026-10-07", ate: "2026-10-07" }],
      tempoProducao: { unidade: "dias", valor: 2 } }, GERENTE)).ok).toBe(true);
    await f.marcarEsgotadoHoje(produto.id, true, BALCAO);
    const definicoes = await f.definicoesLoja();
    expect((await f.guardarDefinicoes({ valorMinimoCent: 70000, aceitarCancelamentosSite: definicoes.aceitarCancelamentosSite, devolverSinalAoCancelar: definicoes.devolverSinalAoCancelar }, GERENTE)).ok).toBe(true);
    const e = { versao: 1, iniciativa: "loja", levantamentoEm: p.levantamentoEm.toISOString(), linhas: [{ linhaId: 0, quantidade: 2 }] };
    const r = await f.editarPedido(p.id, e, BALCAO);
    expect(r).toMatchObject({ ok: true, valor: { avisos: expect.arrayContaining([
      { tipo: "tempo-producao", produtoId: produto.id }, { tipo: "esgotado-hoje", produtoId: produto.id },
      { tipo: "dia-sem-encomenda", produtoId: produto.id }, { tipo: "minimo-loja" },
    ]) } });
  });
});
