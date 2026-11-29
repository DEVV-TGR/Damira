import { TZDate } from "@date-fns/tz";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emailsPorEnviar, pedidos, vagas } from "@/db/esquema";
import { loteEmTransacao } from "@/db/lote";
import { catalogoDeTeste } from "@/db/teste";
import { DESTINO_PEDIDOS } from "@/lib/pedidos";
import { PORTA_DA_LOJA, type Geocodificar, type Ponto } from "@/lib/zona-entrega";
import { montarFonteBd } from "./bd";
import type { LeituraDoPedido } from "./bd-pedidos";
import { comExemplo } from "./exemplo";
import { criarFonteJson } from "./json";
import { PRAZO_DA_RESPOSTA_MS } from "./regras";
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

/* A segunda-feira dos testes dos pedidos (`pedidos-bd.test.ts`): o Kit Premium de
   exemplo dá o primeiro levantamento na quarta às 7h30. */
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

const entrada = (alteracoes: Partial<EntradaPedido> = {}): EntradaPedido => ({
  linhas: [{ produtoId: "festa-premium", varianteId: "20", quantidade: 1 }],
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
    /* O Kit Premium não necessita de confirmação: num levantamento nascia confirmado. */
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

  it("a mesma chave devolve a entrega gravada, sem voltar ao mapa — mesmo com ele em baixo", async () => {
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
    const recusada = await fonte.cancelarPedido(entrega.id, 0, "gerente", { papel: "gerente", agora: AGORA });
    expect(recusada).toMatchObject({ ok: true, valor: { estado: "cancelado", canceladoPor: "gerente" } });
    expect(await ocupadas(db)).toBe(1);
    const emails = await db.select().from(emailsPorEnviar).where(eq(emailsPorEnviar.pedidoId, entrega.id));
    expect(emails.map((e) => e.modelo)).toContain("recusado-cliente");
  });

  it("ao ser cancelada a pedido do cliente", async () => {
    const { fonte, db, entrega } = await lado();
    expect(await fonte.cancelarPedido(entrega.id, 0, "cliente", { papel: "gerente", agora: AGORA })).toMatchObject({ ok: true });
    expect(await ocupadas(db)).toBe(1);
  });

  it("e a gerente ainda não lhe responde: o orçamento com a taxa é a etapa 4", async () => {
    const { fonte, entrega } = await lado();
    const resposta = await fonte.responderPedido(
      entrega.id,
      { precos: [], levantamentoEm: null },
      { papel: "gerente", agora: AGORA },
    );
    expect(resposta).toEqual({ ok: false, erro: "estado-mudou" });
  });
});

describe("sem base de dados", () => {
  it("não há entregas: o pedido acabava num email, sem sítio para o orçamento", async () => {
    const fonte = criarFonteJson();
    expect(await fonte.criarPedido(entrada(), contexto(mapaA(1000)))).toEqual({ ok: false, erro: "entrega-indisponivel" });
  });
});
