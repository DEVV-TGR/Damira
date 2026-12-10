"use client";

import { useTranslations } from "next-intl";
import { BOTAO_SECUNDARIO } from "./botoes";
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
    <button type="button" onClick={sair} className={BOTAO_SECUNDARIO}>
      {t("sair")}
    </button>
  );
}
