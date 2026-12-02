import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import { enGB, pt } from "date-fns/locale";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { emCurso, estadoDoCliente, type EstadoDoCliente } from "@/lib/contas/estado";
import type { Conta } from "@/lib/contas/tipos";
import type { Pedido } from "@/lib/dados/tipos";
import { totalAPagarCent } from "@/lib/entregas";
import { FUSO } from "@/lib/horarios";
import { formatarCent } from "@/lib/preco";
import { BotaoSair } from "./BotaoSair";
import { CaixaCampanhas } from "./CaixaCampanhas";

/**
 * # A conta: o estado e o histórico das encomendas
 *
 * Desenhada no servidor, com a sessão verificada (ver `conta/page.tsx`): mostra
 * pedidos, e esses só se dão a quem o servidor confirmou que entrou.
 *
 * ⚠️ **O estado é o do painel, dito em palavras do cliente** (`estadoDoCliente`).
 * Quem o muda é o balcão e a gerente; a conta só lê. Os pedidos em curso vêm
 * primeiro, os acabados por baixo.
 *
 * ⚠️ **Aparecem os pedidos com o email da conta, feitos com ou sem sessão**, e
 * diz-se isso por cima da lista: quem encomendou com outro email não encontra
 * lá esse pedido, e tem de perceber porquê em vez de concluir que se perdeu.
 */
export async function PainelConta({
  conta,
  pedidos,
  linkDaProposta,
  locale,
}: {
  conta: Conta;
  pedidos: Pedido[];
  /** O link assinado da proposta de um pedido, ou `null` se não se conseguir assinar. */
  linkDaProposta: (pedido: Pedido) => string | null;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: "conta" });
  const primeiro = conta.nome?.trim().split(/\s+/)[0] ?? "";
  const comEstado = pedidos.map((pedido) => ({ pedido, estado: estadoDoCliente(pedido) }));
  const aDecorrer = comEstado.filter(({ estado }) => emCurso(estado));
  const acabados = comEstado.filter(({ estado }) => !emCurso(estado));

  return (
    <div className="seccao">
      {/* ⚠️ A largura vive num `<div>` por dentro da `.envolvente`, nunca ao lado
          dela (armadilha 14 do AGENTS.md). */}
      <div className="envolvente">
        <div className="max-w-[40rem]">
          <p className="titulo-display text-xs uppercase tracking-[0.3em] text-tijolo">{t("olho")}</p>
          <h1 className="titulo-display titulo-beta mt-4">{primeiro ? t("ola", { nome: primeiro }) : t("aMinhaConta")}</h1>
          <p className="mt-3 break-all text-tinta-suave">{conta.email}</p>

          <div className="mt-8">
            <CaixaCampanhas aceite={conta.marketingAceiteEm !== null} respondeu={conta.respondeuCampanhas} locale={locale} />
          </div>

          <section aria-labelledby="encomendas-titulo" className="mt-12">
            <h2 id="encomendas-titulo" className="titulo-display text-2xl">
              {t("pedidos.titulo")}
            </h2>
            <p className="mt-2 text-sm text-tinta-suave">{t("pedidos.ressalva", { email: conta.email })}</p>

            {pedidos.length === 0 ? (
              <p className="mt-8 text-tinta-suave">{t("pedidos.vazio")}</p>
            ) : (
              <>
                {aDecorrer.length > 0 && (
                  <Grupo titulo={t("pedidos.aDecorrer")}>
                    {aDecorrer.map(({ pedido, estado }) => (
                      <CartaoPedido key={pedido.id} pedido={pedido} estado={estado} link={linkDaProposta(pedido)} locale={locale} />
                    ))}
                  </Grupo>
                )}
                {acabados.length > 0 && (
                  <Grupo titulo={t("pedidos.anteriores")}>
                    {acabados.map(({ pedido, estado }) => (
                      <CartaoPedido key={pedido.id} pedido={pedido} estado={estado} link={null} locale={locale} />
                    ))}
                  </Grupo>
                )}
              </>
            )}
          </section>

          <div className="mt-12 flex flex-wrap gap-3">
            <Link
              href="/encomendas"
              className="premivel alvo-toque inline-flex min-h-12 items-center rounded-full bg-tijolo px-7 text-sm font-semibold uppercase tracking-widest text-papel"
            >
              {t("encomendar")}
            </Link>
            <BotaoSair />
          </div>
        </div>
      </div>
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="mt-8">
      <h3 className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{titulo}</h3>
      <ul className="mt-3 grid gap-4">{children}</ul>
    </div>
  );
}

/* Cada estado com a sua cor, sempre com a palavra escrita ao lado. ⚠️ Sem o verde
   da folha: esse é do vegan (AGENTS.md › Cores e contraste). */
const COR_DO_ESTADO: Record<EstadoDoCliente, string> = {
  "em-analise": "bg-tinta/8 text-tinta",
  proposta: "bg-tijolo text-papel",
  "aguarda-transferencia": "bg-tijolo text-papel",
  confirmado: "bg-tinta text-papel",
  entregue: "bg-tinta/8 text-tinta",
  expirado: "bg-tinta/8 text-tinta-suave",
  recusado: "bg-tinta/8 text-tinta-suave",
  cancelado: "bg-tinta/8 text-tinta-suave",
  "por-pagar": "bg-tinta/8 text-tinta",
};

async function CartaoPedido({
  pedido,
  estado,
  link,
  locale,
}: {
  pedido: Pedido;
  estado: EstadoDoCliente;
  link: string | null;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: "conta.pedidos" });
  const opcoes = { in: tz(FUSO), locale: locale === "pt" ? pt : enGB };
  const dia = (instante: Date) => format(instante, locale === "pt" ? "d 'de' MMMM 'de' yyyy" : "d MMMM yyyy", opcoes);
  const diaEHora = (instante: Date) =>
    format(instante, locale === "pt" ? "EEEE, d 'de' MMMM, 'às' HH'h'mm" : "EEEE d MMMM, 'at' HH:mm", opcoes);
  const total = totalAPagarCent(pedido);
  const aoQuilo = pedido.linhas.some((linha) => linha.unidade === "kg");

  return (
    <li className="rounded-2xl border border-tinta/15 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold tracking-wide">{pedido.referencia}</p>
          <p className="text-sm text-tinta-suave">{t("feitoEm", { quando: dia(pedido.criadoEm) })}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-widest ${COR_DO_ESTADO[estado]}`}>
          {t(`estados.${estado}.rotulo`)}
        </span>
      </div>

      <p className="mt-3 text-sm">{t(`estados.${estado}.texto`)}</p>

      <p className="mt-3 text-sm">
        {pedido.entrega ? t("entrega", { quando: diaEHora(pedido.levantamentoEm) }) : t("levantamento", { quando: diaEHora(pedido.levantamentoEm) })}
      </p>

      <ul className="mt-3 grid gap-1 border-t border-tinta/10 pt-3 text-sm">
        {pedido.linhas.map((linha, i) => (
          <li key={`${linha.produtoId}-${i}`}>
            {linha.unidade === "kg" ? `${linha.quantidade.toLocaleString(locale)} kg` : `${linha.quantidade} ×`} {linha.nome}
            {linha.variante ? ` (${linha.variante})` : ""}
          </li>
        ))}
      </ul>

      <p className="mt-3 flex justify-between gap-3 border-t border-tinta/10 pt-3 font-semibold">
        <span>
          {t("total")}
          {aoQuilo && <span className="font-normal text-tinta-suave"> ({t("indicativo")})</span>}
        </span>
        <span>{total === null ? t("porOrcamentar") : formatarCent(total, locale)}</span>
      </p>

      {estado === "proposta" && link && (
        <a
          href={`/${locale}${link}`}
          className="premivel alvo-toque mt-4 inline-flex min-h-12 items-center rounded-full bg-tijolo px-6 text-sm font-semibold text-papel"
        >
          {t("verProposta")}
        </a>
      )}
    </li>
  );
}
