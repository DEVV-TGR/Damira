"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelarPorFaltaDePagamento, confirmar, entregar, transferenciaRecebida } from "@/app/painel/acoes-balcao";
import { cancelamentoSoGerente, podeCancelar, cancelavelSemPagamento, podeMarcarTransferencia } from "@/lib/dados/regras";
import { moradaNumaLinha, totalAPagarCent } from "@/lib/entregas";
import { pagoOnline, type Pedido } from "@/lib/dados/tipos";
import { caminhoDaFotoDoBolo } from "@/lib/bolo-personalizado";
import { aFazer, rotuloRegisto, balcaoPodeConfirmar, diaPorExtenso, faltaPagarCent, rotuloPagamento } from "@/lib/painel";
import { horaDeLisboa } from "@/lib/painel-ligacao";
import { formatarCent } from "@/lib/preco";
import { telefoneArrumado } from "@/lib/telefone";
import { Cancelar } from "../gestao/Decisoes";
import { Responder } from "../gestao/Responder";
import { usePainel } from "../PainelAberto";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO, MENSAGENS, quantidade } from "./comum";
import { EditarPedido } from "./EditarPedido";
import { BotaoReimprimir } from "./Impressora";

/**
 * Um pedido, como o balcão o vê (`painel-balcao.md` › O que se vê): referência,
 * nome e telefone, hora, artigos com variante, escolhas, quantidade e notas,
 * observações e o pagamento em grande.
 *
 * Os de hoje levam o cabeçalho em **bloco invertido**, como no talão. Um
 * cancelado fica riscado, sem botão.
 */
export function PedidoCartao({
  pedido,
  destaque = false,
  soLeitura = false,
  onEntregue,
  onAlterarTransferencia,
  comecaAte,
  resposta,
}: {
  pedido: Pedido;
  destaque?: boolean;
  /** Sem «Entregue»: para comparar dois pedidos, não para os despachar. */
  soLeitura?: boolean;
  onEntregue?: (pedido: Pedido) => void;
  onAlterarTransferencia?: (pedido: Pedido) => void;
  /** Num `por-confirmar`: quando a produção teria de começar (`organizarBalcao`). */
  comecaAte?: Date | null;
  /**
   * Quem responde aqui a um pedido que espera. Só na lista «Por confirmar»: no
   * detalhe da gestão o «Responder» já vive na coluna ao lado, e na pesquisa o
   * cartão serve para encontrar. A gerente responde a tudo (`pedidos.md` › Quem
   * confirma): no lugar do «sim» do balcão, o bloco inteiro da gestão.
   */
  resposta?: "balcao" | "gerente";
}) {
  const router = useRouter();
  const { ocupado, atualizadoEm } = usePainel();
  const [aCancelar, setACancelar] = useState(false);
  const [aEditar, setAEditar] = useState(false);
  const [decisao, setDecisao] = useState<"receber" | "cancelar" | null>(null);
  const [confirmarFalta, setConfirmarFalta] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, iniciar] = useTransition();
  /* Fora do Stripe nada está pago online, e o «falta» seria o total inteiro: na loja
     o dinheiro entra no toque do «Entregue» (`pedidos.md`); numa entrega, por
     transferência, e nunca ao balcão. */
  const falta = pagoOnline(pedido.modoPagamento) ? faltaPagarCent(pedido) : 0;
  const cancelado = pedido.estado === "cancelado";
  const aEspera = pedido.estado === "por-confirmar" || pedido.estado === "a-aguardar-aceite";

  const entrega = pedido.entrega;
  const transferenciaPendente = podeMarcarTransferencia(pedido);
  const podeCancelarTransferencia = cancelavelSemPagamento(pedido, atualizadoEm) === "sim";
  const totalTransferencia = totalAPagarCent(pedido);
  const decidirTransferencia = (acao: (id: string) => ReturnType<typeof transferenciaRecebida>) =>
    iniciar(async () => {
      setErro(null);
      const libertar = ocupado();
      try {
        const resultado = await acao(pedido.id);
        if (resultado.ok) {
          setDecisao(null);
          onAlterarTransferencia?.(resultado.valor);
          router.refresh();
        } else {
          setErro(MENSAGENS[resultado.erro]);
          if (resultado.erro === "estado-mudou") {
            setDecisao(null);
            router.refresh();
          }
        }
      } catch {
        setErro("Sem ligação. Confirme o estado do pedido e tente outra vez.");
      } finally {
        libertar();
      }
    });

  const confirmarJa = () =>
    iniciar(async () => {
      setErro(null);
      const libertar = ocupado();
      try {
        const resultado = await confirmar(pedido.id);
        if (resultado.ok) {
          router.refresh();
          return;
        }
        setErro(MENSAGENS[resultado.erro]);
        if (resultado.erro === "estado-mudou") router.refresh();
      } catch {
        setErro("Sem ligação: não ficou confirmado. Tente outra vez.");
      } finally {
        libertar();
      }
    });

  const entregarJa = (faltaCobrada: boolean) =>
    iniciar(async () => {
      setErro(null);
      /* Nada de recarregar o painel a meio de um «entregue» (versão nova do site). */
      const libertar = ocupado();
      try {
        const resultado = await entregar(pedido.id, faltaCobrada);
        if (resultado.ok) {
          onEntregue?.(resultado.valor);
          router.refresh();
          return;
        }
        setErro(MENSAGENS[resultado.erro]);
        if (resultado.erro === "estado-mudou") router.refresh();
      } catch {
        /* «Entregue» sem rede falha à vista, nunca em silêncio (`robustez.md`). */
        setErro("Sem ligação: não ficou marcado. Tente outra vez.");
      } finally {
        libertar();
        setConfirmarFalta(false);
      }
    });

  return (
    <article
      className={`overflow-hidden rounded-2xl border border-tinta/15 bg-papel ${cancelado ? "opacity-75" : ""}`}
      aria-label={`Pedido ${pedido.referencia}`}
    >
      <header
        className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 ${
          destaque && !cancelado ? "bg-tinta text-papel" : "bg-tinta/5"
        }`}
      >
        <span className={`titulo-display text-3xl tabular-nums ${cancelado ? "line-through" : ""}`}>
          {horaDeLisboa(pedido.levantamentoEm)}{entrega?.ate && `-${horaDeLisboa(entrega.ate)}`}
        </span>
        <span className="select-all font-semibold tracking-wider">{pedido.referencia}</span>
      </header>

      <div className="px-5 py-4">
        {pedido.registo.map((r, i) => (
          <p key={i} className="mb-2 rounded-lg bg-tinta/5 px-3 py-2 text-sm font-semibold">
            {rotuloRegisto(r)} · {diaPorExtenso(r.em)}, {horaDeLisboa(r.em)}
          </p>
        ))}
        {cancelado && (
          <p className="mb-3 inline-block rounded-full bg-tijolo px-3 py-1 text-xs font-semibold uppercase tracking-widest text-papel">
            Cancelado
          </p>
        )}
        {aEspera && (
          /* O dia vai por extenso: na lista «Por confirmar» há pedidos de vários
             dias, e a hora do cabeçalho sozinha não diz qual. */
          <p className="mb-3 text-sm">
            <span className="mr-2 inline-block rounded-full bg-tinta px-3 py-1 text-xs font-semibold uppercase tracking-widest text-papel">
              {pedido.estado === "por-confirmar" ? "Por confirmar" : "À espera do cliente"}
            </span>
            <span className="first-letter:uppercase">{diaPorExtenso(pedido.levantamentoEm)}</span>
          </p>
        )}
        <p className={cancelado ? "line-through" : ""}>
          <strong>{pedido.cliente.nome}</strong>
          {pedido.cliente.telefone && (
            <>
              {" · "}
              <a href={`tel:${pedido.cliente.telefone}`} className="underline underline-offset-4">
                {telefoneArrumado(pedido.cliente.telefone)}
              </a>
            </>
          )}
        </p>

        {entrega && (
          <div className="mt-3 rounded-xl bg-tinta/5 px-3 py-2 text-sm">
            <p className="font-semibold">Entrega ao domicílio</p>
            <p className="wrap-break-word">{moradaNumaLinha(entrega)}</p>
            <p className="text-tinta-suave">
              {new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 2 }).format(entrega.distanciaM / 1000)} km da loja, em linha reta
            </p>
          </div>
        )}

        <ul className={`mt-3 space-y-2 ${cancelado ? "line-through" : ""}`}>
          {pedido.linhas.map((linha, i) => (
            <li key={`${linha.produtoId}-${linha.varianteId}-${i}`}>
              <strong className="tabular-nums">{quantidade(linha)}</strong> {linha.nome}
              {linha.unidade === "kg" && linha.unidades && linha.totalCent === null && linha.precoUnitarioCent !== null && <span className="block text-sm text-tinta-suave">{formatarCent(linha.precoUnitarioCent, "pt")}/kg · Pesa-se na loja</span>}
              {linha.variante && <span className="text-tinta-suave"> ({linha.variante})</span>}
              {/* Uma escolha por linha (#88): o sabor, o que se tira, os extras, o que
                  o kit leva. O «SEM» a negrito, como no talão — é a linha que a
                  cozinha não pode falhar (`impressao.md`). */}
              {linha.escolhas.length > 0 && (
                <ul className="pl-4 text-sm text-tinta-suave">
                  {linha.escolhas.map((escolha, k) => (
                    <li key={k}>
                      {escolha.startsWith("SEM ") ? (
                        <>
                          <strong className="text-tinta">SEM</strong>
                          {escolha.slice(3)}
                        </>
                      ) : (
                        escolha
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {linha.notas && <span className="block text-sm text-tinta-suave">Nota: {linha.notas}</span>}
              {linha.personalizacao?.bolo && <FotosDoBolo fotos={linha.personalizacao.bolo.fotos} />}
            </li>
          ))}
        </ul>

        {pedido.observacoes && (
          <p className="mt-3 rounded-xl bg-tinta/5 px-3 py-2 text-sm">
            <strong>Observações:</strong> {pedido.observacoes}
          </p>
        )}

        {pedido.observacoesDaLoja && (
          <div className="mt-3 rounded-xl bg-tinta/5 px-3 py-2 text-sm">
            <strong>Observações da loja para o cliente:</strong>
            <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{pedido.observacoesDaLoja}</p>
          </div>
        )}

        {/* Num cancelado, o pagamento risca-se com o resto: um «PAGO» por riscar
            lia-se como um pedido a entregar. O reembolso vê-se na gestão (#49). */}
        <p className={`titulo-display mt-4 text-xl ${falta > 0 ? "text-tijolo" : ""} ${cancelado ? "line-through" : ""}`}>
          {rotuloPagamento(pedido)}
        </p>

        {transferenciaPendente && (
          <div className="mt-3 rounded-xl border border-tijolo/35 px-3 py-3 text-sm">
            <p className="font-semibold text-tijolo">Transferência por receber</p>
            {entrega?.transferenciaPrazo && (
              <p>
                Prazo {diaPorExtenso(entrega.transferenciaPrazo)}, às {horaDeLisboa(entrega.transferenciaPrazo)}.
              </p>
            )}
            {!soLeitura && (
              <div className="mt-3 space-y-3">
                {decisao === null ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={aEnviar} onClick={() => setDecisao("receber")} className={BOTAO_SECUNDARIO}>
                      Transferência recebida
                    </button>
                    {podeCancelarTransferencia && (
                      <button type="button" disabled={aEnviar} onClick={() => setDecisao("cancelar")} className={BOTAO_SECUNDARIO}>
                        Cancelar por falta de pagamento
                      </button>
                    )}
                  </div>
                ) : (
                  <div>
                    <p className="font-semibold">
                      {decisao === "receber"
                        ? `Confirma que recebeu ${totalTransferencia === null ? "a transferência" : formatarCent(totalTransferencia, "pt")}?`
                        : "Confirma o cancelamento? O cliente recebe um email."}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={aEnviar || (decisao === "cancelar" && !podeCancelarTransferencia)}
                        onClick={() => decidirTransferencia(decisao === "receber" ? transferenciaRecebida : cancelarPorFaltaDePagamento)}
                        className={BOTAO_PRINCIPAL}
                      >
                        {decisao === "receber" ? "Sim, recebi" : "Sim, cancelar"}
                      </button>
                      <button type="button" disabled={aEnviar} onClick={() => setDecisao(null)} className={BOTAO_SECUNDARIO}>Voltar</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {entrega?.transferenciaRecebidaEm && (
          <p className="mt-2 text-sm text-tinta-suave">
            Registada {diaPorExtenso(entrega.transferenciaRecebidaEm)}, às {horaDeLisboa(entrega.transferenciaRecebidaEm)}
            {entrega.transferenciaRecebidaPor === "gerente" ? ", pela gerência." : ", pelo balcão."}
          </p>
        )}

        {pedido.estado === "por-confirmar" && resposta && !soLeitura && (
          <Confirmar
            pedido={pedido}
            comecaAte={comecaAte ?? null}
            aEnviar={aEnviar}
            onConfirmar={resposta === "gerente" ? null : confirmarJa}
          />
        )}
        {resposta === "gerente" && aEspera && !soLeitura && (
          <div className="mt-4">
            <Responder pedido={pedido} />
          </div>
        )}
        {pedido.estado === "a-aguardar-aceite" && pedido.expiraEm && resposta !== "gerente" && (
          <p className="mt-4 text-sm text-tinta-suave">
            A casa já respondeu. O cliente tem até {diaPorExtenso(pedido.expiraEm)}, {horaDeLisboa(pedido.expiraEm)}, para aceitar.
          </p>
        )}

        {!soLeitura && !aCancelar && (pedido.estado === "confirmado" || (pedido.estado === "por-confirmar" && pedido.expiraEm && pedido.expiraEm > atualizadoEm)) && (
          aEditar ? <EditarPedido pedido={pedido} onFechar={() => setAEditar(false)} onFeito={p => {
            setAEditar(false);
            onAlterarTransferencia?.(p);
            router.refresh();
          }} /> : <button type="button" className={`${BOTAO_SECUNDARIO} mt-4`} onClick={() => setAEditar(true)}>Editar pedido</button>
        )}
        {!soLeitura && !aEditar && !cancelamentoSoGerente(pedido) && podeCancelar(pedido, atualizadoEm) && (
          aCancelar ? <Cancelar pedido={pedido} onFechar={() => setACancelar(false)} onFeito={p => {
            setACancelar(false);
            onAlterarTransferencia?.(p);
            router.refresh();
          }} /> : <button type="button" className={`${BOTAO_SECUNDARIO} mt-4`} onClick={() => setACancelar(true)}>Cancelar / recusar</button>
        )}
        {aFazer(pedido) && !soLeitura && (
          <div className="mt-4">
            {confirmarFalta ? (
              /* ⚠️ Entregar sem cobrar o resto é o erro mais caro do balcão, e o mais
                 fácil numa hora de ponta. Pergunta primeiro. */
              <div className="rounded-xl border-2 border-tijolo p-4">
                <p className="font-semibold">Recebeu os {formatarCent(falta, "pt")} em falta?</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <button type="button" onClick={() => entregarJa(true)} disabled={aEnviar} className={BOTAO_PRINCIPAL}>
                    Sim, recebi
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmarFalta(false)}
                    disabled={aEnviar}
                    className={BOTAO_SECUNDARIO}
                  >
                    Ainda não
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => (falta > 0 ? setConfirmarFalta(true) : entregarJa(false))}
                disabled={aEnviar}
                className={`${BOTAO_PRINCIPAL} min-h-[60px] w-full text-base`}
              >
                {aEnviar ? "A marcar…" : "✓ Entregue"}
              </button>
            )}
          </div>
        )}
        {/* Só com impressora no painel e um talão a dar; senão o `div` fica vazio e escondido. */}
        {!soLeitura && (
          <div className="mt-3 empty:hidden">
            <BotaoReimprimir pedido={pedido} />
          </div>
        )}
        <p role="alert" className="mt-2 text-sm font-semibold text-tijolo empty:hidden">
          {erro}
        </p>
      </div>
    </article>
  );
}

/**
 * O «sim» do balcão (`pedidos.md` › Quem confirma): o pedido tal como está.
 * Com uma linha sem preço não há «sim» possível — alguém tem de dizer quanto
 * custa, e fixar dinheiro é da gerente. O balcão vê-o dito, em vez de um botão
 * que o servidor ia recusar.
 */
function Confirmar({
  pedido,
  comecaAte,
  aEnviar,
  onConfirmar,
}: {
  pedido: Pedido;
  comecaAte: Date | null;
  aEnviar: boolean;
  /** `null` para a gerente: responde no bloco da gestão, logo por baixo. */
  onConfirmar: (() => void) | null;
}) {
  return (
    <div className="mt-4 rounded-xl border-2 border-tinta/15 p-4">
      {pedido.expiraEm && (
        <p className="text-sm">
          Responder até <strong>{diaPorExtenso(pedido.expiraEm)}, {horaDeLisboa(pedido.expiraEm)}</strong>.
          {pedido.entrega ? " Depois, o pedido expira." : " Depois, o pedido expira e a vaga fica livre."}
        </p>
      )}
      <p className="mt-1 text-sm text-tinta-suave">
        {comecaAte
          ? `A produção teria de começar ${diaPorExtenso(comecaAte)}, às ${horaDeLisboa(comecaAte)}.`
          : "Não se sabe quando a produção teria de começar: falta o tempo de um produto ou o horário da cozinha."}
      </p>
      {onConfirmar === null ? null : balcaoPodeConfirmar(pedido) ? (
        <button type="button" onClick={onConfirmar} disabled={aEnviar} className={`${BOTAO_PRINCIPAL} mt-3 min-h-[60px] w-full text-base`}>
          {aEnviar ? "A confirmar…" : "✓ Confirmar o pedido"}
        </button>
      ) : pedido.entrega ? (
        <p className="mt-3 font-semibold">A gerente envia o orçamento da entrega.</p>
      ) : (
        <p className="mt-3 font-semibold">Tem um artigo sem preço: a gerente responde a este pedido.</p>
      )}
    </div>
  );
}

/**
 * As fotos do bolo personalizado, **em dois blocos com o seu título**
 * (`bolos-personalizados.md` › As duas fotos): a de imprimir em destaque e
 * primeiro, porque é um passo da produção; as de referência a seguir. Tocar
 * abre a foto inteira.
 */
function FotosDoBolo({ fotos }: { fotos: { referencia: string[]; imprimir: string | null } }) {
  const miniatura = (foto: string, alt: string) => (
    <a key={foto} href={caminhoDaFotoDoBolo(foto)} target="_blank" rel="noreferrer" className="block">
      {/* eslint-disable-next-line @next/next/no-img-element -- fotos do cliente, servidas pela rota do bolo */}
      <img src={caminhoDaFotoDoBolo(foto)} alt={alt} loading="lazy" className="size-24 rounded-lg object-cover" />
    </a>
  );
  return (
    <div className="mt-3 grid gap-3">
      {fotos.imprimir && (
        <div className="rounded-xl border-2 border-tijolo p-3">
          <p className="text-xs font-bold uppercase tracking-widest text-tijolo">Foto para imprimir no bolo</p>
          <div className="mt-2">{miniatura(fotos.imprimir, "Foto para imprimir no bolo")}</div>
        </div>
      )}
      {fotos.referencia.length > 0 && (
        <div className="rounded-xl bg-tinta/5 p-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">
            Fotos de referência · {fotos.referencia.length}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {fotos.referencia.map((foto, i) => miniatura(foto, `Foto de referência ${i + 1}`))}
          </div>
        </div>
      )}
    </div>
  );
}
