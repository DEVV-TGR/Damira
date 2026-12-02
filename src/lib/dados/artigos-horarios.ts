import type { ArtigoDoCesto } from "@/lib/horarios";
import { esgotadoHoje } from "@/lib/painel";
import type { Produto } from "./tipos";

/**
 * Só o próprio produto da linha: um kit não herda os bloqueios do que leva.
 * `quantidades[i]` é a da linha `i`, para os dias com mínimo; sem ela, esses
 * dias bloqueiam.
 */
export function artigosParaHorarios(
  produtos: readonly Produto[],
  agora: Date,
  comTempos = true,
  quantidades?: readonly number[],
): ArtigoDoCesto[] {
  return produtos.map((produto, i) => ({
    tempo: comTempos && produto.tempoProducao ? produto.tempoProducao : { unidade: "horas", valor: 0 },
    esgotadoHoje: esgotadoHoje(produto, agora),
    diasSemEncomenda: produto.diasSemEncomenda,
    quantidade: quantidades?.[i],
  }));
}
