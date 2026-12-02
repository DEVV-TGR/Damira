"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { mudarCampanhas } from "@/app/[locale]/conta/acoes";
import type { Locale } from "@/i18n/routing";
import { BOTAO_SECUNDARIO } from "./botoes";

/**
 * A pergunta das campanhas por email.
 *
 * ## ⚠️ A caixa vem por marcar, e «não» também é resposta
 *
 * Criar conta não é aceitar campanhas (RGPD e Lei 41/2004): a pessoa escolhe,
 * e enquanto não escolhe a pergunta fica no topo da conta. Os dois botões têm o
 * mesmo peso de propósito: um «não» escondido num link pequeno não é uma
 * escolha livre. Depois de responder, fica uma linha com o estado e o botão
 * para mudar.
 */
export function CaixaCampanhas({
  aceite: aceiteInicial,
  respondeu: respondeuInicial,
  locale,
}: {
  aceite: boolean;
  respondeu: boolean;
  locale: Locale;
}) {
  const t = useTranslations("conta.campanhas");
  const [aceite, setAceite] = useState(aceiteInicial);
  const [respondeu, setRespondeu] = useState(respondeuInicial);
  const [erro, setErro] = useState(false);
  const [aGuardar, comecar] = useTransition();

  const responder = (aceitar: boolean) =>
    comecar(async () => {
      setErro(false);
      const resultado = await mudarCampanhas(aceitar, !respondeu, locale);
      if (!resultado.ok) {
        setErro(true);
        return;
      }
      setAceite(resultado.aceite);
      setRespondeu(true);
    });

  return (
    <section
      aria-labelledby="campanhas-titulo"
      className={respondeu ? "border-y border-tinta/12 py-5" : "rounded-2xl border-2 border-tijolo/40 bg-tijolo/5 p-5"}
    >
      <h2 id="campanhas-titulo" className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">
        {t("titulo")}
      </h2>

      {respondeu ? (
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p>{aceite ? t("aceite") : t("naoAceite")}</p>
          <button type="button" disabled={aGuardar} onClick={() => responder(!aceite)} className={`${BOTAO_SECUNDARIO} shrink-0`}>
            {aceite ? t("retirar") : t("aceitar")}
          </button>
        </div>
      ) : (
        <>
          <p className="mt-3 font-semibold">{t("pergunta")}</p>
          <p className="mt-2 text-sm text-tinta-suave">{t("explicacao")}</p>
          {/* Lado a lado e da mesma largura, também no telemóvel: o «sim» e o
              «não» com o mesmo peso. */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:gap-3">
            <button
              type="button"
              disabled={aGuardar}
              onClick={() => responder(true)}
              /* ⚠️ O mesmo desenho do «não»: um «sim» cheio de cor ao lado de um
                 «não» só com contorno empurra a resposta, e o consentimento tem
                 de ser livre (RGPD, art. 4.º, n.º 11). */
              className={BOTAO_SECUNDARIO}
            >
              {t("sim")}
            </button>
            <button
              type="button"
              disabled={aGuardar}
              onClick={() => responder(false)}
              className={BOTAO_SECUNDARIO}
            >
              {t("nao")}
            </button>
          </div>
        </>
      )}

      {erro && (
        <p role="alert" className="mt-3 text-sm text-tijolo">
          {t("erro")}
        </p>
      )}
    </section>
  );
}
