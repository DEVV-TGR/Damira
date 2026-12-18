import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { TZDate } from "@date-fns/tz";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { linhasPedido, produtos, produtosExtras, produtosVariancias, quantidadesDia, variantes, variantesLeva } from "@/db/esquema";
import { loteEmTransacao } from "@/db/lote";
import { montarFonteBd } from "./bd";
import { baseComPedidos, guardarPedido, idDeTeste as u } from "./fontes-de-teste";
import { criarFonteJson } from "./json";
import { protegerPainel } from "./papeis";
import type { ContextoPainel, EntradaProduto, FonteDeDados, Pedido } from "./tipos";

/**
 * # «Eliminar» um produto (ponto 44 do feedback da Andreia, 03/12/2026)
 *
 * Um arquivado sai de vez. Na base de dados, de uma de duas formas: **apaga-se
 * de verdade** se nada aponta para ele, ou **fica marcado** (`eliminado_em`,
 * migração `0020`) se já esteve num pedido — as `linhas_pedido` apontam para
 * ele, e um pedido nunca se perde. Nos dois casos, nenhuma leitura o devolve.
 * Estes testes correm num Postgres verdadeiro (PGlite), com o catálogo
 * importado, e conferem as tabelas por baixo, não só o que a fonte responde.
 */

/* Quarta, 7 de outubro de 2026, às 10h00 de Lisboa. */
const AGORA = new TZDate(2026, 9, 7, 10, 0, "Europe/Lisbon");
const GERENTE: ContextoPainel = { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA };
const BALCAO: ContextoPainel = { sessao: sessaoDeTeste, papel: "funcionario", agora: AGORA };
const lisboa = (dia: number, h: number) => new TZDate(2026, 9, dia, h, 0, "Europe/Lisbon");

/** Um pedido já pago, com uma linha do produto dado. */
const pedidoCom = (produtoId: string, nome: string): Pedido => ({
  id: u("elim"),
  referencia: "DAM-0710-ELMN",
  estado: "pago",
  criadoEm: lisboa(6, 9),
  levantamentoEm: lisboa(8, 15),
  cliente: { nome: "Cliente de Teste", email: "teste@example.com", telefone: "+351910000001", nif: null, contaId: null },
  linhas: [
    {
      produtoId,
      varianteId: "unica",
      nome,
      variante: null,
      escolhas: [],
      personalizacao: null,
      unidade: "un",
      quantidade: 1,
      precoUnitarioCent: 2500,
      totalCent: 2500,
      notas: null,
      precoDaProposta: false,
    },
  ],
  observacoes: null,
  totalCent: 2500,
  modoPagamento: "total",
  entrega: null,
  pagoOnlineCent: 2500,
  descontoPercentagem: 0,
  descontoCent: 0,
  reembolsadoCent: 0,
  chegouTarde: false,
  propostaVersao: 0,
  propostaEm: null,
  levantamentoAnteriorEm: null,
  pagoEm: lisboa(6, 9),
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
});

const bolo = (alteracoes: Partial<EntradaProduto> = {}): EntradaProduto => ({
  origem: "encomendas",
  familia: "bolo",
  nome: { pt: "Bolo de Teste para Eliminar", en: null },
  descricao: null,
  carta: null,
  categoria: null,
  subcategoria: null,
  unidade: "un",
  variantes: [{ rotulo: null, pessoas: null, precoCent: 2500, composicao: [] }],
  tipo: "simples",
  tempoProducao: { unidade: "dias", valor: 2 },
  quantidadeMinima: 1,
  multiplo: 1,
  aVendaOnline: true,
  apareceNaEmenta: false,
  alergenios: ["gluten", "ovo"],
  vegan: false,
  semGluten: false,
  pedeConfirmacao: false,
  fotos: ["https://exemplo.public.blob.vercel-storage.com/bolo.webp"],
  sinalPercent: null,
  limite: null,
  ...alteracoes,
});

/** Cria o bolo de teste e arquiva-o, como a gerente faria antes de o eliminar. */
async function boloArquivado(fonte: FonteDeDados, alteracoes: Partial<EntradaProduto> = {}) {
  const criado = await fonte.criarProduto(bolo(alteracoes), GERENTE);
  if (!criado.ok) throw new Error(`criarProduto falhou: ${criado.erro} ${criado.campos ?? ""}`);
  const arquivado = await fonte.arquivarProduto(criado.valor.id, true, GERENTE);
  if (!arquivado.ok) throw new Error(`arquivarProduto falhou: ${arquivado.erro}`);
  return criado.valor;
}

type Db = Awaited<ReturnType<typeof baseComPedidos>>["db"];

/** Quantas linhas cada tabela ainda tem deste produto — o que a fonte não mostra. */
async function rasto(db: Db, id: string) {
  const conta = async (tabela: typeof produtos | typeof variantes | typeof linhasPedido | typeof quantidadesDia, coluna: Parameters<typeof eq>[0]) =>
    (await db.select({ n: sql<number>`count(*)::int` }).from(tabela).where(eq(coluna, id)))[0].n;
  return {
    produtos: await conta(produtos, produtos.id),
    variantes: await conta(variantes, variantes.produtoId),
    linhasPedido: await conta(linhasPedido, linhasPedido.produtoId),
    contadores: await conta(quantidadesDia, quantidadesDia.produtoId),
  };
}

/** Nenhuma leitura o devolve: nem a loja, nem o painel, nem o cesto. */
async function invisivel(fonte: FonteDeDados, id: string) {
  expect((await fonte.listarProdutos({ incluirArquivados: true })).some((p) => p.id === id)).toBe(false);
  expect((await fonte.produtosDoPainel(GERENTE)).some((p) => p.id === id)).toBe(false);
  expect(await fonte.produtoPorId(id)).toBeNull();
  const cesto = await fonte.cotarCesto([{ produtoId: id, varianteId: "unica", quantidade: 1 }]);
  /* O cesto de quem o tinha guardado no browser: a linha é recusada. */
  expect(cesto.ok && cesto.cotacao.valida).toBe(false);
}

describe("na base de dados", () => {
  it("nunca encomendado: apaga-se de verdade, com as variantes e os contadores que sobraram", async () => {
    const { db, fonte } = await baseComPedidos([]);
    const produto = await boloArquivado(fonte);
    /* Um contador de um pedido de teste já apagado: sem o limpar, a chave
       estrangeira recusava o `delete`. */
    await db.insert(quantidadesDia).values({ produtoId: produto.id, dia: "2026-10-08", ocupadas: 1 });

    const resultado = await fonte.eliminarProduto(produto.id, GERENTE);

    expect(resultado).toEqual({ ok: true, valor: { apagado: true, produto: expect.objectContaining({ id: produto.id }) } });
    expect(resultado.ok && resultado.valor.produto.fotos).toEqual(produto.fotos);
    expect(await rasto(db, produto.id)).toEqual({ produtos: 0, variantes: 0, linhasPedido: 0, contadores: 0 });
    await invisivel(fonte, produto.id);
  });

  it("já encomendado: fica na base, marcado, e o pedido continua inteiro", async () => {
    const { db, fonte } = await baseComPedidos([]);
    const produto = await boloArquivado(fonte);
    const pedido = pedidoCom(produto.id, produto.nome.pt);
    /* O pedido entra depois do produto (é ele que aponta), como no site. */
    const outra = await baseComPedidosDepois(db, pedido);

    const resultado = await fonte.eliminarProduto(produto.id, GERENTE);

    expect(resultado.ok && resultado.valor.apagado).toBe(false);
    const [linha] = await db.select().from(produtos).where(eq(produtos.id, produto.id));
    expect(linha.eliminadoEm).toEqual(AGORA);
    expect(linha.arquivado).toBe(true);
    expect(linha.fotos).toEqual(produto.fotos);
    expect(await rasto(db, produto.id)).toEqual({ produtos: 1, variantes: 1, linhasPedido: 1, contadores: 0 });
    await invisivel(fonte, produto.id);

    /* O pedido lê-se como antes: a linha guarda a cópia do nome. */
    const lido = await outra.pedidoDoPainel(pedido.id, GERENTE);
    expect(lido.ok && lido.valor.linhas.map((l) => [l.produtoId, l.nome])).toEqual([[produto.id, produto.nome.pt]]);
  });

  it("um eliminado não volta pelo painel: nem a pôr no site, nem a editar, nem a eliminar outra vez", async () => {
    const { db, fonte } = await baseComPedidos([]);
    const produto = await boloArquivado(fonte);
    await baseComPedidosDepois(db, pedidoCom(produto.id, produto.nome.pt));
    expect((await fonte.eliminarProduto(produto.id, GERENTE)).ok).toBe(true);

    expect(await fonte.arquivarProduto(produto.id, false, GERENTE)).toEqual({ ok: false, erro: "nao-existe" });
    expect(await fonte.tirarDeVenda(produto.id, true, GERENTE)).toEqual({ ok: false, erro: "nao-existe" });
    expect(await fonte.editarProduto(produto.id, bolo(), GERENTE)).toEqual({ ok: false, erro: "nao-existe" });
    expect(await fonte.eliminarProduto(produto.id, GERENTE)).toEqual({ ok: false, erro: "nao-existe" });
    const [linha] = await db.select().from(produtos).where(eq(produtos.id, produto.id));
    expect(linha.arquivado).toBe(true);
    expect(linha.eliminadoEm).toEqual(AGORA);
  });

  it("o id de um eliminado continua ocupado; o de um apagado fica livre", async () => {
    const { db, fonte } = await baseComPedidos([]);
    const marcado = await boloArquivado(fonte, { nome: { pt: "Bolo Rei de Teste", en: null } });
    await baseComPedidosDepois(db, pedidoCom(marcado.id, marcado.nome.pt));
    await fonte.eliminarProduto(marcado.id, GERENTE);
    const apagado = await boloArquivado(fonte, { nome: { pt: "Pao de Lo de Teste", en: null } });
    await fonte.eliminarProduto(apagado.id, GERENTE);

    const deNovoMarcado = await fonte.criarProduto(bolo({ nome: { pt: "Bolo Rei de Teste", en: null } }), GERENTE);
    const deNovoApagado = await fonte.criarProduto(bolo({ nome: { pt: "Pao de Lo de Teste", en: null } }), GERENTE);
    expect(deNovoMarcado.ok && deNovoMarcado.valor.id).toBe(`${marcado.id}-2`);
    expect(deNovoApagado.ok && deNovoApagado.valor.id).toBe(apagado.id);
  });

  it("recusa um que não está arquivado, e nada muda", async () => {
    const { db, fonte } = await baseComPedidos([]);
    const criado = await fonte.criarProduto(bolo(), GERENTE);
    if (!criado.ok) throw new Error("criarProduto falhou");

    expect(await fonte.eliminarProduto(criado.valor.id, GERENTE)).toEqual({ ok: false, erro: "dados-invalidos", campos: ["arquivado"] });
    expect(await rasto(db, criado.valor.id)).toEqual({ produtos: 1, variantes: 1, linhasPedido: 0, contadores: 0 });
    expect(await fonte.produtoPorId(criado.valor.id)).not.toBeNull();
  });

  it("recusa um que um kit ainda leva, mesmo com o kit arquivado: é no kit que se tira", async () => {
    const { db, fonte } = await baseComPedidos([]);
    const simples = await boloArquivado(fonte);
    const kit = await fonte.criarProduto(
      bolo({
        nome: { pt: "Kit de Teste", en: null },
        familia: "box",
        tipo: "composto",
        fotos: [],
        variantes: [{ rotulo: null, pessoas: null, precoCent: 4000, composicao: [], leva: [{ produtoId: simples.id, quantidade: 1 }] }],
      }),
      GERENTE,
    );
    if (!kit.ok) throw new Error(`kit: ${kit.erro} ${kit.campos ?? ""}`);
    await fonte.arquivarProduto(kit.valor.id, true, GERENTE);

    expect(await fonte.eliminarProduto(simples.id, GERENTE)).toEqual({ ok: false, erro: "dados-invalidos", campos: ["kits"] });
    expect(await rasto(db, simples.id)).toMatchObject({ produtos: 1, variantes: 1 });

    /* Eliminado o kit (nunca encomendado, apaga-se), o simples já pode sair. */
    expect((await fonte.eliminarProduto(kit.valor.id, GERENTE)).ok).toBe(true);
    expect((await db.select().from(variantesLeva).where(eq(variantesLeva.simplesId, simples.id))).length).toBe(0);
    const resultado = await fonte.eliminarProduto(simples.id, GERENTE);
    expect(resultado.ok && resultado.valor.apagado).toBe(true);
    expect(await rasto(db, simples.id)).toMatchObject({ produtos: 0, variantes: 0 });
  });

  it("um simples que só um kit já eliminado leva fica marcado, e o kit eliminado continua a lê-lo", async () => {
    const { db, fonte } = await baseComPedidos([]);
    const simples = await boloArquivado(fonte);
    const kit = await fonte.criarProduto(
      bolo({
        nome: { pt: "Kit de Teste", en: null },
        familia: "box",
        tipo: "composto",
        fotos: [],
        variantes: [{ rotulo: null, pessoas: null, precoCent: 4000, composicao: [], leva: [{ produtoId: simples.id, quantidade: 1 }] }],
      }),
      GERENTE,
    );
    if (!kit.ok) throw new Error("kit falhou");
    await fonte.arquivarProduto(kit.valor.id, true, GERENTE);
    /* O kit foi encomendado: fica marcado, e continua a apontar para o simples. */
    await baseComPedidosDepois(db, { ...pedidoCom(kit.valor.id, "Kit de Teste"), id: u("kit"), referencia: "DAM-0710-KTTT" });
    expect((await fonte.eliminarProduto(kit.valor.id, GERENTE)).ok).toBe(true);

    const resultado = await fonte.eliminarProduto(simples.id, GERENTE);
    expect(resultado.ok && resultado.valor.apagado).toBe(false);
    expect(await rasto(db, simples.id)).toMatchObject({ produtos: 1, variantes: 1 });
    await invisivel(fonte, simples.id);
  });

  it("as peças ligadas (variâncias, extras) só perdem a ligação a este produto", async () => {
    const { db, fonte } = await baseComPedidos([]);
    const produto = await boloArquivado(fonte, {
      variancias: [{ nome: { pt: "Sabor", en: null }, escolhas: [{ nome: { pt: "Morango", en: null }, acrescimoCent: 0, ativa: true, foto: null }] }],
      extras: [{ nome: { pt: "Vela", en: null }, precoCent: 50, maximo: 5, ativo: true }],
    });
    const ligacoes = async () => ({
      variancias: (await db.select().from(produtosVariancias).where(eq(produtosVariancias.produtoId, produto.id))).length,
      extras: (await db.select().from(produtosExtras).where(eq(produtosExtras.produtoId, produto.id))).length,
    });
    const antes = await ligacoes();

    expect((await fonte.eliminarProduto(produto.id, GERENTE)).ok).toBe(true);
    expect(await ligacoes()).toEqual({ variancias: 0, extras: 0 });
    /* Para o teste dizer alguma coisa, tinha de haver ligações antes. */
    expect(antes.variancias + antes.extras).toBeGreaterThan(0);
  });

  /* A meio: entre as leituras do `eliminarProduto` e o lote que apaga. Um
     `emLote` que primeiro faz a mudança «de outra pessoa», e só depois corre o
     lote verdadeiro. */
  async function comMudancaAMeio(mudanca: (db: Db, id: string) => Promise<unknown>) {
    const { db } = await baseComPedidos([]);
    let antesDoLote: (() => Promise<unknown>) | null = null;
    const fonte = montarFonteBd(
      db,
      async (lote) => {
        const agora = antesDoLote;
        antesDoLote = null;
        if (agora) await agora();
        return loteEmTransacao(db)(lote);
      },
      { deTeste: false },
    );
    const produto = await boloArquivado(fonte);
    antesDoLote = () => mudanca(db, produto.id);
    return { db, fonte, produto };
  }

  it("se voltou ao site a meio, nada sai: nem as variantes", async () => {
    const { db, fonte, produto } = await comMudancaAMeio((db, id) =>
      db.update(produtos).set({ arquivado: false }).where(eq(produtos.id, id)),
    );
    expect(await fonte.eliminarProduto(produto.id, GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
    expect(await rasto(db, produto.id)).toEqual({ produtos: 1, variantes: 1, linhasPedido: 0, contadores: 0 });
    expect(await fonte.produtoPorId(produto.id)).not.toBeNull();
  });

  it("se um pedido passou a apontar para ele a meio, a chave estrangeira desfaz o lote inteiro", async () => {
    const { db, fonte, produto } = await comMudancaAMeio((db, id) => guardarPedido(db, pedidoCom(id, "Bolo")));
    expect(await fonte.eliminarProduto(produto.id, GERENTE)).toEqual({ ok: false, erro: "estado-mudou" });
    expect(await rasto(db, produto.id)).toEqual({ produtos: 1, variantes: 1, linhasPedido: 1, contadores: 0 });
    /* E à segunda tentativa já se marca, porque agora há um pedido. */
    const outra = await fonte.eliminarProduto(produto.id, GERENTE);
    expect(outra.ok && outra.valor.apagado).toBe(false);
  });

  it("só a gerente elimina", async () => {
    const { fonte } = await baseComPedidos([]);
    const produto = await boloArquivado(fonte);
    const painel = protegerPainel(fonte);
    expect(await painel.eliminarProduto(produto.id, BALCAO)).toEqual({ ok: false, erro: "sem-permissao" });
    expect((await painel.eliminarProduto(produto.id, GERENTE)).ok).toBe(true);
  });
});

describe("nos JSON (sem base de dados)", () => {
  it("as mesmas recusas, e o produto sai das leituras", async () => {
    const fonte = criarFonteJson();
    const criado = await fonte.criarProduto(bolo(), GERENTE);
    if (!criado.ok) throw new Error("criarProduto falhou");
    expect(await fonte.eliminarProduto(criado.valor.id, GERENTE)).toEqual({ ok: false, erro: "dados-invalidos", campos: ["arquivado"] });
    await fonte.arquivarProduto(criado.valor.id, true, GERENTE);

    const resultado = await fonte.eliminarProduto(criado.valor.id, GERENTE);
    expect(resultado.ok && resultado.valor.apagado).toBe(true);
    await invisivel(fonte, criado.valor.id);
    expect(await fonte.eliminarProduto(criado.valor.id, GERENTE)).toEqual({ ok: false, erro: "nao-existe" });
  });
});

/**
 * Um pedido gravado numa base que já existe, como o site o grava. O
 * `baseComPedidos` só grava pedidos numa base nova, antes de os produtos de
 * teste existirem; aqui o produto vem primeiro.
 */
async function baseComPedidosDepois(db: Db, pedido: Pedido) {
  await guardarPedido(db, pedido);
  return montarFonteBd(db, loteEmTransacao(db), { deTeste: false });
}
