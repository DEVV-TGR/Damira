import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { BaseDeDados } from "@/db/catalogo";
import { consentimentosMarketing, contas, pedidos } from "@/db/esquema";
import type { ExecutarLote } from "@/db/lote";
import { lerPedidos } from "@/lib/dados/bd-pedidos";
import type { Conta, FonteContas, IdentidadeAoEntrar } from "./tipos";

/**
 * # As contas de cliente sobre a base de dados
 *
 * As tabelas e o porquê delas estão em `docs/loja/base-de-dados.md` › As contas
 * de cliente. Aqui fica como se escreve nelas.
 *
 * ⚠️ **Entrar é uma instrução só.** Duas abas a entrar ao mesmo tempo, ou o
 * Google a devolver duas vezes, não podem criar duas contas para o mesmo email:
 * a conta e a identidade gravam-se juntas, com `ON CONFLICT`, e quem chega em
 * segundo encontra a conta do primeiro. Nunca «ler, decidir no código,
 * escrever» (`base-de-dados.md` › As ferramentas).
 */

/** O email como a conta o guarda (o `CHECK contas_email_normalizado`). */
export const normalizarEmail = (email: string): string => email.trim().toLowerCase();

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+$/;

/** O nome que o fornecedor devolveu, dentro do que a tabela aceita (`contas_nome`). */
const nomeGravavel = (nome: string | null): string | null => {
  const limpo = nome?.trim() ?? "";
  return limpo === "" ? null : limpo.slice(0, 120);
};

export function criarContasBd(db: BaseDeDados, emLote: ExecutarLote): FonteContas {
  async function conta(id: string): Promise<Conta | null> {
    const [linha] = await db
      .select({
        id: contas.id,
        email: contas.email,
        nome: contas.nome,
        criadaEm: contas.criadaEm,
        marketingAceiteEm: contas.marketingAceiteEm,
        /* ⚠️ Escrito à mão, com os nomes das tabelas: o Drizzle tira o nome da
           tabela às colunas dentro de um `select` simples, e o `"id"` da
           subconsulta passava a ser o do consentimento. */
        respondeuCampanhas: sql<boolean>`exists (
          select 1 from consentimentos_marketing c where c.conta_id = "contas"."id"
        )`,
      })
      .from(contas)
      .where(eq(contas.id, id));
    return linha ?? null;
  }

  return {
    async entrar(identidade: IdentidadeAoEntrar, agora: Date) {
      const email = identidade.email ? normalizarEmail(identidade.email) : "";
      if (!identidade.emailVerificado || !EMAIL_VALIDO.test(email)) {
        return { ok: false, erro: "email-por-confirmar" };
      }
      const nome = nomeGravavel(identidade.nome);
      /* Como o resto da fonte: um instante em texto ISO, para a Neon e o PGlite o lerem igual. */
      const instante = sql`${agora.toISOString()}::timestamptz`;

      /* Quem já entrou por esta identidade fica na conta dela, mesmo que o email no
         Google tenha mudado: o `sub` não muda. Quem é novo junta-se à conta do
         mesmo email, ou cria-a. As três coisas numa instrução, para duas entradas
         ao mesmo tempo darem a mesma conta.
         ⚠️ **E o email da conta passa a ser o confirmado agora**, se nenhuma outra
         conta o tiver. Preso ao antigo, a conta não via os pedidos feitos sem
         sessão com o novo; e se o endereço antigo passasse um dia para outra
         pessoa (um email de empresa reaproveitado), ela entrava, juntava-se pelo
         email a esta conta e via os pedidos de quem lá estava. Se outra conta já
         tiver o novo, fica o antigo, e diz-se no log. */
      const resultado = await db.execute(sql`
        with conhecida as (
          select conta_id as id from contas_identidades
          where fornecedor = ${identidade.fornecedor} and sujeito = ${identidade.sujeito}
        ),
        tocada as (
          update contas set ultima_entrada_em = greatest(ultima_entrada_em, ${instante}),
            nome = coalesce(nome, ${nome}::text),
            email = case
              when exists (select 1 from contas outra where outra.email = ${email} and outra.id <> contas.id)
              then contas.email else ${email} end
          where id = (select id from conhecida)
          returning id, false as nova, email = ${email} as email_de_agora
        ),
        nova as (
          insert into contas (email, nome, criada_em, ultima_entrada_em)
          select ${email}, ${nome}::text, ${instante}, ${instante}
          where not exists (select 1 from conhecida)
          on conflict (email) do update set
            ultima_entrada_em = greatest(contas.ultima_entrada_em, excluded.ultima_entrada_em),
            nome = coalesce(contas.nome, excluded.nome)
          returning id, (xmax = 0) as nova, true as email_de_agora
        ),
        ligada as (
          insert into contas_identidades (fornecedor, sujeito, conta_id, email_verificado, criada_em)
          select ${identidade.fornecedor}, ${identidade.sujeito}, id, true, ${instante} from nova
          on conflict (fornecedor, sujeito) do nothing
        )
        select id, nova, email_de_agora from tocada
        union all
        select id, nova, email_de_agora from nova
      `);
      const [linha] = (resultado as unknown as { rows: { id: string; nova: boolean; email_de_agora: boolean }[] }).rows;
      if (!linha) throw new Error("[contas] a entrada não devolveu nenhuma conta");
      /* Só o id: o email é um dado pessoal e não vai para os logs. */
      if (!linha.email_de_agora) console.warn("[contas] o email novo já é de outra conta; ficou o antigo", linha.id);
      const gravada = await conta(linha.id);
      if (!gravada) throw new Error("[contas] a conta gravada não se leu");
      return { ok: true, conta: gravada, nova: linha.nova };
    },

    conta,

    async pedidos(dona, limite) {
      /* ⚠️ Pelo email só os pedidos **sem** conta: um pedido com o `conta_id` de outra
         conta é dessa conta, mesmo que alguém tenha escrito lá este email. Todas as
         contas têm o email confirmado pelo fornecedor (ver `entrar`). */
      return lerPedidos(
        db,
        or(
          eq(pedidos.contaId, dona.id),
          and(isNull(pedidos.contaId), sql`lower(${pedidos.clienteEmail}) = ${normalizarEmail(dona.email)}`),
        )!,
        { ordem: [desc(pedidos.criadoEm), desc(pedidos.id)], limite },
      );
    },

    async mudarCampanhas(contaId, { aceitar, texto, origem }, agora) {
      /* Duas instruções independentes, no mesmo lote: o registo e o estado de agora
         entram os dois ou nenhum. Aceitar outra vez guarda a data do primeiro sim. */
      await emLote((d) => [
        d.insert(consentimentosMarketing).values({ contaId, aceitou: aceitar, texto, origem, em: agora }),
        d
          .update(contas)
          .set({ marketingAceiteEm: aceitar ? sql`coalesce(${contas.marketingAceiteEm}, ${agora.toISOString()}::timestamptz)` : null })
          .where(eq(contas.id, contaId)),
      ]);
      return conta(contaId);
    },
  };
}
