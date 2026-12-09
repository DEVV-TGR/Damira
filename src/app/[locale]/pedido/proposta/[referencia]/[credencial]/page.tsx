import { quantidadeComVezes, pesaNaLoja } from "@/lib/ao-peso";
import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import { enGB, pt } from "date-fns/locale";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { DecisaoProposta } from "@/components/pedido/DecisaoProposta";
import { casa } from "@/data/casa";
import type { Locale } from "@/i18n/routing";
import { pedidoPorReferencia } from "@/lib/dados";
import type { EntregaDoPedido, Pedido } from "@/lib/dados/tipos";
import { ENTREGA_GRATIS_CENT, entregaGratis, moradaNumaLinha, totalAPagarCent } from "@/lib/entregas";
import { FUSO } from "@/lib/horarios";
import { formatarCent } from "@/lib/preco";
import { versaoDoLink } from "@/lib/proposta";

/*
 * # A página da proposta (`pedidos.md` › O aceite do cliente)
 *
 * ⚠️ **Nunca em cache** (regra 7 do AGENTS.md): é o estado de um pedido, e uma cópia antiga
 * mostrava um botão de aceitar a quem já aceitou. E fora dos motores de busca: tem nome, preços e
 * a hora de levantamento de alguém.
 *
 * Abrir a página não aceita nada — os filtros de correio abrem os links sozinhos. Mostra a
 * proposta, e aceitar ou recusar são botões. Um link de um pedido que já não espera o aceite mostra
 * em que ficou, sem mudar nada.
 *
 * ## Numa entrega ao domicílio, é a página do orçamento (#186)
 *
 * A mesma página, com o que o T05 diz: a morada, a taxa de entrega por cima do total (sem
 * desconto), a data e o intervalo, e que o pagamento é por transferência. Depois do aceite diz
 * que os dados da transferência seguem por email, com o montante e o prazo.
 *
 * ⚠️ **O IBAN nunca aparece aqui** (`pedidos.md` › O orçamento e o aceite): vive só nas
 * variáveis da Vercel e no T07. Esta página abre-se por um link que pode ser reencaminhado, e
 * quem o tem não precisa da conta da casa — precisa de saber que ela chega por email.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "proposta" });
  return { title: t("metaTitulo"), robots: { index: false, follow: false } };
}

type Parametros = { locale: string; referencia: string; credencial: string };

export default async function PaginaProposta({ params }: { params: Promise<Parametros> }) {
  const { locale, referencia, credencial } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "proposta" });
  const td = await getTranslations({ locale, namespace: "desconto" });
  const telefone = casa.telefone ?? "";

  /* A credencial primeiro: sem ela nem se lê o pedido, e um link inventado não descobre se a
     referência existe. */
  /* Sem a chave, nenhum link se confere. O erro é nosso e não do cliente: a página diz isso, com o
     telefone, em vez de «link inválido» — e sem rebentar. */
  let versao: number | null = null;
  try {
    versao = versaoDoLink(referencia, credencial);
  } catch {
    console.error("[proposta] o link não se conferiu: falta a PROPOSTA_SEGREDO?");
    return <Aviso titulo={t("falha.titulo")} texto={t("falha.texto", { telefone })} />;
  }
  const pedido = versao === null ? null : await pedidoPorReferencia(referencia);
  if (versao === null || !pedido || pedido.propostaVersao < versao) {
    return <Aviso titulo={t("invalido.titulo")} texto={t("invalido.texto", { telefone })} />;
  }

  const lingua = locale as Locale;
  const opcoes = { in: tz(FUSO), locale: lingua === "pt" ? pt : enGB };
  const maiuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase(lingua === "pt" ? "pt-PT" : "en-GB") + texto.slice(1);
  const data = (instante: Date) =>
    maiuscula(format(instante, lingua === "pt" ? "EEEE, d 'de' MMMM 'de' yyyy, 'às' HH'h'mm" : "EEEE d MMMM yyyy 'at' HH:mm", opcoes));
  const hora = (instante: Date) => format(instante, lingua === "pt" ? "HH'h'mm" : "HH:mm", opcoes);
  const mesmoDia = (a: Date, b: Date) => format(a, "yyyy-MM-dd", opcoes) === format(b, "yyyy-MM-dd", opcoes);
  const entrega = pedido.entrega;
  /* Numa entrega com intervalo, «entre as 10h00 e as 11h00», como o `quando` dos emails
     (`modelos.ts`): o início é a hora gravada e o fim o `ate` do orçamento. Um fim noutro dia não
     se escreve como intervalo — fica a data do início, como no email. */
  const intervalo = (inicio: Date) =>
    entrega?.ate && mesmoDia(inicio, entrega.ate) ? t("intervalo", { inicio: hora(inicio), fim: hora(entrega.ate) }) : null;
  const quando = (inicio: Date) => {
    const entre = intervalo(inicio);
    if (!entre) return data(inicio);
    return t("diaEIntervalo", {
      dia: maiuscula(format(inicio, lingua === "pt" ? "EEEE, d 'de' MMMM 'de' yyyy" : "EEEE d MMMM yyyy", opcoes)),
      intervalo: entre,
    });
  };
  const caixaDaData = entrega ? (
    <Entrega rotulo={t("entrega.data")} quando={quando(pedido.levantamentoEm)} rotuloMorada={t("entrega.morada")} entrega={entrega} />
  ) : (
    <Levantamento rotulo={t("dataLevantamento")} quando={data(pedido.levantamentoEm)} naLoja={t("naLoja")} />
  );

  if (pedido.estado === "a-aguardar-aceite" && pedido.propostaVersao > versao) {
    return <Aviso titulo={t("revista.titulo")} texto={t("revista.texto")} />;
  }
  /* Uma entrega aceite: a transferência, e não o levantamento, é o que falta. O T07 leva os dados
     da conta; a página diz só que seguem por email, com o montante e o prazo, que não dão a
     ninguém o que não deve ter. */
  if (pedido.estado === "confirmado" && pedido.aceiteEm && entrega) {
    const montante = totalAPagarCent(pedido);
    if (entrega.transferenciaRecebidaEm) {
      return (
        <Aviso titulo={t("entrega.paga.titulo")} texto={t("entrega.paga.texto")}>
          {caixaDaData}
          <Referencia rotulo={t("referencia")} referencia={pedido.referencia} />
        </Aviso>
      );
    }
    return (
      <Aviso titulo={t("entrega.aceite.titulo")} texto={t("entrega.aceite.texto", { telefone })}>
        {caixaDaData}
        <dl className="mt-6 grid gap-3 rounded-2xl bg-papel-fundo p-5 sm:grid-cols-2">
          {montante !== null && (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{t("entrega.montante")}</dt>
              <dd className="titulo-display mt-1 text-xl">{formatarCent(montante, lingua)}</dd>
            </div>
          )}
          {entrega.transferenciaPrazo && (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{t("entrega.prazo")}</dt>
              <dd className="mt-1 font-semibold text-tijolo">{data(entrega.transferenciaPrazo)}</dd>
            </div>
          )}
        </dl>
        <p className="mt-4 text-sm text-tinta-suave">{t("entrega.soPorEmail")}</p>
        <Referencia rotulo={t("referencia")} referencia={pedido.referencia} />
      </Aviso>
    );
  }
  if (pedido.estado === "confirmado" && pedido.aceiteEm) {
    return (
      <Aviso titulo={t("aceite.titulo")} texto={t("aceite.texto")}>
        {caixaDaData}
        <Referencia rotulo={t("referencia")} referencia={pedido.referencia} />
      </Aviso>
    );
  }
  if (pedido.estado === "cancelado") {
    return pedido.canceladoPor === "cliente" ? (
      <Aviso titulo={t("recusada.titulo")} texto={t("recusada.texto")}>
        <Referencia rotulo={t("referencia")} referencia={pedido.referencia} />
      </Aviso>
    ) : (
      <Aviso titulo={t("cancelado.titulo")} texto={t("cancelado.texto", { telefone })} />
    );
  }
  /* As 24 horas do cliente passaram: expirou, mesmo que a limpeza ainda não o tenha gravado. */
  const passouOPrazo = pedido.estado === "a-aguardar-aceite" && prazoPassou(pedido);
  if (passouOPrazo || (pedido.estado === "expirado" && pedido.causaExpiracao === "sem-aceite-do-cliente")) {
    return <Aviso titulo={t("expirada.titulo")} texto={t("expirada.texto", { telefone })} />;
  }
  if (pedido.estado !== "a-aguardar-aceite") {
    return <Aviso titulo={t("indisponivel.titulo")} texto={t("indisponivel.texto", { telefone })} />;
  }

  /* Uma entrega à espera do aceite tem sempre a taxa: a fronteira não deixa responder a uma
     entrega sem ela (`responderPedido`). Sem taxa, o total da página seria só o dos produtos —
     um valor que o cliente aceitava e não é o da transferência. O erro é nosso, e diz-se assim. */
  const aPagar = totalAPagarCent(pedido);
  if (aPagar === null) {
    console.error("[proposta] uma entrega à espera do aceite sem a taxa de entrega");
    return <Aviso titulo={t("falha.titulo")} texto={t("falha.texto", { telefone })} />;
  }

  const anterior = pedido.levantamentoAnteriorEm;
  // A hora nova de uma entrega pode ser um intervalo («entre as 10h00 e as 11h00»).
  const horaNova = intervalo(pedido.levantamentoEm) ?? hora(pedido.levantamentoEm);
  const mudancas = [
    ...pedido.linhas
      .filter((linha) => linha.precoDaProposta && linha.precoUnitarioCent !== null)
      .map((linha) => `${linha.nome}: ${pesaNaLoja(linha) ? `${formatarCent(linha.precoUnitarioCent!, lingua)}/kg · ${lingua === "pt" ? "Pesa-se na loja" : "Weighed in store"}` : formatarCent(linha.totalCent!, lingua)}`),
    ...(anterior
      ? [
          mesmoDia(anterior, pedido.levantamentoEm)
            ? t(entrega ? "entrega.novaHora" : "novaHora", { depois: horaNova, antes: hora(anterior) })
            : t(entrega ? "entrega.novaData" : "novaData", { depois: quando(pedido.levantamentoEm), antes: data(anterior) }),
        ]
      : []),
  ];

  return (
    <div className="seccao">
      <div className="mx-auto w-full max-w-5xl px-5 sm:px-6">
        <div>
          <h1 className="titulo-display titulo-beta">{t("titulo")}</h1>
          <p className="mt-3 text-lg text-tinta-suave">{t("intro")}</p>

          {mudancas.length > 0 && (
            <section className="mt-8">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{t("proposta")}</h2>
              <ul className="mt-2 space-y-1 text-lg">
                {mudancas.map((mudanca) => (
                  <li key={mudanca}>{mudanca}</li>
                ))}
              </ul>
            </section>
          )}

          <Resumo
            pedido={pedido}
            lingua={lingua}
            titulo={t("resumo")}
            total={t("total")}
            desconto={{ subtotal: td("subtotal"), linha: td("linha", { n: pedido.descontoPercentagem }) }}
            taxa={entrega?.custoCent != null ? {
              rotulo: t("entrega.taxa"),
              cent: entrega.custoCent,
              /* A zero diz-se «grátis», e porquê, quando foi a regra dos 100 € (`ENTREGA_GRATIS_CENT`). */
              gratis: entregaGratis(pedido.totalCent + pedido.descontoCent)
                ? t("entrega.gratisAPartir", { valor: formatarCent(ENTREGA_GRATIS_CENT, lingua) })
                : t("entrega.gratis"),
            } : null}
            aPagarCent={aPagar}
          />
          {/* A mensagem da gerente (#213), por baixo do total: é uma condição da proposta, e o
              cliente aceita aqui, não no email. Na língua em que ela a escreveu. */}
          {pedido.observacoesDaLoja && (
            <section className="mt-6">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{t("observacoesDaLoja")}</h2>
              <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{pedido.observacoesDaLoja}</p>
            </section>
          )}
          {caixaDaData}

          <p className="mt-6">
            <strong>{t("pagamento")}</strong> {t(entrega ? "entrega.pagamentoTexto" : "pagamentoTexto")}
          </p>
          <p className="mt-3">
            <strong>{t("importante")}</strong> {t(entrega ? "entrega.importanteTexto" : "importanteTexto")}
          </p>
          {pedido.expiraEm && <p className="mt-3 font-semibold text-tijolo">{t("prazo", { data: data(pedido.expiraEm) })}</p>}

          <DecisaoProposta referencia={pedido.referencia} credencial={credencial} telefone={telefone} />

          <Referencia rotulo={t("referencia")} referencia={pedido.referencia} />
          <p className="mt-4 text-sm text-tinta-suave">{t("duvidas", { telefone })}</p>
        </div>
      </div>
    </div>
  );
}

/* A página é dinâmica e sem cache (`dynamic = "force-dynamic"`): cada pedido lê a hora de agora, e
   é isso que se quer — fora do componente, porque a regra de pureza do React não sabe que este
   componente do servidor corre uma vez por pedido. */
function prazoPassou(pedido: Pedido): boolean {
  return pedido.expiraEm === null || pedido.expiraEm.getTime() <= Date.now();
}

function Aviso({ titulo, texto, children }: { titulo: string; texto: string; children?: ReactNode }) {
  return (
    <div className="seccao">
      <div className="mx-auto w-full max-w-5xl px-5 sm:px-6">
        <div className="rounded-2xl border border-tinta/15 p-8">
          <h1 className="titulo-display titulo-gama">{titulo}</h1>
          <p className="mt-3 text-tinta-suave">{texto}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

function Resumo({
  pedido,
  lingua,
  titulo,
  total,
  desconto,
  taxa,
  aPagarCent,
}: {
  pedido: Pedido;
  lingua: Locale;
  titulo: string;
  total: string;
  desconto: { subtotal: string; linha: string };
  /** A taxa de uma entrega, que vai depois do desconto e não o leva (`pedidos.md`). */
  taxa: { rotulo: string; cent: number; gratis: string } | null;
  /** O total a pagar: os produtos com o desconto e, numa entrega, a taxa (`totalAPagarCent`). */
  aPagarCent: number;
}) {
  return (
    <section className="mt-8 rounded-2xl bg-papel-fundo p-5 sm:p-6">
      <h2 className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{titulo}</h2>
      <ul className="mt-3 divide-y divide-papel">
        {pedido.linhas.map((linha, i) => (
          <li key={i} className="flex flex-wrap justify-between gap-4 py-3">
            <span className="min-w-0">
              <span className="text-tinta-suave">
                {quantidadeComVezes(linha)}
              </span>{" "}
              {linha.nome}
              {linha.variante ? ` (${linha.variante})` : ""}
            </span>
            <span className="whitespace-nowrap">{pesaNaLoja(linha) && linha.precoUnitarioCent !== null ? `${formatarCent(linha.precoUnitarioCent, lingua)}/kg · ${lingua === "pt" ? "Pesa-se na loja" : "Weighed in store"}` : linha.totalCent === null ? "-" : formatarCent(linha.totalCent, lingua)}</span>
          </li>
        ))}
      </ul>
      {/* O desconto que o pedido teve, gravado nele: a proposta já o traz aplicado ao preço que a
          casa fixou (`planearResposta`). */}
      {pedido.descontoCent > 0 && (
        <div className="mt-2 grid gap-1 border-t border-tinta/15 pt-3 text-sm">
          <p className="flex justify-between gap-4">
            <span>{desconto.subtotal}</span>
            <span className="whitespace-nowrap">{formatarCent(pedido.totalCent + pedido.descontoCent, lingua)}</span>
          </p>
          <p className="flex justify-between gap-4 font-semibold text-tijolo">
            <span>{desconto.linha}</span>
            <span className="whitespace-nowrap">−{formatarCent(pedido.descontoCent, lingua)}</span>
          </p>
        </div>
      )}
      {taxa && (
        <p className="mt-2 flex justify-between gap-4 border-t border-tinta/15 pt-3 text-sm">
          <span>{taxa.rotulo}</span>
          <span className={taxa.cent === 0 ? "text-right" : "whitespace-nowrap"}>{taxa.cent === 0 ? taxa.gratis : formatarCent(taxa.cent, lingua)}</span>
        </p>
      )}
      <p className="mt-2 flex justify-between gap-4 border-t-2 border-tijolo pt-4 font-semibold">
        <span>{total}</span>
        <span className="titulo-display whitespace-nowrap text-xl">{aPagarCent === 0 && pedido.linhas.some(pesaNaLoja) ? lingua === "pt" ? "A calcular na loja" : "Calculated in store" : formatarCent(aPagarCent, lingua)}</span>
      </p>
    </section>
  );
}

function Levantamento({ rotulo, quando, naLoja }: { rotulo: string; quando: string; naLoja: string }) {
  return (
    <section className="mt-6 rounded-r-2xl border-l-4 border-tijolo bg-papel-fundo p-5">
      <h2 className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{rotulo}</h2>
      <p className="titulo-display mt-1 text-xl text-tijolo">{quando}</p>
      <p className="mt-2 text-sm">
        <strong>{naLoja}</strong> {casa.morada}
        {casa.cidade ? `, ${casa.cidade}` : ""}
      </p>
    </section>
  );
}

/* A morada vem do cliente e escreve-se como texto (o React escapa-a): nunca como HTML. */
function Entrega({ rotulo, quando, rotuloMorada, entrega }: { rotulo: string; quando: string; rotuloMorada: string; entrega: EntregaDoPedido }) {
  return (
    <section className="mt-6 rounded-r-2xl border-l-4 border-tijolo bg-papel-fundo p-5">
      <h2 className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{rotulo}</h2>
      <p className="titulo-display mt-1 text-xl text-tijolo">{quando}</p>
      <p className="mt-2 text-sm [overflow-wrap:anywhere]">
        <strong>{rotuloMorada}</strong> {moradaNumaLinha(entrega)}
      </p>
    </section>
  );
}

function Referencia({ rotulo, referencia }: { rotulo: string; referencia: string }) {
  return (
    <p className="mt-6 rounded-xl border border-tinta/15 px-5 py-4">
      <span className="block text-xs font-semibold uppercase tracking-widest text-tinta-suave">{rotulo}</span>
      <span className="titulo-display mt-1 block select-all text-2xl tracking-[0.12em]">{referencia}</span>
    </p>
  );
}
