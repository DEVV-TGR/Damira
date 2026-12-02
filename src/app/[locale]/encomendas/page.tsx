import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { useTranslations } from "next-intl";
import { casa } from "@/data/casa";
import { familiasDaLoja } from "@/lib/dados";
import { routing, type Locale } from "@/i18n/routing";
import { metadataDaPagina } from "@/lib/metadata";
import { categoriaDaAncoraVegan, emLingua, type FamiliaComProdutos } from "@/lib/vista";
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
      <div className="bloco-tijolo relative overflow-hidden">
        <span
          aria-hidden
          className="traco pointer-events-none absolute -right-[6%] top-1/2 hidden h-[150%] w-[38%] -translate-y-1/2 opacity-[0.13] lg:block"
          style={{
            maskImage: "url(/marca/simbolo.svg)",
            WebkitMaskImage: "url(/marca/simbolo.svg)",
          }}
        />
        <div className="envolvente relative py-[clamp(1.5rem,3vw,2.5rem)]">
          <div className="cabecalho-encomendas">
            <h1 className="titulo-display uppercase">{t("titulo")}</h1>
            <p className="titulo-display">{t("intro")}</p>
          </div>

          {/* ⚠️ **O índice está dentro do herói e não numa barra colada.**
              A página tem cinco secções e mede vários ecrãs; sem isto, quem vem
              buscar uma box tem de percorrer os kits de festa todos. Uma barra
              fixa era mais uma coisa a tapar conteúdo no telemóvel — aqui vê-se
              uma vez, no princípio, que é quando se decide para onde ir. */}
          <nav aria-label={t("indice.titulo")} className="mt-5">
            <ul className="flex flex-wrap gap-2">
              {/* As famílias com produtos, com o nome e a ordem do painel. */}
              {seccoes.map(({ familia }) => (
                <li key={familia.id}>
                  <a
                    href={`#${familia.id}`}
                    className="premivel alvo-toque inline-flex min-h-11 items-center rounded-full border border-papel/40 px-5 text-sm font-semibold transition-colors hover:bg-papel hover:text-tijolo"
                  >
                    {emLingua(familia.nome, locale)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>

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
