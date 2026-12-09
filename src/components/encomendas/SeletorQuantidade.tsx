"use client";

import { useId, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { quantidadeEmTexto } from "@/lib/cesto";
import type { Locale } from "@/i18n/routing";

export function SeletorQuantidade({ quantidade, minimo, passo, unidade, encomendaEm, locale, aoMudar, bolos = false, desligado = false, ajuda, children }: {
  children: ReactNode;
  ajuda?: string;
  quantidade: number;
  minimo: number;
  passo: number;
  unidade: "un" | "kg";
  encomendaEm?: "kg" | "un";
  locale: Locale;
  aoMudar: (quantidade: number) => void;
  bolos?: boolean;
  desligado?: boolean;
}) {
  const t = useTranslations("produto.quantidade");
  const id = useId();
  const botao = "premivel grid min-h-12 min-w-11 place-items-center text-xl hover:bg-tinta/5 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-tijolo";
  const mudar = (delta: number) => aoMudar(Math.max(minimo, Math.round((quantidade + delta * passo) * 100) / 100));
  const numero = (n: number) => new Intl.NumberFormat(locale === "pt" ? "pt-PT" : "en-GB").format(n);
  const nota = ajuda ?? ((minimo !== 1 || passo !== 1) ? t("regra", { minimo: numero(minimo), passo: numero(passo), unidade: unidade === "kg" ? "kg" : t("unidades") }) : null);
  return (
    <div className="min-w-0">
      <p id={id} className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">{t(bolos ? "bolos" : unidade === "kg" ? "peso" : "titulo")}</p>
      {bolos && <p className="mt-1 text-sm text-tinta-suave">{t("mesmoBolo")}</p>}
      {nota && <p className="mt-1 text-sm text-tinta-suave">{nota}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <div role="group" aria-labelledby={id} className="inline-flex shrink-0 items-center overflow-hidden rounded-full border border-tinta/25 bg-papel">
          <button type="button" className={botao} aria-label={t("menos")} disabled={desligado || quantidade <= minimo} onClick={() => mudar(-1)}>−</button>
          <output aria-live="polite" className="min-w-12 border-x border-tinta/15 px-2 text-center font-semibold tabular-nums">{encomendaEm === "un" ? quantidadeEmTexto({ quantidade, unidade: "kg", encomendaEm }, locale) : unidade === "kg" ? quantidadeEmTexto({ quantidade, unidade }, locale) : numero(quantidade)}</output>
          <button type="button" className={botao} aria-label={t("mais")} disabled={desligado} onClick={() => mudar(1)}>+</button>
        </div>
        {children}
      </div>
    </div>
  );
}
