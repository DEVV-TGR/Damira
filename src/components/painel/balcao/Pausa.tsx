"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { pausar } from "@/app/painel/acoes-balcao";
import type { OpcaoPausa } from "@/lib/painel";
import { horaDeLisboa } from "@/lib/painel-ligacao";
import { usePainel } from "../PainelAberto";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO, MENSAGENS } from "./comum";

const OPCOES: { opcao: OpcaoPausa; rotulo: string; pergunta: string }[] = [
  { opcao: "30min", rotulo: "30 min", pergunta: "Pausar a loja durante 30 minutos?" },
  { opcao: "1h", rotulo: "1 h", pergunta: "Pausar a loja durante 1 hora?" },
  { opcao: "ate-amanha", rotulo: "Até amanhã", pergunta: "Pausar a loja até amanhã, à abertura?" },
];

/**
 * Pausar a loja, para quando a cozinha está cheia (`painel-balcao.md`). Em
 * pausa não se criam pedidos e o site diz a que horas volta. O «agora» é o da
 * última resposta do servidor (`atualizadoEm`): a pausa acaba à vista sem
 * ninguém recarregar.
 *
 * Pausar pede confirmação (pedido da Andreia, 02/12): é um botão no topo do
 * balcão, à mão de um toque sem querer, e uma pausa que ninguém viu deixa o
 * site sem pedidos. Retomar não pede — é o lado seguro.
 */
export function Pausa({ pausaAte }: { pausaAte: Date | null }) {
  const router = useRouter();
  const { atualizadoEm } = usePainel();
  const [erro, setErro] = useState<string | null>(null);
  const [aConfirmar, setAConfirmar] = useState<OpcaoPausa | null>(null);
  const [aEnviar, iniciar] = useTransition();
  const emPausa = pausaAte !== null && pausaAte.getTime() > atualizadoEm.getTime();

  const mudar = (opcao: OpcaoPausa | null) =>
    iniciar(async () => {
      setErro(null);
      const resultado = await pausar(opcao);
      setAConfirmar(null);
      if (!resultado.ok) return setErro(MENSAGENS[resultado.erro]);
      router.refresh();
    });

  const escolhida = OPCOES.find(({ opcao }) => opcao === aConfirmar);
  if (!emPausa && escolhida) {
    return (
      <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-tijolo bg-papel px-5 py-3">
        <div className="mr-auto">
          <p className="font-semibold">{escolhida.pergunta}</p>
          <p className="text-sm text-tinta-suave">Enquanto estiver em pausa, o site não aceita pedidos.</p>
        </div>
        <button type="button" onClick={() => setAConfirmar(null)} disabled={aEnviar} className={BOTAO_SECUNDARIO}>
          Não pausar
        </button>
        <button type="button" onClick={() => mudar(escolhida.opcao)} disabled={aEnviar} className={BOTAO_PRINCIPAL}>
          Pausar
        </button>
        {erro && <span className="w-full text-sm font-semibold text-tijolo">{erro}</span>}
      </div>
    );
  }

  if (emPausa) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-tinta bg-papel px-5 py-3">
        <p className="mr-auto font-semibold">Loja em pausa até {horaDeLisboa(pausaAte)} - o site não aceita pedidos.</p>
        <button type="button" onClick={() => mudar(null)} disabled={aEnviar} className={`${BOTAO_SECUNDARIO} bg-tinta text-papel`}>
          Retomar agora
        </button>
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm font-semibold text-tinta-suave">Pausar a loja:</span>
      {OPCOES.map(({ opcao, rotulo }) => (
        <button key={opcao} type="button" onClick={() => setAConfirmar(opcao)} disabled={aEnviar} className={BOTAO_SECUNDARIO}>
          {rotulo}
        </button>
      ))}
      {erro && <span className="text-sm font-semibold text-tijolo">{erro}</span>}
    </div>
  );
}
