"use client";

import { pesaNaLoja } from "@/lib/ao-peso";

import { useState } from "react";
import type { Pedido } from "@/lib/dados/tipos";
import { diaDeLisboa, diaPorExtenso } from "@/lib/painel";
import { horaDeLisboa } from "@/lib/painel-ligacao";
import { formatarCent } from "@/lib/preco";
import { PedidoCartao } from "../balcao/PedidoCartao";
import { ROTULO_ESTADO } from "./PedidosGestao";

/**
 * # Os pedidos do dia em lista compacta — a vista da gerente (proposta de 25/11)
 *
 * O balcão vê cartões grandes porque despacha; a gerente vê uma linha por
 * pedido porque **procura**: a hora, a referência, o cliente, o estado e o
 * total, e vinte pedidos cabem num ecrã.
 *
 * ⚠️ **«Ver pedido» abre o cartão do balcão, e não uma janela só de leitura.**
 * A gerente também entrega pedidos numa hora de ponta: o «Entregue», a pergunta
 * do dinheiro em falta e o desfazer são os mesmos, e vivem no `PedidoCartao`.
 */
export function ListaCompacta({
  pedidos,
  onEntregue,
  modo,
}: {
  pedidos: Pedido[];
  onEntregue: (p: Pedido) => void;
  modo: "hoje" | "por-dia";
}) {
  const [aberto, setAberto] = useState<string | null>(null);

  function linhas(lista: Pedido[]) {
    return lista.map((p) => {
      const cancelado = p.estado === "cancelado";
      const estaAberto = aberto === p.id;
      return (
        <li key={p.id} className="px-4 py-3 sm:px-5">
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 sm:grid-cols-[4rem_1fr_auto_auto_auto]">
            <span className={`titulo-display text-xl tabular-nums ${cancelado ? "line-through" : ""}`}>
              {horaDeLisboa(p.levantamentoEm)}
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-sm tracking-wider">{p.referencia}</strong>
              <span className="block truncate text-sm text-tinta-suave">
                {p.cliente.nome}{modo === "hoje" && " · Hoje"}
              </span>
            </span>
            <span className="text-right font-semibold tabular-nums sm:order-4">{p.totalCent === 0 && p.linhas.some(pesaNaLoja) ? "A calcular na loja" : formatarCent(p.totalCent, "pt")}</span>
            <span
              className={`col-start-2 w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold sm:order-3 sm:col-start-auto ${
                cancelado ? "bg-tijolo text-papel" : "bg-tinta/10"
              }`}
            >
              {ROTULO_ESTADO[p.estado]}
            </span>
            <button
              type="button"
              aria-expanded={estaAberto}
              aria-controls={`compacto-${p.id}`}
              onClick={() => setAberto(estaAberto ? null : p.id)}
              className="premivel col-start-3 inline-flex min-h-11 items-center justify-center rounded-full border border-tinta/20 px-4 text-sm font-semibold sm:order-5 sm:col-start-auto"
            >
              {estaAberto ? "Fechar" : "Ver pedido"}
            </button>
          </div>
          {estaAberto && (
            <div id={`compacto-${p.id}`} className="mt-3">
              <PedidoCartao pedido={p} destaque onEntregue={onEntregue} />
            </div>
          )}
        </li>
      );
    });
  }

  if (modo === "hoje") {
    return (
      <ul className="divide-y divide-tinta/10 rounded-2xl border border-tinta/15 bg-papel">
        {linhas(pedidos)}
      </ul>
    );
  }

  // O balcão já fornece os pedidos por ordem de data e hora.
  const dias = new Map<string, Pedido[]>();
  for (const pedido of pedidos) {
    const dia = diaDeLisboa(pedido.levantamentoEm);
    const doDia = dias.get(dia);
    if (doDia) doDia.push(pedido);
    else dias.set(dia, [pedido]);
  }

  return (
    <div className="divide-y divide-tinta/10 rounded-2xl border border-tinta/15 bg-papel">
      {[...dias].map(([dia, doDia]) => (
        <section key={dia} aria-labelledby={`pedidos-${dia}`} className="group/dia first:rounded-t-2xl">
          <div className="flex items-baseline justify-between gap-3 bg-tinta/5 px-4 py-2 group-first/dia:rounded-t-[inherit] sm:px-5">
            <h3 id={`pedidos-${dia}`} className="font-semibold first-letter:uppercase">
              {diaPorExtenso(doDia[0].levantamentoEm)}
            </h3>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-tinta-suave">
              {doDia.length} {doDia.length === 1 ? "pedido" : "pedidos"}
            </span>
          </div>
          <ul className="divide-y divide-tinta/10">{linhas(doDia)}</ul>
        </section>
      ))}
    </div>
  );
}
