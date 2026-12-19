import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  emailsPorEnviar,
  eventosStripe,
  linhasPedido,
  pedidos,
  produtos,
  quantidadesDia,
  quantidadesTotal,
  reembolsos,
  registoPedidos,
  vagas,
} from "./esquema";
import { baseDeTeste, recusado } from "./teste";

/**
 * # As regras dos pedidos que a base de dados faz cumprir
 *
 * O mesmo que o `esquema.test.ts`, para as tabelas dos pedidos (migrações
 * `0002` e `0003`): o que é válido entra, e cada regra recusa o que é para
 * recusar — confirmada pelo nome, para se saber que foi ela e não outra coisa.
 *
 * As transições (`pendente → pago`…) não se provam aqui: vivem nos `UPDATE` da
 * fonte, e provam-se com ela (#29, #41, #42). Aqui fica o que tem de ser verdade
 * em qualquer estado.
 */

const { db, cliente } = await baseDeTeste();

afterAll(() => cliente.close());
/* Os produtos apontam para uma categoria (#124): as que estes usam nascem com cada transação. */
const COMECAR = `begin;
  insert into familias (id, nome_pt, posicao) values ('festas', 'Kit Festas', 0), ('kits-bolo', 'Bolo e mesa decorada', 1), ('da-ementa', 'Da carta', 3);
  insert into categorias (id, nome_pt, posicao, familia_id) values ('casa-doces', 'Doces', 0, 'da-ementa'), ('festas', 'Kit Festas', 1, 'festas'), ('kits-bolo', 'Bolo e mesa decorada', 2, 'kits-bolo');`;
beforeEach(() => cliente.exec(COMECAR));
afterEach(() => cliente.exec("rollback"));

/**
 * O `recusado` de `./teste`, dentro de um *savepoint*: uma escrita recusada
 * aborta a transação inteira, e sem isto a segunda tentativa do mesmo teste
 * falhava por causa da primeira, e não pela regra que se queria provar.
 */
async function recusa(escrita: Promise<unknown>) {
  await cliente.exec("savepoint tentativa");
  try {
    return await recusado(escrita);
  } finally {
    await cliente.exec("rollback to savepoint tentativa");
  }
}

// ——— O que se grava ———

const NATA = {
  id: "nata",
  posicao: 1,
  origem: "ementa",
  familia: "ementa",
  nomePt: "Pastel de nata",
  carta: "casa",
  categoria: "doces",
  categoriaId: "casa-doces",
  tipo: "simples",
  unidade: "un",
  quantidadeMinima: 6,
  multiplo: 6,
  aVendaOnline: true,
  apareceNaEmenta: true,
} satisfies typeof produtos.$inferInsert;

const CRIADO = new Date("2026-11-03T10:00:00Z");
const PAGO = new Date("2026-11-03T10:05:00Z");

/** Um pedido acabado de criar, à espera do Stripe. */
const PENDENTE = {
  id: "6f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a60",
  referencia: "DAM-0311-4F7K",
  estado: "pendente",
  criadoEm: CRIADO,
  levantamentoEm: new Date("2026-11-07T15:00:00Z"),
  clienteNome: "Cliente de Teste",
  clienteEmail: "cliente@example.com",
  clienteTelefone: "+351911222333",
  totalCent: 1260,
  modoPagamento: "total",
  chaveIdempotencia: "2b7e1516-28ae-4d2a-8f15-0a1b2c3d4e5f",
  procura: "cliente de teste dam-0311-4f7k",
  deTeste: false,
} satisfies typeof pedidos.$inferInsert;

/** O mesmo pedido, depois de o Stripe o confirmar. */
const PAGO_ONLINE = { ...PENDENTE, estado: "pago", pagoEm: PAGO, pagoOnlineCent: 1260 } as const;

/** Um levantamento pago na loja, sem nada a confirmar: nasce confirmado (`pedidos.md`). */
const NA_LOJA = { ...PENDENTE, estado: "confirmado", modoPagamento: "na-loja", confirmadoEm: CRIADO } as const;

/** O prazo da casa: 48 horas corridas depois de o pedido nascer (`pedidos.md`). */
const PRAZO = new Date(CRIADO.getTime() + 48 * 60 * 60 * 1000);

/** Um pedido com um produto que necessita de confirmação: espera pela casa. */
const POR_CONFIRMAR = { ...NA_LOJA, estado: "por-confirmar", confirmadoEm: null, expiraEm: PRAZO } as const;

/** A primeira proposta da casa (`pedidos.md` › O aceite do cliente), com as 24 horas do cliente. */
const PROPOSTA = {
  propostaVersao: 1,
  propostaEm: new Date(CRIADO.getTime() + 60 * 60 * 1000),
  expiraEm: new Date(CRIADO.getTime() + 25 * 60 * 60 * 1000),
} as const;

/**
 * Uma entrega ao domicílio acabada de pedir (migração `0017`): espera sempre pela casa,
 * paga-se por transferência, e o custo da entrega ainda não se sabe (`NULL`, nunca `0`).
 */
const ENTREGA = {
  ...POR_CONFIRMAR,
  modoPagamento: "transferencia",
  entregaRua: "Rua de Exemplo",
  entregaPorta: "12, 3.º esq.",
  entregaCodigoPostal: "4445-000",
  entregaLocalidade: "Ermesinde",
  entregaDistanciaM: 1850,
  entregaCent: null,
} as const;

/** A mesma entrega, com o orçamento da casa: 3,50 € de entrega e o prazo da transferência. */
const ENTREGA_ORCAMENTADA = {
  ...ENTREGA,
  ...PROPOSTA,
  estado: "a-aguardar-aceite",
  entregaCent: 350,
  transferenciaPrazo: new Date(CRIADO.getTime() + 72 * 60 * 60 * 1000),
} as const;

/** E aceite pelo cliente: confirmada, com a transferência ainda por receber. */
const ENTREGA_ACEITE = { ...ENTREGA_ORCAMENTADA, estado: "confirmado", aceiteEm: PAGO, confirmadoEm: PAGO } as const;

const LINHA = {
  pedidoId: PENDENTE.id,
  posicao: 0,
  produtoId: "nata",
  varianteId: "unica",
  nome: "Pastel de nata",
  unidade: "un",
  quantidade: 12,
  precoUnitarioCent: 105,
  totalCent: 1260,
} satisfies typeof linhasPedido.$inferInsert;

const REEMBOLSO = {
  id: "reemb-1",
  pedidoId: PENDENTE.id,
  valorCent: 500,
  estado: "pendente",
  pedidoEm: new Date("2026-11-04T09:00:00Z"),
} satisfies typeof reembolsos.$inferInsert;

/** Insere o produto e um pedido; devolve o pedido inserido. */
async function comPedido(pedido: typeof pedidos.$inferInsert = PENDENTE) {
  await db.insert(produtos).values(NATA);
  await db.insert(pedidos).values(pedido);
  return pedido;
}

describe("a versão e o talão de alteração (0026)", () => {
  it("começa em 1 e sobe em qualquer UPDATE, mesmo numa atribuição à própria versão", async () => {
    expect(await recusa(db.insert(pedidos).values({ ...NA_LOJA, versao: 0 }))).toBe("pedidos_versao");
    const [novo] = await db.insert(pedidos).values(NA_LOJA).returning();
    expect(novo).toMatchObject({ versao: 1, alteradoEm: null, talaoAlteracaoEm: null });
    for (const [indice, valores] of [{ impressoEm: PAGO }, { observacoes: "Sem velas" }, { versao: 99 }].entries()) {
      const [alterado] = await db.update(pedidos).set(valores).where(eq(pedidos.id, novo.id)).returning();
      expect(alterado.versao).toBe(indice + 2);
    }
  });

  it("o talão só pode referir uma edição que já aconteceu", async () => {
    expect(await recusa(db.insert(pedidos).values({ ...NA_LOJA, talaoAlteracaoEm: PAGO }))).toBe("pedidos_talao_alteracao");
    expect(await recusa(db.insert(pedidos).values({ ...NA_LOJA, alteradoEm: CRIADO, talaoAlteracaoEm: PAGO }))).toBe("pedidos_talao_alteracao");
    await db.insert(pedidos).values({ ...NA_LOJA, alteradoEm: PAGO });
    await db.update(pedidos).set({ talaoAlteracaoEm: CRIADO });
    await db.update(pedidos).set({ talaoAlteracaoEm: PAGO });
  });
});

describe("o registo dos pedidos (0026)", () => {
  const registo = {
    pedidoId: NA_LOJA.id, acao: "cancelado", iniciativa: "loja", papel: "funcionario",
    sessaoId: "00000000-0000-4000-8000-000000000003", dispositivo: "Aparelho de teste", em: PAGO,
  };

  it("admite as seis ações sem depender da sessão e protege o histórico", async () => {
    await db.insert(pedidos).values(NA_LOJA);
    const linhas = await db.insert(registoPedidos).values([
      registo,
      { ...registo, acao: "editado", iniciativa: "cliente", antes: { totalCent: 100 }, depois: { totalCent: 200 } },
      { ...registo, acao: "recusado", papel: "gerente" },
      { ...registo, acao: "cancelado-sem-pagamento", iniciativa: null },
      /* A 0027: confirmar e responder sem iniciativa, do balcão ou da gerente. */
      { ...registo, acao: "confirmado", iniciativa: null },
      { ...registo, acao: "respondido", iniciativa: null, papel: "gerente" },
    ]).returning();
    expect(await recusa(db.update(registoPedidos).set({ dispositivo: "Outro" }))).toBe("registo_pedidos_imutavel");
    expect(await recusa(db.delete(registoPedidos))).toBe("registo_pedidos_imutavel");
    expect(await recusa(db.delete(pedidos))).toBe("registo_pedidos_pedido_id_pedidos_id_fk");
    expect(await db.select().from(registoPedidos)).toEqual(expect.arrayContaining(linhas));
  });

  it.each([
    [{ acao: "impresso" }, "registo_pedidos_acao"],
    [{ iniciativa: "gerente" }, "registo_pedidos_iniciativa"],
    [{ iniciativa: null }, "registo_pedidos_iniciativa_obrigatoria"],
    [{ acao: "recusado", iniciativa: null }, "registo_pedidos_iniciativa_obrigatoria"],
    [{ acao: "editado", iniciativa: null, antes: {}, depois: {} }, "registo_pedidos_iniciativa_obrigatoria"],
    [{ acao: "confirmado", antes: {} }, "registo_pedidos_edicao"],
    [{ papel: "loja" }, "registo_pedidos_papel"],
    [{ acao: "editado", antes: {} }, "registo_pedidos_edicao"],
    [{ acao: "editado", depois: {} }, "registo_pedidos_edicao"],
    [{ acao: "editado", antes: sql`'null'::jsonb`, depois: {} }, "registo_pedidos_edicao"],
    [{ antes: {} }, "registo_pedidos_edicao"],
    [{ depois: {} }, "registo_pedidos_edicao"],
  ] as const)("recusa %j pela regra %s", async (alteracoes, regra) => {
    await db.insert(pedidos).values(NA_LOJA);
    expect(await recusa(db.insert(registoPedidos).values({ ...registo, ...alteracoes }))).toBe(regra);
  });
});

// ——— O que entra ———

describe("o que é válido entra", () => {
  it("um pedido pendente, com as linhas", async () => {
    await comPedido();
    await db.insert(linhasPedido).values([LINHA, { ...LINHA, posicao: 1, quantidade: 6, totalCent: 630 }]);

    const [guardado] = await db.select().from(pedidos);
    expect(guardado).toMatchObject({
      estado: "pendente",
      pagoOnlineCent: 0,
      chegouTarde: false,
      avisosTratados: [],
      reembolsoReservadoCent: 0,
      deTeste: false,
      /* Um pedido de antes da 0013, ou depois do fim do desconto, fica sem ele. */
      descontoPercentagem: 0,
      descontoCent: 0,
    });
    expect(await db.select().from(linhasPedido)).toHaveLength(2);
  });

  it("um pedido com o desconto da loja: o total já vem descontado", async () => {
    const outro = (n: number) => ({
      id: `6f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a7${n}`,
      referencia: `DAM-0311-DSC${n + 2}`,
      chaveIdempotencia: `2b7e1516-28ae-4d2a-8f15-0a1b2c3d4e7${n}`,
    });
    /* Subtotal 14,00 €: 10 % são 1,40 €, e o cliente paga 12,60 €. */
    await db.insert(pedidos).values({ ...NA_LOJA, totalCent: 1260, descontoPercentagem: 10, descontoCent: 140 });
    /* Meio cêntimo arredonda para cima: 10 % de 0,05 € são 0,5 cêntimos → 1. */
    await db.insert(pedidos).values({
      ...NA_LOJA, ...outro(1), totalCent: 4, descontoPercentagem: 10, descontoCent: 1,
    });
    /* Um por confirmar sem nada com preço: subtotal zero, desconto zero. */
    await db.insert(pedidos).values({
      ...POR_CONFIRMAR, ...outro(2), totalCent: 0, descontoPercentagem: 10, descontoCent: 0,
    });
    /* 30 milhões de cêntimos × 10 passa o limite de um integer: a conta é em bigint. */
    await db.insert(pedidos).values({
      ...NA_LOJA, ...outro(3), totalCent: 27_000_000, descontoPercentagem: 10, descontoCent: 3_000_000,
    });
    expect(await db.select().from(pedidos)).toHaveLength(4);
  });

  it("uma linha sem preço, com o preço e o total por saber", async () => {
    /* O bolo por medida: a gerente fixa o preço ao responder (`pedidos.md` ›
       O que o pedido guarda). `null` é «ainda não se sabe», nunca zero. */
    await comPedido();
    await db.insert(linhasPedido).values({ ...LINHA, precoUnitarioCent: null, totalCent: null });
    const [linha] = await db.select().from(linhasPedido);
    expect(linha).toMatchObject({ precoUnitarioCent: null, totalCent: null });
  });

  it("meio quilo numa linha ao quilo", async () => {
    await comPedido();
    await db.insert(linhasPedido).values({ ...LINHA, unidade: "kg", quantidade: 0.5, totalCent: 850 });
    const [linha] = await db.select().from(linhasPedido);
    expect(linha.quantidade).toBe(0.5);
    expect(linha.unidades).toBeNull();
  });

  it("ao kg à unidade, guarda o preço do kg sem inventar o total", async () => {
    await comPedido();
    await db.insert(linhasPedido).values({ ...LINHA, unidade: "kg", quantidade: 10, unidades: 10, totalCent: null });
    const [linha] = await db.select().from(linhasPedido);
    expect(linha).toMatchObject({ unidades: 10, totalCent: null, precoUnitarioCent: LINHA.precoUnitarioCent });
  });

  it("dez unidades de um produto ao kg: o peso estimado e as unidades, lado a lado (03/12)", async () => {
    await comPedido();
    await db.insert(linhasPedido).values({ ...LINHA, unidade: "kg", quantidade: 0.25, unidades: 10, totalCent: 425 });
    const [linha] = await db.select().from(linhasPedido);
    expect(linha).toMatchObject({ quantidade: 0.25, unidades: 10 });
  });

  it("cada estado, com as datas que ele pede", async () => {
    await db.insert(produtos).values(NATA);
    const outro = (n: number) => ({
      id: `6f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a6${n}`,
      referencia: `DAM-0311-AAA${n + 2}`,
      chaveIdempotencia: `2b7e1516-28ae-4d2a-8f15-0a1b2c3d4e5${n}`,
    });
    await db.insert(pedidos).values([
      { ...PENDENTE, ...outro(1) },
      { ...PENDENTE, ...outro(2), estado: "expirado", causaExpiracao: "sem-pagamento" },
      { ...PAGO_ONLINE, ...outro(3) },
      { ...PAGO_ONLINE, ...outro(4), estado: "entregue", entregueEm: PAGO },
      { ...PAGO_ONLINE, ...outro(5), estado: "cancelado", canceladoEm: PAGO, canceladoPor: "gerente" },
      /* Pago depois de expirar: chegou tarde, mas está pago. */
      { ...PAGO_ONLINE, ...outro(6), chegouTarde: true },
    ]);
    expect(await db.select().from(pedidos)).toHaveLength(6);
  });

  it("um pedido pago na loja: confirmado, entregue e cancelado, nunca com data de pagamento", async () => {
    await db.insert(produtos).values(NATA);
    const outro = (n: number) => ({
      id: `7f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a6${n}`,
      referencia: `DAM-0311-BBB${n + 2}`,
      chaveIdempotencia: `3b7e1516-28ae-4d2a-8f15-0a1b2c3d4e5${n}`,
    });
    await db.insert(pedidos).values([
      { ...NA_LOJA, ...outro(1) },
      /* Levantou e pagou, no mesmo toque: o instante é o `entregue_em`. */
      { ...NA_LOJA, ...outro(2), estado: "entregue", entregueEm: PAGO },
      /* Cancelado por contacto com a casa, sem nada pago para devolver. */
      { ...NA_LOJA, ...outro(3), estado: "cancelado", canceladoEm: PAGO, canceladoPor: "cliente" },
      /* Cancelado depois de o talão ter ido para a cozinha, e o de cancelamento já saiu (0018). */
      {
        ...NA_LOJA,
        ...outro(4),
        estado: "cancelado",
        canceladoEm: PAGO,
        canceladoPor: "gerente",
        impressoEm: CRIADO,
        talaoCancelamentoEm: PAGO,
      },
    ]);
    const guardados = await db.select().from(pedidos);
    expect(guardados).toHaveLength(4);
    for (const pedido of guardados) {
      expect(pedido).toMatchObject({ modoPagamento: "na-loja", pagoEm: null, pagoOnlineCent: 0, confirmadoEm: CRIADO });
    }
  });

  it("à espera da casa ou do cliente, aceite, expirado sem resposta e desistido", async () => {
    await db.insert(produtos).values(NATA);
    const outro = (n: number) => ({
      id: `8f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a6${n}`,
      referencia: `DAM-0311-CCC${n + 2}`,
      chaveIdempotencia: `4b7e1516-28ae-4d2a-8f15-0a1b2c3d4e5${n}`,
    });
    await db.insert(pedidos).values([
      { ...POR_CONFIRMAR, ...outro(1) },
      /* A casa respondeu com um preço e uma hora novos: o prazo dela fica guardado, e a proposta
         leva versão, data e a hora que o cliente tinha pedido. */
      { ...POR_CONFIRMAR, ...outro(2), estado: "a-aguardar-aceite", ...PROPOSTA, levantamentoAnteriorEm: PENDENTE.levantamentoEm },
      /* O cliente aceitou: confirma no mesmo instante, e a proposta que aceitou fica. */
      { ...POR_CONFIRMAR, ...outro(3), estado: "confirmado", aceiteEm: PAGO, confirmadoEm: PAGO, ...PROPOSTA },
      { ...POR_CONFIRMAR, ...outro(4), estado: "expirado", causaExpiracao: "sem-resposta-da-casa" },
      /* Desistiu por telefone antes de a casa responder: nunca foi confirmado. */
      { ...POR_CONFIRMAR, ...outro(5), estado: "cancelado", canceladoEm: PAGO, canceladoPor: "cliente" },
      /* O cliente não aceitou a proposta nas 24 horas (decidido a 25/11). */
      { ...POR_CONFIRMAR, ...outro(6), estado: "expirado", causaExpiracao: "sem-aceite-do-cliente", ...PROPOSTA },
    ]);
    expect(await db.select().from(pedidos)).toHaveLength(6);
  });

  it("reagendado com a hora de antes, reagendado antes da 0015 sem ela, e recusado pela casa", async () => {
    await db.insert(produtos).values(NATA);
    const outro = (n: number) => ({
      id: `9f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a6${n}`,
      referencia: `DAM-0311-DDD${n + 2}`,
      chaveIdempotencia: `5b7e1516-28ae-4d2a-8f15-0a1b2c3d4e5${n}`,
    });
    const NOVA_HORA = new Date("2026-11-08T10:00:00Z");
    await db.insert(pedidos).values([
      /* Combinado ao telefone: a hora de antes fica para os dois emails do reagendamento. */
      { ...NA_LOJA, ...outro(1), levantamentoEm: NOVA_HORA, reagendadoEm: PAGO, reagendadoDe: PENDENTE.levantamentoEm },
      /* Reagendado antes de a 0015 existir: não sabe a hora de antes, e continua válido. */
      { ...NA_LOJA, ...outro(2), levantamentoEm: NOVA_HORA, reagendadoEm: PAGO },
      /* Uma proposta mudou a hora pedida e, já confirmado, um reagendamento mudou-a outra vez:
         as duas horas de antes convivem, cada uma no seu email. */
      {
        ...POR_CONFIRMAR, ...outro(3), estado: "confirmado", aceiteEm: PAGO, confirmadoEm: PAGO, ...PROPOSTA,
        levantamentoAnteriorEm: PENDENTE.levantamentoEm, levantamentoEm: NOVA_HORA,
        reagendadoEm: PAGO, reagendadoDe: new Date("2026-11-07T16:00:00Z"),
      },
      /* Recusado: a casa cancelou antes de confirmar. Não tem coluna própria — é o cancelado
         pela casa sem `confirmado_em`. */
      { ...POR_CONFIRMAR, ...outro(4), estado: "cancelado", canceladoEm: PAGO, canceladoPor: "gerente" },
    ]);
    expect(await db.select().from(pedidos)).toHaveLength(4);
  });

  it("um levantamento de antes das entregas fica com o custo de entrega a zero", async () => {
    await comPedido(NA_LOJA);
    const [guardado] = await db.select().from(pedidos);
    expect(guardado).toMatchObject({
      entregaRua: null,
      entregaCent: 0,
      transferenciaPrazo: null,
      transferenciaRecebidaEm: null,
    });
  });

  it("uma entrega em cada passo: pedida, orçamentada, aceite, paga, entregue e cancelada", async () => {
    await db.insert(produtos).values(NATA);
    const outro = (n: number) => ({
      id: `7a1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a6${n}`,
      referencia: `DAM-0311-ENT${"ABCDEFGHJ"[n - 1]}`,
      chaveIdempotencia: `6b7e1516-28ae-4d2a-8f15-0a1b2c3d4e5${n}`,
    });
    await db.insert(pedidos).values([
      /* Pedida: à espera da casa, sem custo de entrega por saber. */
      { ...ENTREGA, ...outro(1) },
      /* Uma morada sem número de porta («s/n»). */
      { ...ENTREGA, ...outro(2), entregaPorta: null },
      /* Orçamentada, com um intervalo de entrega das 15h às 17h. */
      { ...ENTREGA_ORCAMENTADA, ...outro(3), entregaAte: new Date("2026-11-07T17:00:00Z") },
      /* Aceite, com a entrega grátis: `0` é «não custa nada», e é um valor fixado. */
      { ...ENTREGA_ACEITE, ...outro(4), entregaCent: 0 },
      /* Paga: alguém do balcão marcou a transferência. O estado não muda. */
      { ...ENTREGA_ACEITE, ...outro(5), transferenciaRecebidaEm: PAGO, transferenciaRecebidaPor: "funcionario" },
      /* Entregue em casa do cliente. */
      {
        ...ENTREGA_ACEITE, ...outro(6), estado: "entregue", entregueEm: PAGO,
        transferenciaRecebidaEm: PAGO, transferenciaRecebidaPor: "gerente",
      },
      /* A casa recusou antes do orçamento: o custo fica por saber, e está bem. */
      { ...ENTREGA, ...outro(7), estado: "cancelado", canceladoEm: PAGO, canceladoPor: "gerente" },
      /* Cancelada já paga: a transferência recebida fica, e a devolução é da gerente. */
      {
        ...ENTREGA_ACEITE, ...outro(8), estado: "cancelado", canceladoEm: PAGO, canceladoPor: "cliente",
        transferenciaRecebidaEm: PAGO, transferenciaRecebidaPor: "gerente",
      },
      /* Uma transferência sem morada: a Andreia falou em aceitá-la também nos bolos (16/11).
         A regra é num sentido só — uma entrega paga-se por transferência, não o contrário. */
      { ...POR_CONFIRMAR, ...outro(9), modoPagamento: "transferencia" },
    ]);
    expect(await db.select().from(pedidos)).toHaveLength(9);
  });

  it("um reembolso com o estado do Stripe, de cada um dos cinco", async () => {
    await comPedido(PAGO_ONLINE);
    await db.insert(reembolsos).values([
      { ...REEMBOLSO, id: "r1", estadoStripe: "pending" },
      { ...REEMBOLSO, id: "r2", estadoStripe: "requires_action" },
      { ...REEMBOLSO, id: "r3", estado: "concluido", estadoStripe: "succeeded" },
      { ...REEMBOLSO, id: "r4", estado: "falhado", estadoStripe: "failed", motivo: "insufficient_funds" },
      { ...REEMBOLSO, id: "r5", estado: "falhado", estadoStripe: "canceled" },
      /* Dado por falhado por nós, sem o Stripe dizer nada. */
      { ...REEMBOLSO, id: "r6", estado: "falhado", motivo: "cedeu-a-reembolso-externo" },
      /* A gerente já viu a falha. */
      { ...REEMBOLSO, id: "r7", estado: "falhado", estadoStripe: "failed", falhaTratadaEm: PAGO },
    ]);
    expect(await db.select().from(reembolsos)).toHaveLength(7);
  });

  it("um email por enviar, e depois enviado", async () => {
    await comPedido(PAGO_ONLINE);
    const [email] = await db
      .insert(emailsPorEnviar)
      .values({ pedidoId: PENDENTE.id, modelo: "pago-cliente", destinatario: "cliente@example.com", criadoEm: PAGO })
      .returning();
    expect(email.tentativas).toBe(0);
    await db
      .update(emailsPorEnviar)
      .set({ tentativas: 1, enviadoEm: new Date(PAGO.getTime() + 1000) })
      .where(eq(emailsPorEnviar.id, email.id));
  });

  it("um evento do Stripe, com e sem a versão da API", async () => {
    await db.insert(eventosStripe).values([
      { id: "evt_1", tipo: "checkout.session.completed", apiVersion: "2026-10-28.acacia", recebidoEm: PAGO },
      { id: "evt_2", tipo: "refund.updated", recebidoEm: PAGO },
    ]);
    expect(await db.select().from(eventosStripe)).toHaveLength(2);
  });
});

// ——— Os pedidos ———

describe("um pedido recusa", () => {
  beforeEach(() => db.insert(produtos).values(NATA));

  const tenta = (mudanca: Partial<typeof pedidos.$inferInsert>) =>
    recusa(db.insert(pedidos).values({ ...PENDENTE, ...mudanca }));

  it("um estado que o contrato não tem", async () => {
    expect(await tenta({ estado: "reembolsado" })).toBe("pedidos_estado");
  });

  it("uma referência fora do formato, ou com letras que se confundem ao telefone", async () => {
    expect(await tenta({ referencia: "DAM-311-4F7K" })).toBe("pedidos_referencia");
    expect(await tenta({ referencia: "DAM-0311-4F0K" })).toBe("pedidos_referencia");
    expect(await tenta({ referencia: "DAM-0311-4FIK" })).toBe("pedidos_referencia");
  });

  it("um telefone que não está em E.164", async () => {
    expect(await tenta({ clienteTelefone: "911222333" })).toBe("pedidos_telefone");
    expect(await tenta({ clienteTelefone: "+0911222333" })).toBe("pedidos_telefone");
  });

  it("um NIF que não tem nove algarismos", async () => {
    expect(await tenta({ clienteNif: "12345678" })).toBe("pedidos_nif");
  });

  it("um modo de pagamento que não existe", async () => {
    expect(await tenta({ modoPagamento: "fiado" })).toBe("pedidos_modo_pagamento");
  });

  it("valores negativos", async () => {
    expect(await tenta({ totalCent: -1 })).toBe("pedidos_valores");
  });

  it("um desconto que não é a conta da percentagem sobre o subtotal", async () => {
    // O total mudou (uma proposta fixou um preço) e o desconto ficou o de antes.
    expect(await tenta({ totalCent: 2000, descontoPercentagem: 10, descontoCent: 140 })).toBe("pedidos_desconto");
    // Desconto sem percentagem, ou percentagem sem desconto.
    expect(await tenta({ totalCent: 1260, descontoCent: 140 })).toBe("pedidos_desconto");
    expect(await tenta({ totalCent: 1400, descontoPercentagem: 10 })).toBe("pedidos_desconto");
    // Arredondado para baixo no meio cêntimo.
    expect(await tenta({ totalCent: 5, descontoPercentagem: 10, descontoCent: 0 })).toBe("pedidos_desconto");
    expect(await tenta({ totalCent: 1260, descontoPercentagem: 101, descontoCent: 140 })).toBe("pedidos_desconto");
    expect(await tenta({ totalCent: 1400, descontoPercentagem: -10, descontoCent: 0 })).toBe("pedidos_desconto");
  });


  it("um pago sem data de pagamento, ou um pendente com ela", async () => {
    expect(await tenta({ estado: "pago", pagoOnlineCent: 1260 })).toBe("pedidos_pago_em");
    expect(await tenta({ pagoEm: PAGO })).toBe("pedidos_pago_em");
    expect(await tenta({ estado: "expirado", causaExpiracao: "sem-pagamento", pagoEm: PAGO })).toBe("pedidos_pago_em");
  });

  it("um pedido da loja com data de pagamento, ou com dinheiro online", async () => {
    expect(await tenta({ ...NA_LOJA, estado: "entregue", entregueEm: PAGO, pagoEm: PAGO })).toBe("pedidos_pago_em");
    expect(
      await tenta({ ...NA_LOJA, estado: "cancelado", canceladoEm: PAGO, canceladoPor: "gerente", pagoEm: PAGO }),
    ).toBe("pedidos_pago_em");
    expect(await tenta({ ...NA_LOJA, pagoOnlineCent: 100 })).toBe("pedidos_na_loja_sem_online");
  });

  it("um pedido da loja em pendente ou pago: são estados do Stripe", async () => {
    expect(await tenta({ modoPagamento: "na-loja" })).toBe("pedidos_estado_do_modo");
    expect(await tenta({ ...NA_LOJA, estado: "pago", pagoEm: PAGO })).toBe("pedidos_estado_do_modo");
  });

  it("um confirmado sem data de confirmação, e um entregue na loja também", async () => {
    expect(await tenta({ ...NA_LOJA, confirmadoEm: null })).toBe("pedidos_confirmado_em");
    expect(await tenta({ ...NA_LOJA, estado: "entregue", entregueEm: PAGO, confirmadoEm: null })).toBe(
      "pedidos_confirmado_em",
    );
  });

  it("um pedido do Stripe confirmado, ou com data de confirmação", async () => {
    expect(await tenta({ confirmadoEm: CRIADO })).toBe("pedidos_confirmado_em");
    expect(await tenta({ ...PAGO_ONLINE, estado: "confirmado", confirmadoEm: CRIADO })).toBe("pedidos_confirmado_em");
    expect(await tenta({ estado: "confirmado" })).toBe("pedidos_confirmado_em");
  });

  it("um por-confirmar sem prazo, ou com um prazo que não é depois de nascer", async () => {
    expect(await tenta({ ...POR_CONFIRMAR, expiraEm: null })).toBe("pedidos_expira_em");
    expect(await tenta({ ...POR_CONFIRMAR, expiraEm: CRIADO })).toBe("pedidos_expira_em");
  });

  it("um pedido do Stripe à espera da casa, ou com o prazo dela", async () => {
    expect(await tenta({ estado: "por-confirmar", expiraEm: PRAZO })).toBe("pedidos_estado_do_modo");
    expect(await tenta({ estado: "a-aguardar-aceite" })).toBe("pedidos_estado_do_modo");
    expect(await tenta({ expiraEm: PRAZO })).toBe("pedidos_expira_em");
  });

  it("à espera do aceite sem prazo para o cliente aceitar", async () => {
    expect(await tenta({ ...POR_CONFIRMAR, estado: "a-aguardar-aceite", ...PROPOSTA, expiraEm: null })).toBe("pedidos_expira_em");
  });

  it("uma proposta expirada sem ter havido proposta", async () => {
    expect(await tenta({ ...POR_CONFIRMAR, estado: "expirado", causaExpiracao: "sem-aceite-do-cliente" })).toBe(
      "pedidos_causa_expiracao",
    );
  });

  it("à espera do aceite sem proposta, ou versão e data da proposta separadas", async () => {
    const aguarda = { ...POR_CONFIRMAR, estado: "a-aguardar-aceite" } as const;
    /* Sem versão, nenhum link a aceitava: ficava parado para sempre. */
    expect(await tenta(aguarda)).toBe("pedidos_proposta");
    expect(await tenta({ ...aguarda, propostaVersao: 1 })).toBe("pedidos_proposta");
    expect(await tenta({ ...aguarda, propostaEm: PAGO })).toBe("pedidos_proposta");
    expect(await tenta({ ...POR_CONFIRMAR, propostaVersao: -1, propostaEm: PAGO })).toBe("pedidos_proposta");
    /* Só uma proposta muda a hora pedida. */
    expect(await tenta({ ...POR_CONFIRMAR, levantamentoAnteriorEm: PENDENTE.levantamentoEm })).toBe("pedidos_proposta");
  });

  it("um aceite que não confirmou", async () => {
    expect(await tenta({ ...POR_CONFIRMAR, estado: "a-aguardar-aceite", aceiteEm: PAGO })).toBe("pedidos_aceite_em");
  });

  it("um expirado sem causa, uma causa sem expirar, ou a causa do outro modo", async () => {
    expect(await tenta({ estado: "expirado" })).toBe("pedidos_causa_expiracao");
    expect(await tenta({ causaExpiracao: "sem-pagamento" })).toBe("pedidos_causa_expiracao");
    expect(await tenta({ estado: "expirado", causaExpiracao: "inventada" })).toBe("pedidos_causa_expiracao");
    expect(await tenta({ estado: "expirado", causaExpiracao: "sem-resposta-da-casa" })).toBe("pedidos_causa_expiracao");
    expect(await tenta({ ...POR_CONFIRMAR, estado: "expirado", causaExpiracao: "sem-pagamento" })).toBe(
      "pedidos_causa_expiracao",
    );
    /* Sem prazo, a casa nunca teve de responder: não pode ter expirado por isso. */
    expect(
      await tenta({ ...NA_LOJA, estado: "expirado", confirmadoEm: null, causaExpiracao: "sem-resposta-da-casa" }),
    ).toBe("pedidos_causa_expiracao");
  });

  it("um entregue sem data de entrega", async () => {
    expect(await tenta({ ...PAGO_ONLINE, estado: "entregue" })).toBe("pedidos_entregue_em");
  });

  it("a hora de antes de um reagendamento sem ter havido reagendamento", async () => {
    expect(await tenta({ ...NA_LOJA, reagendadoDe: PENDENTE.levantamentoEm })).toBe("pedidos_reagendado_de");
  });

  it("um talão de cancelamento num pedido que não foi cancelado, ou que nunca teve talão", async () => {
    const CANCELADO = { ...NA_LOJA, estado: "cancelado", canceladoEm: PAGO, canceladoPor: "gerente" } as const;
    expect(await tenta({ ...NA_LOJA, impressoEm: PAGO, talaoCancelamentoEm: PAGO })).toBe("pedidos_talao_cancelamento");
    expect(await tenta({ ...CANCELADO, talaoCancelamentoEm: PAGO })).toBe("pedidos_talao_cancelamento");
  });

  it("uma morada de entrega a meio, ou paga de outra maneira que não por transferência", async () => {
    expect(await tenta({ ...ENTREGA, entregaCodigoPostal: null })).toBe("pedidos_entrega_morada");
    expect(await tenta({ ...ENTREGA, entregaLocalidade: null })).toBe("pedidos_entrega_morada");
    /* Sem a distância medida, o servidor não chegou a ver se a morada estava no limite. */
    expect(await tenta({ ...ENTREGA, entregaDistanciaM: null })).toBe("pedidos_entrega_morada");
    expect(await tenta({ ...NA_LOJA, entregaPorta: "12" })).toBe("pedidos_entrega_morada");
    expect(await tenta({ ...ENTREGA, modoPagamento: "na-loja" })).toBe("pedidos_entrega_morada");
    expect(await tenta({ ...ENTREGA, entregaCodigoPostal: "4445397" })).toBe("pedidos_entrega_morada");
    expect(await tenta({ ...ENTREGA, entregaCodigoPostal: "4445-39" })).toBe("pedidos_entrega_morada");
    expect(await tenta({ ...ENTREGA, entregaDistanciaM: -1 })).toBe("pedidos_entrega_morada");
  });

  it("um custo de entrega num levantamento, negativo, ou por fixar numa entrega já orçamentada", async () => {
    /* `NULL` num levantamento lia-se como «não se sabe» onde a resposta é «não há». */
    expect(await tenta({ ...NA_LOJA, entregaCent: null })).toBe("pedidos_entrega_cent");
    expect(await tenta({ ...NA_LOJA, entregaCent: 350 })).toBe("pedidos_entrega_cent");
    expect(await tenta({ ...ENTREGA, entregaCent: -50 })).toBe("pedidos_entrega_cent");
    expect(await tenta({ ...ENTREGA_ORCAMENTADA, entregaCent: null })).toBe("pedidos_entrega_cent");
    expect(await tenta({ ...ENTREGA_ACEITE, entregaCent: null })).toBe("pedidos_entrega_cent");
    expect(await tenta({ ...ENTREGA_ACEITE, estado: "entregue", entregueEm: PAGO, entregaCent: null })).toBe(
      "pedidos_entrega_cent",
    );
  });

  it("um intervalo de entrega num levantamento, ou que acaba antes de começar", async () => {
    expect(await tenta({ ...NA_LOJA, entregaAte: new Date("2026-11-07T17:00:00Z") })).toBe("pedidos_entrega_ate");
    expect(await tenta({ ...ENTREGA_ORCAMENTADA, entregaAte: ENTREGA.levantamentoEm })).toBe("pedidos_entrega_ate");
  });

  it("um prazo de transferência sem orçamento, e uma transferência recebida a meio ou antes do aceite", async () => {
    expect(await tenta({ ...ENTREGA, transferenciaPrazo: PRAZO })).toBe("pedidos_transferencia");
    expect(await tenta({ ...NA_LOJA, ...PROPOSTA, transferenciaPrazo: PRAZO })).toBe("pedidos_transferencia");
    expect(await tenta({ ...ENTREGA_ACEITE, transferenciaRecebidaEm: PAGO })).toBe("pedidos_transferencia");
    expect(await tenta({ ...ENTREGA_ACEITE, transferenciaRecebidaPor: "gerente" })).toBe("pedidos_transferencia");
    expect(
      await tenta({ ...ENTREGA_ACEITE, transferenciaRecebidaEm: PAGO, transferenciaRecebidaPor: "cozinha" }),
    ).toBe("pedidos_transferencia");
    /* Antes do aceite o cliente ainda não tinha o IBAN: não havia o que receber. */
    expect(
      await tenta({ ...ENTREGA_ORCAMENTADA, transferenciaRecebidaEm: PAGO, transferenciaRecebidaPor: "gerente" }),
    ).toBe("pedidos_transferencia");
    expect(await tenta({ ...NA_LOJA, transferenciaRecebidaEm: PAGO, transferenciaRecebidaPor: "gerente" })).toBe(
      "pedidos_transferencia",
    );
  });

  it("um modo de pagamento que não existe", async () => {
    expect(await tenta({ ...NA_LOJA, modoPagamento: "mbway" })).toBe("pedidos_modo_pagamento");
  });

  it("uma transferência com os estados do Stripe", async () => {
    expect(await tenta({ ...PAGO_ONLINE, modoPagamento: "transferencia", pagoOnlineCent: 0 })).toBe(
      "pedidos_estado_do_modo",
    );
  });

  it("um cancelado sem dizer quando ou por quem, e o contrário", async () => {
    expect(await tenta({ ...PAGO_ONLINE, estado: "cancelado", canceladoPor: "gerente" })).toBe("pedidos_cancelado");
    expect(await tenta({ ...PAGO_ONLINE, estado: "cancelado", canceladoEm: PAGO })).toBe("pedidos_cancelado");
    expect(await tenta({ ...PAGO_ONLINE, canceladoEm: PAGO, canceladoPor: "gerente" })).toBe("pedidos_cancelado");
    expect(
      await tenta({ ...PAGO_ONLINE, estado: "cancelado", canceladoEm: PAGO, canceladoPor: "balcao" }),
    ).toBe("pedidos_cancelado_por");
  });

  it("uma mensagem da loja vazia, só de espaços ou com mais de 1000 caracteres (#213)", async () => {
    expect(await tenta({ observacoesDaLoja: "" })).toBe("pedidos_observacoes_da_loja");
    expect(await tenta({ observacoesDaLoja: "  \n " })).toBe("pedidos_observacoes_da_loja");
    expect(await tenta({ observacoesDaLoja: "a".repeat(1001) })).toBe("pedidos_observacoes_da_loja");
  });

  it("aceita a mensagem da loja no limite, com parágrafos", async () => {
    await db.insert(pedidos).values({ ...PENDENTE, observacoesDaLoja: `Levante no balcão.\n\n${"a".repeat(980)}` });
    await db.update(pedidos).set({ observacoesDaLoja: "a".repeat(1000) }).where(eq(pedidos.id, PENDENTE.id));
  });

  it("um chegou tarde que nunca foi pago", async () => {
    expect(await tenta({ estado: "expirado", causaExpiracao: "sem-pagamento", chegouTarde: true })).toBe(
      "pedidos_chegou_tarde",
    );
  });

  it("um aviso tratado que o contrato não tem", async () => {
    expect(await tenta({ avisosTratados: ["chegou-tarde", "inventado"] })).toBe("pedidos_avisos_tratados");
  });

  it("reservar para reembolso mais do que se pagou online", async () => {
    expect(await tenta({ ...PAGO_ONLINE, reembolsoReservadoCent: 1261 })).toBe("pedidos_reembolso_reservado");
  });

  it("a mesma referência, a mesma chave de idempotência, ou a mesma sessão ou pagamento do Stripe", async () => {
    await db.insert(pedidos).values({ ...PENDENTE, stripeSessionId: "cs_test_1", stripePaymentIntentId: "pi_test_1" });
    const outro = {
      id: "6f1c1f5e-8c1b-4d5a-9a43-1d2f3c4b5a69",
      referencia: "DAM-0311-ZZZ9",
      chaveIdempotencia: "2b7e1516-28ae-4d2a-8f15-0a1b2c3d4e59",
    };
    expect(await tenta({ ...outro, referencia: PENDENTE.referencia })).toBe("pedidos_referencia_unique");
    expect(await tenta({ ...outro, chaveIdempotencia: PENDENTE.chaveIdempotencia })).toBe(
      "pedidos_chave_idempotencia_unique",
    );
    expect(await tenta({ ...outro, stripeSessionId: "cs_test_1" })).toBe("pedidos_stripe_session_id_unique");
    expect(await tenta({ ...outro, stripePaymentIntentId: "pi_test_1" })).toBe(
      "pedidos_stripe_payment_intent_id_unique",
    );
  });

  it("nascer sem dizer se é de teste", async () => {
    const semDizer: Partial<typeof PENDENTE> = { ...PENDENTE };
    delete semDizer.deTeste;
    expect(await recusa(db.insert(pedidos).values(semDizer as typeof PENDENTE))).toMatch(/de_teste/);
  });
});

describe("o de_teste de um pedido", () => {
  it("não muda depois de ele nascer, em nenhum sentido", async () => {
    await comPedido({ ...PENDENTE, deTeste: true });
    expect(await recusa(db.update(pedidos).set({ deTeste: false }))).toBe("pedidos_de_teste_imutavel");

    await cliente.exec(`rollback; ${COMECAR}`);
    await comPedido();
    expect(await recusa(db.update(pedidos).set({ deTeste: true }))).toBe("pedidos_de_teste_imutavel");
  });

  it("não impede o resto do pedido de mudar, nem de o gravar com o mesmo valor", async () => {
    await comPedido({ ...PENDENTE, deTeste: true });
    await db.update(pedidos).set({ estado: "expirado", causaExpiracao: "sem-pagamento" });
    await db.update(pedidos).set({ deTeste: true, observacoes: "sem mudar" });
    const [pedido] = await db.select().from(pedidos);
    expect(pedido).toMatchObject({ estado: "expirado", deTeste: true });
  });
});

describe("um pedido nunca se apaga", () => {
  it("com linhas, a chave estrangeira recusa-o", async () => {
    await comPedido(PAGO_ONLINE);
    await db.insert(linhasPedido).values(LINHA);
    expect(await recusa(db.delete(pedidos))).toBe("linhas_pedido_pedido_id_pedidos_id_fk");
  });

  it("e uma linha não aponta para um produto que não existe", async () => {
    await comPedido();
    expect(await recusa(db.insert(linhasPedido).values({ ...LINHA, produtoId: "inventado" }))).toBe(
      "linhas_pedido_produto_id_produtos_id_fk",
    );
  });
});

// ——— As linhas ———

describe("uma linha recusa", () => {
  beforeEach(() => comPedido());

  const tenta = (mudanca: Partial<typeof linhasPedido.$inferInsert>) =>
    recusa(db.insert(linhasPedido).values({ ...LINHA, ...mudanca }));

  it("quantidade zero ou negativa", async () => {
    expect(await tenta({ quantidade: 0 })).toBe("linhas_pedido_quantidade");
  });

  it("unidades numa linha à unidade, ou zero unidades", async () => {
    expect(await tenta({ unidades: 10 })).toBe("linhas_pedido_unidades");
    expect(await tenta({ unidade: "kg", unidades: 0 })).toBe("linhas_pedido_unidades");
  });

  it("preço negativo mesmo sem total ao kg", async () => {
    expect(await tenta({ unidade: "kg", unidades: 10, totalCent: null, precoUnitarioCent: -1 })).toBe("linhas_pedido_precos");
    expect(await tenta({ unidade: "kg", totalCent: null })).toBe("linhas_pedido_precos");
  });

  it("preços negativos", async () => {
    expect(await tenta({ precoUnitarioCent: -1 })).toBe("linhas_pedido_precos");
  });

  it("o preço sem o total, ou o total sem o preço", async () => {
    /* Um total sem preço unitário — ou o contrário — é meio preço fixado: os
       dois sabem-se juntos ou nenhum. */
    expect(await tenta({ precoUnitarioCent: null })).toBe("linhas_pedido_precos");
    expect(await tenta({ totalCent: null })).toBe("linhas_pedido_precos");
  });

  it("uma unidade que não existe", async () => {
    expect(await tenta({ unidade: "duzia" })).toBe("linhas_pedido_unidade");
  });

  it("um preço da proposta sem preço", async () => {
    expect(await tenta({ precoDaProposta: true, precoUnitarioCent: null, totalCent: null })).toBe(
      "linhas_pedido_preco_da_proposta",
    );
  });

  it("duas linhas na mesma posição", async () => {
    await db.insert(linhasPedido).values(LINHA);
    expect(await tenta({})).toBe("linhas_pedido_pedido_id_posicao_pk");
  });
});

// ——— Os reembolsos ———

describe("um reembolso recusa", () => {
  beforeEach(() => comPedido(PAGO_ONLINE));

  const tenta = (mudanca: Partial<typeof reembolsos.$inferInsert>) =>
    recusa(db.insert(reembolsos).values({ ...REEMBOLSO, ...mudanca }));

  it("um valor zero", async () => {
    expect(await tenta({ valorCent: 0 })).toBe("reembolsos_valor");
  });

  it("um estado que o contrato não tem", async () => {
    expect(await tenta({ estado: "devolvido" })).toBe("reembolsos_estado");
  });

  it("um estado do Stripe que não cai no nosso, segundo o pedidos.md", async () => {
    expect(await tenta({ estado: "falhado", estadoStripe: "succeeded" })).toBe("reembolsos_estado_stripe");
    expect(await tenta({ estado: "concluido", estadoStripe: "pending" })).toBe("reembolsos_estado_stripe");
    expect(await tenta({ estado: "pendente", estadoStripe: "failed" })).toBe("reembolsos_estado_stripe");
    expect(await tenta({ estadoStripe: "inventado" })).toBe("reembolsos_estado_stripe");
  });

  it("dar por tratada a falha de um reembolso que não falhou", async () => {
    expect(await tenta({ estado: "concluido", falhaTratadaEm: PAGO })).toBe("reembolsos_falha_tratada");
  });

  it("o mesmo reembolso do Stripe duas vezes", async () => {
    await db.insert(reembolsos).values({ ...REEMBOLSO, stripeRefundId: "re_1" });
    expect(await tenta({ id: "reemb-2", stripeRefundId: "re_1" })).toBe("reembolsos_stripe_refund_id_unique");
  });

  it("e mudar um concluído para falhado mantém o mapeamento (o `concluido → falhado` do #100)", async () => {
    await db.insert(reembolsos).values({ ...REEMBOLSO, estado: "concluido", estadoStripe: "succeeded" });
    await db.update(reembolsos).set({ estado: "falhado", estadoStripe: "failed", motivo: "expired_or_canceled_card" });
    expect(
      await recusa(db.update(reembolsos).set({ estado: "concluido" })),
    ).toBe("reembolsos_estado_stripe");
  });
});

// ——— Os emails e os eventos ———

describe("os emails por enviar e os eventos do Stripe recusam", () => {
  it("um email sem modelo ou sem destinatário", async () => {
    await comPedido(PAGO_ONLINE);
    const email = { pedidoId: PENDENTE.id, modelo: "pago-cliente", destinatario: "cliente@example.com", criadoEm: PAGO };
    expect(await recusa(db.insert(emailsPorEnviar).values({ ...email, modelo: "" }))).toBe(
      "emails_por_enviar_modelo",
    );
    expect(await recusa(db.insert(emailsPorEnviar).values({ ...email, destinatario: "" }))).toBe(
      "emails_por_enviar_modelo",
    );
    expect(
      await recusa(db.insert(emailsPorEnviar).values({ ...email, enviadoEm: new Date(PAGO.getTime() - 1) })),
    ).toBe("emails_por_enviar_datas");
  });

  it("um email de um pedido que não existe", async () => {
    expect(
      await recusa(
        db.insert(emailsPorEnviar).values({
          pedidoId: PENDENTE.id,
          modelo: "pago-cliente",
          destinatario: "cliente@example.com",
          criadoEm: PAGO,
        }),
      ),
    ).toBe("emails_por_enviar_pedido_id_pedidos_id_fk");
  });

  it("um evento repetido — é só esta violação que quer dizer «repetido»", async () => {
    const evento = { id: "evt_1", tipo: "checkout.session.completed", recebidoEm: PAGO };
    await db.insert(eventosStripe).values(evento);
    expect(await recusa(db.insert(eventosStripe).values(evento))).toBe("eventos_stripe_pkey");
  });

  it("um id que não é de um evento", async () => {
    expect(
      await recusa(db.insert(eventosStripe).values({ id: "cs_test_1", tipo: "x", recebidoEm: PAGO })),
    ).toBe("eventos_stripe_id");
  });
});

// ——— Os contadores ———

describe("a última vaga decide-a a base de dados", () => {
  const INICIO = new Date("2026-11-07T15:00:00Z");

  /** Como o `criarPedido` vai reservar: somar, sem ler antes, com o limite de agora. */
  const reservar = (n: number, limite: number | null) =>
    db
      .insert(vagas)
      .values({ inicio: INICIO, ocupadas: n, limite })
      .onConflictDoUpdate({
        target: vagas.inicio,
        set: { ocupadas: sql`${vagas.ocupadas} + ${n}`, limite },
      });

  it("enche até ao limite, e a seguinte é recusada", async () => {
    await reservar(1, 2);
    await reservar(1, 2);
    expect(await recusa(reservar(1, 2))).toBe("vagas_no_limite");
    const [vaga] = await db.select().from(vagas);
    expect(vaga.ocupadas).toBe(2);
  });

  it("sem limite, não enche", async () => {
    for (let i = 0; i < 5; i++) await reservar(1, null);
    const [vaga] = await db.select().from(vagas);
    expect(vaga.ocupadas).toBe(5);
  });

  it("descontar abaixo de zero é recusado", async () => {
    await reservar(1, 2);
    expect(await recusa(db.update(vagas).set({ ocupadas: sql`${vagas.ocupadas} - 2` }))).toBe("vagas_ocupadas");
  });

  /** Como o `marcarPago` vai voltar a ocupar: sobe o limite até caber, se houver limite. */
  const limiteDeQuemVoltaAOcupar = (n: number) =>
    sql`case when ${vagas.limite} is null then null else greatest(${vagas.limite}, ${vagas.ocupadas} + ${n}) end`;

  it("pago depois de expirar sobe o limite até caber, e nunca falha", async () => {
    await reservar(2, 2);
    await db
      .update(vagas)
      .set({ ocupadas: sql`${vagas.ocupadas} + 1`, limite: limiteDeQuemVoltaAOcupar(1) })
      .where(eq(vagas.inicio, INICIO));
    const [vaga] = await db.select().from(vagas);
    expect(vaga).toMatchObject({ ocupadas: 3, limite: 3 });
  });

  /* ⚠️ O `GREATEST` ignora os `NULL`: `GREATEST(NULL, 3)` dá 3. Sem o `CASE`, uma
     vaga sem limite ficava cheia às 3, e um reagendar para lá era recusado com a
     gerente sem limite nenhum ligado. */
  it("pago depois de expirar não inventa um limite onde não havia", async () => {
    await reservar(2, null);
    await db
      .update(vagas)
      .set({ ocupadas: sql`${vagas.ocupadas} + 1`, limite: limiteDeQuemVoltaAOcupar(1) })
      .where(eq(vagas.inicio, INICIO));
    const [vaga] = await db.select().from(vagas);
    expect(vaga).toMatchObject({ ocupadas: 3, limite: null });
  });

  it("as quantidades por dia e totais, ao quilo também", async () => {
    await db.insert(produtos).values(NATA);
    await db.insert(quantidadesDia).values({ produtoId: "nata", dia: "2026-11-07", ocupadas: 1.5, limite: 2 });
    expect(
      await recusa(db.update(quantidadesDia).set({ ocupadas: sql`${quantidadesDia.ocupadas} + 1` })),
    ).toBe("quantidades_dia_no_limite");

    await db.insert(quantidadesTotal).values({ produtoId: "nata", ocupadas: 10, limite: 10 });
    expect(
      await recusa(db.update(quantidadesTotal).set({ ocupadas: sql`${quantidadesTotal.ocupadas} + 0.5` })),
    ).toBe("quantidades_total_no_limite");
    expect(
      await recusa(db.insert(quantidadesTotal).values({ produtoId: "inventado", ocupadas: 1 })),
    ).toBe("quantidades_total_produto_id_produtos_id_fk");
  });
});
