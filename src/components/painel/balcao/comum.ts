import { quantidadeDaLinha } from "@/lib/ao-peso";
import type { ErroPainel, Pedido } from "@/lib/dados/tipos";

/** O que cada erro do painel quer dizer, para quem está ao balcão. */
export const MENSAGENS: Record<ErroPainel, string> = {
  "sem-permissao": "Sem permissão. Volte a entrar no painel.",
  "dados-invalidos": "Não foi possível - confira e tente outra vez.",
  "nao-existe": "Este pedido já não existe.",
  "pedido-mudou": "Este pedido mudou enquanto o editava. Abra-o outra vez.",
  "vaga-cheia": "Esta hora já está cheia.",
  "sob-orcamento": "Um produto sob orçamento precisa de um pedido novo.",
  "estado-mudou": "Este pedido mudou entretanto. A lista foi atualizada.",
  "falta-cobrar": "Falta confirmar que o dinheiro em falta foi cobrado.",
  "fora-do-prazo": "Já passaram os 5 minutos. Só a gerente pode desfazer.",
  "ainda-no-prazo": "O cliente ainda está dentro do prazo para transferir.",
  indisponivel: "Ainda não é possível gravar isto aqui. Fale com a DevPlus.",
};

/** «12×» à unidade, «1,5 kg» ao quilo, «10 un. (≈ 250 g)» ao kg pedido à unidade. */
export const quantidade = (linha: Pick<Pedido["linhas"][number], "quantidade" | "unidade" | "unidades"> & { totalCent?: number | null }): string =>
  quantidadeDaLinha({ ...linha, totalCent: linha.totalCent ?? null }).replace(/ ×$/, "×");

export const BOTAO =
  "premivel inline-flex min-h-12 items-center justify-center rounded-full px-5 text-sm font-semibold uppercase tracking-widest disabled:opacity-60";
export const BOTAO_PRINCIPAL = `${BOTAO} bg-tijolo text-papel`;
export const BOTAO_SECUNDARIO = `${BOTAO} border border-tinta/20 bg-papel`;
