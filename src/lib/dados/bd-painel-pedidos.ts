import { planearEdicao } from "./edicao";
import { linhasDaEdicao } from "./bd-edicao";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import type { BaseDeDados } from "@/db/catalogo";
import { erroDoPostgres } from "@/db/erros";
import { pedidos } from "@/db/esquema";
import { fimDaEntregaReagendada, naJanelaDeEntrega } from "@/lib/entregas";
import { validarLevantamento, type VagaOcupada } from "@/lib/horarios";
import { avisosDosPedidos, porDevolverCent } from "@/lib/painel";
import { DESTINO_PEDIDOS } from "@/lib/pedidos";
import { lerPedidos } from "./bd-pedidos";
import {
  criarRegisto,
  cancelamentoSoGerente,
  cancelavelSemPagamento,
  datasDaResposta,
  invalido,
  naoExiste,
  paraProcura,
  planearResposta,
  podeCancelar as podeCancelarPedido,
  podeResponder,
  REAGENDAVEIS,
} from "./regras";
import {
  AVISOS_TRATAVEIS,
  EsquemaFiltroPedidos,
  EsquemaResposta,
  INICIATIVAS_CANCELAMENTO,
  type RegistoPedido,
  type ConfiguracaoDaCasa,
  type IniciativaCancelamento,
  type ContextoPainel,
  type FontePainel,
  type Pedido,
  type ResultadoPainel,
} from "./tipos";

/**
 * # Os pedidos do painel na base de dados (#31)
 *
 * ⚠️ **Cada mudança é uma instrução só**, com o estado de partida no `WHERE` e os
 * efeitos dela no mesmo `WITH`: a vaga, o reembolso, a versão do painel. Assim
 * não há intervalo entre ler e escrever (regra 5), e funciona no driver HTTP da
 * Neon, que não tem transações interativas. Zero linhas quer dizer que o pedido
 * já não estava como se pensava; só então se lê, para responder com o motivo
 * certo (`base-de-dados.md` › Como o pedido muda de estado).
 *
 * O papel já vem verificado (`papeis.ts`), com a exceção escrita no contrato: os
 * 5 minutos do balcão para desfazer um «entregue» dependem do pedido.
 */

export type LeiturasDoPainel = {
  catalogo: FontePainel["produtosDoPainel"];
  minimo: () => Promise<number | null>;
  configuracao: (ctx: ContextoPainel) => Promise<ConfiguracaoDaCasa>;
  /** A ocupação de uma vaga, com os expirados já limpos. */
  ocupacao: (desde: Date, ate: Date) => Promise<VagaOcupada[]>;
};

export type FontePedidosDoPainelBd = Pick<
  FontePainel,
  | "listarPedidos"
  | "pedidoDoPainel"
  | "marcarEntregue"
  | "marcarImpresso"
  | "marcarCancelamentoImpresso"
  | "desfazerEntregue"
  | "marcarTransferenciaRecebida"
  | "cancelarSemPagamento"
  | "precisaDeAtencao"
  | "tratarAviso"
  | "reagendarPedido"
  | "editarPedido"
  | "preverEdicao"
  | "cancelarPedido"
  | "reembolsarPedido"
  | "responderPedido"
>;

const CINCO_MINUTOS = 5 * 60_000;

/* O `podeCancelar` do `regras.ts`, no `WHERE`: a leitura de antes responde com o
   motivo, mas quem decide é a condição da instrução. */
const podeCancelar = (agora: Date) => sql`(estado = 'pago'
  or (modo_pagamento not in ('total', 'sinal') and estado in ('por-confirmar', 'a-aguardar-aceite', 'confirmado')))
  and (estado not in ('por-confirmar', 'a-aguardar-aceite') or expira_em > ${instante(agora)})`;

/* Superior a qualquer dia de Lisboa, mudança de hora incluída. A conta exata do
   «hoje» é do `avisosDosPedidos`; aqui só se evita ler o arquivo inteiro. */
const JANELA_DOS_AVISOS_MS = 36 * 3_600_000;

/* Um id que não tem esta forma vem de um browser a inventar. A coluna `uuid`
   rebentava com ele, em vez de dizer que não existe. */
const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const instante = (data: Date) => sql`${data.toISOString()}::timestamptz`;

const centValido = (valor: unknown, maximo: number, podeSerZero: boolean): valor is number =>
  typeof valor === "number" && Number.isInteger(valor) && valor >= (podeSerZero ? 0 : 1) && valor <= maximo;

/**
 * O cursor vai para o browser opaco, e é o último visto: nunca `OFFSET`, porque
 * com pedidos a entrar uma página saltava ou repetia linhas (`robustez.md`).
 */
const escreverCursor = (quando: Date, id: string) =>
  Buffer.from(`${quando.toISOString()}|${id}`).toString("base64url");

const lerCursor = (cursor: string): { quando: Date; id: string } | null => {
  const [iso, id, ...resto] = Buffer.from(cursor, "base64url").toString().split("|");
  if (iso === undefined || id === undefined || resto.length > 0 || !FORMATO_UUID.test(id)) return null;
  const quando = new Date(iso);
  return Number.isNaN(quando.getTime()) ? null : { quando, id };
};

/* Os `%` e os `_` da procura são texto, e não coringas. */
const escaparLike = (texto: string) => texto.replace(/[\\%_]/g, "\\$&");

export function criarPedidosDoPainelBd(db: BaseDeDados, leituras: LeiturasDoPainel): FontePedidosDoPainelBd {
  const lerUm = async (id: string): Promise<Pedido | null> =>
    FORMATO_UUID.test(id) ? ((await lerPedidos(db, eq(pedidos.id, id), { painel: true }))[0] ?? null) : null;

  /**
   * Muda o pedido, e na mesma instrução sobe a versão do painel, se mudou. Devolve
   * se mudou. `efeitos` são outros passos do `WITH`, que leem o `mudado`.
   */
  const mudar = async (mudanca: SQL, condicao: SQL, id: string, efeitos: SQL[] = []): Promise<boolean> => {
    const passos = efeitos.length > 0 ? sql`${sql.join(efeitos, sql`, `)},` : sql``;
    const resultado = await db.execute(sql`
      with mudado as (
        update pedidos set ${mudanca}
        where id = ${id}::uuid and ${condicao}
        returning id, estado, levantamento_em, cliente_email, modo_pagamento, confirmado_em, entrega_rua
      ),
      ${passos}
      versao as (
        update casa set versao_pedidos = versao_pedidos + 1
        where id = 1 and exists (select 1 from mudado)
        returning 1
      )
      select id from mudado
    `);
    return (resultado as unknown as { rows: unknown[] }).rows.length > 0;
  };

  /* O pedido depois de uma mudança; ou o motivo, se ele não mudou. */
  const depoisDeMudar = async (id: string): Promise<ResultadoPainel<Pedido>> => {
    const pedido = await lerUm(id);
    return pedido ? { ok: true, valor: pedido } : naoExiste;
  };

  /* Liberta a vaga de quem deixou de a ocupar. Nunca mexe no limite
     (`base-de-dados.md` › Vagas e quantidades). ⚠️ Uma entrega nunca ocupou vaga
     (`criarPedido`): descontá-la tirava a de outro pedido à mesma hora. */
  const descontarVaga = sql`
    descontada as (
      update vagas set ocupadas = vagas.ocupadas - 1
      from mudado where vagas.inicio = mudado.levantamento_em and mudado.entrega_rua is null
      returning 1
    )`;

  const gravarRegisto = (registo: RegistoPedido, acao = sql`${registo.acao}`) => sql`
    registado as (
      insert into registo_pedidos (pedido_id, acao, iniciativa, papel, sessao_id, dispositivo, em, antes, depois)
      select id, ${acao}, ${registo.iniciativa}, ${registo.papel}, ${registo.sessaoId}::uuid,
        ${registo.dispositivo}, ${instante(registo.em)},
        ${registo.antes && JSON.stringify(registo.antes)}::jsonb,
        ${registo.depois && JSON.stringify(registo.depois)}::jsonb from mudado
    )`;

  /* O reembolso nasce `pendente`, e o estado vem depois do webhook. Pedido e sem
     `stripe_refund_id` é o trabalho por fazer da #49 (`base-de-dados.md`). */
  const novoReembolso = (valorCent: number, agora: Date) => sql`
    novo_reembolso as (
      insert into reembolsos (id, pedido_id, valor_cent, estado, pedido_em)
      select ${randomUUID()}, mudado.id, ${valorCent}::integer, 'pendente', ${instante(agora)}
      from mudado
      returning 1
    )`;

  /* Muda a vaga de uma hora para outra, no mesmo `WITH` (`reagendarPedido`, `responderPedido`).
     ⚠️ Quem decide a última vaga é o `CHECK`, e não a validação de antes. Uma entrega não
     ocupa vaga, nem na hora de antes nem na nova. */
  const moverVaga = (anterior: Date, novo: Date, limite: number | null) => [
    sql`
      a_antiga as (
        update vagas set ocupadas = vagas.ocupadas - 1
        where vagas.inicio = ${instante(anterior)} and exists (select 1 from mudado where mudado.entrega_rua is null)
        returning 1
      )`,
    sql`
      a_nova as (
        insert into vagas (inicio, ocupadas, limite)
        select ${instante(novo)}, 1, ${limite}::integer from mudado where mudado.entrega_rua is null
        on conflict (inicio) do update
          set ocupadas = vagas.ocupadas + 1, limite = excluded.limite
        returning 1
      )`,
  ];

  /* O email que a mudança deixa por enviar, na mesma instrução: um email nunca sai de uma mudança
     que não ficou gravada (`base-de-dados.md` › Os emails por enviar). Quem envia é a fila (#119). */
  const emailAoCliente = (modelo: string, agora: Date, condicao: SQL = sql`true`) => sql`
    email_por_enviar as (
      insert into emails_por_enviar (pedido_id, modelo, destinatario, criado_em)
      select mudado.id, ${modelo}, mudado.cliente_email, ${instante(agora)} from mudado where ${condicao}
      returning 1
    )`;

  /* Os emails de uma decisão do painel sobre um pedido pago fora do site, na mesma instrução, como
     o `emailAoCliente`. Fora do Stripe: os textos são os de quem ainda não pagou nada online («não
     será necessário efetuar qualquer pagamento»), e o Stripe, que dorme, terá os seus. Numa
     entrega cancelada pela gerente com a transferência já recebida, o texto do `cancelado-cliente`
     tem de o dizer (#186, os modelos de entrega). Cada par é o modelo e o
     destinatário, em SQL, lidos do `mudado` — o modelo pode depender do pedido como ficou. */
  const emailsNaLoja = (agora: Date, pares: [modelo: SQL, destinatario: SQL][]) => sql`
    emails_na_loja as (
      insert into emails_por_enviar (pedido_id, modelo, destinatario, criado_em)
      ${sql.join(
        pares.map(
          ([modelo, destinatario]) =>
            sql`select mudado.id, ${modelo}, ${destinatario}, ${instante(agora)} from mudado where mudado.modo_pagamento not in ('total', 'sinal')`,
        ),
        sql` union all `,
      )}
      returning 1
    )`;

  /* A trava dos reembolsos ao mesmo tempo: quem passa do que foi pago bate no
     `CHECK`. Vê-se antes, na leitura, para responder depressa; decide-o isto. */
  const passouDoPago = (erro: unknown) => erroDoPostgres(erro).constraint === "pedidos_reembolso_reservado";

  async function edicao(id: string, entrada: unknown, ctx: ContextoPainel, gravar: boolean) {
    const pedido = await lerUm(id);
    if (!pedido) return naoExiste;
    const [catalogo, casa, minimo] = await Promise.all([leituras.catalogo(ctx), leituras.configuracao(ctx), leituras.minimo()]);
    const plano = planearEdicao(pedido, entrada, ctx, catalogo, casa, minimo, gravar);
    if (!plano.ok || !plano.valor.mudou || !gravar) {
      // As leituras em lote podem atravessar uma escrita. Mesmo sem UPDATE,
      // uma pré-visualização ou uma edição sem diferenças tem de se referir à versão lida.
      const [atual] = await db.select({ versao: pedidos.versao }).from(pedidos).where(eq(pedidos.id, id));
      if (atual?.versao !== pedido.versao) return { ok: false, erro: "pedido-mudou" } as const;
      return plano;
    }
    const depois = plano.valor.pedido;
    const registo = depois.registo.at(-1)!;
    const mudaHora = +depois.levantamentoEm !== +pedido.levantamentoEm;
    try {
      const mudou = await mudar(sql`total_cent = ${depois.totalCent}, desconto_cent = ${depois.descontoCent},
          alterado_em = ${instante(registo.em)}
          ${mudaHora ? sql`, reagendado_em = ${instante(registo.em)}, reagendado_de = levantamento_em,
            levantamento_em = ${instante(depois.levantamentoEm)},
            entrega_ate = ${depois.entrega?.ate ? instante(depois.entrega.ate) : sql`null`}` : sql``}`,
        sql`versao = ${pedido.versao} and (estado = 'confirmado' or
          (estado = 'por-confirmar' and expira_em > ${instante(ctx.agora)}))`, id, [
          ...linhasDaEdicao(pedido, depois),
          ...(mudaHora ? moverVaga(pedido.levantamentoEm, depois.levantamentoEm, casa.limitePorVaga) : []),
          gravarRegisto(registo),
          emailAoCliente("alterado-cliente", registo.em, sql`mudado.estado = 'confirmado'`),
        ]);
      if (!mudou) {
        const atual = await lerUm(id);
        return { ok: false, erro: atual && atual.versao !== pedido.versao ? "pedido-mudou" : "estado-mudou" } as const;
      }
      return { ok: true, valor: { ...plano.valor, pedido: { ...depois, versao: pedido.versao + 1 } } } as const;
    } catch (erro) {
      if (erroDoPostgres(erro).constraint === "vagas_no_limite") return { ok: false, erro: "vaga-cheia" } as const;
      throw erro;
    }
  }

  return {
    editarPedido: (id, entrada, ctx) => edicao(id, entrada, ctx, true),
    preverEdicao: (id, entrada, ctx) => edicao(id, entrada, ctx, false),
    async listarPedidos(entrada) {
      const lido = EsquemaFiltroPedidos.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      const filtro = lido.data;

      const cursor = filtro.cursor === null ? null : lerCursor(filtro.cursor);
      if (filtro.cursor !== null && cursor === null) {
        return { ok: false, erro: "dados-invalidos", campos: ["cursor"] };
      }

      const recentes = filtro.ordem === "recentes";
      const coluna = recentes ? pedidos.criadoEm : pedidos.levantamentoEm;
      const condicoes: (SQL | undefined)[] = [
        filtro.estados ? inArray(pedidos.estado, filtro.estados) : undefined,
        filtro.levantamentoDesde ? gte(pedidos.levantamentoEm, filtro.levantamentoDesde) : undefined,
        filtro.levantamentoAte ? lte(pedidos.levantamentoEm, filtro.levantamentoAte) : undefined,
        filtro.texto ? sql`${pedidos.procura} like ${`%${escaparLike(paraProcura(filtro.texto))}%`}` : undefined,
        cursor
          ? sql`(${coluna} ${recentes ? sql`<` : sql`>`} ${instante(cursor.quando)}
                or (${coluna} = ${instante(cursor.quando)} and ${pedidos.id} > ${cursor.id}::uuid))`
          : undefined,
      ];

      /* Mais um do que se mostra, para saber se há página seguinte sem contar. */
      const encontrados = await lerPedidos(db, and(...condicoes) ?? sql`true`, {
        ordem: [recentes ? desc(coluna) : asc(coluna), asc(pedidos.id)],
        limite: filtro.limite + 1,
        painel: true,
      });
      const pagina = encontrados.slice(0, filtro.limite);
      const ultimo = pagina.at(-1);
      return {
        ok: true,
        valor: {
          pedidos: pagina,
          seguinte:
            encontrados.length > filtro.limite && ultimo
              ? escreverCursor(recentes ? ultimo.criadoEm : ultimo.levantamentoEm, ultimo.id)
              : null,
        },
      };
    },

    async pedidoDoPainel(id) {
      return depoisDeMudar(id);
    },

    async marcarEntregue(id, faltaCobrada, { agora }) {
      if (!FORMATO_UUID.test(id)) return naoExiste;
      /* Pago na loja, o dinheiro entra no mesmo toque em que o pedido sai do
         balcão: não há falta a perguntar (`pedidos.md` › Os estados). Numa entrega, «entregue» é
         só entregue: a transferência é uma marca à parte, e a cozinha não espera por ela — o
         painel mostra «transferência por receber», e a casa vê o risco que aceita. */
      const mudou = await mudar(
        sql`estado = 'entregue', entregue_em = ${instante(agora)}`,
        sql`((estado = 'pago' and (${faltaCobrada}::boolean or total_cent <= pago_online_cent))
          or (estado = 'confirmado' and modo_pagamento in ('na-loja', 'transferencia')))`,
        id,
      );
      if (mudou) return depoisDeMudar(id);

      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      /* O segundo toque, ou o outro tablet, encontra-o já entregue, e isso não é
         um erro: o que se queria aconteceu. */
      if (pedido.estado === "entregue") return { ok: true, valor: pedido };
      return { ok: false, erro: pedido.estado === "pago" ? "falta-cobrar" : "estado-mudou" };
    },

    async marcarImpresso(id, { agora }, edicao) {
      if (!FORMATO_UUID.test(id)) return naoExiste;
      /* Só a primeira: o `impresso_em` é quando a cozinha recebeu a ordem, e um
         reimprimir não a muda. A versão sobe, para os outros aparelhos deixarem
         de dizer que o talão está por sair. */
      if (edicao && !Number.isFinite(+edicao)) return { ok: false, erro: "dados-invalidos" };
      const marcou = edicao ? sql`, talao_alteracao_em = greatest(talao_alteracao_em, ${instante(edicao)})` : sql``;
      const condicao = edicao
        ? sql`exists (select 1 from registo_pedidos r where r.pedido_id = pedidos.id and r.acao = 'editado' and r.em = ${instante(edicao)})
            and (impresso_em is null or talao_alteracao_em is null or talao_alteracao_em < ${instante(edicao)})`
        : sql`impresso_em is null`;
      const mudou = await mudar(sql`impresso_em = coalesce(impresso_em, ${instante(agora)}) ${marcou}`, condicao, id);
      if (mudou) return depoisDeMudar(id);
      const pedido = await lerUm(id);
      return pedido ? { ok: true, valor: pedido } : naoExiste;
    },

    async marcarCancelamentoImpresso(id, { agora }) {
      if (!FORMATO_UUID.test(id)) return naoExiste;
      /* A mesma condição do `CHECK pedidos_talao_cancelamento`, no `WHERE`: um pedido que nunca
         teve talão não tem o que mandar parar. Só a primeira fica. */
      const mudou = await mudar(
        sql`talao_cancelamento_em = ${instante(agora)}`,
        sql`talao_cancelamento_em is null and estado = 'cancelado' and impresso_em is not null`,
        id,
      );
      if (mudou) return depoisDeMudar(id);
      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      return pedido.talaoCancelamentoEm ? { ok: true, valor: pedido } : { ok: false, erro: "estado-mudou" };
    },

    async desfazerEntregue(id, { papel, agora }) {
      if (!FORMATO_UUID.test(id)) return naoExiste;
      const limite = new Date(agora.getTime() - CINCO_MINUTOS);
      /* Volta ao estado de onde veio: `pago` no Stripe, `confirmado` na loja. */
      const mudou = await mudar(
        sql`estado = case when modo_pagamento in ('total', 'sinal') then 'pago' else 'confirmado' end, entregue_em = null`,
        sql`estado = 'entregue' and (${papel !== "funcionario"}::boolean or entregue_em >= ${instante(limite)})`,
        id,
      );
      if (mudou) return depoisDeMudar(id);

      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      return { ok: false, erro: pedido.estado === "entregue" ? "fora-do-prazo" : "estado-mudou" };
    },

    async marcarTransferenciaRecebida(id, { papel, agora }) {
      if (!FORMATO_UUID.test(id)) return naoExiste;
      /* ⚠️ A condição inteira no `WHERE`, e não numa leitura de antes: dois tablets a marcar ao
         mesmo tempo marcam uma vez, e a primeira marca nunca é reescrita. O T08 diz «será entregue
         na data combinada»: só num pedido que ainda não foi entregue. */
      const mudou = await mudar(
        sql`transferencia_recebida_em = ${instante(agora)}, transferencia_recebida_por = ${papel}`,
        sql`modo_pagamento = 'transferencia' and estado in ('confirmado', 'entregue')
          and transferencia_recebida_em is null`,
        id,
        [emailAoCliente("transferencia-recebida-cliente", agora, sql`mudado.estado = 'confirmado'`)],
      );
      if (mudou) return depoisDeMudar(id);

      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      if (pedido.entrega?.transferenciaRecebidaEm) return { ok: true, valor: pedido };
      return { ok: false, erro: "estado-mudou" };
    },

    async cancelarSemPagamento(id, ctx) {
      const { agora } = ctx;
      if (!FORMATO_UUID.test(id)) return naoExiste;
      /* As três coisas da regra no `WHERE` (`pedidos.md` › O orçamento e o aceite): aceite, sem a
         transferência marcada, e com o prazo acabado. Uma transferência marcada no outro tablet um
         segundo antes ganha. ⚠️ `canceladoPor = 'loja'` é «a casa», seja quem tocar. Uma
         entrega não ocupa vaga: não há vaga a descontar. */
      const mudou = await mudar(
        sql`estado = 'cancelado', cancelado_em = ${instante(agora)}, cancelado_por = 'loja'`,
        sql`estado = 'confirmado' and modo_pagamento = 'transferencia'
          and transferencia_recebida_em is null
          and transferencia_prazo is not null and transferencia_prazo <= ${instante(agora)}`,
        id,
        [emailAoCliente("cancelado-sem-pagamento-cliente", agora),
          gravarRegisto(criarRegisto(ctx, "loja", "cancelado-sem-pagamento"))],
      );
      if (mudou) return depoisDeMudar(id);

      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      /* O segundo toque encontra-a cancelada por falta de pagamento: o que se queria aconteceu.
         Cancelada por outra razão (o cliente desistiu), não é este botão que a cancela. */
      if (pedido.estado === "cancelado" && pedido.registo.some(r => r.acao === "cancelado-sem-pagamento")) {
        return { ok: true, valor: pedido };
      }
      // Nos cancelamentos anteriores ao histórico só ficaram o prazo e a iniciativa.
      if (!pedido.registo.length && pedido.estado === "cancelado" && pedido.entrega && pedido.entrega.transferenciaRecebidaEm === null &&
        pedido.entrega.transferenciaPrazo !== null && pedido.canceladoEm !== null &&
        pedido.canceladoPor === "loja" && pedido.canceladoEm.getTime() >= pedido.entrega.transferenciaPrazo.getTime()) {
        return { ok: true, valor: pedido };
      }
      return { ok: false, erro: cancelavelSemPagamento(pedido, agora) === "ainda-no-prazo" ? "ainda-no-prazo" : "estado-mudou" };
    },

    async precisaDeAtencao(ctx) {
      const { agora } = ctx;
      const desde = new Date(agora.getTime() - JANELA_DOS_AVISOS_MS);
      const [candidatos, casa] = await Promise.all([
        lerPedidos(
          db,
          or(
            and(inArray(pedidos.estado, ["pago", "confirmado"]), gte(pedidos.levantamentoEm, desde)),
            /* Uma falha de reembolso fica até ser tratada, com o levantamento já
               passado ou não (`pagamentos.md` › Em aberto, 7). */
            sql`${pedidos.id} in (
              select pedido_id from reembolsos where estado = 'falhado' and falha_tratada_em is null
            )`,
          )!,
        ),
        leituras.configuracao(ctx),
      ]);
      return { ok: true, valor: avisosDosPedidos(candidatos, casa, agora) };
    },

    async tratarAviso(id, tipo, { agora }) {
      if (!(await lerUm(id))) return naoExiste;
      if (!AVISOS_TRATAVEIS.includes(tipo)) return { ok: false, erro: "dados-invalidos", campos: ["tipo"] };

      if (tipo === "reembolso-falhado") {
        /* ⚠️ Por reembolso, e não no pedido: um segundo reembolso falhado ficava
           escondido pelo primeiro, já tratado (`base-de-dados.md`). */
        await db.execute(sql`
          with mudado as (
            update reembolsos set falha_tratada_em = ${instante(agora)}
            where pedido_id = ${id}::uuid and estado = 'falhado' and falha_tratada_em is null
            returning 1
          )
          update casa set versao_pedidos = versao_pedidos + 1
          where id = 1 and exists (select 1 from mudado)
        `);
      } else {
        await mudar(
          sql`avisos_tratados = array_append(avisos_tratados, ${tipo}::text)`,
          sql`not (${tipo}::text = any(avisos_tratados))`,
          id,
        );
      }
      return depoisDeMudar(id);
    },

    async reagendarPedido(id, entrada, ctx) {
      const { agora } = ctx;
      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      if (!REAGENDAVEIS.includes(pedido.estado)) return { ok: false, erro: "estado-mudou" };
      const recusar: ResultadoPainel<Pedido> = { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
      const novo = typeof entrada === "string" ? new Date(entrada) : null;
      if (!novo || Number.isNaN(novo.getTime())) return recusar;
      const anterior = pedido.levantamentoEm;
      /* A mesma hora não é um reagendamento: nada a gravar, e um email «nova data» com a data de
         sempre só confundia. Também deixava o `reagendado_em` mais novo do que um email de um
         reagendamento verdadeiro ainda na fila, e o emissor saltava-o como ultrapassado. */
      if (novo.getTime() === anterior.getTime()) return { ok: true, valor: pedido };

      /* Uma hora da loja, com vaga, no futuro: o motor do calendário, com o horário
         da loja no lugar do da cozinha — a gerente sabe se a cozinha consegue. */
      const casa = await leituras.configuracao(ctx);
      const ate = pedido.entrega && fimDaEntregaReagendada(anterior, novo, pedido.entrega.ate);
      if (pedido.entrega && !naJanelaDeEntrega(novo, ate)) return recusar;
      const ocupadas = pedido.entrega ? [] : await leituras.ocupacao(novo, novo);
      const validacao = validarLevantamento([], novo, agora, { ...casa, cozinha: casa.loja }, ocupadas);
      if (!validacao.ok) return recusar;

      /* ⚠️ `levantamento_em = anterior` na condição: outro aparelho que o tenha
         movido primeiro não pode ver a vaga errada descontada. O `reagendado_de` lê o
         `levantamento_em` de antes da instrução (é assim o `UPDATE` do Postgres), que a condição
         garante ser o `anterior`. */
      const condicao = sql`estado in ('pago', 'confirmado') and levantamento_em = ${instante(anterior)}`;
      /* ⚠️ Numa entrega com intervalo, o fim anda com o início, com a mesma duração: mudar só o
         início batia no `CHECK pedidos_entrega_ate` quando a hora nova passava o fim, e para mais
         cedo deixava um intervalo que ninguém combinou. O `levantamento_em` da direita é o de antes
         (como no `reagendado_de`); sem intervalo, `null + intervalo` continua `null`. */
      const mudanca = sql`levantamento_em = ${instante(novo)}, reagendado_de = levantamento_em,
                          reagendado_em = ${instante(agora)},
                          entrega_ate = entrega_ate + (${instante(novo)} - levantamento_em)`;
      try {
        const mudou = await mudar(mudanca, condicao, id, [
          ...moverVaga(anterior, novo, casa.limitePorVaga),
          /* O T09 ao cliente e o aviso à loja: o talão da hora antiga já não vale. */
          emailsNaLoja(agora, [
            [sql`'reagendado-cliente'`, sql`mudado.cliente_email`],
            [sql`'reagendado-loja'`, sql`${DESTINO_PEDIDOS}`],
          ]),
        ]);
        return mudou ? depoisDeMudar(id) : { ok: false, erro: "estado-mudou" };
      } catch (erro) {
        if (erroDoPostgres(erro).constraint === "vagas_no_limite") return recusar;
        throw erro;
      }
    },

    async cancelarPedido(id, reembolsoCent, iniciativa, ctx) {
      const { agora } = ctx;
      if (!INICIATIVAS_CANCELAMENTO.includes(iniciativa as IniciativaCancelamento)) {
        return { ok: false, erro: "dados-invalidos", campos: ["iniciativa"] };
      }
      const de = iniciativa as IniciativaCancelamento;
      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      if (ctx.papel !== "gerente" && cancelamentoSoGerente(pedido)) return { ok: false, erro: "sem-permissao" };
      if (!podeCancelarPedido(pedido, agora)) return { ok: false, erro: "estado-mudou" };
      /* Pago na loja, nada se pagou online: o teto do reembolso é zero. */
      const recusar: ResultadoPainel<Pedido> = { ok: false, erro: "dados-invalidos", campos: ["reembolsoCent"] };
      if (!centValido(reembolsoCent, porDevolverCent(pedido), true)) return recusar;

      /* ⚠️ Recusa ou cancelamento decide-o o pedido **como a instrução o encontra**, e não a leitura
         de antes: o balcão pode tê-lo confirmado entretanto, e então já é o T12 e não o T16. É a
         mesma conta do `eRecusa`, em SQL. */
      const modelo = de === "loja"
        ? sql`case when mudado.confirmado_em is null then 'recusado-cliente' else 'cancelado-cliente' end`
        : sql`'cancelado-cliente'`;
      try {
        const mudou = await mudar(
          sql`estado = 'cancelado', cancelado_em = ${instante(agora)}, cancelado_por = ${de},
              reembolso_reservado_cent = reembolso_reservado_cent + ${reembolsoCent}::integer`,
          sql`${podeCancelar(agora)} and (${ctx.papel === "gerente"}::boolean or
            (modo_pagamento not in ('total', 'sinal') and transferencia_recebida_em is null))`,
          id,
          [
            descontarVaga,
            gravarRegisto(criarRegisto(ctx, de, "cancelado"),
              sql`case when mudado.modo_pagamento not in ('total','sinal') and mudado.confirmado_em is null
                and ${de} = 'loja' then 'recusado' else 'cancelado' end`),
            ...(reembolsoCent > 0 ? [novoReembolso(reembolsoCent, agora)] : []),
            emailsNaLoja(agora, [[modelo, sql`mudado.cliente_email`]]),
          ],
        );
        if (mudou) return depoisDeMudar(id);
        const atual = await lerUm(id);
        if (atual && ctx.papel !== "gerente" && cancelamentoSoGerente(atual)) return { ok: false, erro: "sem-permissao" };
        return { ok: false, erro: "estado-mudou" };
      } catch (erro) {
        if (passouDoPago(erro)) return recusar;
        throw erro;
      }
    },

    async responderPedido(id, entrada, ctx) {
      const { agora, papel } = ctx;
      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      if (!podeResponder(pedido, agora)) return { ok: false, erro: "estado-mudou" };
      const lido = EsquemaResposta.safeParse(entrada);
      if (!lido.success) return invalido(lido.error);
      const recusarHora: ResultadoPainel<Pedido> = { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
      const datas = datasDaResposta(lido.data);
      if (!datas.ok) return datas;
      const planeado = planearResposta(
        pedido,
        {
          precos: lido.data.precos,
          levantamentoEm: datas.levantamentoEm,
          entrega: datas.entrega,
          observacoesDaLoja: lido.data.observacoesDaLoja,
        },
        papel,
        agora,
      );
      if (!planeado.ok) return planeado;
      const { plano } = planeado;
      const mudaHora = plano.levantamentoEm.getTime() !== pedido.levantamentoEm.getTime();

      const casa = await leituras.configuracao(ctx);
      if (mudaHora) {
        /* A hora nova, como no reagendar: da loja, com vaga, no futuro. Uma entrega não ocupa
           vaga (o `moverVaga` também não lhe toca), por isso não a encontra cheia. */
        const ocupadas = pedido.entrega ? [] : await leituras.ocupacao(plano.levantamentoEm, plano.levantamentoEm);
        const validacao = validarLevantamento([], plano.levantamentoEm, agora, { ...casa, cozinha: casa.loja }, ocupadas);
        if (!validacao.ok) return recusarHora;
      }

      /* ⚠️ Condicional ao pedido estar como foi lido — estado, versão e hora —, e ainda à espera:
         outro aparelho que tenha respondido primeiro não pode ver a resposta duas vezes. */
      /* Fora do Stripe, como no `podeResponder`: pago na loja, ou uma entrega por transferência. */
      const condicao = sql`modo_pagamento in ('na-loja', 'transferencia')
        and estado = ${pedido.estado}
        and proposta_versao = ${pedido.propostaVersao}::integer
        and levantamento_em = ${instante(pedido.levantamentoEm)}
        and estado in ('por-confirmar', 'a-aguardar-aceite') and expira_em > ${instante(agora)}`;

      try {
        if (plano.tipo === "confirmar") {
          const mudou = await mudar(
            /* A mensagem da gerente no mesmo `UPDATE` condicional que confirma e põe o email na
               fila: uma escrita à parte podia ficar gravada com a confirmação perdida, ou o
               contrário, e o email sair sem ela. */
            sql`estado = 'confirmado', confirmado_em = ${instante(agora)},
                observacoes_da_loja = ${plano.observacoesDaLoja}::text`,
            condicao,
            id,
            /* Quem confirmou, o balcão ou a gerente, na mesma instrução (0027, 18/12). */
            [emailAoCliente("confirmado-cliente", agora), gravarRegisto(criarRegisto(ctx, null, "confirmado"))],
          );
          return mudou ? depoisDeMudar(id) : { ok: false, erro: "estado-mudou" };
        }

        const fixadas = plano.fixadas.map((posicao) => {
          const linha = plano.linhas[posicao];
          return sql`(${linha.posicao ?? posicao}::integer, ${linha.precoUnitarioCent}::integer, ${linha.totalCent}::integer)`;
        });
        const efeitos = [
          ...(fixadas.length > 0
            ? [
                sql`
                  linhas_fixadas as (
                    update linhas_pedido
                    set preco_unitario_cent = v.preco, total_cent = v.total, preco_da_proposta = true
                    from (values ${sql.join(fixadas, sql`, `)}) as v(posicao, preco, total)
                    where linhas_pedido.pedido_id = ${id}::uuid and linhas_pedido.posicao = v.posicao
                      and exists (select 1 from mudado)
                    returning 1
                  )`,
              ]
            : []),
          ...(mudaHora ? moverVaga(pedido.levantamentoEm, plano.levantamentoEm, casa.limitePorVaga) : []),
          emailAoCliente("resposta-cliente", agora),
          gravarRegisto(criarRegisto(ctx, null, "respondido")),
        ];
        const mudou = await mudar(
          sql`estado = 'a-aguardar-aceite',
              observacoes_da_loja = ${plano.observacoesDaLoja}::text,
              total_cent = ${plano.totalCent}::integer,
              desconto_cent = ${plano.descontoCent}::integer,
              levantamento_em = ${instante(plano.levantamentoEm)},
              levantamento_anterior_em = ${plano.levantamentoAnteriorEm ? instante(plano.levantamentoAnteriorEm) : sql`null`},
              proposta_versao = proposta_versao + 1,
              proposta_em = ${instante(agora)},
              expira_em = ${instante(plano.expiraEm!)}${
                /* O orçamento de uma entrega: o custo e o fim do intervalo. Num levantamento não se
                   toca nestas colunas (o `CHECK pedidos_entrega_cent` quer lá o 0). */
                plano.entrega
                  ? sql`,
              entrega_cent = ${plano.entrega.custoCent}::integer,
              entrega_ate = ${plano.entrega.ate ? instante(plano.entrega.ate) : sql`null`}`
                  : sql``
              }`,
          condicao,
          id,
          efeitos,
        );
        return mudou ? depoisDeMudar(id) : { ok: false, erro: "estado-mudou" };
      } catch (erro) {
        if (erroDoPostgres(erro).constraint === "vagas_no_limite") return recusarHora;
        throw erro;
      }
    },

    async reembolsarPedido(id, valorCent, { agora }) {
      const pedido = await lerUm(id);
      if (!pedido) return naoExiste;
      if (!["pago", "entregue", "cancelado"].includes(pedido.estado)) return { ok: false, erro: "estado-mudou" };
      const recusar: ResultadoPainel<Pedido> = { ok: false, erro: "dados-invalidos", campos: ["valorCent"] };
      if (!centValido(valorCent, porDevolverCent(pedido), false)) return recusar;

      try {
        const mudou = await mudar(
          sql`reembolso_reservado_cent = reembolso_reservado_cent + ${valorCent}::integer`,
          sql`estado in ('pago', 'entregue', 'cancelado')`,
          id,
          [novoReembolso(valorCent, agora)],
        );
        return mudou ? depoisDeMudar(id) : { ok: false, erro: "estado-mudou" };
      } catch (erro) {
        if (passouDoPago(erro)) return recusar;
        throw erro;
      }
    },
  };
}
