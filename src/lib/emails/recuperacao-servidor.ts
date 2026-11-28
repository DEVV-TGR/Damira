import "server-only";
import { baseDaNeon } from "@/lib/dados/bd-neon";
import { haEmailsDefinitivamenteFalhados } from "@/lib/dados/bd-emails";
import { prepararTarefaHoraria } from "@/lib/dados/bd-pedidos";
import { erroDoPostgres } from "@/db/erros";
import { enviarEmailsPendentes } from "./enviar";
import { recuperarEmailsAutomaticamente, type ResumoRecuperacao } from "./recuperacao";

/** A rota só importa este módulo depois de autenticar e conferir o ambiente. */
export async function recuperarEmailsDoAmbiente(agora: Date): Promise<ResumoRecuperacao> {
  const { db, emLote } = baseDaNeon(process.env.DATABASE_URL!);
  // Primeiro expirar e lembrar, para o que isso põe na fila sair já nesta volta.
  const preparada = await prepararSemTravar(() => prepararTarefaHoraria(emLote, agora));
  const resumo = await recuperarEmailsAutomaticamente(agora, { enviar: enviarEmailsPendentes });
  if (resumo.paragem !== "sem-trabalho") return resumo;
  // Os emails que já estavam na fila saem na mesma; mas não dar verde: um pedido
  // que não expira, ou uma loja que não é lembrada, também exige atenção.
  if (!preparada) return { ...resumo, paragem: "preparacao-falhou" };
  // Zero elegíveis não significa que tudo saiu: não dar verde enquanto há falhas
  // definitivas. A consulta aplica o filtro antes do limite, sem expor dados pessoais.
  return await haEmailsDefinitivamenteFalhados(db, new Date())
    ? { ...resumo, paragem: "intervencao-necessaria" } : resumo;
}

/* Uma preparação que falha não impede o envio do que já está na fila. Fica no
   log com o código do Postgres e a regra, nunca a mensagem (pode levar dados). */
async function prepararSemTravar(preparar: () => Promise<void>): Promise<boolean> {
  try {
    await preparar();
    return true;
  } catch (erro) {
    const { code, constraint } = erroDoPostgres(erro);
    console.error(`[emails-recuperacao] preparacao-falhou: ${code ?? "sem código"} ${constraint ?? "sem regra"}`);
    return false;
  }
}
