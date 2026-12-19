"use client";

import { pesaNaLoja } from "@/lib/ao-peso";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { desfazer } from "@/app/painel/acoes-balcao";
import { detalheDoPedido } from "@/app/painel/acoes-gestao";
import type { Papel, Pedido } from "@/lib/dados/tipos";
import { totalAPagarCent } from "@/lib/entregas";
import { diaPorExtenso, historicoDe, type EventoHistorico } from "@/lib/painel";
import { horaDeLisboa } from "@/lib/painel-ligacao";
import { formatarCent } from "@/lib/preco";
import { BOTAO_SECUNDARIO, MENSAGENS } from "../balcao/comum";
import { PedidoCartao } from "../balcao/PedidoCartao";
import { DecisoesDoPedido } from "./Decisoes";
import { Responder } from "./Responder";
import { BotaoReimprimir } from "../balcao/Impressora";

const O_QUE: Record<EventoHistorico["o"], string> = {
  criado: "Criado no site",
  pago: "Pago",
  impresso: "Talão impresso",
  entregue: "Entregue",
  cancelado: "Cancelado",
  reagendado: "Levantamento mudado",
  reembolso: "Reembolso",
  editado: "Editado",
  confirmado: "Confirmado",
  respondido: "Proposta enviada",
};

/**
 * O detalhe de um pedido para a gerente: tudo o que o balcão vê, e o histórico
 * (`painel-gerente.md` › Pedidos). Lê-se sempre do servidor, ao abrir: um
 * pedido de uma lista de há dez minutos pode já não ser o mesmo.
 */
type Leitura = Awaited<ReturnType<typeof detalheDoPedido>>;

export function DetalhePedido({ id, onVoltar, papel = "gerente", inicial }: {
  id: string;
  onVoltar?: () => void;
  papel?: Papel;
  inicial?: Leitura;
}) {
  const router = useRouter();
  const [pedido, setPedido] = useState<Pedido | null>(inicial?.ok ? inicial.valor : null);
  const [erro, setErro] = useState<string | null>(inicial?.ok === false ? MENSAGENS[inicial.erro] : null);
  const [aEnviar, iniciar] = useTransition();

  // Quando se abre pelo endereço, o servidor relê o pedido ao atualizar o painel.
  const [ultimaLeitura, setUltimaLeitura] = useState(inicial);
  if (ultimaLeitura !== inicial) {
    setUltimaLeitura(inicial);
    setPedido(inicial?.ok ? inicial.valor : null);
    setErro(inicial?.ok === false ? MENSAGENS[inicial.erro] : null);
  }
  useEffect(() => {
    if (inicial) return;
    let vivo = true;
    void detalheDoPedido(id).then((resultado) => {
      if (!vivo) return;
      if (resultado.ok) setPedido(resultado.valor);
      else setErro(MENSAGENS[resultado.erro]);
    });
    return () => {
      vivo = false;
    };
  }, [id, inicial]);

  const totalAPagar = pedido && totalAPagarCent(pedido);

  const desfazerJa = () =>
    iniciar(async () => {
      const resultado = await desfazer(id);
      if (!resultado.ok) return setErro(MENSAGENS[resultado.erro]);
      setPedido(resultado.valor);
      router.refresh();
    });

  return (
    <section aria-label="Detalhe do pedido">
      {onVoltar ? (
        <button type="button" onClick={onVoltar} className={BOTAO_SECUNDARIO}>← Voltar</button>
      ) : (
        <Link href="/painel" prefetch={false} className={`${BOTAO_SECUNDARIO} inline-flex`}>← Voltar ao painel</Link>
      )}
      {erro && <p className="mt-4 font-semibold text-tijolo">{erro}</p>}
      {pedido === null ? (
        !erro && <p className="mt-4 text-tinta-suave">A carregar…</p>
      ) : papel === "funcionario" ? (
        <div className="mt-4"><PedidoCartao pedido={pedido} resposta="balcao" onEntregue={setPedido} onAlterarTransferencia={setPedido} /></div>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[3fr_2fr]">
          <PedidoCartao pedido={pedido} onEntregue={setPedido} onAlterarTransferencia={setPedido} />
          <div className="space-y-4">
            <div className="rounded-2xl border border-tinta/15 bg-papel p-5">
              <h3 className="titulo-display text-xl">Histórico</h3>
              <ol className="mt-3 space-y-2">
                {historicoDe(pedido).map((evento, i) => (
                  <li key={`${evento.o}-${evento.quando.getTime()}-${i}`} className="flex justify-between gap-4">
                    <span>
                      {evento.rotulo ?? O_QUE[evento.o]}
                      {evento.detalhe && <span className="block text-sm text-tinta-suave">{evento.detalhe}</span>}
                    </span>
                    <span className="text-right text-sm text-tinta-suave">
                      {diaPorExtenso(evento.quando)}, {horaDeLisboa(evento.quando)}
                    </span>
                  </li>
                ))}
              </ol>
              <dl className="mt-4 space-y-1 border-t border-tinta/10 pt-3 text-sm">
                {/* O desconto da loja que o pedido teve: o total de baixo já o tem aplicado, e é esse
                    que se cobra. */}
                {pedido.descontoCent > 0 && (
                  <>
                    <div className="flex justify-between">
                      <dt>Subtotal</dt>
                      <dd className="tabular-nums">{formatarCent(pedido.totalCent + pedido.descontoCent, "pt")}</dd>
                    </div>
                    <div className="flex justify-between font-semibold text-tijolo">
                      <dt>Desconto ({pedido.descontoPercentagem}%)</dt>
                      <dd className="tabular-nums">−{formatarCent(pedido.descontoCent, "pt")}</dd>
                    </div>
                  </>
                )}
                {pedido.entrega && (
                  <div className="flex justify-between">
                    <dt>Taxa de entrega</dt>
                    <dd className="tabular-nums">{pedido.entrega.custoCent === null ? "Por orçamentar" : pedido.entrega.custoCent === 0 ? "Grátis" : formatarCent(pedido.entrega.custoCent, "pt")}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt>{totalAPagar === null ? "Total dos produtos" : "Total"}</dt>
                  <dd className="tabular-nums">{(totalAPagar ?? pedido.totalCent) === 0 && pedido.linhas.some(pesaNaLoja) ? "A calcular na loja" : formatarCent(totalAPagar ?? pedido.totalCent, "pt")}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Pago online</dt>
                  <dd className="tabular-nums">{formatarCent(pedido.pagoOnlineCent, "pt")}</dd>
                </div>
                {pedido.reembolsadoCent > 0 && (
                  <div className="flex justify-between">
                    <dt>Reembolsado</dt>
                    <dd className="tabular-nums">{formatarCent(pedido.reembolsadoCent, "pt")}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt>Email</dt>
                  <dd className="min-w-0 truncate pl-4">{pedido.cliente.email}</dd>
                </div>
                {pedido.cliente.nif && (
                  <div className="flex justify-between">
                    <dt>NIF</dt>
                    <dd>{pedido.cliente.nif}</dd>
                  </div>
                )}
              </dl>
            </div>
            {pedido.estado === "entregue" && (
              <button type="button" onClick={desfazerJa} disabled={aEnviar} className={BOTAO_SECUNDARIO}>
                Desfazer “entregue”
              </button>
            )}
            {(pedido.estado === "por-confirmar" || pedido.estado === "a-aguardar-aceite") && (
              <Responder pedido={pedido} onFeito={setPedido} />
            )}
            <DecisoesDoPedido pedido={pedido} onFeito={setPedido} />
            {/* Só com impressora no painel (`IMPRESSORA_IP`) e um talão a dar. */}
            <BotaoReimprimir pedido={pedido} />
          </div>
        </div>
      )}
    </section>
  );
}
