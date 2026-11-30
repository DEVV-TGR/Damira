/**
 * Para onde o cliente transfere o dinheiro de uma entrega (#186): o IBAN e o beneficiário da
 * casa, lidos das variáveis de ambiente (`ENTREGA_IBAN`, `ENTREGA_BENEFICIARIO`) e não da base
 * de dados nem do repositório, que é público.
 *
 * ⚠️ O IBAN confere-se antes de sair: um algarismo trocado na Vercel mandava os clientes pagar
 * a uma conta que não é a da casa, e ninguém dava por isso até o dinheiro faltar. Os dígitos de
 * controlo (ISO 13616, módulo 97) apanham qualquer troca de um algarismo e quase todas as de dois.
 */
import type { Ambiente } from "@/lib/modo-teste";

export type ContaDaTransferencia = { iban: string; beneficiario: string };

/** Sem espaços e em maiúsculas: a forma em que se confere. */
const compacto = (iban: string) => iban.replace(/\s+/g, "").toUpperCase();

export function ibanValido(iban: string): boolean {
  const limpo = compacto(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(limpo)) return false;
  // Os quatro primeiros vão para o fim, as letras passam a números (A = 10…), e o resto por 97 dá 1.
  const numeros = (limpo.slice(4) + limpo.slice(0, 4)).replace(/[A-Z]/g, (letra) => String(letra.charCodeAt(0) - 55));
  let resto = 0;
  for (const algarismo of numeros) resto = (resto * 10 + Number(algarismo)) % 97;
  return resto === 1;
}

/** Em grupos de quatro, como os bancos o mostram e o cliente o copia: «PT50 0000 …». */
export const ibanEmGrupos = (iban: string): string => compacto(iban).replace(/(.{4})(?=.)/g, "$1 ");

/**
 * A conta, pronta para o email; `null` sem as duas variáveis ou com um IBAN que não confere.
 * Quem a recebe a `null` falha o T07 (`dados-do-modelo`) em vez de o mandar sem conta.
 */
export function lerContaDaTransferencia(ambiente: Ambiente): ContaDaTransferencia | null {
  const iban = ambiente.ENTREGA_IBAN?.trim() ?? "";
  const beneficiario = ambiente.ENTREGA_BENEFICIARIO?.trim() ?? "";
  if (!beneficiario || !ibanValido(iban)) return null;
  return { iban: ibanEmGrupos(iban), beneficiario };
}
