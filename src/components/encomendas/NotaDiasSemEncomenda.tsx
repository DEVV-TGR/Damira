"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { DiasSemEncomenda } from "@/lib/horarios";
import { gruposDosDiasSemEncomenda } from "@/lib/dias-sem-encomenda";
import { quantidadeEmTexto } from "@/lib/cesto";
import type { Locale } from "@/i18n/routing";

/**
 * As páginas são estáticas; o dia de Lisboa tem de ser o de quem as abre. As
 * datas sem mínimo dizem que não se encomenda; as que têm mínimo, a partir de
 * quanto («Para levantar 23, 24 e 25/12, só a partir de 2 kg.»).
 */
export function NotaDiasSemEncomenda({ intervalos, diasAFrente, unidade, locale }: {
  intervalos: readonly DiasSemEncomenda[]; diasAFrente: number; unidade: "kg" | "un"; locale: Locale;
}) {
  const t = useTranslations("produto");
  const [grupos, setGrupos] = useState<ReturnType<typeof gruposDosDiasSemEncomenda> | null>(null);
  useEffect(() => {
    const atualizar = () => setGrupos(gruposDosDiasSemEncomenda(intervalos, new Date(), diasAFrente, locale));
    atualizar();
    const temporizador = window.setInterval(atualizar, 60_000);
    return () => window.clearInterval(temporizador);
  }, [intervalos, diasAFrente, locale]);
  if (!grupos || grupos.length === 0) return null;
  const lista = new Intl.ListFormat(locale, { style: "long", type: "conjunction" });
  return (
    <>
      {grupos.map(({ minimo, partes }) => {
        const dias = lista.format([
          ...(partes.dias ? [t("diasSemEncomendaDias", { dias: partes.dias })] : []),
          ...partes.intervalos.map(({ de, ate }) => t("diasSemEncomendaIntervalo", { de, ate })),
        ]);
        return (
          <p key={minimo ?? "sem-minimo"} className="mt-3 text-sm font-semibold text-tijolo">
            {minimo === null
              ? t("diasSemEncomenda", { dias })
              : t("diasComMinimo", { dias, quantidade: quantidadeEmTexto({ quantidade: minimo, unidade }, locale) })}
          </p>
        );
      })}
    </>
  );
}
