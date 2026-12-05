"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { tratar } from "@/app/painel/acoes-gestao";
import { podeCancelar, REAGENDAVEIS } from "@/lib/dados/regras";
import type { AvisoAtencao, AvisoTratavel, Pedido } from "@/lib/dados/tipos";
import type { contarPorPreencher } from "@/lib/painel";
import { diaPorExtenso } from "@/lib/painel";
import { horaDeLisboa } from "@/lib/painel-ligacao";
import { telefoneArrumado } from "@/lib/telefone";
import { BOTAO, BOTAO_PRINCIPAL, BOTAO_SECUNDARIO, MENSAGENS } from "../balcao/comum";
import { Comparar } from "./Comparar";
import { Cancelar, MudarData } from "./Decisoes";

/**
 * O topo da gestão: o que espera pela gerente (`painel-gerente.md` › Precisa de
 * atenção) — **e o que ela pode fazer a cada coisa**. Um aviso que só se lê não
 * resolve nada: cada um traz as suas decisões, e o que ela decide tira-o da
 * lista (`pedidos.md` › Avisos tratados).
 */

const TEXTO: Record<AvisoAtencao["tipo"], { titulo: string; explicacao: string }> = {
  "chegou-tarde": {
    titulo: "Pago depois de expirar",
    explicacao: "O pagamento chegou depois de a reserva acabar: a vaga pode ter ido para outro pedido.",
  },
  "possivel-duplicado": {
    titulo: "Possível pedido duplicado",
    explicacao: "Mesmo cliente, mesmos artigos, mesma hora, pagos com minutos de diferença.",
  },
  "dia-fechado": {
    titulo: "Marcado para um dia que fechou",
    explicacao: "Fechar o dia não cancelou o pedido. Mude-o para outro dia, ou cancele.",
  },
  "reembolso-falhado": {
    titulo: "O reembolso falhou",
    explicacao: "O dinheiro não voltou ao cliente (sem saldo no Stripe?). Devolva-o por outra via.",
  },
  disputa: { titulo: "Disputa aberta no Stripe", explicacao: "Responda no Stripe dentro do prazo." },
  "apanhado-pela-verificacao": {
    titulo: "Pagamento apanhado pela verificação",
    explicacao: "O aviso do Stripe não chegou: o pedido entrou na mesma. Vale a pena ver porquê.",
  },
};

export type PedidoEmEspera = Pick<Pedido, "id" | "estado" | "referencia"> & { nome: string; expiraEm: Date };

type Aberta = { pedidoId: string; acao: "data" | "cancelar" } | null;

export function Atencao({
  avisos,
  emEspera,
  pedidos,
  porPreencher,
  onAbrir,
  onVerPorPreencher,
}: {
  avisos: AvisoAtencao[];
  emEspera: PedidoEmEspera[];
  /** Os pedidos de que os avisos falam, já lidos no servidor. */
  pedidos: Record<string, Pedido>;
  porPreencher: ReturnType<typeof contarPorPreencher>;
  onAbrir: (pedidoId: string) => void;
  /** Abre Produtos › Por preencher, como o menu de cima. */
  onVerPorPreencher: () => void;
}) {
  const router = useRouter();
  const [agora] = useState(() => new Date());
  const [aberta, setAberta] = useState<Aberta>(null);
  const [comparar, setComparar] = useState<[Pedido, Pedido] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, iniciar] = useTransition();

  const darPorTratado = (id: string, tipo: AvisoTratavel) =>
    iniciar(async () => {
      const resultado = await tratar(id, tipo);
      if (!resultado.ok) return setErro(MENSAGENS[resultado.erro]);
      router.refresh();
    });

  if (comparar) return <Comparar a={comparar[0]} b={comparar[1]} onFechar={() => setComparar(null)} />;

  const faltaPreencher = porPreencher.produtos.length > 0;
  if (avisos.length === 0 && emEspera.length === 0 && !faltaPreencher) {
    return <p className="rounded-2xl border border-tinta/15 bg-papel p-8 text-tinta-suave">Nada à espera da gerente.</p>;
  }

  return (
    <section aria-label="Precisa de atenção" className="space-y-3">
      {erro && <p className="font-semibold text-tijolo">{erro}</p>}
      {emEspera.map(({ id, estado, referencia, nome, expiraEm }) => (
        <article key={id} className="rounded-2xl border border-tinta/15 bg-papel p-4">
          <h3 className="font-semibold">{referencia} · {nome}</h3>
          <p className="mt-1 text-sm text-tinta-suave">
            {estado === "por-confirmar" ? "Resposta da loja" : "Aceite do cliente"} até{" "}
            <time dateTime={expiraEm.toISOString()} className="font-semibold">{diaPorExtenso(expiraEm)}, {horaDeLisboa(expiraEm)}</time>
          </p>
          <button type="button" onClick={() => onAbrir(id)} className={`${BOTAO_SECUNDARIO} mt-3`}>
            Abrir o pedido
          </button>
        </article>
      ))}
      {avisos.map((aviso) => {
        const texto = TEXTO[aviso.tipo];
        if (aviso.tipo === "possivel-duplicado") {
          const [a, b] = aviso.pedidoIds.map((id) => pedidos[id]);
          return (
            <article key={`dup-${aviso.pedidoIds.join("-")}`} className="rounded-2xl border-2 border-tijolo bg-papel p-4">
              <h3 className="font-semibold">{texto.titulo}</h3>
              <p className="text-sm text-tinta-suave">{texto.explicacao}</p>
              <p className="mt-1 text-sm">
                {aviso.referencias.join(" e ")}
                {a && ` · ${a.cliente.nome} · ${diaPorExtenso(a.levantamentoEm)}, ${horaDeLisboa(a.levantamentoEm)}`}
              </p>
              {a && b && (
                <button type="button" onClick={() => setComparar([a, b])} className={`${BOTAO_PRINCIPAL} mt-3`}>
                  Comparar lado a lado
                </button>
              )}
            </article>
          );
        }

        const pedido = pedidos[aviso.pedidoId];
        const tratavel = aviso.tipo !== "disputa" && aviso.tipo !== "apanhado-pela-verificacao";
        const corrigirData = pedido && (aviso.tipo === "chegou-tarde" || aviso.tipo === "dia-fechado");
        const podeMudarData = corrigirData && REAGENDAVEIS.includes(pedido.estado);
        const cancelavel = corrigirData && podeCancelar(pedido, agora);
        const aqui = aberta?.pedidoId === aviso.pedidoId;
        return (
          <article key={`${aviso.tipo}-${aviso.pedidoId}`} className="rounded-2xl border-2 border-tijolo bg-papel p-4">
            <h3 className="font-semibold">{texto.titulo}</h3>
            <p className="text-sm text-tinta-suave">{texto.explicacao}</p>
            {pedido && (
              <p className="mt-1 text-sm">
                {pedido.referencia} · {pedido.cliente.nome}
                {pedido.cliente.telefone && ` · ${telefoneArrumado(pedido.cliente.telefone)}`} · levanta {diaPorExtenso(pedido.levantamentoEm)},{" "}
                {horaDeLisboa(pedido.levantamentoEm)}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {aviso.tipo === "chegou-tarde" && (
                <button type="button" disabled={aEnviar} onClick={() => darPorTratado(aviso.pedidoId, "chegou-tarde")} className={BOTAO_PRINCIPAL}>
                  Aceitar o pedido
                </button>
              )}
              {aviso.tipo === "reembolso-falhado" && (
                <button type="button" disabled={aEnviar} onClick={() => darPorTratado(aviso.pedidoId, "reembolso-falhado")} className={BOTAO_PRINCIPAL}>
                  Já devolvi por outra via
                </button>
              )}
              {podeMudarData && (
                <button type="button" onClick={() => setAberta({ pedidoId: pedido.id, acao: "data" })} className={BOTAO_SECUNDARIO}>
                  Mudar a data
                </button>
              )}
              {cancelavel && (
                <button
                  type="button"
                  onClick={() => setAberta({ pedidoId: pedido.id, acao: "cancelar" })}
                  className={`${BOTAO} border border-tijolo text-tijolo`}
                >
                  Cancelar
                </button>
              )}
              {aviso.tipo === "dia-fechado" && tratavel && (
                <button type="button" disabled={aEnviar} onClick={() => darPorTratado(aviso.pedidoId, "dia-fechado")} className={BOTAO_SECUNDARIO}>
                  Manter neste dia
                </button>
              )}
              <button type="button" onClick={() => onAbrir(aviso.pedidoId)} className={`${BOTAO} underline underline-offset-4`}>
                Ver o pedido
              </button>
            </div>
            {podeMudarData && aqui && aberta?.acao === "data" && <MudarData pedido={pedido} onFechar={() => setAberta(null)} onFeito={() => setAberta(null)} />}
            {cancelavel && aqui && aberta?.acao === "cancelar" && <Cancelar pedido={pedido} onFechar={() => setAberta(null)} onFeito={() => setAberta(null)} />}
          </article>
        );
      })}
      {/* O aviso inteiro leva à lista (pedido da Andreia, 02/12): só com os
          números, ela ficava a saber quantos e tinha de ir procurar quais. */}
      {faltaPreencher && (
        <button
          type="button"
          onClick={onVerPorPreencher}
          className="premivel block w-full rounded-2xl border border-tinta/15 bg-papel p-4 text-left hover:border-tinta/40"
        >
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold">Produtos por preencher</span>
            <span className="text-sm font-semibold underline underline-offset-4">Ver os produtos</span>
          </span>
          <span className="mt-1 block">
            {porPreencher.semFoto} sem foto · {porPreencher.semAlergenios} sem alergénios · {porPreencher.semTempo} sem
            tempo de produção
          </span>
          <span className="mt-1 block text-sm text-tinta-suave">Sem alergénios respondidos, um produto não vai à venda online.</span>
        </button>
      )}
    </section>
  );
}
