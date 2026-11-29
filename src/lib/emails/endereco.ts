import { URL_SITE } from "@/lib/site";
import type { Ambiente } from "@/lib/modo-teste";

/** Em Preview, o pedido e a assinatura da proposta pertencem ao ambiente de ensaio. */
export function urlDosEmails(ambiente: Ambiente = process.env): string {
  if (ambiente.VERCEL_ENV === "preview") {
    const dominio = ambiente.VERCEL_BRANCH_URL || ambiente.VERCEL_URL;
    if (dominio) return `https://${dominio}`;
  }
  return URL_SITE;
}
