import { sessaoDeTeste } from "@/lib/sessao-de-teste";
import { TZDate } from "@date-fns/tz";
import { describe, expect, it } from "vitest";
import { precoDaVarianteNoEditor } from "@/lib/painel";
import { fonteDeExemplo } from "./exemplo";
import { fonteDaBaseDeDados, NA_BASE_DE_DADOS, BOLO_DE_TESTE } from "./fontes-de-teste";
import { CATALOGO_JSON, CONFIGURACAO_JSON } from "./json";
import { protegerPainel } from "./papeis";
import type { ContextoPainel, EntradaPedido, EntradaProduto, FonteDeDados, Produto } from "./tipos";

/*
 * O painel visto de fora, como o `index.ts` o expõe: a fonte com o papel
 * verificado por cima. São a especificação da implementação sobre a base de
 * dados (#31) — devem passar contra qualquer fonte.
 */

/* Segunda, 5 de outubro de 2026, às 10h00 de Lisboa. A cozinha de exemplo abre
   às 8h00 e a loja às 7h00. */
const AGORA = new TZDate(2026, 9, 5, 10, 0, "Europe/Lisbon");
const GERENTE: ContextoPainel = { sessao: sessaoDeTeste, papel: "gerente", agora: AGORA };
const BALCAO: ContextoPainel = { sessao: sessaoDeTeste, papel: "funcionario", agora: AGORA };
const CONTEXTO_PEDIDO = { agora: AGORA, ip: "203.0.113.1", contaId: null };

/* Um artigo da carta que fica pronto numa hora, para haver vagas no próprio dia
   — é aí que se vê o «esgotado hoje». */
const RAPIDO = "bolo-de-cenoura";

/* Na volta da base de dados (`fontes-de-teste.ts`), a fonte é a dela, sem os
   valores de exemplo: os testes que precisam do tempo do RAPIDO criam pedidos,
   e esses saltam essa volta até os pedidos estarem na base de dados. */
const fonte = async (): Promise<FonteDeDados> => {
  const base = NA_BASE_DE_DADOS
    ? await fonteDaBaseDeDados()
    : fonteDeExemplo({
        catalogo: CATALOGO_JSON.map((p) =>
          p.id === RAPIDO ? { ...p, tempoProducao: { unidade: "horas" as const, valor: 1 } } : p,
        ),
      });
  return { ...base, ...protegerPainel(base) };
};

/* Criam pedidos, e os produtos importados ainda não têm tempos de produção: a
   casa não os deu. Os pedidos na base de dados provam-se em `pedidos-bd.test.ts`. */
const comPedidos = it.skipIf(NA_BASE_DE_DADOS);

const hojeAs = (h: number) => new TZDate(2026, 9, 5, h, 0, "Europe/Lisbon").toISOString();
const amanhaAs = (h: number) => new TZDate(2026, 9, 6, h, 0, "Europe/Lisbon").toISOString();

let chave = 0;
const pedido = (produtoId: string, levantamentoEm: string, quantidade = 12): EntradaPedido => ({
  linhas: [{ produtoId, varianteId: "unica", quantidade }],
  levantamentoEm,
  cliente: { nome: "Cliente de Teste", email: "teste@example.com", telefone: "+351912345678" },
  chaveIdempotencia: `4f1b2c3d-1111-4222-8333-${String(++chave).padStart(12, "0")}`,
  armadilha: "",
});

const novoBolo = (alteracoes: Partial<EntradaProduto> = {}): EntradaProduto => ({
  origem: "encomendas",
  familia: "bolo",
  nome: { pt: "Bolo de Bolacha", en: null },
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
  alergenios: ["glúten", "ovo"],
  vegan: false,
  semGluten: false,
  pedeConfirmacao: false,
  fotos: [],
  sinalPercent: null,
  limite: null,
  ...alteracoes,
});

/* O produto como a gerente o abre para editar: sem o que tem função própria. */
const paraEntrada = (produto: Produto): EntradaProduto => {
  const entrada: Partial<Produto> = { ...produto };
  delete entrada.id;
  delete entrada.arquivado;
  delete entrada.foraDeVenda;
  delete entrada.esgotadoNoDia;
  delete entrada.tempoProducaoDeExemplo;
  return entrada as EntradaProduto;
};

const precoDe = async (f: FonteDeDados, produtoId: string, varianteId: string, quantidade = 1) => {
  /* O bolo por medida só se cota montado (#51). */
  const bolo = produtoId === "bolo-por-medida" ? { bolo: BOLO_DE_TESTE } : {};
  const cotado = await f.cotarCesto([{ produtoId, varianteId, quantidade, ...bolo }]);
  if (!cotado.ok) throw new Error("cotação inválida");
  return cotado.cotacao.linhas[0];
};

describe("o papel verifica-se no servidor, antes de a fonte ser chamada", () => {
  it("o balcão não cria, não edita, não arquiva, não mexe em horários nem em definições - e nada muda", async () => {
    const f = await fonte();
    const antes = await f.produtosDoPainel(BALCAO);
    const premium = (await f.produtoPorId("festa-premium"))!;

    const tentativas = [
      await f.criarProduto(novoBolo(), BALCAO),
      await f.editarProduto("festa-premium", { ...paraEntrada(premium), alergenios: [] }, BALCAO),
      await f.arquivarProduto("festa-premium", true, BALCAO),
      await f.guardarHorarios({ ...CONFIGURACAO_JSON, limitePorVaga: 1 }, BALCAO),
      await f.guardarDefinicoes(
        { aceitarCancelamentosSite: true, devolverSinalAoCancelar: true, valorMinimoCent: 1000 },
        BALCAO,
      ),
    ];
    for (const resultado of tentativas) expect(resultado).toEqual({ ok: false, erro: "sem-permissao" });

    expect(await f.produtosDoPainel(BALCAO)).toEqual(antes);
    expect((await f.definicoesLoja()).valorMinimoCent).toBeNull();
    expect((await f.configuracaoDaCasa()).limitePorVaga).not.toBe(1);
  });

  it("o balcão esgota, tira de venda e pausa a loja", async () => {
    const f = await fonte();
    expect((await f.marcarEsgotadoHoje(RAPIDO, true, BALCAO)).ok).toBe(true);
    expect((await f.tirarDeVenda(RAPIDO, true, BALCAO)).ok).toBe(true);
    expect((await f.pausarLoja(new Date(AGORA.getTime() + 30 * 60_000), BALCAO)).ok).toBe(true);
  });
});

describe("criar e editar produtos", () => {
  it("o id sai do nome, sem acentos, e nunca repete; a variante única chama-se “unica”", async () => {
    const f = await fonte();
    const primeiro = await f.criarProduto(novoBolo(), GERENTE);
    const segundo = await f.criarProduto(novoBolo(), GERENTE);
    const pao = await f.criarProduto(novoBolo({ nome: { pt: "Pão de Ló", en: null } }), GERENTE);
    expect(primeiro.ok && primeiro.valor.id).toBe("bolo-de-bolacha");
    expect(segundo.ok && segundo.valor.id).toBe("bolo-de-bolacha-2");
    expect(pao.ok && pao.valor.id).toBe("pao-de-lo");
    expect(primeiro.ok && primeiro.valor.variantes[0].id).toBe("unica");
  });

  it("um produto novo aparece na loja e cobra o preço que a gerente escreveu", async () => {
    const f = await fonte();
    await f.criarProduto(novoBolo(), GERENTE);
    expect(await f.produtoPorId("bolo-de-bolacha")).not.toBeNull();
    expect((await precoDe(f, "bolo-de-bolacha", "unica")).totalCent).toBe(2500);
  });

  it("sem alergénios respondidos não vai à venda online - e “sem alergénios” é uma resposta", async () => {
    const f = await fonte();
    expect(await f.criarProduto(novoBolo({ alergenios: null }), GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["alergenios"],
    });
    expect((await f.criarProduto(novoBolo({ alergenios: null, aVendaOnline: false }), GERENTE)).ok).toBe(true);
    expect((await f.criarProduto(novoBolo({ alergenios: [] }), GERENTE)).ok).toBe(true);
  });

  it("a revisão dos alergénios só se grava por confirmação explícita", async () => {
    const f = await fonte();
    expect(await f.criarProduto(novoBolo({
      aVendaOnline: false,
      alergenios: null,
      alergeniosRevistos: true,
    }), GERENTE)).toEqual({ ok: false, erro: "dados-invalidos", campos: ["alergenios"] });

    const novo = await f.criarProduto(novoBolo({ alergenios: ["Glúten", "Ovos"] }), GERENTE);
    if (!novo.ok) throw new Error("O produto de teste devia ser criado");
    expect((await f.produtoPorId(novo.valor.id))?.alergeniosRevistos).toBe(false);

    const entrada = paraEntrada(novo.valor);
    const revisto = await f.editarProduto(novo.valor.id, { ...entrada, alergeniosRevistos: true }, GERENTE);
    expect(revisto.ok).toBe(true);
    expect((await f.produtoPorId(novo.valor.id))?.alergeniosRevistos).toBe(true);

    const aRever = await f.editarProduto(novo.valor.id, {
      ...entrada,
      alergenios: ["Leite"],
      alergeniosRevistos: false,
    }, GERENTE);
    expect(aRever.ok).toBe(true);
    expect(await f.produtoPorId(novo.valor.id)).toMatchObject({ alergenios: ["Leite"], alergeniosRevistos: false });
  });

  it("a entrada não traz id nem o arquivado: esses não se escrevem por aqui", async () => {
    const f = await fonte();
    const comId = { ...novoBolo(), id: "outro" };
    const resultado = await f.criarProduto(comId, GERENTE);
    expect(resultado.ok).toBe(false);
    expect(!resultado.ok && resultado.erro).toBe("dados-invalidos");
  });

  it("um preço editado é o que o checkout cobra a seguir, e os ids das variantes não mudam", async () => {
    const f = await fonte();
    expect((await precoDe(f, "festa-premium", "20")).totalCent).toBe(33500);
    const premium = (await f.produtoPorId("festa-premium"))!;
    const entrada = paraEntrada(premium);
    const editado = await f.editarProduto(
      "festa-premium",
      {
        ...entrada,
        alergenios: [],
        variantes: entrada.variantes.map((v) => (v.id === "20" ? { ...v, precoCent: 30000 } : v)),
      },
      GERENTE,
    );
    expect(editado.ok && editado.valor.variantes.map((v) => v.id)).toEqual(["20", "40", "70"]);
    expect((await precoDe(f, "festa-premium", "20")).totalCent).toBe(30000);
  });

  it("um id de variante que o produto não tem é recusado, e um produto que não existe também", async () => {
    const f = await fonte();
    const premium = (await f.produtoPorId("festa-premium"))!;
    const entrada = { ...paraEntrada(premium), alergenios: [] };
    const inventada = { ...entrada, variantes: [{ ...entrada.variantes[0], id: "inventada" }] };
    expect(await f.editarProduto("festa-premium", inventada, GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["variantes"],
    });
    expect(await f.editarProduto("nao-existe", entrada, GERENTE)).toEqual({ ok: false, erro: "nao-existe" });
  });
});

describe("a revisão dos alergénios acompanha as escolhas do produto", () => {
  it("altera uma peça partilhada e retira a revisão dos outros produtos que a usam", async () => {
    const f = await fonte();
    const criado = await f.criarProduto(
      novoBolo({
        alergenios: ["glúten"],
        alergeniosRevistos: true,
        extras: [{ nome: { pt: "Creme", en: null }, precoCent: 0, maximo: 1, ativo: true }],
      }),
      GERENTE,
    );
    expect(criado.ok).toBe(true);
    if (!criado.ok) return;

    const partilhado = await f.criarProduto(
      novoBolo({
        nome: { pt: "Bolo de Cenoura", en: null },
        alergenios: ["glúten"],
        alergeniosRevistos: true,
        extras: [criado.valor.extras[0]],
      }),
      GERENTE,
    );
    expect(partilhado.ok).toBe(true);
    if (!partilhado.ok) return;

    const atual = (await f.produtoPorId(criado.valor.id))!;
    const entrada = paraEntrada(atual);
    entrada.extras = atual.extras.map((extra) => ({ ...extra, nome: { pt: "Creme com leite", en: null } }));
    entrada.alergeniosRevistos = true; // A gerente confirma a ficha editada antes de guardar.
    expect((await f.editarProduto(atual.id, entrada, GERENTE)).ok).toBe(true);
    expect((await f.produtoPorId(partilhado.valor.id))?.alergeniosRevistos).toBe(false);
  });

  it("retira a revisão dos kits quando muda um produto que levam", async () => {
    const f = await fonte();
    const simples = await f.criarProduto(
      novoBolo({ alergenios: ["glúten"], alergeniosRevistos: true }),
      GERENTE,
    );
    expect(simples.ok).toBe(true);
    if (!simples.ok) return;

    const kit = await f.criarProduto(
      novoBolo({
        nome: { pt: "Kit de teste", en: null },
        familia: "box",
        tipo: "composto",
        alergenios: ["glúten"],
        alergeniosRevistos: true,
        variantes: [{ rotulo: null, pessoas: null, precoCent: 2500, composicao: [], leva: [{ produtoId: simples.valor.id, quantidade: null }] }],
      }),
      GERENTE,
    );
    expect(kit.ok).toBe(true);
    if (!kit.ok) return;

    const atual = (await f.produtoPorId(simples.valor.id))!;
    const entrada = paraEntrada(atual);
    entrada.descricao = { pt: "Atualização da composição", en: null };
    entrada.alergeniosRevistos = true;
    expect((await f.editarProduto(atual.id, entrada, GERENTE)).ok).toBe(true);
    expect((await f.produtoPorId(kit.valor.id))?.alergeniosRevistos).toBe(false);
  });

  it("retira a revisão do bolo por medida quando mudam as opções globais", async () => {
    const f = await fonte();
    const bolo = (await f.produtoPorId("bolo-por-medida"))!;
    expect(
      (await f.editarProduto(bolo.id, { ...paraEntrada(bolo), alergenios: [], alergeniosRevistos: true }, GERENTE)).ok,
    ).toBe(true);
    const opcoes = await f.opcoesDoBolo();
    const alteradas = {
      ...opcoes,
      massas: opcoes.massas.map((massa, i) => (i === 0 ? { ...massa, nome: `${massa.nome} (revista)` } : massa)),
    };
    expect((await f.guardarOpcoesDoBolo(alteradas, GERENTE)).ok).toBe(true);
    expect((await f.produtoPorId(bolo.id))?.alergeniosRevistos).toBe(false);
  });
});

describe("“Necessita de confirmação da loja” (11/11)", () => {
  it("começa ligada só nos produtos sem preço, e desligada em todos os outros", async () => {
    const f = await fonte();
    const produtos = await f.produtosDoPainel(GERENTE);
    expect(produtos.filter((p) => p.pedeConfirmacao).map((p) => p.id)).toEqual(["bolo-por-medida"]);
    for (const produto of produtos) {
      expect(produto.pedeConfirmacao).toBe(produto.variantes.every((v) => v.precoCent === null));
    }
  });

  it("a gerente liga-a e desliga-a em qualquer produto, e fica gravada - sem mudar o preço", async () => {
    const f = await fonte();
    const premium = (await f.produtoPorId("festa-premium"))!;
    const ligado = await f.editarProduto(
      "festa-premium",
      { ...paraEntrada(premium), alergenios: [], pedeConfirmacao: true },
      GERENTE,
    );
    expect(ligado.ok && ligado.valor.pedeConfirmacao).toBe(true);
    expect((await f.produtosDoPainel(GERENTE)).find((p) => p.id === "festa-premium")?.pedeConfirmacao).toBe(true);
    /* A loja não muda por isto, por enquanto: o mesmo preço, sem erro. */
    expect(await precoDe(f, "festa-premium", "20")).toMatchObject({ totalCent: 33500, erro: null });

    /* E volta atrás: desligar também fica, e não é o preço a decidi-lo. */
    const deVolta = await f.editarProduto(
      "festa-premium",
      { ...paraEntrada((await f.produtoPorId("festa-premium"))!), alergenios: [], pedeConfirmacao: false },
      GERENTE,
    );
    expect(deVolta.ok && deVolta.valor.pedeConfirmacao).toBe(false);
    expect((await f.produtosDoPainel(GERENTE)).find((p) => p.id === "festa-premium")?.pedeConfirmacao).toBe(false);

    const medida = (await f.produtoPorId("bolo-por-medida"))!;
    const desligado = await f.editarProduto("bolo-por-medida", { ...paraEntrada(medida), alergenios: [], pedeConfirmacao: false }, GERENTE);
    expect(desligado.ok && desligado.valor.pedeConfirmacao).toBe(false);
    expect(desligado.ok && desligado.valor.variantes.map((v) => v.precoCent)).toEqual([null]);
    expect((await f.produtosDoPainel(GERENTE)).find((p) => p.id === "bolo-por-medida")?.pedeConfirmacao).toBe(false);
  });

  it("um produto novo grava o que a gerente marcou", async () => {
    const f = await fonte();
    const criado = await f.criarProduto(novoBolo({ pedeConfirmacao: true }), GERENTE);
    expect(criado.ok && criado.valor.pedeConfirmacao).toBe(true);
  });

  it("o balcão não a muda, e nada muda", async () => {
    const f = await fonte();
    const premium = (await f.produtoPorId("festa-premium"))!;
    expect(
      await f.editarProduto("festa-premium", { ...paraEntrada(premium), alergenios: [], pedeConfirmacao: true }, BALCAO),
    ).toEqual({ ok: false, erro: "sem-permissao" });
    expect((await f.produtosDoPainel(BALCAO)).find((p) => p.id === "festa-premium")?.pedeConfirmacao).toBe(false);
  });

  it("sem sim/não é recusada, com o campo marcado", async () => {
    const f = await fonte();
    const premium = (await f.produtoPorId("festa-premium"))!;
    const { pedeConfirmacao: _, ...semCampo } = { ...paraEntrada(premium), alergenios: [] };
    void _;
    expect(await f.editarProduto("festa-premium", semCampo, GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["pedeConfirmacao"],
    });
  });

  /* O valor de partida conta uma vez: daí para a frente, dar ou tirar o preço
     deixa a caixa como a gerente a deixou. */
  it("dar um preço a um produto sem preço, ou tirá-lo, sem tocar na caixa, grava-se e não a muda", async () => {
    const f = await fonte();
    // O bolo configurável é sempre sob orçamento; esta regra é dos produtos comuns.
    const criado = await f.criarProduto(novoBolo({ pedeConfirmacao: true, variantes: [{ rotulo: null, pessoas: null, precoCent: null, composicao: [] }] }), GERENTE);
    if (!criado.ok) throw new Error("não criou o produto");
    const medida = criado.valor;
    const comPreco = await f.editarProduto(
      medida.id,
      { ...paraEntrada(medida), alergenios: [], variantes: [{ ...medida.variantes[0], precoCent: 4000 }] },
      GERENTE,
    );
    expect(comPreco.ok && comPreco.valor.variantes[0].precoCent).toBe(4000);
    expect(comPreco.ok && comPreco.valor.pedeConfirmacao).toBe(true);
    expect((await precoDe(f, medida.id, "unica")).totalCent).toBe(4000);

    const premium = (await f.produtoPorId("festa-premium"))!;
    const semPreco = await f.editarProduto(
      "festa-premium",
      { ...paraEntrada(premium), alergenios: [], variantes: premium.variantes.map((v) => ({ ...v, precoCent: null })) },
      GERENTE,
    );
    expect(semPreco.ok && semPreco.valor.variantes.every((v) => v.precoCent === null)).toBe(true);
    expect(semPreco.ok && semPreco.valor.pedeConfirmacao).toBe(false);

    const novoSobOrcamento = await f.criarProduto(
      novoBolo({ variantes: [{ rotulo: null, pessoas: null, precoCent: null, composicao: [] }] }),
      GERENTE,
    );
    /* Um produto novo começa desligado, mesmo sob orçamento: é a gerente que a liga. */
    expect(novoSobOrcamento.ok && novoSobOrcamento.valor.pedeConfirmacao).toBe(false);
  });
});

describe("arquivar, tirar de venda", () => {
  it("um valor que não é sim/não responde “dados inválidos”, e não rebenta", async () => {
    const f = await fonte();
    const resultado = await f.arquivarProduto("festa-premium", "talvez" as unknown as boolean, GERENTE);
    expect(resultado).toMatchObject({ ok: false, erro: "dados-invalidos" });
  });

  it("arquivado sai do site e do checkout, mas não do painel; desarquivar devolve-o", async () => {
    const f = await fonte();
    await f.arquivarProduto("festa-premium", true, GERENTE);
    expect(await f.produtoPorId("festa-premium")).toBeNull();
    expect((await f.listarProdutos({ familia: "festa" })).map((p) => p.id)).not.toContain("festa-premium");
    expect((await precoDe(f, "festa-premium", "20")).erro).toBe("fora-de-venda");
    expect((await f.produtosDoPainel(GERENTE)).find((p) => p.id === "festa-premium")?.arquivado).toBe(true);
    expect((await f.listarProdutos({ incluirArquivados: true })).map((p) => p.id)).toContain("festa-premium");

    await f.arquivarProduto("festa-premium", false, GERENTE);
    expect(await f.produtoPorId("festa-premium")).not.toBeNull();
  });

  it("tirado de venda pelo balcão não se vende, e volta quando alguém o põe", async () => {
    const f = await fonte();
    await f.tirarDeVenda(RAPIDO, true, BALCAO);
    expect((await precoDe(f, RAPIDO, "unica", 12)).erro).toBe("fora-de-venda");
    await f.tirarDeVenda(RAPIDO, false, BALCAO);
    expect((await precoDe(f, RAPIDO, "unica", 12)).erro).toBeNull();
  });
});

describe("esgotado hoje", () => {
  comPedidos("tira as vagas de hoje e deixa as de amanhã", async () => {
    const f = await fonte();
    expect((await f.criarPedido(pedido(RAPIDO, hojeAs(15)), CONTEXTO_PEDIDO)).ok).toBe(true);
    await f.marcarEsgotadoHoje(RAPIDO, true, BALCAO);
    expect(await f.criarPedido(pedido(RAPIDO, hojeAs(16)), CONTEXTO_PEDIDO)).toMatchObject({ ok: false });
    expect((await f.criarPedido(pedido(RAPIDO, amanhaAs(15)), CONTEXTO_PEDIDO)).ok).toBe(true);
  });

  comPedidos("amanhã volta sozinho, sem ninguém o repor", async () => {
    const f = await fonte();
    await f.marcarEsgotadoHoje(RAPIDO, true, BALCAO);
    const amanha = { ...CONTEXTO_PEDIDO, agora: new TZDate(2026, 9, 6, 10, 0, "Europe/Lisbon") };
    expect((await f.criarPedido(pedido(RAPIDO, amanhaAs(15)), amanha)).ok).toBe(true);
  });

  it("o dia é o de Lisboa: às 23h30 UTC de verão já é amanhã", async () => {
    const f = await fonte();
    const meiaNoiteEMeia = { sessao: sessaoDeTeste, papel: "funcionario" as const, agora: new Date("2026-07-15T23:30:00Z") };
    const resultado = await f.marcarEsgotadoHoje(RAPIDO, true, meiaNoiteEMeia);
    expect(resultado.ok && resultado.valor.esgotadoNoDia).toBe("2026-07-16");
    const limpo = await f.marcarEsgotadoHoje(RAPIDO, false, meiaNoiteEMeia);
    expect(limpo.ok && limpo.valor.esgotadoNoDia).toBeNull();
  });
});

describe("horários, definições e pausa", () => {
  it("um período que fecha antes de abrir é recusado, com o campo marcado", async () => {
    const f = await fonte();
    const casa = await f.configuracaoDaCasa();
    const errado = { ...casa, loja: { ...casa.loja, segunda: [{ abre: "18:00", fecha: "08:00" }] } };
    expect(await f.guardarHorarios(errado, GERENTE)).toEqual({ ok: false, erro: "dados-invalidos", campos: ["loja"] });
  });

  it("os degraus das cores têm de subir", async () => {
    const f = await fonte();
    const casa = await f.configuracaoDaCasa();
    const errado = { ...casa, limiaresAfluencia: { livre: 60, media: 50 } };
    expect(await f.guardarHorarios(errado, GERENTE)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["limiaresAfluencia"],
    });
  });

  it("um horário gravado é o que a casa passa a ter, e o calendário lê", async () => {
    const f = await fonte();
    const casa = await f.configuracaoDaCasa();
    const resultado = await f.guardarHorarios({ ...casa, limitePorVaga: 2, diasAFrente: 14 }, GERENTE);
    expect(resultado.ok).toBe(true);
    expect(await f.configuracaoDaCasa()).toMatchObject({ limitePorVaga: 2, diasAFrente: 14 });
  });

  it("as definições gravam-se sem mexer na pausa", async () => {
    const f = await fonte();
    const ate = new Date(AGORA.getTime() + 60 * 60_000);
    await f.pausarLoja(ate, BALCAO);
    await f.guardarDefinicoes(
      { aceitarCancelamentosSite: true, devolverSinalAoCancelar: false, valorMinimoCent: 1500 },
      GERENTE,
    );
    expect(await f.definicoesLoja()).toEqual({
      aceitarCancelamentosSite: true,
      devolverSinalAoCancelar: false,
      valorMinimoCent: 1500,
      pausaAte: ate,
    });
  });

  comPedidos("com a loja em pausa não se criam pedidos; ao retomar, sim", async () => {
    const f = await fonte();
    await f.pausarLoja(new Date(AGORA.getTime() + 30 * 60_000), BALCAO);
    expect(await f.criarPedido(pedido(RAPIDO, amanhaAs(15)), CONTEXTO_PEDIDO)).toEqual({
      ok: false,
      erro: "loja-em-pausa",
    });
    await f.pausarLoja(null, BALCAO);
    expect((await f.criarPedido(pedido(RAPIDO, amanhaAs(15)), CONTEXTO_PEDIDO)).ok).toBe(true);
  });

  it("uma pausa que já acabou é recusada", async () => {
    const f = await fonte();
    expect(await f.pausarLoja(new Date(AGORA.getTime() - 1), BALCAO)).toEqual({
      ok: false,
      erro: "dados-invalidos",
      campos: ["pausaAte"],
    });
  });
});

describe("dias sem encomenda no editor", () => {
  it("só a gerente grava, e a leitura conserva o campo nas duas fontes", async () => {
    const f = await fonte();
    const diasSemEncomenda = [{ de: "2026-12-23", ate: "2026-12-24" }];
    expect(await f.criarProduto(novoBolo({ diasSemEncomenda }), BALCAO)).toEqual({ ok: false, erro: "sem-permissao" });
    const criado = await f.criarProduto(novoBolo({ diasSemEncomenda }), GERENTE);
    if (!criado.ok) throw new Error("devia gravar");
    expect((await f.produtoPorId(criado.valor.id))?.diasSemEncomenda).toEqual(diasSemEncomenda);
    const entrada = { ...paraEntrada(criado.valor), diasSemEncomenda: [] };
    expect(await f.editarProduto(criado.valor.id, entrada, BALCAO)).toEqual({ ok: false, erro: "sem-permissao" });
    expect((await f.editarProduto(criado.valor.id, entrada, GERENTE)).ok).toBe(true);
    expect((await f.produtoPorId(criado.valor.id))?.diasSemEncomenda).toEqual([]);
  });

  it.each([
    [{ de: "2026-12-24", ate: "2026-12-23" }],
    [{ de: "2026-02-30", ate: "2026-03-01" }],
    [{ de: "2026-2-01", ate: "2026-03-01" }],
    [{ de: "2026-12-23", ate: "2026-12-23" }, { de: "2026-12-23", ate: "2026-12-23" }],
    Array.from({ length: 51 }, () => ({ de: "2026-12-23", ate: "2026-12-23" })),
  ])("recusa intervalos inválidos: %j", async (...diasSemEncomenda) => {
    const f = await fonte();
    const resultado = await f.criarProduto(novoBolo({ diasSemEncomenda }), GERENTE);
    expect(resultado).toMatchObject({ ok: false, erro: "dados-invalidos", campos: ["diasSemEncomenda"] });
  });
});


describe("vários Os nossos Bolos, nas duas fontes", () => {
  it("cria um segundo bolo com o preço oculto vazio e encomenda-o", async () => {
    const f = await fonte();
    const preco = precoDaVarianteNoEditor("medida", "", false);
    expect(preco).toEqual({ ok: true, cent: null });
    const criado = await f.criarProduto(novoBolo({
      familia: "medida", nome: { pt: "Bolo Butter Cream", en: null },
      boloCobertura: "butter-cream",
      variantes: [{ rotulo: null, pessoas: null, precoCent: preco.ok ? preco.cent : null, composicao: [] }],
    }), GERENTE);
    expect(criado.ok).toBe(true);
    if (!criado.ok) throw new Error("não criou o segundo bolo");
    expect((await f.listarProdutos({ familia: "medida" })).map((p) => p.id)).toEqual(expect.arrayContaining(["bolo-por-medida", criado.valor.id]));
    expect(await f.produtoPorId(criado.valor.id)).toMatchObject({ boloPersonalizavel: true, boloCobertura: "butter-cream", variantes: [{ id: "unica", precoCent: null }] });
    const linha = { produtoId: criado.valor.id, varianteId: "unica", quantidade: 2, bolo: BOLO_DE_TESTE };
    const cotacao = await f.cotarCesto([linha]);
    expect(cotacao.ok && cotacao.cotacao).toMatchObject({ valida: true, linhas: [{ erro: null, precoUnitarioCent: null, totalCent: null }] });
    const entrada = { ...pedido(criado.valor.id, new TZDate(2026, 9, 14, 15, 0, "Europe/Lisbon").toISOString()), linhas: [linha] };
    const comprado = await f.criarPedido(entrada, CONTEXTO_PEDIDO);
    expect(comprado.ok).toBe(true);
    if (!comprado.ok) throw new Error(comprado.erro);
    expect(comprado.pedido).toMatchObject({ estado: "por-confirmar", linhas: [{ produtoId: criado.valor.id, quantidade: 2, precoUnitarioCent: null }] });
    expect(comprado.pedido.linhas[0].escolhas).toContain("Cobertura: Butter Cream");
    expect(await f.pedidoPorReferencia(comprado.pedido.referencia)).toMatchObject({ id: comprado.pedido.id });
  });

  it("a restrição gravada recusa Butter Cream num bolo Pasta de Açúcar", async () => {
    const f = await fonte();
    const criado = await f.criarProduto(novoBolo({ familia: "medida", boloCobertura: "pasta-de-acucar" }), GERENTE);
    if (!criado.ok) throw new Error("não criou o bolo");
    // Mesmo que um preço viesse do separador oculto, o bolo continua sob orçamento.
    expect(criado.valor.variantes[0].precoCent).toBeNull();
    const linha = { produtoId: criado.valor.id, varianteId: "unica", quantidade: 1, bolo: BOLO_DE_TESTE };
    const cotacao = await f.cotarCesto([linha]);
    expect(cotacao.ok && cotacao.cotacao.linhas[0].erro).toBe("bolo-invalido");
    const compra = await f.criarPedido({ ...pedido(criado.valor.id, amanhaAs(15)), linhas: [linha] }, CONTEXTO_PEDIDO);
    expect(compra).toMatchObject({ ok: false });
    // O browser não pode enviar outra regra dentro da escolha.
    expect(await f.cotarCesto([{ ...linha, bolo: { ...BOLO_DE_TESTE, boloCobertura: "butter-cream" } }])).toMatchObject({ ok: false, erro: "dados-invalidos" });
  });

  it("o não personalizável guarda só pessoas, fotos e notas, e continua por confirmar", async () => {
    const f = await fonte();
    const criado = await f.criarProduto(novoBolo({ familia: "medida", boloPersonalizavel: false, boloCobertura: "butter-cream" }), GERENTE);
    if (!criado.ok) throw new Error("não criou o bolo");
    expect(criado.valor.boloCobertura).toBeNull();
    const fotos = ["bolos/11111111-1111-4111-8111-111111111111.webp", "bolos/22222222-2222-4222-8222-222222222222.jpg"];
    const linha = { produtoId: criado.valor.id, varianteId: "unica", quantidade: 1, notas: "Mensagem: Parabéns", bolo: {
      ...BOLO_DE_TESTE, massaId: null, coberturaId: null, recheioId: null, aVoltaId: null, toppingId: null,
      fotosReferencia: [fotos[0]], fotoImprimir: fotos[1], autorizaFoto: true,
    } };
    const cotacao = await f.cotarCesto([linha]);
    expect(cotacao.ok && cotacao.cotacao.linhas[0]).toMatchObject({ erro: null, detalhe: ["Número de pessoas: 4"] });
    const comprado = await f.criarPedido({ ...pedido(criado.valor.id, new TZDate(2026, 9, 14, 15, 0, "Europe/Lisbon").toISOString()), linhas: [linha] }, CONTEXTO_PEDIDO);
    expect(comprado.ok).toBe(true);
    if (!comprado.ok) throw new Error(comprado.erro);
    expect(comprado.pedido).toMatchObject({ estado: "por-confirmar", linhas: [{ escolhas: ["Número de pessoas: 4"], notas: "Mensagem: Parabéns", personalizacao: { bolo: { fotos: { referencia: [fotos[0]], imprimir: fotos[1] } } } }] });
    const adulterado = await f.cotarCesto([{ ...linha, bolo: BOLO_DE_TESTE }]);
    expect(adulterado.ok && adulterado.cotacao.linhas[0].erro).toBe("bolo-invalido");
  });

  it("num produto de outra família grava sempre true e null", async () => {
    const f = await fonte();
    const criado = await f.criarProduto(novoBolo({ boloPersonalizavel: false, boloCobertura: "outra" }), GERENTE);
    expect(criado.ok && criado.valor).toMatchObject({ boloPersonalizavel: true, boloCobertura: null });
  });

  it("mudar as opções desmarca todos os medida, incluindo os arquivados, e só esses", async () => {
    const f = await fonte();
    const bolos: string[] = [];
    for (const boloPersonalizavel of [true, false]) {
      const criado = await f.criarProduto(novoBolo({ familia: "medida", boloPersonalizavel, alergeniosRevistos: true }), GERENTE);
      if (!criado.ok) throw new Error("não criou o bolo");
      bolos.push(criado.valor.id);
    }
    await f.arquivarProduto(bolos[1], true, GERENTE);
    const simples = await f.criarProduto(novoBolo({ alergeniosRevistos: true }), GERENTE);
    if (!simples.ok) throw new Error("não criou o simples");
    const opcoes = await f.opcoesDoBolo();
    await f.guardarOpcoesDoBolo(opcoes, GERENTE);
    expect((await f.produtoPorId(bolos[0]))?.alergeniosRevistos).toBe(true);
    await f.guardarOpcoesDoBolo({ ...opcoes, massas: opcoes.massas.map((m, i) => i ? m : { ...m, nome: "Nome revisto" }) }, GERENTE);
    const painel = await f.produtosDoPainel(GERENTE);
    expect(painel.filter((p) => bolos.includes(p.id)).every((p) => p.alergeniosRevistos === false)).toBe(true);
    expect((await f.produtoPorId(simples.valor.id))?.alergeniosRevistos).toBe(true);
  });

  it.each([{ boloCobertura: "butter-cream" as const }, { boloPersonalizavel: false }])("mudar a regra do próprio bolo desmarca a revisão: %j", async (mudanca) => {
    const f = await fonte();
    const criado = await f.criarProduto(novoBolo({ familia: "medida", alergeniosRevistos: true }), GERENTE);
    if (!criado.ok) throw new Error("não criou o bolo");
    const editado = await f.editarProduto(criado.valor.id, { ...paraEntrada(criado.valor), ...mudanca, alergeniosRevistos: true }, GERENTE);
    expect(editado.ok && editado.valor.alergeniosRevistos).toBe(false);
    if (!editado.ok) throw new Error("não editou o bolo");
    const revisto = await f.editarProduto(editado.valor.id, { ...paraEntrada(editado.valor), alergeniosRevistos: true }, GERENTE);
    expect(revisto.ok && revisto.valor.alergeniosRevistos).toBe(true);
  });
});
