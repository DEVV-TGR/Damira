import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { TZDate } from "@date-fns/tz";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emailsPorEnviar, pedidos, produtos, vagas } from "@/db/esquema";
import { loteEmTransacao } from "@/db/lote";
import { catalogoDeTeste } from "@/db/teste";
import { DESTINO_PEDIDOS } from "@/lib/pedidos";
import { PORTA_DA_LOJA, type Geocodificar, type Ponto } from "@/lib/zona-entrega";
import { montarFonteBd } from "./bd";
import type { LeituraDoPedido } from "./bd-pedidos";
import { comExemplo } from "./exemplo";
import { BOLO_DE_TESTE } from "./fontes-de-teste";
import { criarFonteJson } from "./json";
import { PRAZO_DA_RESPOSTA_MS, PRAZO_DA_TRANSFERENCIA_MS, PRAZO_DO_ACEITE_MS } from "./regras";
import type { EntradaPedido } from "./tipos";

/**
 * # A fronteira cria a entrega ao domicílio (#186, etapa 3)
 *
 * O que se prova aqui, contra um PGlite com o catálogo importado: a entrega nasce
 * `por-confirmar`, paga por transferência e com o custo por saber; a distância é a
 * que o servidor mediu, nunca uma que o browser mande; nada se grava quando a zona
 * recusa; e **uma entrega não ocupa uma vaga de levantamento** — nem ao nascer, nem
 * ao expirar, nem ao ser recusada, que era descontar a vaga de outro pedido.
 */

const modelo = await catalogoDeTeste();
afterAll(() => modelo.fechar());

/* A segunda-feira dos testes dos pedidos (`pedidos-bd.test.ts`): o primeiro levantamento é na
   quarta às 7h30. */
const AGORA = new TZDate(2026, 9, 5, 10, 0, "Europe/Lisbon");
const QUARTA_7H30 = new TZDate(2026, 9, 7, 7, 30, "Europe/Lisbon");

/** O ponto a `metros` da porta da loja, para leste (o mesmo do `zona-entrega.test.ts`, com o rumo a 90°). */
function aDistancia(metros: number): Ponto {
  const d = metros / 6_371_008.8;
  const rumo = Math.PI / 2;
  const la = (PORTA_DA_LOJA.lat * Math.PI) / 180;
  const lo = (PORTA_DA_LOJA.lon * Math.PI) / 180;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(rumo));
  const lo2 = lo + Math.atan2(Math.sin(rumo) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return { lat: (la2 * 180) / Math.PI, lon: (lo2 * 180) / Math.PI };
}

/** Um mapa que encontra a porta a `metros` da loja. */
const mapaA = (metros: number) =>
  vi.fn<Geocodificar>(async () => ({
    ok: true,
    candidatos: [{ ponto: aDistancia(metros), caixa: null, exato: true, codigoPostal: "4445-397" }],
  }));

const MORADA = { rua: "Rua de Exemplo", porta: "12", codigoPostal: "4445-397", localidade: "Ermesinde" };

let chaves = 0;
const novaChave = () => `5a2c3d4e-2222-4333-8444-${String(++chaves).padStart(12, "0")}`;

/* 30 brigadeiros são 36,00 € (32,40 € com o desconto): acima do mínimo de 20 € para entregar e
   abaixo dos 200 € a partir dos quais a entrega é grátis, para a gerente poder pôr uma taxa. */
const BRIGADEIROS = [{ produtoId: "brigadeiro", varianteId: "unica", quantidade: 30 }];

const entrada = (alteracoes: Partial<EntradaPedido> = {}): EntradaPedido => ({
  linhas: BRIGADEIROS,
  levantamentoEm: QUARTA_7H30.toISOString(),
  cliente: { nome: "Márcia de Teste", email: "teste@example.com", telefone: "+351912345678" },
  chaveIdempotencia: novaChave(),
  armadilha: "",
  entrega: MORADA,
  ...alteracoes,
});

let relogio: Date = AGORA;
beforeEach(() => {
  relogio = AGORA;
});

/** A fonte como o site a monta em modo de teste, com o limite por vaga que o teste quiser. */
async function montar(limitePorVaga?: number) {
  const { db } = await modelo.copia();
  const fonte = montarFonteBd(db, loteEmTransacao(db), { deTeste: true, leitura: () => leitura, relogio: () => relogio });
  const exemplo = comExemplo(fonte, { LOJA_EM_TESTE: "1" });
  const leitura: LeituraDoPedido = {
    listarProdutos: exemplo.listarProdutos,
    definicoesLoja: fonte.definicoesLoja,
    opcoesDoBolo: fonte.opcoesDoBolo,
    ocupacao: fonte.ocupacao,
    async configuracaoDaCasa() {
      const config = await exemplo.configuracaoDaCasa();
      return limitePorVaga === undefined ? config : { ...config, limitePorVaga };
    },
  };
  return { fonte, db };
}

const contexto = (geocodificar?: Geocodificar) => ({ agora: AGORA, ip: "203.0.113.1", contaId: null, geocodificar });

describe("criar uma entrega", () => {
  it("nasce por confirmar, a pagar por transferência, com o custo por saber e a distância medida", async () => {
    const { fonte, db } = await montar();
    /* Os brigadeiros não necessitam de confirmação: num levantamento nasciam confirmados. */
    const resultado = await fonte.criarPedido(entrada(), contexto(mapaA(4321.6)));
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.pedido).toMatchObject({
      estado: "por-confirmar",
      modoPagamento: "transferencia",
      confirmadoEm: null,
      expiraEm: new Date(AGORA.getTime() + PRAZO_DA_RESPOSTA_MS),
      entrega: {
        ...MORADA,
        distanciaM: 4322,
        custoCent: null,
        ate: null,
        transferenciaPrazo: null,
        transferenciaRecebidaEm: null,
        transferenciaRecebidaPor: null,
      },
    });
    /* O que a fonte devolve é o que fica gravado. */
    expect(await fonte.pedidoPorReferencia(resultado.pedido.referencia)).toEqual(resultado.pedido);
    const [linha] = await db.select().from(pedidos);
    expect(linha).toMatchObject({ entregaCent: null, entregaDistanciaM: 4322, modoPagamento: "transferencia" });
    expect((await db.select().from(emailsPorEnviar)).map((e) => [e.modelo, e.destinatario])).toEqual([
      ["criado-por-confirmar-cliente", "teste@example.com"],
      ["criado-loja", DESTINO_PEDIDOS],
    ]);
  });

  it("uma morada sem número de porta também é uma entrega", async () => {
    const { fonte } = await montar();
    const resultado = await fonte.criarPedido(entrada({ entrega: { ...MORADA, porta: null } }), contexto(mapaA(1000)));
    expect(resultado.ok && resultado.pedido.entrega).toMatchObject({ porta: null });
  });

  it("não ocupa a vaga de levantamento: nem a reserva, nem a encontra cheia", async () => {
    const { fonte, db } = await montar(1);
    /* Um levantamento enche a única vaga das 7h30. */
    expect((await fonte.criarPedido(entrada({ entrega: null }), contexto())).ok).toBe(true);
    expect((await fonte.criarPedido(entrada(), contexto(mapaA(2000)))).ok).toBe(true);
    expect(await db.select({ ocupadas: vagas.ocupadas }).from(vagas)).toEqual([{ ocupadas: 1 }]);
  });

  it("a mesma chave devolve a entrega gravada, sem voltar ao mapa - mesmo com ele em baixo", async () => {
    const { fonte, db } = await montar();
    const primeira = entrada();
    const mapa = mapaA(3000);
    const criada = await fonte.criarPedido(primeira, contexto(mapa));
    const emBaixo = vi.fn<Geocodificar>(async () => ({ ok: false }));
    expect(await fonte.criarPedido(primeira, contexto(emBaixo))).toEqual(criada);
    expect(mapa).toHaveBeenCalledTimes(1);
    expect(emBaixo).not.toHaveBeenCalled();
    expect(await db.select().from(pedidos)).toHaveLength(1);
    expect(await db.select().from(emailsPorEnviar)).toHaveLength(2);
  });

  it.each<[string, Geocodificar, string]>([
    ["6 000 m entram", mapaA(6000), "ok"],
    ["6 001 m ficam fora", mapaA(6001), "entrega-fora"],
    ["o mapa não encontra nada", async () => ({ ok: true, candidatos: [] }), "entrega-inconclusiva"],
    ["o mapa não responde", async () => ({ ok: false }), "entrega-falha-servico"],
  ])("%s", async (_nome, mapa, esperado) => {
    const { fonte, db } = await montar();
    const resultado = await fonte.criarPedido(entrada(), contexto(mapa));
    expect(resultado.ok ? "ok" : resultado.erro).toBe(esperado);
    if (esperado === "ok") return;
    /* Recusada pela zona, não se grava nada: nem pedido, nem vaga, nem email. */
    expect(await db.select().from(pedidos)).toHaveLength(0);
    expect(await db.select().from(vagas)).toHaveLength(0);
    expect(await db.select().from(emailsPorEnviar)).toHaveLength(0);
  });

  it("sem mapa no contexto, não há entregas", async () => {
    const { fonte, db } = await montar();
    expect(await fonte.criarPedido(entrada(), contexto())).toEqual({ ok: false, erro: "entrega-indisponivel" });
    expect(await db.select().from(pedidos)).toHaveLength(0);
  });

  it("só dentro do horário das entregas (7h00-19h00): às 19h30 levanta-se, mas não se entrega", async () => {
    const { fonte, db } = await montar();
    const as = (hora: number, minutos: number) => new TZDate(2026, 9, 7, hora, minutos, "Europe/Lisbon").toISOString();
    const mapa = mapaA(1000);
    /* A loja está aberta às 19h30: a mesma hora serve para levantar. */
    expect((await fonte.criarPedido(entrada({ entrega: null, levantamentoEm: as(19, 30) }), contexto())).ok).toBe(true);
    expect(await fonte.criarPedido(entrada({ levantamentoEm: as(19, 30) }), contexto(mapa))).toEqual({
      ok: false,
      erro: "entrega-fora-de-horas",
    });
    /* Recusa-se antes do mapa: a morada não sai para um serviço de fora sem precisar. */
    expect(mapa).not.toHaveBeenCalled();
    /* As 19h00 contam. */
    expect((await fonte.criarPedido(entrada({ levantamentoEm: as(19, 0) }), contexto(mapa))).ok).toBe(true);
    expect(await db.select().from(pedidos)).toHaveLength(2);
  });

  it("nem a 23 nem a 24 de dezembro (18/12): levanta-se, mas não se entrega", async () => {
    const { fonte, db } = await montar();
    /* Segunda, 21/12: o calendário chega a 23 e 24 como chegava a qualquer outro dia. */
    relogio = new TZDate(2026, 11, 21, 10, 0, "Europe/Lisbon");
    const contexto = (geocodificar?: Geocodificar) => ({ agora: relogio, ip: "203.0.113.1", contaId: null, geocodificar });
    const dia = (numero: number) => new TZDate(2026, 11, numero, 9, 0, "Europe/Lisbon").toISOString();
    const mapa = mapaA(1000);
    for (const numero of [23, 24]) {
      expect(await fonte.criarPedido(entrada({ levantamentoEm: dia(numero) }), contexto(mapa))).toEqual({
        ok: false,
        erro: "entrega-dia-sem-entregas",
      });
      /* O dia não fecha: a mesma hora serve para levantar. */
      expect((await fonte.criarPedido(entrada({ entrega: null, levantamentoEm: dia(numero) }), contexto())).ok).toBe(true);
    }
    /* Recusa-se antes do mapa, como a hora fora do horário. */
    expect(mapa).not.toHaveBeenCalled();
    /* Depois do Natal entrega-se como sempre (a 22 não: os brigadeiros não ficam prontos a tempo). */
    expect((await fonte.criarPedido(entrada({ levantamentoEm: dia(30) }), contexto(mapa))).ok).toBe(true);
    expect(await db.select().from(pedidos)).toHaveLength(3);
  });

  describe("o mínimo de 20 € para entregar (01/12)", () => {
    /* 12 brigadeiros são 14,40 €; 18 são 21,60 €. */
    const brigadeiros = (quantidade: number) => [{ produtoId: "brigadeiro", varianteId: "unica", quantidade }];
    const QUARTA_SEGUINTE_7H30 = new TZDate(2026, 9, 14, 7, 30, "Europe/Lisbon").toISOString();

    it("recusa uma entrega abaixo dos 20 €, sem gravar nada e sem ir ao mapa", async () => {
      const { fonte, db } = await montar();
      const mapa = mapaA(1000);
      expect(await fonte.criarPedido(entrada({ linhas: brigadeiros(12) }), contexto(mapa))).toEqual({
        ok: false,
        erro: "entrega-abaixo-do-minimo",
      });
      expect(mapa).not.toHaveBeenCalled();
      expect(await db.select().from(pedidos)).toHaveLength(0);
      expect(await db.select().from(emailsPorEnviar)).toHaveLength(0);
    });

    it("o mesmo cesto continua a poder levantar-se na loja", async () => {
      const { fonte } = await montar();
      expect((await fonte.criarPedido(entrada({ linhas: brigadeiros(12), entrega: null }), contexto())).ok).toBe(true);
    });

    it("conta o subtotal: 21,60 € entregam-se", async () => {
      /* ⚠️ Com o desconto ligado (10 %, de 27/11 a 08/12) este teste provava que o mínimo se
         conta ANTES do desconto: os 21,60 € pagavam-se a 19,44 € e entregavam-se na mesma. Com o
         desconto desligado essa diferença não se vê; ao religá-lo, repor o total de 1944 e o
         desconto de 216. */
      const { fonte } = await montar();
      const resultado = await fonte.criarPedido(entrada({ linhas: brigadeiros(18) }), contexto(mapaA(1000)));
      expect(resultado.ok && resultado.pedido).toMatchObject({ totalCent: 2160, descontoCent: 0 });
    });

    it("com o bolo personalizado no cesto passa: o preço é sob orçamento", async () => {
      const { fonte } = await montar();
      const resultado = await fonte.criarPedido(
        entrada({
          levantamentoEm: QUARTA_SEGUINTE_7H30,
          linhas: [{ produtoId: "bolo-por-medida", varianteId: "unica", quantidade: 1, bolo: BOLO_DE_TESTE }],
        }),
        contexto(mapaA(1000)),
      );
      expect(resultado.ok ? "ok" : resultado.erro).toBe("ok");
    });
  });

  it("um cesto recusado não chega a ir ao mapa", async () => {
    const { fonte } = await montar();
    const mapa = mapaA(1000);
    const resultado = await fonte.criarPedido(
      entrada({ linhas: [{ produtoId: "nao-existe", varianteId: "x", quantidade: 1 }] }),
      contexto(mapa),
    );
    expect(resultado).toMatchObject({ ok: false, erro: "artigo-invalido" });
    expect(mapa).not.toHaveBeenCalled();
  });

  it.each<[string, unknown]>([
    ["sem código postal", { ...MORADA, codigoPostal: "" }],
    ["com um código postal sem hífen", { ...MORADA, codigoPostal: "4445397" }],
    ["com a distância declarada pelo browser", { ...MORADA, distanciaM: 10 }],
  ])("recusa uma morada %s, sem ir ao mapa", async (_nome, morada) => {
    const { fonte } = await montar();
    const mapa = mapaA(1000);
    const resultado = await fonte.criarPedido({ ...entrada(), entrega: morada }, contexto(mapa));
    expect(resultado).toEqual({ ok: false, erro: "dados-invalidos" });
    expect(mapa).not.toHaveBeenCalled();
  });
});

describe("depois de criada, a entrega nunca desconta a vaga de outro pedido", () => {
  /* Um levantamento e uma entrega à mesma hora: a vaga tem 1, a do levantamento. */
  async function lado(limitePorVaga?: number) {
    const montada = await montar(limitePorVaga);
    const levantamento = await montada.fonte.criarPedido(entrada({ entrega: null }), contexto());
    const entrega = await montada.fonte.criarPedido(entrada(), contexto(mapaA(2500)));
    if (!levantamento.ok || !entrega.ok) throw new Error("devia ter criado os dois pedidos");
    return { ...montada, entrega: entrega.pedido };
  }
  const ocupadas = async (db: Awaited<ReturnType<typeof montar>>["db"]) =>
    (await db.select({ ocupadas: vagas.ocupadas }).from(vagas))[0]?.ocupadas;

  it("ao expirar às 48 horas", async () => {
    const { fonte, db, entrega } = await lado();
    relogio = new Date(AGORA.getTime() + PRAZO_DA_RESPOSTA_MS);
    await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30);
    expect(await fonte.pedidoPorReferencia(entrega.referencia)).toMatchObject({ estado: "expirado" });
    expect(await ocupadas(db)).toBe(1);
  });

  it("ao ser recusada pela casa, com o email da recusa", async () => {
    const { fonte, db, entrega } = await lado();
    const recusada = await fonte.cancelarPedido(entrega.id, 0, "loja", { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA });
    expect(recusada).toMatchObject({ ok: true, valor: { estado: "cancelado", canceladoPor: "loja" } });
    expect(await ocupadas(db)).toBe(1);
    const emails = await db.select().from(emailsPorEnviar).where(eq(emailsPorEnviar.pedidoId, entrega.id));
    expect(emails.map((e) => e.modelo)).toContain("recusado-cliente");
  });

  it("ao ser cancelada a pedido do cliente", async () => {
    const { fonte, db, entrega } = await lado();
    expect(await fonte.cancelarPedido(entrega.id, 0, "cliente", { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA })).toMatchObject({ ok: true });
    expect(await ocupadas(db)).toBe(1);
  });
});

describe("o orçamento da entrega (etapa 4)", () => {
  const QUARTA_9H = new TZDate(2026, 9, 7, 9, 0, "Europe/Lisbon");
  const QUARTA_8H30 = new TZDate(2026, 9, 7, 8, 30, "Europe/Lisbon");
  const gerente = { sessao: sessaoDeTeste, papel: "gerente" as const, agora: AGORA };
  const orcamento = (custoCent: number, ate: Date | null = null, levantamentoEm: Date | null = null) => ({
    precos: [],
    levantamentoEm: levantamentoEm?.toISOString() ?? null,
    entrega: { custoCent, ate: ate?.toISOString() ?? null },
  });

  /* Um levantamento enche a vaga das 7h30 (limite 1), e a entrega pede as 9h00. */
  async function comEntrega() {
    const montada = await montar(1);
    const levantamento = await montada.fonte.criarPedido(entrada({ entrega: null }), contexto());
    const entrega = await montada.fonte.criarPedido(entrada({ levantamentoEm: QUARTA_9H.toISOString() }), contexto(mapaA(2500)));
    if (!levantamento.ok || !entrega.ok) throw new Error("devia ter criado os dois pedidos");
    return { ...montada, entrega: entrega.pedido };
  }
  const vagasGravadas = async (db: Awaited<ReturnType<typeof montar>>["db"]) =>
    (await db.select({ inicio: vagas.inicio, ocupadas: vagas.ocupadas }).from(vagas)).map((v) => [v.inicio.toISOString(), v.ocupadas]);
  const modelosDe = async (db: Awaited<ReturnType<typeof montar>>["db"], id: string) =>
    (await db.select().from(emailsPorEnviar).where(eq(emailsPorEnviar.pedidoId, id))).map((e) => e.modelo);

  it("a gerente fixa o custo e o intervalo: espera o aceite 24 horas, com o email da proposta", async () => {
    const { fonte, db, entrega } = await comEntrega();
    const resposta = await fonte.responderPedido(entrega.id, orcamento(450, new TZDate(2026, 9, 7, 10, 0, "Europe/Lisbon")), gerente);
    expect(resposta).toMatchObject({
      ok: true,
      valor: {
        estado: "a-aguardar-aceite",
        propostaVersao: 1,
        expiraEm: new Date(AGORA.getTime() + PRAZO_DO_ACEITE_MS),
        levantamentoEm: QUARTA_9H,
        entrega: { custoCent: 450, ate: new TZDate(2026, 9, 7, 10, 0, "Europe/Lisbon"), transferenciaPrazo: null },
      },
    });
    /* O desconto é dos produtos: o total do pedido não muda com a taxa. */
    if (resposta.ok) expect(resposta.valor.totalCent).toBe(entrega.totalCent);
    const [linha] = await db.select().from(pedidos).where(eq(pedidos.id, entrega.id));
    expect(linha).toMatchObject({ entregaCent: 450 });
    expect(await modelosDe(db, entrega.id)).toEqual(["criado-por-confirmar-cliente", "criado-loja", "resposta-cliente"]);
  });

  it("uma entrega grátis é 0, e mesmo assim passa pelo aceite", async () => {
    const { fonte, entrega } = await comEntrega();
    expect(await fonte.responderPedido(entrega.id, orcamento(0), gerente)).toMatchObject({
      ok: true,
      valor: { estado: "a-aguardar-aceite", entrega: { custoCent: 0 } },
    });
  });

  describe("grátis a partir de 200 € em produtos (18/12; eram 100 € desde 02/12)", () => {
    /* 168 brigadeiros são 201,60 € (vão de 6 em 6), e levam mais tempo do que os 30 dos outros: na quarta seguinte. */
    it("a gerente não cobra a entrega: uma taxa é recusada, sem gravar nada; zero passa", async () => {
      const { fonte, db } = await montar();
      const criada = await fonte.criarPedido(
        entrada({ levantamentoEm: new TZDate(2026, 9, 14, 9, 0, "Europe/Lisbon").toISOString(), linhas: [{ produtoId: "brigadeiro", varianteId: "unica", quantidade: 168 }] }),
        contexto(mapaA(2500)),
      );
      if (!criada.ok) throw new Error("devia ter criado a entrega");
      expect(await fonte.responderPedido(criada.pedido.id, orcamento(300), gerente)).toMatchObject({
        ok: false,
        erro: "dados-invalidos",
        campos: ["entrega"],
      });
      expect(await modelosDe(db, criada.pedido.id)).toHaveLength(2);
      expect(await fonte.responderPedido(criada.pedido.id, orcamento(0), gerente)).toMatchObject({
        ok: true,
        valor: { estado: "a-aguardar-aceite", entrega: { custoCent: 0 } },
      });
    });

    /* O bolo personalizado não tem preço ao encomendar: a conta faz-se com o que a gerente fixa. */
    async function comBolo() {
      const montada = await montar();
      const criada = await montada.fonte.criarPedido(
        entrada({
          levantamentoEm: new TZDate(2026, 9, 14, 9, 0, "Europe/Lisbon").toISOString(),
          linhas: [{ produtoId: "bolo-por-medida", varianteId: "unica", quantidade: 1, bolo: BOLO_DE_TESTE }],
        }),
        contexto(mapaA(2500)),
      );
      if (!criada.ok) throw new Error("devia ter criado a entrega do bolo");
      return { ...montada, pedido: criada.pedido };
    }
    const comPreco = (precoUnitarioCent: number, custoCent: number) => ({
      precos: [{ posicao: 0, precoUnitarioCent }],
      levantamentoEm: null,
      entrega: { custoCent, ate: null },
    });

    it("um bolo personalizado orçado em 200,00 € leva a entrega grátis", async () => {
      const { fonte, pedido } = await comBolo();
      expect(await fonte.responderPedido(pedido.id, comPreco(20_000, 500), gerente)).toMatchObject({
        ok: false,
        campos: ["entrega"],
      });
      expect(await fonte.responderPedido(pedido.id, comPreco(20_000, 0), gerente)).toMatchObject({
        ok: true,
        valor: { totalCent: 20_000, descontoCent: 0, entrega: { custoCent: 0 } },
      });
    });

    it("feito com o desconto (27/11 a 08/12), leva a entrega grátis mesmo pagando 180 €", async () => {
      /* Um pedido desses dias guarda os 10 % (`desconto_percentagem`), e a resposta da gerente
         recalcula-os mesmo com o desconto da loja desligado. Sem preço ainda, o desconto é 0. */
      const { fonte, db, pedido } = await comBolo();
      await db.update(pedidos).set({ descontoPercentagem: 10 }).where(eq(pedidos.id, pedido.id));
      expect(await fonte.responderPedido(pedido.id, comPreco(20_000, 500), gerente)).toMatchObject({
        ok: false,
        campos: ["entrega"],
      });
      expect(await fonte.responderPedido(pedido.id, comPreco(20_000, 0), gerente)).toMatchObject({
        ok: true,
        valor: { totalCent: 18_000, descontoCent: 2_000, entrega: { custoCent: 0 } },
      });
    });

    it("orçado em 199,99 €, a gerente põe a taxa como sempre", async () => {
      const { fonte, pedido } = await comBolo();
      expect(await fonte.responderPedido(pedido.id, comPreco(19_999, 500), gerente)).toMatchObject({
        ok: true,
        valor: { entrega: { custoCent: 500 } },
      });
    });
  });

  it("mudar a hora não mexe nas vagas, nem encontra cheia a dos levantamentos", async () => {
    const { fonte, db, entrega } = await comEntrega();
    const antes = await vagasGravadas(db);
    /* As 7h30 estão cheias com o levantamento; a entrega vai para lá na mesma. */
    const resposta = await fonte.responderPedido(entrega.id, orcamento(300, null, QUARTA_7H30), gerente);
    expect(resposta).toMatchObject({ ok: true, valor: { levantamentoEm: QUARTA_7H30, levantamentoAnteriorEm: QUARTA_9H } });
    expect(await vagasGravadas(db)).toEqual(antes);
  });

  it.each<[string, unknown, string]>([
    ["sem o orçamento", { precos: [], levantamentoEm: null }, "entrega"],
    ["com o fim do intervalo antes do início", orcamento(300, QUARTA_8H30), "entrega"],
    ["com o fim do intervalo igual ao início", orcamento(300, QUARTA_9H), "entrega"],
    ["com o fim do intervalo que não é uma data", { precos: [], levantamentoEm: null, entrega: { custoCent: 300, ate: "amanhã" } }, "entrega"],
    ["com início depois das 19h00", orcamento(300, null, new TZDate(2026, 9, 7, 19, 30, "Europe/Lisbon")), "entrega"],
    ["com fim depois das 19h00", orcamento(300, new TZDate(2026, 9, 7, 19, 30, "Europe/Lisbon")), "entrega"],
    ["com fim no dia seguinte", orcamento(300, new TZDate(2026, 9, 8, 10, 0, "Europe/Lisbon")), "entrega"],
    ["com um custo acima de 100 €", orcamento(10_001), "entrega"],
    ["com um custo negativo", orcamento(-1), "entrega"],
  ])("recusa a resposta %s, sem gravar nada", async (_nome, resposta, campo) => {
    const { fonte, db, entrega } = await comEntrega();
    const resultado = await fonte.responderPedido(entrega.id, resposta, gerente);
    expect(resultado).toMatchObject({ ok: false, erro: "dados-invalidos" });
    if (!resultado.ok) expect(resultado.campos?.[0]).toContain(campo);
    expect(await fonte.pedidoPorReferencia(entrega.referencia)).toMatchObject({ estado: "por-confirmar", propostaVersao: 0 });
    expect(await modelosDe(db, entrega.id)).toHaveLength(2);
  });

  it("o balcão não faz orçamentos: fixa dinheiro", async () => {
    const { fonte, entrega } = await comEntrega();
    expect(await fonte.responderPedido(entrega.id, orcamento(300), { sessao: sessaoDeTeste, papel: "funcionario", agora: AGORA })).toEqual({
      ok: false,
      erro: "sem-permissao",
    });
  });

  it("um levantamento não leva custo de entrega", async () => {
    const { fonte, db } = await montar();
    /* Os brigadeiros a pedir confirmação: o levantamento espera pela casa. */
    await db.update(produtos).set({ pedeConfirmacao: true }).where(eq(produtos.id, "brigadeiro"));
    const levantamento = await fonte.criarPedido(entrada({ entrega: null }), contexto());
    if (!levantamento.ok || levantamento.pedido.estado !== "por-confirmar") throw new Error("o levantamento devia esperar pela casa");
    expect(await fonte.responderPedido(levantamento.pedido.id, orcamento(300), gerente)).toMatchObject({
      ok: false,
      erro: "dados-invalidos",
      campos: ["entrega"],
    });
  });

  it("o aceite confirma, conta o prazo da transferência e deixa os dois emails, uma vez só", async () => {
    const { fonte, db, entrega } = await comEntrega();
    const proposta = await fonte.responderPedido(entrega.id, orcamento(450), gerente);
    if (!proposta.ok) throw new Error("devia ter proposto");
    const aceiteEm = new Date(AGORA.getTime() + 3_600_000);
    const aceite = await fonte.aceitarProposta(entrega.referencia, 1, aceiteEm);
    expect(aceite).toMatchObject({
      ok: true,
      pedido: {
        estado: "confirmado",
        aceiteEm,
        confirmadoEm: aceiteEm,
        entrega: { custoCent: 450, transferenciaPrazo: new Date(aceiteEm.getTime() + PRAZO_DA_TRANSFERENCIA_MS) },
      },
    });
    /* O que a fonte devolve é o que ficou gravado, com o prazo calculado em SQL. */
    if (aceite.ok) expect(await fonte.pedidoPorReferencia(entrega.referencia)).toEqual(aceite.pedido);
    /* Repetir o aceite (dois cliques, o filtro de correio) não muda nada nem duplica emails. */
    expect(await fonte.aceitarProposta(entrega.referencia, 1, aceiteEm)).toMatchObject({ ok: false, erro: "estado-mudou" });
    expect(await modelosDe(db, entrega.id)).toEqual([
      "criado-por-confirmar-cliente",
      "criado-loja",
      "resposta-cliente",
      "aceite-cliente",
      "aceite-loja",
    ]);
  });

  it("o prazo da transferência nunca passa da hora da entrega", async () => {
    const { fonte, entrega } = await comEntrega();
    await fonte.responderPedido(entrega.id, orcamento(450), gerente);
    /* Terça às 9h00: 24 horas davam quarta às 9h00, a hora da entrega. Às 9h30 já passava. */
    const aceiteEm = new TZDate(2026, 9, 6, 9, 30, "Europe/Lisbon");
    const aceite = await fonte.aceitarProposta(entrega.referencia, 1, aceiteEm);
    expect(aceite).toMatchObject({ ok: true, pedido: { entrega: { transferenciaPrazo: QUARTA_9H } } });
  });

  it("uma revisão sobe a versão: o link antigo já não aceita, o novo sim", async () => {
    const { fonte, entrega } = await comEntrega();
    await fonte.responderPedido(entrega.id, orcamento(450), gerente);
    const revista = await fonte.responderPedido(entrega.id, orcamento(350), gerente);
    expect(revista).toMatchObject({ ok: true, valor: { propostaVersao: 2, entrega: { custoCent: 350 } } });
    expect(await fonte.aceitarProposta(entrega.referencia, 1, AGORA)).toMatchObject({ ok: false, erro: "estado-mudou" });
    expect(await fonte.aceitarProposta(entrega.referencia, 2, AGORA)).toMatchObject({ ok: true, pedido: { estado: "confirmado" } });
  });

  it("rever sem mudar nada não é uma resposta", async () => {
    const { fonte, entrega } = await comEntrega();
    await fonte.responderPedido(entrega.id, orcamento(450), gerente);
    expect(await fonte.responderPedido(entrega.id, orcamento(450), gerente)).toMatchObject({ ok: false, erro: "dados-invalidos" });
  });

  it("recusar a proposta cancela, sem descontar a vaga do levantamento", async () => {
    const { fonte, db, entrega } = await comEntrega();
    await fonte.responderPedido(entrega.id, orcamento(450, null, QUARTA_7H30), gerente);
    const antes = await vagasGravadas(db);
    expect(await fonte.recusarProposta(entrega.referencia, 1, AGORA)).toMatchObject({
      ok: true,
      pedido: { estado: "cancelado", canceladoPor: "cliente" },
    });
    expect(await vagasGravadas(db)).toEqual(antes);
    expect(await modelosDe(db, entrega.id)).toContain("proposta-recusada-cliente");
  });

  it("a proposta sem resposta expira às 24 horas, sem descontar a vaga do levantamento", async () => {
    const { fonte, db, entrega } = await comEntrega();
    await fonte.responderPedido(entrega.id, orcamento(450, null, QUARTA_7H30), gerente);
    const antes = await vagasGravadas(db);
    relogio = new Date(AGORA.getTime() + PRAZO_DO_ACEITE_MS);
    await fonte.ocupacao(QUARTA_7H30, QUARTA_7H30);
    expect(await fonte.pedidoPorReferencia(entrega.referencia)).toMatchObject({
      estado: "expirado",
      causaExpiracao: "sem-aceite-do-cliente",
    });
    expect(await vagasGravadas(db)).toEqual(antes);
  });
});

describe("o dinheiro e o fim da entrega (etapa 4b)", () => {
  const QUARTA_9H = new TZDate(2026, 9, 7, 9, 0, "Europe/Lisbon");
  const ACEITE_EM = new Date(AGORA.getTime() + 3_600_000);
  const PRAZO = new Date(ACEITE_EM.getTime() + PRAZO_DA_TRANSFERENCIA_MS);
  const gerente = { sessao: sessaoDeTeste, papel: "gerente" as const, agora: AGORA };
  const balcao = (agora: Date) => ({ sessao: sessaoDeTeste, papel: "funcionario" as const, agora });

  /* Uma entrega às 9h00 de quarta, orçamentada e aceite segunda às 11h00: a transferência tem até
     terça às 11h00. */
  async function aceite(levantamentoNaVaga = true, ate: Date | null = null) {
    const montada = await montar(1);
    if (levantamentoNaVaga) await montada.fonte.criarPedido(entrada({ entrega: null }), contexto());
    const criada = await montada.fonte.criarPedido(entrada({ levantamentoEm: QUARTA_9H.toISOString() }), contexto(mapaA(2500)));
    if (!criada.ok) throw new Error("devia ter criado a entrega");
    const proposta = await montada.fonte.responderPedido(
      criada.pedido.id,
      { precos: [], levantamentoEm: null, entrega: { custoCent: 450, ate: ate?.toISOString() ?? null } },
      gerente,
    );
    if (!proposta.ok) throw new Error("devia ter proposto");
    const aceitou = await montada.fonte.aceitarProposta(criada.pedido.referencia, 1, ACEITE_EM);
    if (!aceitou.ok) throw new Error("devia ter aceite");
    return { ...montada, entrega: aceitou.pedido };
  }
  const modelosDe = async (db: Awaited<ReturnType<typeof montar>>["db"], id: string) =>
    (await db.select().from(emailsPorEnviar).where(eq(emailsPorEnviar.pedidoId, id))).map((e) => e.modelo);
  const vagasGravadas = async (db: Awaited<ReturnType<typeof montar>>["db"]) =>
    (await db.select({ inicio: vagas.inicio, ocupadas: vagas.ocupadas }).from(vagas)).map((v) => [v.inicio.toISOString(), v.ocupadas]);

  it("editar a entrega paga conserva a taxa e a duração e devolve a diferença a acertar", async () => {
    const { fonte, db, entrega } = await aceite(true, new TZDate(2026, 9, 7, 10, 0, "Europe/Lisbon"));
    const ctx = balcao(ACEITE_EM);
    const recebida = await fonte.marcarTransferenciaRecebida(entrega.id, ctx);
    if (!recebida.ok) throw new Error("a transferência devia ter ficado marcada");
    const vagasAntes = await vagasGravadas(db);
    const hora = new TZDate(2026, 9, 7, 11, 0, "Europe/Lisbon");
    const e = { versao: recebida.valor.versao, iniciativa: "cliente", linhas: [{ linhaId: 0, quantidade: 180 }],
      levantamentoEm: hora.toISOString() };
    expect(await fonte.editarPedido(entrega.id, { ...e, levantamentoEm: new TZDate(2026, 9, 7, 19, 0, "Europe/Lisbon").toISOString() }, ctx))
      .toMatchObject({ erro: "dados-invalidos" });
    const r = await fonte.editarPedido(entrega.id, e, ctx);
    expect(r).toMatchObject({ valor: { pedido: { totalCent: 21600, entrega: {
      custoCent: 450, ate: new TZDate(2026, 9, 7, 12, 0, "Europe/Lisbon") } },
      avisos: expect.arrayContaining([{ tipo: "entrega-gratis" }, { tipo: "diferenca-a-acertar", diferencaCent: 18000 }]) } });
    expect(await vagasGravadas(db)).toEqual(vagasAntes);
  });

  describe("transferência recebida", () => {
    it("o balcão marca-a: guarda quando e quem, não muda o estado, e o cliente é avisado uma vez", async () => {
      const { fonte, db, entrega } = await aceite();
      const quando = new Date(ACEITE_EM.getTime() + 2 * 3_600_000);
      const marcada = await fonte.marcarTransferenciaRecebida(entrega.id, balcao(quando));
      expect(marcada).toMatchObject({
        ok: true,
        valor: {
          estado: "confirmado",
          entrega: { transferenciaRecebidaEm: quando, transferenciaRecebidaPor: "funcionario" },
        },
      });
      /* O segundo toque, ou o outro tablet: o que se queria aconteceu, e a primeira marca fica. */
      const outra = await fonte.marcarTransferenciaRecebida(entrega.id, { sessao: sessaoDeTeste, papel: "gerente", agora: new Date(quando.getTime() + 60_000) });
      expect(outra).toMatchObject({
        ok: true,
        valor: { entrega: { transferenciaRecebidaEm: quando, transferenciaRecebidaPor: "funcionario" } },
      });
      expect((await modelosDe(db, entrega.id)).filter((m) => m === "transferencia-recebida-cliente")).toHaveLength(1);
    });

    it("também depois do prazo, enquanto ninguém cancelou: o dinheiro chegou", async () => {
      const { fonte, entrega } = await aceite();
      const tarde = new Date(PRAZO.getTime() + 3_600_000);
      expect(await fonte.marcarTransferenciaRecebida(entrega.id, balcao(tarde))).toMatchObject({
        ok: true,
        valor: { entrega: { transferenciaRecebidaEm: tarde } },
      });
    });

    it("depois de entregue marca-se na mesma, sem o email “será entregue”", async () => {
      const { fonte, db, entrega } = await aceite();
      expect(await fonte.marcarEntregue(entrega.id, false, balcao(AGORA))).toMatchObject({ ok: true, valor: { estado: "entregue" } });
      expect(await fonte.marcarTransferenciaRecebida(entrega.id, balcao(AGORA))).toMatchObject({
        ok: true,
        valor: { estado: "entregue", entrega: { transferenciaRecebidaPor: "funcionario" } },
      });
      expect(await modelosDe(db, entrega.id)).not.toContain("transferencia-recebida-cliente");
    });

    it("antes do aceite não há a quem transferir", async () => {
      const { fonte, db } = await montar();
      const criada = await fonte.criarPedido(entrada(), contexto(mapaA(2500)));
      if (!criada.ok) throw new Error("devia ter criado a entrega");
      expect(await fonte.marcarTransferenciaRecebida(criada.pedido.id, balcao(AGORA))).toEqual({ ok: false, erro: "estado-mudou" });
      expect(await modelosDe(db, criada.pedido.id)).toHaveLength(2);
    });

    it("um levantamento paga-se na loja, não por transferência", async () => {
      const { fonte } = await montar();
      const levantamento = await fonte.criarPedido(entrada({ entrega: null }), contexto());
      if (!levantamento.ok) throw new Error("devia ter criado o levantamento");
      expect(await fonte.marcarTransferenciaRecebida(levantamento.pedido.id, balcao(AGORA))).toEqual({
        ok: false,
        erro: "estado-mudou",
      });
    });

    it("um id que não existe", async () => {
      const { fonte } = await montar();
      expect(await fonte.marcarTransferenciaRecebida("nao-e-um-uuid", balcao(AGORA))).toEqual({ ok: false, erro: "nao-existe" });
    });
  });

  describe("cancelar por falta de pagamento", () => {
    it("dentro do prazo não se cancela: o cliente ainda pode transferir", async () => {
      const { fonte, db, entrega } = await aceite();
      const antes = new Date(PRAZO.getTime() - 60_000);
      expect(await fonte.cancelarSemPagamento(entrega.id, balcao(antes))).toEqual({ ok: false, erro: "ainda-no-prazo" });
      expect(await fonte.pedidoPorReferencia(entrega.referencia)).toMatchObject({ estado: "confirmado" });
      expect(await modelosDe(db, entrega.id)).not.toContain("cancelado-sem-pagamento-cliente");
    });

    it("passado o prazo, o balcão cancela: é a casa, com o T15, sem tocar nas vagas, uma vez só", async () => {
      const { fonte, db, entrega } = await aceite();
      const vagasAntes = await vagasGravadas(db);
      const cancelada = await fonte.cancelarSemPagamento(entrega.id, balcao(PRAZO));
      expect(cancelada).toMatchObject({ ok: true, valor: { estado: "cancelado", canceladoPor: "loja", canceladoEm: PRAZO } });
      const [gravada] = await db.select({ iniciativa: pedidos.canceladoPor }).from(pedidos).where(eq(pedidos.id, entrega.id));
      expect(gravada.iniciativa).toBe("loja");
      /* Antes do cancelamento, a proposta que a gerente mandou (0027). */
      expect(cancelada).toMatchObject({ valor: { registo: [{ acao: "respondido", iniciativa: null, papel: "gerente" },
        { acao: "cancelado-sem-pagamento", iniciativa: "loja",
          papel: "funcionario", sessaoId: sessaoDeTeste.id, dispositivo: sessaoDeTeste.dispositivo, em: PRAZO }] } });
      expect(await vagasGravadas(db)).toEqual(vagasAntes);
      /* O segundo toque encontra-a cancelada: nada a fazer, e nenhum email a mais. */
      expect(await fonte.cancelarSemPagamento(entrega.id, balcao(PRAZO))).toMatchObject({ ok: true, valor: { estado: "cancelado" } });
      expect((await modelosDe(db, entrega.id)).filter((m) => m === "cancelado-sem-pagamento-cliente")).toHaveLength(1);
    });

    it("com a transferência marcada, este botão não cancela: o pedido está pago", async () => {
      const { fonte, db, entrega } = await aceite();
      await fonte.marcarTransferenciaRecebida(entrega.id, balcao(AGORA));
      expect(await fonte.cancelarPedido(entrega.id, 0, "cliente", balcao(PRAZO))).toMatchObject({ erro: "sem-permissao" });
      expect(await fonte.cancelarSemPagamento(entrega.id, balcao(PRAZO))).toEqual({ ok: false, erro: "estado-mudou" });
      expect(await modelosDe(db, entrega.id)).not.toContain("cancelado-sem-pagamento-cliente");
    });

    it("cancelado por outra razão não se cancela outra vez", async () => {
      const { fonte, db, entrega } = await aceite();
      await fonte.cancelarPedido(entrega.id, 0, "cliente", gerente);
      expect(await fonte.cancelarSemPagamento(entrega.id, balcao(PRAZO))).toEqual({ ok: false, erro: "estado-mudou" });
      expect(await modelosDe(db, entrega.id)).not.toContain("cancelado-sem-pagamento-cliente");
    });

    it("uma entrega já entregue não se cancela", async () => {
      const { fonte, entrega } = await aceite();
      await fonte.marcarEntregue(entrega.id, false, balcao(AGORA));
      expect(await fonte.cancelarSemPagamento(entrega.id, balcao(PRAZO))).toEqual({ ok: false, erro: "estado-mudou" });
    });

    it("um levantamento não tem prazo de transferência", async () => {
      const { fonte } = await montar();
      const levantamento = await fonte.criarPedido(entrada({ entrega: null }), contexto());
      if (!levantamento.ok) throw new Error("devia ter criado o levantamento");
      expect(await fonte.cancelarSemPagamento(levantamento.pedido.id, balcao(PRAZO))).toEqual({ ok: false, erro: "estado-mudou" });
    });
  });

  describe("entregue", () => {
    it("uma entrega confirmada dá-se por entregue, com ou sem a transferência, e desfaz-se", async () => {
      const { fonte, db, entrega } = await aceite(false);
      const vagasAntes = await vagasGravadas(db);
      expect(await fonte.marcarEntregue(entrega.id, false, balcao(AGORA))).toMatchObject({
        ok: true,
        valor: { estado: "entregue", entregueEm: AGORA, entrega: { transferenciaRecebidaEm: null } },
      });
      expect(await fonte.desfazerEntregue(entrega.id, balcao(AGORA))).toMatchObject({ ok: true, valor: { estado: "confirmado" } });
      expect(await vagasGravadas(db)).toEqual(vagasAntes);
    });

    it("à espera do aceite ainda não se entrega", async () => {
      const { fonte } = await montar();
      const criada = await fonte.criarPedido(entrada(), contexto(mapaA(2500)));
      if (!criada.ok) throw new Error("devia ter criado a entrega");
      expect(await fonte.marcarEntregue(criada.pedido.id, false, balcao(AGORA))).toEqual({ ok: false, erro: "estado-mudou" });
    });
  });
});

describe("reagendar uma entrega com intervalo", () => {
  /* Das 9h00 às 10h00 de quarta, aceite: a gerente combina outra hora com o cliente. */
  const QUARTA_9H = new TZDate(2026, 9, 7, 9, 0, "Europe/Lisbon");
  const QUARTA_10H = new TZDate(2026, 9, 7, 10, 0, "Europe/Lisbon");
  const gerente = { sessao: sessaoDeTeste, papel: "gerente" as const, agora: AGORA };

  async function aceiteComIntervalo() {
    const montada = await montar();
    const criada = await montada.fonte.criarPedido(entrada({ levantamentoEm: QUARTA_9H.toISOString() }), contexto(mapaA(2500)));
    if (!criada.ok) throw new Error("devia ter criado a entrega");
    const proposta = await montada.fonte.responderPedido(
      criada.pedido.id,
      { precos: [], levantamentoEm: null, entrega: { custoCent: 450, ate: QUARTA_10H.toISOString() } },
      gerente,
    );
    if (!proposta.ok) throw new Error("devia ter proposto");
    const aceitou = await montada.fonte.aceitarProposta(criada.pedido.referencia, 1, new Date(AGORA.getTime() + 3_600_000));
    if (!aceitou.ok) throw new Error("devia ter aceite");
    return { ...montada, entrega: aceitou.pedido };
  }

  /* ⚠️ Mudava só o início: para depois das 10h00 batia no `CHECK pedidos_entrega_ate`, e para mais
     cedo deixava um intervalo das 8h00 às 10h00 que ninguém combinou. */
  it.each([
    ["para mais tarde, depois do fim de antes", new TZDate(2026, 9, 7, 11, 0, "Europe/Lisbon"), new TZDate(2026, 9, 7, 12, 0, "Europe/Lisbon")],
    ["para mais cedo", new TZDate(2026, 9, 7, 8, 0, "Europe/Lisbon"), new TZDate(2026, 9, 7, 9, 0, "Europe/Lisbon")],
    ["para outro dia", new TZDate(2026, 9, 8, 9, 30, "Europe/Lisbon"), new TZDate(2026, 9, 8, 10, 30, "Europe/Lisbon")],
  ])("%s: o intervalo anda inteiro, com a mesma duração", async (_, novo, fim) => {
    const { fonte, entrega } = await aceiteComIntervalo();
    expect(await fonte.reagendarPedido(entrega.id, novo.toISOString(), gerente)).toMatchObject({
      ok: true,
      valor: { levantamentoEm: novo, reagendadoDe: QUARTA_9H, entrega: { ate: fim } },
    });
  });

  it("não muda a hora quando o intervalo passaria das 19h00", async () => {
    const { fonte, entrega, db } = await aceiteComIntervalo();
    const novo = new TZDate(2026, 9, 7, 18, 30, "Europe/Lisbon");
    expect(await fonte.reagendarPedido(entrega.id, novo.toISOString(), gerente)).toEqual({
      ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"],
    });
    expect(await fonte.pedidoDoPainel(entrega.id, gerente)).toMatchObject({
      valor: { levantamentoEm: QUARTA_9H, entrega: { ate: QUARTA_10H } },
    });
    const fila = await db.select().from(emailsPorEnviar).where(eq(emailsPorEnviar.pedidoId, entrega.id));
    expect(fila.map(({ modelo }) => modelo)).not.toContain("reagendado-cliente");
  });

  it("sem intervalo, o fim continua vazio", async () => {
    const { fonte } = await montar();
    const criada = await fonte.criarPedido(entrada({ levantamentoEm: QUARTA_9H.toISOString() }), contexto(mapaA(2500)));
    if (!criada.ok) throw new Error("devia ter criado a entrega");
    await fonte.responderPedido(criada.pedido.id, { precos: [], levantamentoEm: null, entrega: { custoCent: 450, ate: null } }, gerente);
    const aceitou = await fonte.aceitarProposta(criada.pedido.referencia, 1, new Date(AGORA.getTime() + 3_600_000));
    if (!aceitou.ok) throw new Error("devia ter aceite");
    const novo = new TZDate(2026, 9, 7, 11, 0, "Europe/Lisbon");
    expect(await fonte.reagendarPedido(aceitou.pedido.id, novo.toISOString(), gerente)).toMatchObject({
      ok: true,
      valor: { levantamentoEm: novo, entrega: { ate: null } },
    });
  });
});

describe("sem base de dados", () => {
  it("não há entregas: o pedido acabava num email, sem sítio para o orçamento", async () => {
    const fonte = criarFonteJson();
    expect(await fonte.criarPedido(entrada(), contexto(mapaA(1000)))).toEqual({ ok: false, erro: "entrega-indisponivel" });
  });
});
