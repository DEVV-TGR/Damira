import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { useTranslations } from "next-intl";
import { casa } from "@/data/casa";
import { familiasDaLoja } from "@/lib/dados";
import { routing, type Locale } from "@/i18n/routing";
import { metadataDaPagina } from "@/lib/metadata";
import { categoriaDaAncoraVegan, emLingua, type FamiliaComProdutos } from "@/lib/vista";
import { CabecalhoComIndice } from "@/components/CabecalhoComIndice";
import { IrParaCompra } from "@/components/encomendas/IrParaCompra";
import { PesquisaProdutos } from "@/components/encomendas/PesquisaProdutos";
import { SeccaoFamilia } from "@/components/encomendas/SeccaoFamilia";
import { SeccoesMinimizaveis } from "@/components/encomendas/SeccoesMinimizaveis";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return metadataDaPagina(locale as Locale, "encomendas", "/encomendas");
}

export default async function PaginaEncomendas({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await getTranslations({ locale, namespace: "encomendas" });
  return (
    <Encomendas
      seccoes={await familiasDaLoja()}
      locale={locale as Locale}
    />
  );
}

function Encomendas({ seccoes, locale }: { seccoes: FamiliaComProdutos[]; locale: Locale }) {
  const t = useTranslations("encomendas");
  const email = casa.email;
  const categoriaVegan = categoriaDaAncoraVegan(seccoes);

  return (
    <>
      {/* O índice são as famílias com produtos, com o nome e a ordem do painel. */}
      <CabecalhoComIndice
        titulo={t("titulo")}
        subtitulo={t("intro")}
        rotuloDoIndice={t("indice.titulo")}
        entradas={seccoes.map(({ familia }) => ({
          href: `#${familia.id}`,
          rotulo: emLingua(familia.nome, locale),
        }))}
      />

      {/* A pesquisa fica logo antes dos produtos e não no herói: o que ela
          encontra aparece por baixo dela, e não três ecrãs abaixo. */}
      <PesquisaProdutos />

      {/* ── As famílias da gerente, pela ordem dela (26/11) ─────────── */}
      {/* Os fundos alternam como antes (papel, claro, papel…), contados pela
          posição e não pela família: com uma família nova no meio, duas
          seguidas da mesma cor deixavam de se separar. */}
      {seccoes.map((dados, i) => (
        <SeccaoFamilia
          key={dados.familia.id}
          dados={dados}
          locale={locale}
          fundo={i % 2 === 1 ? "claro" : "papel"}
          categoriaVegan={categoriaVegan}
        />
      ))}

      {/* ── Como encomendar ──────────────────────────────────────────── */}
      <section id="pedido" aria-labelledby="como" className="ancora-rente seccao seccao--curta bg-tinta text-papel">
        <div className="envolvente grid items-start gap-7 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 id="como" className="titulo-display titulo-beta max-w-[20ch]">
              {t("como.titulo")}
            </h2>
            <div className="mt-5 space-y-3 sm:mt-6 sm:space-y-4">
              <div>
                <h3 className="font-bold">{t("como.pagamento")}</h3>
                <p className="mt-0.5 text-papel/85">{t("como.pagamentoTexto")}</p>
              </div>
              <div>
                <h3 className="font-bold">{t("como.entrega")}</h3>
                <p className="mt-0.5 text-papel/85">
                  {t.rich("como.entregaTexto", {
                    contacto: (texto) => email
                      ? <a href={`mailto:${email}`} className="underline underline-offset-4">{texto}</a>
                      : texto,
                  })}
                </p>
              </div>
              <div>
                <h3 className="font-bold">{t("como.facilidade")}</h3>
                <p className="mt-0.5 text-papel/85">{t("como.facilidadeTexto")}</p>
              </div>
            </div>
          </div>

          <IrParaCompra />
        </div>
      </section>

      {/* Abrir a secção a que se salta, e não perder o sítio ao fechar uma a
          meio. Não desenha nada. */}
      <SeccoesMinimizaveis />
    </>
  );
}
