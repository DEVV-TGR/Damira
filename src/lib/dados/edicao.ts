import { encomendaAUnidade } from "@/lib/ao-peso";
import { aplicarDesconto } from "@/lib/desconto";
import { diaComEntregas, entregaGratis, fimDaEntregaReagendada, faltaParaEntregarCent, naJanelaDeEntrega } from "@/lib/entregas";
import { bloqueioDaLinha, prontoEm, validarLevantamento } from "@/lib/horarios";
import { diaDeLisboa } from "@/lib/painel";
import { artigosParaHorarios } from "./artigos-horarios";
import { criarRegisto, fotografarLinha, invalido, noMultiplo } from "./regras";
import {
  EsquemaEdicaoPedido, type ConfiguracaoDaCasa, type ContextoPainel, type EdicaoPedido,
  type LinhaPedido, type Pedido, type Produto, type ResultadoPainel,
} from "./tipos";

// A equipa só escolhe a iniciativa depois de rever o resumo.
const EsquemaPrevisao = EsquemaEdicaoPedido.partial({ iniciativa: true });

const linhasInvalidas: Extract<ResultadoPainel<never>, { ok: false }> = { ok: false, erro: "dados-invalidos", campos: ["linhas"] };

export function fotografiaEdicao(pedido: Pedido) {
  return {
    linhas: pedido.linhas.map((l, i) => ({
      linhaId: l.posicao ?? i, produtoId: l.produtoId, varianteId: l.varianteId, nome: l.nome, variante: l.variante,
      quantidade: l.quantidade, unidades: l.unidades ?? null, totalCent: l.totalCent,
    })),
    levantamentoEm: new Date(pedido.levantamentoEm.getTime()).toISOString(), entregaAte: pedido.entrega?.ate ? new Date(pedido.entrega.ate.getTime()).toISOString() : null,
    totalCent: pedido.totalCent,
  };
}

export function planearEdicao(pedido: Pedido, entrada: unknown, ctx: ContextoPainel, catalogo: readonly Produto[],
  casa: ConfiguracaoDaCasa, minimoCent: number | null, gravar: boolean): ResultadoPainel<EdicaoPedido> {
  const esquema = gravar ? EsquemaEdicaoPedido : EsquemaPrevisao;
  const lido = esquema.safeParse(entrada);
  if (!lido.success) return invalido(lido.error);
  const dados = lido.data;
  if (dados.versao !== pedido.versao) return { ok: false, erro: "pedido-mudou" };
  if (pedido.estado !== "confirmado" && !(pedido.estado === "por-confirmar" && pedido.expiraEm && pedido.expiraEm > ctx.agora)) {
    return { ok: false, erro: "estado-mudou" };
  }

  const porId = new Map(catalogo.map(p => [p.id, p]));
  const antigas = new Map(pedido.linhas.map((l, i) => [l.posicao ?? i, l]));
  // Uma edição posterior também não pode reutilizar a última posição entretanto tirada.
  let maior = Math.max(...antigas.keys());
  for (const r of pedido.registo) {
    for (const l of [...(r.antes?.linhas ?? []), ...(r.depois?.linhas ?? [])]) maior = Math.max(maior, l.linhaId);
  }
  const linhas: LinhaPedido[] = [];
  let mudouLinhas = false;
  for (const item of dados.linhas) {
    if ("nova" in item) {
      const produto = porId.get(item.nova.produtoId);
      if (produto?.familia === "medida") return { ok: false, erro: "sob-orcamento" };
      if (item.nova.unidades !== undefined && (!produto || !encomendaAUnidade(produto) || item.nova.unidades !== item.nova.quantidade)) return linhasInvalidas;
      const nova = fotografarLinha(item.nova, id => porId.get(id));
      if (!nova) return linhasInvalidas;
      if (nova.precoUnitarioCent === null) return { ok: false, erro: "sob-orcamento" };
      if (nova.precoUnitarioCent > 2_147_483_647) return linhasInvalidas;
      linhas.push({ ...nova, posicao: ++maior });
      mudouLinhas = true;
      continue;
    }
    const l = antigas.get(item.linhaId);
    if (!l) return linhasInvalidas;
    antigas.delete(item.linhaId);
    if (item.quantidade === 0) {
      mudouLinhas = true;
      continue;
    }
    const unidades = l.unidades
      ? item.unidades ?? (item.quantidade === l.quantidade ? l.unidades : item.quantidade)
      : null;
    if (item.unidades !== undefined && !l.unidades) return linhasInvalidas;
    const igual = l.quantidade === item.quantidade && (l.unidades ?? null) === unidades;
    const produto = porId.get(l.produtoId);
    if (!produto || produto.arquivado) {
      if (!igual) return linhasInvalidas;
    } else {
      const q = unidades ?? item.quantidade;
      if ((unidades !== null && !Number.isInteger(q)) || q < produto.quantidadeMinima ||
        !noMultiplo(q, produto.quantidadeMinima, produto.multiplo)) return linhasInvalidas;
    }
    if (igual) {
      linhas.push({ ...l, posicao: item.linhaId });
    } else {
      if (unidades !== null && unidades !== item.quantidade) return linhasInvalidas;
      mudouLinhas = true;
      linhas.push({ ...l, posicao: item.linhaId, quantidade: item.quantidade, ...(unidades && { unidades }),
        totalCent: unidades || l.precoUnitarioCent === null ? null : Math.round(l.precoUnitarioCent * item.quantidade) });
    }
  }
  if (antigas.size || !linhas.length || linhas.length > 50) return linhasInvalidas;
  linhas.sort((a, b) => a.posicao! - b.posicao!);
  const levantamentoEm = new Date(dados.levantamentoEm);
  const mudaHora = +levantamentoEm !== +pedido.levantamentoEm;
  const ate = pedido.entrega && fimDaEntregaReagendada(pedido.levantamentoEm, levantamentoEm, pedido.entrega.ate);
  if (mudaHora && (levantamentoEm <= ctx.agora || (pedido.entrega && (!diaComEntregas(diaDeLisboa(levantamentoEm)) || !naJanelaDeEntrega(levantamentoEm, ate))) ||
    !validarLevantamento([], levantamentoEm, ctx.agora, { ...casa, cozinha: casa.loja, limitePorVaga: null }, []).ok)) {
    return { ok: false, erro: "dados-invalidos", campos: ["levantamentoEm"] };
  }
  const subtotal = linhas.reduce((s, l) => s + (l.totalCent ?? 0), 0);
  // As colunas de dinheiro do Postgres são inteiros de 32 bits.
  if (!Number.isSafeInteger(subtotal) || subtotal > 2_147_483_647) return linhasInvalidas;
  const valores = aplicarDesconto(subtotal, pedido.descontoPercentagem);
  const avisos: EdicaoPedido["avisos"] = [];
  const dia = diaDeLisboa(levantamentoEm);
  for (const l of linhas) {
    const produto = porId.get(l.produtoId);
    if (!produto) continue;
    const [artigo] = artigosParaHorarios([produto], ctx.agora, true, [l.quantidade]);
    const pronto = casa.cozinha && produto.tempoProducao && prontoEm([artigo], ctx.agora, { ...casa, cozinha: casa.cozinha });
    if (!pronto || pronto > levantamentoEm) avisos.push({ tipo: "tempo-producao", produtoId: produto.id });
    if (bloqueioDaLinha(artigo, dia) !== "livre") avisos.push({ tipo: "dia-sem-encomenda", produtoId: produto.id });
    if (artigo.esgotadoHoje && dia === diaDeLisboa(ctx.agora)) avisos.push({ tipo: "esgotado-hoje", produtoId: produto.id });
  }
  const semPreco = linhas.filter(l => l.precoUnitarioCent === null).length;
  if (!semPreco && minimoCent !== null && subtotal < minimoCent) avisos.push({ tipo: "minimo-loja" });
  if (pedido.entrega) {
    if (faltaParaEntregarCent({ subtotalCent: subtotal, semPreco })) avisos.push({ tipo: "minimo-entrega" });
    const gratis = entregaGratis(subtotal);
    if (gratis !== entregaGratis(pedido.totalCent + pedido.descontoCent) && pedido.entrega.custoCent !== null &&
      gratis !== (pedido.entrega.custoCent === 0)) avisos.push({ tipo: "entrega-gratis" });
    if (pedido.entrega.transferenciaRecebidaEm && valores.totalCent !== pedido.totalCent) {
      avisos.push({ tipo: "diferenca-a-acertar", diferencaCent: valores.totalCent - pedido.totalCent });
    }
  }
  if (!mudouLinhas && !mudaHora) return { ok: true, valor: { pedido, avisos, mudou: false } };
  // A marca do talão e da fila de email identifica uma edição. Duas escritas com
  // o mesmo milissegundo ou relógios ligeiramente atrasados têm marcas distintas.
  const alteradoEm = new Date(Math.max(+ctx.agora, pedido.alteradoEm ? +pedido.alteradoEm + 1 : +ctx.agora));
  const depois: Pedido = { ...pedido, linhas, levantamentoEm, alteradoEm,
    totalCent: valores.totalCent, descontoCent: valores.descontoCent,
    ...(mudaHora && { reagendadoEm: alteradoEm, reagendadoDe: pedido.levantamentoEm,
      entrega: pedido.entrega && { ...pedido.entrega, ate } }),
  };
  if (gravar && dados.iniciativa) {
    depois.registo = [...pedido.registo, criarRegisto({ ...ctx, agora: alteradoEm }, dados.iniciativa, "editado", fotografiaEdicao(pedido), fotografiaEdicao(depois))];
  }
  return { ok: true, valor: { pedido: depois, avisos, mudou: true } };
}
