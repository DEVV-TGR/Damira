import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import { enGB, pt } from "date-fns/locale";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { emCurso, estadoDoCliente } from "@/lib/contas/estado";
import type { Conta } from "@/lib/contas/tipos";
import type { Pedido } from "@/lib/dados/tipos";
import { totalAPagarCent } from "@/lib/entregas";
import { FUSO } from "@/lib/horarios";
import { formatarCent } from "@/lib/preco";
import { BotaoSair } from "./BotaoSair";
import { BOTAO_PRINCIPAL } from "./botoes";
import { CaixaCampanhas } from "./CaixaCampanhas";
import { ListaEncomendas, type EncomendaVista } from "./ListaEncomendas";

/**
 * # A conta: o estado e o histórico das encomendas
 *
 * Desenhada no servidor, com a sessão verificada (ver `conta/page.tsx`): mostra
 * pedidos, e esses só se dão a quem o servidor confirmou que entrou. Os textos,
 * as datas e os preços preparam-se aqui; a grelha que abre e fecha
 * (`ListaEncomendas`) só os desenha.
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
  fotoDoProduto,
  linkDaProposta,
  limite,
  locale,
}: {
  conta: Conta;
  pedidos: Pedido[];
  /** A primeira fotografia de cada produto, pelo id; `null` quando ainda não há. */
  fotoDoProduto: Record<string, string | null>;
  /** O link assinado da proposta de um pedido, ou `null` se não se conseguir assinar. */
  linkDaProposta: (pedido: Pedido) => string | null;
  /** Quantos pedidos se leram, no máximo: chegando lá, a lista diz que não está toda. */
  limite: number;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: "conta" });
  const tp = await getTranslations({ locale, namespace: "conta.pedidos" });
  const opcoes = { in: tz(FUSO), locale: locale === "pt" ? pt : enGB };
  const dia = (instante: Date) => format(instante, locale === "pt" ? "d 'de' MMMM 'de' yyyy" : "d MMMM yyyy", opcoes);
  const diaEHora = (instante: Date) =>
    format(instante, locale === "pt" ? "EEEE, d 'de' MMMM, 'às' HH'h'mm" : "EEEE d MMMM, 'at' HH:mm", opcoes);

  const vista = (pedido: Pedido): EncomendaVista => {
    const estado = estadoDoCliente(pedido);
    const total = totalAPagarCent(pedido);
    const proposta = estado === "proposta" ? linkDaProposta(pedido) : null;
    const produtos = [...new Map(pedido.linhas.map((linha) => [linha.produtoId, linha.nome])).entries()];
    return {
      id: pedido.id,
      referencia: pedido.referencia,
      estado,
      rotulo: tp(`estados.${estado}.rotulo`),
      explicacao: tp(`estados.${estado}.texto`),
      quando: pedido.entrega
        ? tp("entrega", { quando: diaEHora(pedido.levantamentoEm) })
        : tp("levantamento", { quando: diaEHora(pedido.levantamentoEm) }),
      feitaEm: tp("feitoEm", { quando: dia(pedido.criadoEm) }),
      fotos: produtos.map(([id, nome]) => ({ src: fotoDoProduto[id] ?? null, nome })),
      linhas: [
        ...pedido.linhas.map((linha) => ({
          texto: `${linha.unidade === "kg" ? `${linha.quantidade.toLocaleString(locale)} kg` : `${linha.quantidade} ×`} ${linha.nome}${
            linha.variante ? ` (${linha.variante})` : ""
          }`,
          preco: linha.totalCent === null ? tp("porOrcamentar") : formatarCent(linha.totalCent, locale),
        })),
        ...(pedido.descontoCent > 0 ? [{ texto: tp("desconto", { n: pedido.descontoPercentagem }), preco: `−${formatarCent(pedido.descontoCent, locale)}` }] : []),
        ...(pedido.entrega
          ? [{ texto: tp("custoEntrega"), preco: pedido.entrega.custoCent === null ? tp("porOrcamentar") : formatarCent(pedido.entrega.custoCent, locale) }]
          : []),
      ],
      total: total === null ? tp("porOrcamentar") : formatarCent(total, locale),
      indicativo: pedido.linhas.some((linha) => linha.unidade === "kg"),
      proposta: proposta ? `/${locale}${proposta}` : null,
    };
  };

  const vistas = pedidos.map(vista);
  const aDecorrer = vistas.filter((v) => emCurso(v.estado));
  const anteriores = vistas.filter((v) => !emCurso(v.estado));
  const primeiro = conta.nome?.trim().split(/\s+/)[0] ?? "";

  return (
    <div className="seccao">
      {/* ⚠️ A largura vive num `<div>` por dentro da `.envolvente`, nunca ao lado
          dela (armadilha 14 do AGENTS.md). */}
      <div className="envolvente">
        <div className="max-w-[60rem]">
          <div className="max-w-[40rem]">
            <p className="titulo-display text-xs uppercase tracking-[0.3em] text-tijolo">{t("olho")}</p>
            <h1 className="titulo-display titulo-beta mt-4">{primeiro ? t("ola", { nome: primeiro }) : t("aMinhaConta")}</h1>
            <p className="mt-3 break-all text-tinta-suave">{conta.email}</p>

            <div className="mt-8">
              <CaixaCampanhas aceite={conta.marketingAceiteEm !== null} respondeu={conta.respondeuCampanhas} locale={locale} />
            </div>
          </div>

          <section aria-labelledby="encomendas-titulo" className="mt-12">
            <h2 id="encomendas-titulo" className="titulo-display text-2xl">
              {t("pedidos.titulo")}
            </h2>
            <p className="mt-2 text-sm text-tinta-suave">{t("pedidos.ressalva", { email: conta.email })}</p>
            {/* ⚠️ Um histórico que parece completo e não é vale menos do que nenhum:
                quem não encontra lá um pedido antigo conclui que ele se perdeu. */}
            {pedidos.length >= limite && (
              <p className="mt-1 text-sm text-tinta-suave">{t("pedidos.maisRecentes", { n: limite })}</p>
            )}

            {pedidos.length === 0 ? (
              <p className="mt-8 text-tinta-suave">{t("pedidos.vazio")}</p>
            ) : (
              <>
                {aDecorrer.length > 0 && (
                  <div className="mt-8">
                    <h3 className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{t("pedidos.aDecorrer")}</h3>
                    <ListaEncomendas encomendas={aDecorrer} />
                  </div>
                )}
                {anteriores.length > 0 && (
                  <div className="mt-8">
                    <h3 className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{t("pedidos.anteriores")}</h3>
                    <ListaEncomendas encomendas={anteriores} />
                  </div>
                )}
              </>
            )}
          </section>

          <div className="mt-12 grid grid-cols-2 gap-2 sm:flex sm:gap-3">
            <Link href="/encomendas" className={BOTAO_PRINCIPAL}>
              {t("encomendar")}
            </Link>
            <BotaoSair />
          </div>
        </div>
      </div>
    </div>
  );
}
