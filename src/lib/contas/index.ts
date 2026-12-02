import "server-only";
import type { BaseDeDados } from "@/db/catalogo";
import type { ExecutarLote } from "@/db/lote";
import { baseDaNeon } from "@/lib/dados/bd-neon";
import type { Ambiente } from "@/lib/modo-teste";
import { criarContasBd } from "./bd";
import type { FonteContas } from "./tipos";

/**
 * # As contas de cliente, do lado do servidor
 *
 * A entrada (`autenticacao.ts`), a página da conta e as ações dela só falam com
 * isto. ⚠️ **Sem base de dados (`DATABASE_URL`) não há contas**: é `null`, e a
 * conta fica suspensa (`MODO_CONTA`, em `conta.ts`). Uma conta que mostra o
 * histórico tem de o ler de algum lado, e o browser não serve: era o histórico
 * «deste browser» que a conta veio substituir.
 */
export function contasDoAmbiente(
  ambiente: Ambiente = process.env,
  /* Por argumento, para os testes porem um PGlite. */
  ligarBaseDeDados: (endereco: string) => { db: BaseDeDados; emLote: ExecutarLote } = baseDaNeon,
): FonteContas | null {
  const endereco = ambiente.DATABASE_URL?.trim();
  if (!endereco) return null;
  const { db, emLote } = ligarBaseDeDados(endereco);
  return criarContasBd(db, emLote);
}

export const contasCliente: FonteContas | null = contasDoAmbiente();
