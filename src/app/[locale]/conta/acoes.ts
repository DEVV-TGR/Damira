"use server";

import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { contasCliente } from "@/lib/contas";

export type ResultadoCampanhas = { ok: true; aceite: boolean } | { ok: false };

/**
 * Aceitar ou retirar as campanhas por email, na página da conta.
 *
 * ⚠️ **O texto que fica no registo escreve-o o servidor**, a partir das mesmas
 * traduções que desenharam a caixa, e não vem do browser: o registo é a prova do
 * consentimento, e uma prova escrita por quem a apresenta não prova nada.
 *
 * ⚠️ **Quem é a conta diz a sessão, verificada aqui**, e nunca um id vindo do
 * formulário.
 */
export async function mudarCampanhas(
  aceitar: boolean,
  primeiraVez: boolean,
  locale: string,
): Promise<ResultadoCampanhas> {
  if (!contasCliente || typeof aceitar !== "boolean") return { ok: false };
  const { auth } = await import("@/lib/autenticacao");
  const sessao = await auth();
  const contaId = sessao?.user?.id;
  if (!contaId) return { ok: false };

  const lingua = routing.locales.includes(locale as never) ? locale : routing.defaultLocale;
  const t = await getTranslations({ locale: lingua, namespace: "conta.campanhas" });
  try {
    const conta = await contasCliente.mudarCampanhas(
      contaId,
      { aceitar, texto: t("pergunta"), origem: primeiraVez === true ? "criar-conta" : "conta" },
      new Date(),
    );
    return conta ? { ok: true, aceite: conta.marketingAceiteEm !== null } : { ok: false };
  } catch (erro) {
    console.error("[conta] as campanhas não se gravaram", erro instanceof Error ? erro.message : erro);
    return { ok: false };
  }
}
