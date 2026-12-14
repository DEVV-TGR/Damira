import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { TZDate } from "@date-fns/tz";
import { describe, expect, it, vi } from "vitest";
import { fonteDeExemplo } from "./dados/exemplo";
import { CATALOGO_JSON, CONFIGURACAO_JSON, criarFonteJson } from "./dados/json";
import { horasParaPedido, afluenciaDe, confirmarLevantamento, consultarCompraDoCesto, quantidadeParaOMinimo, vagasDoCesto } from "./vagas-servidor";

/* Segunda, 5 de outubro de 2026, às 10h00 de Lisboa. Com a cozinha da casa
   (6h–11h) e um kit de festa de 2 dias, o primeiro levantamento é quarta às
   7h30, à abertura da loja. */
const AGORA = new TZDate(2026, 9, 5, 10, 0, "Europe/Lisbon");
const KIT = [{ produtoId: "festa-premium", varianteId: "20", quantidade: 1 }];

describe("a consulta de compra", () => {
  it("cota uma vez por chamada e volta a ler a ocupação com o mesmo cesto", async () => {
    const fonte = fonteDeExemplo();
    const cotarCesto = vi.spyOn(fonte, "cotarCesto");
    const ocupacao = vi.spyOn(fonte, "ocupacao");

    const primeira = await consultarCompraDoCesto(KIT, fonte, AGORA);
    expect(primeira.cotacao).toMatchObject({ ok: true, cotacao: { valida: true } });
    expect(primeira.vagas.ok).toBe(true);
    expect(cotarCesto).toHaveBeenCalledExactlyOnceWith(KIT);
    expect(ocupacao).toHaveBeenCalledTimes(1);

    await consultarCompraDoCesto(KIT, fonte, AGORA);
    expect(cotarCesto).toHaveBeenCalledTimes(2);
    expect(ocupacao).toHaveBeenCalledTimes(2);
  });

  it("devolve o erro das linhas sem consultar a ocupação", async () => {
    const fonte = fonteDeExemplo();
    const ocupacao = vi.spyOn(fonte, "ocupacao");
    const resultado = await consultarCompraDoCesto([{ ...KIT[0], produtoId: "nao-existe" }], fonte, AGORA);
    expect(resultado.cotacao).toMatchObject({
      ok: true, cotacao: { valida: false, linhas: [{ erro: "produto-desconhecido" }] },
    });
    expect(resultado.vagas).toEqual({ ok: false, motivo: "cesto-invalido" });
    expect(ocupacao).not.toHaveBeenCalled();
  });
});

describe("as vagas de um cesto", () => {
  it("sem tempos de produção, as horas são as da loja, a partir de amanhã, e a confirmar", async () => {
    const resultado = await vagasDoCesto(KIT, criarFonteJson(), AGORA);
    if (!resultado.ok) throw new Error("devia haver horas");
    expect(resultado.aConfirmar).toBe(true);
    // amanhã às 7h30 de Lisboa, a abertura da loja — e não hoje, nem uma hora de produção inventada
    expect(resultado.vagas[0]).toMatchObject({ data: "2026-10-06", hora: "07:30", afluencia: null });
    // das 7h30 às 19h30, de meia em meia hora: a última vaga ainda deixa meia hora de loja aberta
    expect(resultado.vagas.filter((v) => v.data === "2026-10-06")).toHaveLength(25);
  });

  it("com os dados, a hora não é a confirmar", async () => {
    const resultado = await vagasDoCesto(KIT, fonteDeExemplo(), AGORA);
    expect(resultado.ok && resultado.aConfirmar).toBe(false);
  });

  it("um dia de loja fechada não tem horas", async () => {
    const fonte = criarFonteJson({ configuracao: { ...CONFIGURACAO_JSON, diasFechados: [{ data: "2026-10-07", fecha: "loja" }] } });
    const resultado = await vagasDoCesto(KIT, fonte, AGORA);
    expect(resultado.ok && resultado.vagas.some((v) => v.data === "2026-10-07")).toBe(false);
  });

  it("com os dados (aqui, os de exemplo), começam no primeiro levantamento, em hora de Lisboa", async () => {
    const resultado = await vagasDoCesto(KIT, fonteDeExemplo(), AGORA);
    if (!resultado.ok) throw new Error("devia haver vagas");
    expect(resultado.vagas[0]).toEqual({
      inicio: "2026-10-07T06:30:00.000Z",
      data: "2026-10-07",
      hora: "07:30",
      livre: true,
      afluencia: "livre",
    });
    // 30 dias de calendário, de quarta a 4 de novembro
    expect(resultado.vagas.at(-1)?.data).toBe("2026-11-04");
  });

  it("o cesto espera pelo artigo mais lento", async () => {
    /* Um turno de cozinha (5 h) a partir de segunda às 10h00: 1 h na segunda e
       4 h na terça — terça às 10h00. O kit só fica pronto na quarta às 7h30, e
       é por ele que o cesto misto espera. */
    const soCarta = await vagasDoCesto(
      [{ produtoId: "bolo-de-cenoura", varianteId: "unica", quantidade: 12 }],
      fonteDeExemplo(),
      AGORA,
    );
    const misto = await vagasDoCesto(
      [...KIT, { produtoId: "bolo-de-cenoura", varianteId: "unica", quantidade: 12 }],
      fonteDeExemplo(),
      AGORA,
    );
    expect(soCarta.ok && `${soCarta.vagas[0].data} ${soCarta.vagas[0].hora}`).toBe("2026-10-06 10:00");
    expect(misto.ok && `${misto.vagas[0].data} ${misto.vagas[0].hora}`).toBe("2026-10-07 07:30");
  });

  it("o “esgotado hoje” do balcão tira as horas de hoje ao calendário, e a confirmação recusa-as", async () => {
    /* Um artigo de uma hora, para haver horas no próprio dia. */
    const catalogo = CATALOGO_JSON.map((p) =>
      p.id === "bolo-de-cenoura" ? { ...p, tempoProducao: { unidade: "horas" as const, valor: 1 } } : p,
    );
    const fonte = fonteDeExemplo({ catalogo });
    const cesto = [{ produtoId: "bolo-de-cenoura", varianteId: "unica", quantidade: 12 }];
    const antes = await vagasDoCesto(cesto, fonte, AGORA);
    expect(antes.ok && antes.vagas.some((v) => v.data === "2026-10-05")).toBe(true);

    await fonte.marcarEsgotadoHoje("bolo-de-cenoura", true, { sessao: sessaoDeTeste, papel: "funcionario", agora: AGORA });
    const depois = await vagasDoCesto(cesto, fonte, AGORA);
    expect(depois.ok && depois.vagas.some((v) => v.data === "2026-10-05")).toBe(false);
    expect(depois.ok && depois.vagas[0].data).toBe("2026-10-06");
    const hoje15h = new TZDate(2026, 9, 5, 15, 0, "Europe/Lisbon");
    expect((await confirmarLevantamento(cesto, hoje15h, fonte, AGORA)).ok).toBe(false);
  });

  it("um cesto que não se cota não tem vagas", async () => {
    expect(
      await vagasDoCesto([{ produtoId: "nao-existe", varianteId: "unica", quantidade: 1 }], fonteDeExemplo(), AGORA),
    ).toEqual({ ok: false, motivo: "cesto-invalido" });
    expect(await vagasDoCesto([], fonteDeExemplo(), AGORA)).toEqual({ ok: false, motivo: "cesto-invalido" });
  });

  it("uma vaga cheia continua na lista, riscada", async () => {
    const fonte = fonteDeExemplo({ configuracao: { ...CONFIGURACAO_JSON, limitePorVaga: 1 } });
    await fonte.criarPedido(
      {
        linhas: KIT,
        levantamentoEm: "2026-10-07T06:30:00.000Z",
        cliente: { nome: "Cliente de Teste", email: "teste@example.com", telefone: "+351912345678" },
        chaveIdempotencia: "4f1b2c3d-1111-4222-8333-444455556666",
        armadilha: "",
      },
      { agora: AGORA, ip: null, contaId: null },
    );
    const resultado = await vagasDoCesto(KIT, fonte, AGORA);
    expect(resultado.ok && resultado.vagas[0]).toMatchObject({ hora: "07:30", livre: false });
    expect(resultado.ok && resultado.vagas[1]).toMatchObject({ hora: "08:00", livre: true });
  });
});

describe("confirmar a hora escolhida, ao enviar", () => {
  it("aceita uma vaga que o calendário mostrou", async () => {
    expect(await confirmarLevantamento(KIT, new Date("2026-10-07T06:30:00Z"), fonteDeExemplo(), AGORA)).toEqual({
      ok: true,
      aConfirmar: false,
    });
  });

  it("sem dados, aceita uma hora da loja como a confirmar - e recusa uma fora do horário", async () => {
    expect(await confirmarLevantamento(KIT, new Date("2026-10-06T09:00:00Z"), criarFonteJson(), AGORA)).toEqual({
      ok: true,
      aConfirmar: true,
    });
    // 23h00 de Lisboa: a loja está fechada
    expect((await confirmarLevantamento(KIT, new Date("2026-10-06T22:00:00Z"), criarFonteJson(), AGORA)).ok).toBe(false);
  });

  it("recusa uma hora antes de o kit estar pronto", async () => {
    // terça às 7h30: a loja está aberta, mas o kit só fica pronto na quarta
    expect(await confirmarLevantamento(KIT, new Date("2026-10-06T06:30:00Z"), fonteDeExemplo(), AGORA)).toEqual({
      ok: false,
      motivo: "indisponivel",
    });
  });
});

describe("a afluência, em percentagem do limite", () => {
  const casa = { limitePorVaga: 4, limiaresAfluencia: { livre: 25, media: 50 } };

  it.each([
    [0, "livre"],
    [1, "livre"],
    [2, "media"],
    [3, "muita"],
  ] as const)("com limite 4, %i pedido(s) é %s", (ocupadas, afluencia) => {
    expect(afluenciaDe(ocupadas, true, casa)).toBe(afluencia);
  });

  it("uma vaga que já não aceita pedidos é cheia", () => {
    expect(afluenciaDe(4, false, casa)).toBe("cheia");
  });

  it("acima do último degrau, e ainda livre, é muita", () => {
    expect(afluenciaDe(5, true, { ...casa, limitePorVaga: 8 })).toBe("muita");
  });

  it("sem limite por vaga não há cores - percentagem de nada não quer dizer nada", () => {
    expect(afluenciaDe(3, true, { ...casa, limitePorVaga: null })).toBeNull();
  });

  it("os degraus vêm da configuração: outra casa, outras cores", () => {
    const exigente = { limitePorVaga: 4, limiaresAfluencia: { livre: 0, media: 25 } };
    expect(afluenciaDe(1, true, exigente)).toBe("media");
  });
});

describe("os dias bloqueados do cesto", () => {
  const diasSemEncomenda = [{ de: "2026-10-07", ate: "2026-10-08" }];
  const catalogo = CATALOGO_JSON.map(p => p.id === "festa-premium" ? { ...p, diasSemEncomenda } : p);
  it.each([false, true])("inclui nomes e recusa a hora, também sem produção preenchida (%s)", async comTempos => {
    const fonte = comTempos ? fonteDeExemplo({ catalogo }) : criarFonteJson({ catalogo });
    const resultado = await vagasDoCesto(KIT, fonte, AGORA, "en");
    expect(resultado.ok && resultado.diasSemEncomenda).toEqual([
      { data: "2026-10-07", produtos: [catalogo.find(p => p.id === "festa-premium")!.nome.en ?? "Kit Premium"], aSubir: [] },
      { data: "2026-10-08", produtos: [catalogo.find(p => p.id === "festa-premium")!.nome.en ?? "Kit Premium"], aSubir: [] },
    ]);
    expect(resultado.ok && resultado.vagas.some(v => v.data === "2026-10-07")).toBe(false);
    expect(await confirmarLevantamento(KIT, new TZDate(2026, 9, 7, 15, 0, "Europe/Lisbon"), fonte, AGORA)).toEqual({ ok: false, motivo: "indisponivel" });
    const semProduto = await vagasDoCesto([{ produtoId: "bolo-de-cenoura", varianteId: "unica", quantidade: 12 }], fonte, AGORA);
    expect(semProduto.ok && semProduto.vagas.some(v => v.data === "2026-10-07")).toBe(true);
  });
});

describe("um dia com mínimo (o bolo-rei no Natal)", () => {
  /* O bolo de cenoura passa a vender-se ao quilo, de meio em meio, com um mínimo de 2 kg a 07/10. */
  const catalogo = CATALOGO_JSON.map(p => p.id === "bolo-de-cenoura"
    ? { ...p, unidade: "kg" as const, quantidadeMinima: 1, multiplo: 0.5, diasSemEncomenda: [{ de: "2026-10-07", ate: "2026-10-07", minimo: 2 }] }
    : p.id === "festa-premium" ? { ...p, diasSemEncomenda: [{ de: "2026-10-07", ate: "2026-10-07" }] } : p);
  const nome = catalogo.find(p => p.id === "bolo-de-cenoura")!.nome.pt;
  const bolo = (quantidade: number) => ({ produtoId: "bolo-de-cenoura", varianteId: "unica", quantidade });
  const as15 = new TZDate(2026, 9, 7, 15, 0, "Europe/Lisbon");

  it.each([false, true])("com 1 kg, o dia vem em aSubir com a quantidade a que se sobe, e sem vagas (com tempos: %s)", async comTempos => {
    const fonte = comTempos ? fonteDeExemplo({ catalogo }) : criarFonteJson({ catalogo });
    const resultado = await vagasDoCesto([bolo(1)], fonte, AGORA);
    if (!resultado.ok) throw new Error("devia haver horas");
    expect(resultado.diasSemEncomenda).toEqual([
      { data: "2026-10-07", produtos: [], aSubir: [{ linha: 0, produtoId: "bolo-de-cenoura", produto: nome, quantidade: 2, unidade: "kg" }] },
    ]);
    expect(resultado.vagas.some(v => v.data === "2026-10-07")).toBe(false);
  });

  it("não oferece subir para um dia que, mesmo subido, não tem horas livres (loja fechada)", async () => {
    const fonte = criarFonteJson({ catalogo, configuracao: { ...CONFIGURACAO_JSON, diasFechados: [{ data: "2026-10-07", fecha: "loja" }] } });
    const resultado = await vagasDoCesto([bolo(1)], fonte, AGORA);
    if (!resultado.ok) throw new Error("devia haver horas");
    expect(resultado.diasSemEncomenda).toEqual([]);
  });

  it("não oferece subir para um dia antes de o cesto estar pronto", async () => {
    /* O kit precisa de dois dias: a terça, 06/10, não se alcança com ou sem bolo. */
    const naTerca = CATALOGO_JSON.map(p => p.id === "bolo-de-cenoura"
      ? { ...p, unidade: "kg" as const, quantidadeMinima: 1, multiplo: 0.5, diasSemEncomenda: [{ de: "2026-10-06", ate: "2026-10-06", minimo: 2 }] }
      : p);
    const resultado = await vagasDoCesto([...KIT, bolo(1)], fonteDeExemplo({ catalogo: naTerca }), AGORA);
    if (!resultado.ok) throw new Error("devia haver horas");
    expect(resultado.diasSemEncomenda).toEqual([]);
  });

  it("com 2 kg, o dia tem vagas e não vem na lista", async () => {
    const resultado = await vagasDoCesto([bolo(2)], fonteDeExemplo({ catalogo }), AGORA);
    if (!resultado.ok) throw new Error("devia haver horas");
    expect(resultado.diasSemEncomenda).toEqual([]);
    expect(resultado.vagas.some(v => v.data === "2026-10-07")).toBe(true);
  });

  it("com outro produto bloqueado de todo nesse dia, o nome vai em produtos", async () => {
    const resultado = await vagasDoCesto([...KIT, bolo(1)], fonteDeExemplo({ catalogo }), AGORA);
    if (!resultado.ok) throw new Error("devia haver horas");
    expect(resultado.diasSemEncomenda).toEqual([
      { data: "2026-10-07", produtos: ["Kit Premium"], aSubir: [{ linha: 1, produtoId: "bolo-de-cenoura", produto: nome, quantidade: 2, unidade: "kg" }] },
    ]);
  });

  it("confirmarLevantamento recusa 1 kg nesse dia e aceita 2 kg", async () => {
    const fonte = fonteDeExemplo({ catalogo });
    expect(await confirmarLevantamento([bolo(1)], as15, fonte, AGORA)).toEqual({ ok: false, motivo: "indisponivel" });
    expect((await confirmarLevantamento([bolo(2)], as15, fonte, AGORA)).ok).toBe(true);
  });

  it("horasParaPedido nomeia a linha de 1 kg e não a de 2 kg", async () => {
    const fonte = fonteDeExemplo({ catalogo });
    expect((await horasParaPedido("2026-10-07", [{ produtoId: "bolo-de-cenoura", quantidade: 1 }], fonte, AGORA)).produtosBloqueados).toEqual([nome]);
    expect((await horasParaPedido("2026-10-07", [{ produtoId: "bolo-de-cenoura", quantidade: 2 }], fonte, AGORA)).produtosBloqueados).toEqual([]);
  });

  it("sobe para o próximo valor que a cotação aceita", () => {
    expect(quantidadeParaOMinimo({ quantidadeMinima: 1, multiplo: 0.5 }, 2)).toBe(2);
    expect(quantidadeParaOMinimo({ quantidadeMinima: 1, multiplo: 1 }, 1.5)).toBe(2);
    expect(quantidadeParaOMinimo({ quantidadeMinima: 2, multiplo: 1 }, 1.5)).toBe(2);
    expect(quantidadeParaOMinimo({ quantidadeMinima: 0.5, multiplo: 0.1 }, 1.5)).toBe(1.5);
  });
});

describe("aviso de bloqueio à gerente", () => {
  it("informa os produtos do pedido sem tirar as horas da loja", async () => {
    const fonte = fonteDeExemplo({ catalogo: CATALOGO_JSON.map(p => p.id === "festa-premium" ? { ...p, diasSemEncomenda: [{ de: "2026-10-07", ate: "2026-10-07" }] } : p) });
    const resultado = await horasParaPedido("2026-10-07", [{ produtoId: "festa-premium", quantidade: 1 }], fonte, AGORA);
    expect(resultado.produtosBloqueados).toEqual(["Kit Premium"]);
    expect(resultado.horas.some(h => h.livre)).toBe(true);
    expect((await horasParaPedido("2026-10-08", [{ produtoId: "festa-premium", quantidade: 1 }], fonte, AGORA)).produtosBloqueados).toEqual([]);
  });
});

describe("a janela sem tempos de produção", () => {
  it("não acrescenta um dia ao fim da janela ao começar amanhã", async () => {
    const catalogo = CATALOGO_JSON.map(p => p.id === "festa-premium" ? { ...p, diasSemEncomenda: [{ de: "2026-10-07", ate: "2026-10-08" }] } : p);
    const fonte = criarFonteJson({ catalogo, configuracao: { ...CONFIGURACAO_JSON, diasAFrente: 1 } });
    const resultado = await vagasDoCesto(KIT, fonte, AGORA);
    expect(resultado.ok && resultado.diasSemEncomenda).toEqual([]);
    expect(resultado.ok && resultado.vagas.at(-1)?.data).toBe("2026-10-06");
    expect(await confirmarLevantamento(KIT, new TZDate(2026, 9, 9, 15, 0, "Europe/Lisbon"), fonte, AGORA)).toEqual({ ok: false, motivo: "indisponivel" });
  });
});

it("esgotado hoje sem tempos não esgota amanhã", async () => {
  const fonte = criarFonteJson({ catalogo: CATALOGO_JSON.map(p => p.id === "festa-premium" ? { ...p, esgotadoNoDia: "2026-10-05" } : p) });
  const resultado = await vagasDoCesto(KIT, fonte, AGORA);
  expect(resultado.ok && resultado.vagas[0].data).toBe("2026-10-06");
});

it("o aviso da gerente inclui produtos entretanto arquivados", async () => {
  const fonte = fonteDeExemplo({ catalogo: CATALOGO_JSON.map(p => p.id === "festa-premium" ? { ...p, arquivado: true, diasSemEncomenda: [{ de: "2026-10-07", ate: "2026-10-07" }] } : p) });
  expect((await horasParaPedido("2026-10-07", [{ produtoId: "festa-premium", quantidade: 1 }], fonte, AGORA)).produtosBloqueados).toEqual(["Kit Premium"]);
});
