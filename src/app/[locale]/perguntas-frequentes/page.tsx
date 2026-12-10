import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { metadataDaPagina } from "@/lib/metadata";
import { urlLocalizado } from "@/lib/site";
import {
  PERGUNTAS_FREQUENTES,
  REVISTAS_EM,
  dadosEstruturadosDasPerguntas,
  pedacosDaResposta,
} from "@/lib/perguntas-frequentes";
import { EMAIL_ENCOMENDAS } from "@/lib/legal/condicoes";
import { Pergunta } from "@/components/perguntas/Pergunta";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return metadataDaPagina(locale as Locale, "perguntas", "/perguntas-frequentes");
}

/**
 * As perguntas frequentes (pedido da Andreia, F3; texto de 08/12). O texto, e
 * porque é uma página e não um chat, está em `src/lib/perguntas-frequentes.ts`.
 *
 * O desenho é o das páginas legais (olho, título, índice), porque é o mesmo
 * tipo de página: lê-se de cima para baixo ou salta-se para o tema. Diferem
 * numa coisa: aqui ninguém lê tudo, procura uma pergunta, e por isso as
 * respostas abrem uma a uma.
 *
 * Como as páginas legais, o texto é só em português, mesmo na `/en`: é o que
 * a casa escreveu e reviu.
 */
export default async function PaginaPerguntas({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "perguntas" });
  const meta = await getTranslations({ locale, namespace: "metadata.perguntas" });
  const legal = await getTranslations({ locale, namespace: "legal" });

  const [ano, mes, dia] = REVISTAS_EM.split("-");
  const dados = dadosEstruturadosDasPerguntas(urlLocalizado("/perguntas-frequentes", locale));

  return (
    <div className="seccao">
      <script
        type="application/ld+json"
        // O JSON não tem `<` vindo de fora: o texto é nosso, de um ficheiro do repositório.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(dados) }}
      />
      <div className="envolvente">
        {/* A medida num `<div>` por dentro (armadilha 14 do AGENTS.md). */}
        <article className="max-w-[46rem]">
          <p className="titulo-display text-xs uppercase tracking-[0.3em] text-tijolo">{t("olho")}</p>
          <h1 className="titulo-display titulo-beta mt-4">{meta("titulo")}</h1>
          <p className="mt-5 max-w-[36rem] text-lg leading-relaxed text-tinta-suave">{t("introducao")}</p>
          <p className="mt-3 text-sm text-tinta-suave">
            {legal("atualizadaEm", { data: `${dia}/${mes}/${ano}` })}
          </p>

          {locale !== "pt" && (
            <p lang="en" className="mt-6 border-l-4 border-tijolo pl-4 text-tinta-suave">
              {t("apenasPortugues")}
            </p>
          )}

          <nav aria-label={t("temas")} className="mt-10 border-y border-tinta/15 py-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-tinta-suave">{t("temas")}</p>
            <ul className="mt-4 flex flex-wrap gap-2" lang="pt">
              {PERGUNTAS_FREQUENTES.map((grupo) => (
                <li key={grupo.id}>
                  <a
                    href={`#${grupo.id}`}
                    className="inline-flex min-h-10 items-center rounded-full border border-tinta/20 px-4 text-sm transition-colors duration-200 hover:border-tijolo hover:bg-tijolo hover:text-papel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tijolo"
                  >
                    {grupo.titulo}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div lang="pt">
            {PERGUNTAS_FREQUENTES.map((grupo) => (
              <section
                key={grupo.id}
                id={grupo.id}
                aria-labelledby={`${grupo.id}-titulo`}
                className="mt-14 scroll-mt-28"
              >
                <h2 id={`${grupo.id}-titulo`} className="titulo-display border-b-2 border-tinta pb-3 text-2xl leading-tight">
                  {grupo.titulo}
                </h2>
                {grupo.perguntas.map((p) => (
                  <Pergunta key={p.id} id={p.id} pergunta={p.pergunta}>
                    {p.resposta.map((paragrafo, i) => (
                      <p key={i} className={i > 0 ? "mt-2" : undefined}>
                        <Resposta texto={paragrafo} />
                      </p>
                    ))}
                  </Pergunta>
                ))}
              </section>
            ))}
          </div>

          <p className="mt-16 border-t border-tinta/15 pt-6 text-sm text-tinta-suave">
            {legal("contacto")}{" "}
            <a href={`mailto:${EMAIL_ENCOMENDAS}`} className="font-semibold text-tijolo underline underline-offset-4">
              {EMAIL_ENCOMENDAS}
            </a>
          </p>
        </article>
      </div>
    </div>
  );
}

/** Uma resposta, com o email e o telefone como ligações. */
function Resposta({ texto }: { texto: string }) {
  return pedacosDaResposta(texto).map((p, i) =>
    p.tipo === "texto" ? (
      p.texto
    ) : (
      <a
        key={i}
        href={p.href}
        className="whitespace-nowrap font-semibold text-tijolo underline decoration-tijolo/40 underline-offset-4 hover:decoration-tijolo"
      >
        {p.texto}
      </a>
    ),
  );
}
