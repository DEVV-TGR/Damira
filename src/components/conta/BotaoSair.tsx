"use client";

import { useTranslations } from "next-intl";
import { useConta } from "./ProvedorConta";

/**
 * Sair. O `sair` do contexto leva à página inicial: ficar em `/conta` depois de
 * sair mostrava o convite a entrar no sítio onde a pessoa acabou de sair, o que
 * se lê como se a saída não tivesse funcionado.
 */
export function BotaoSair() {
  const t = useTranslations("conta");
  const { sair } = useConta();
  return (
    <button
      type="button"
      onClick={sair}
      className="premivel alvo-toque inline-flex min-h-12 items-center rounded-full border-2 border-tinta px-7 text-sm font-semibold uppercase tracking-widest hover:bg-tinta hover:text-papel"
    >
      {t("sair")}
    </button>
  );
}
