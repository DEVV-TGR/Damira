"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition } from "react";
import { talaoCancelamentoImpresso, talaoImpresso } from "@/app/painel/acoes-balcao";
import type { Pedido } from "@/lib/dados/tipos";
import { descreverFalha, FUNDO_DO_TALAO, imprimirNoBrowser, talaoPara } from "@/lib/impressora";
import { aFazer } from "@/lib/painel";
import { linhasDeTeste } from "@/lib/talao-exemplo";
import { BOTAO_SECUNDARIO } from "./comum";

/**
 * # O talão sai do balcão (`impressao.md`, #47)
 *
 * A impressora da loja não vai buscar talões ao servidor, e o servidor não chega
 * à rede da loja: **quem imprime é um aparelho do balcão**, o que tiver ligado
 * «Este aparelho imprime os talões». Esse aparelho:
 *
 * - imprime **uma vez** cada pedido a fazer (`aFazer`) que ainda não tem talão
 *   (`impressoEm` vazio) — ao chegar `confirmado`, quando a casa o confirma, e os
 *   que chegaram com o aparelho desligado, logo que ele abre: a fila é a própria
 *   coluna `impresso_em`, e não uma lista à parte que se pudesse perder;
 * - regista no servidor que saiu (`talaoImpresso`) **só quando a impressora
 *   responde que imprimiu**;
 * - imprime o **talão de cancelamento** de um pedido que já tinha talão e foi
 *   cancelado, com a mesma fila: um cancelado com `impressoEm` e sem
 *   `talaoCancelamentoEm` (migração `0018`). Um cancelamento feito à noite, com
 *   o aparelho fechado, sai de manhã quando ele abre;
 * - se a impressora falhar, não volta a tentar sozinho: o balcão mostra o aviso
 *   vermelho e o alarme insiste até alguém reimprimir ou dar por tratado.
 *
 * ⚠️ **Um aparelho só.** Com dois ligados, cada talão sai duas vezes: os dois
 * veem o mesmo pedido sem talão ao mesmo tempo, e o `impressoEm` só se grava
 * depois de a impressora responder. O interruptor diz isso por baixo.
 *
 */

export type EstadoDoTalao = "a-imprimir" | "impresso" | "falhou";

type Impressora = {
  /** O IP da impressora, do `IMPRESSORA_IP` (lido no build, como o CSP). `null` sem impressora. */
  ip: string | null;
  esteImprime: boolean;
  /** O que aconteceu aos talões que este aparelho mandou nesta sessão. */
  estados: Record<string, EstadoDoTalao>;
  /** Manda outra vez o talão de um pedido. `null` se saiu; senão, o que correu mal. */
  reimprimir: (pedido: Pedido) => Promise<string | null>;
};

const Contexto = createContext<Impressora | null>(null);

/** A impressora do painel, para o «Reimprimir» dos cartões e do detalhe. `null` fora do balcão. */
export const useImpressora = () => useContext(Contexto);

export const ProvedorImpressora = Contexto.Provider;

const CHAVE = "damira-este-aparelho-imprime";

/**
 * Regista no servidor que o talão saiu. **Nunca rebenta**: o papel já está na
 * cozinha, e uma falha aqui (sem rede, sessão acabada) não pode parar a fila nem
 * passar o aviso a vermelho. O pior caso é o `impressoEm` ficar vazio e o talão
 * sair outra vez quando o aparelho recarregar — melhor do que nenhum.
 */
async function registar(pedido: Pedido, cancelamento: boolean) {
  try {
    await (cancelamento ? talaoCancelamentoImpresso(pedido.id) : talaoImpresso(pedido.id, pedido.alteradoEm ?? undefined));
  } catch {
    /* Fica por registar; ver acima. */
  }
}

/** O pedido está na fila de um dos dois talões: o da cozinha, ou o de cancelamento. */
const porImprimir = (p: Pedido): Trabalho | null => {
  if (aFazer(p) && (!p.impressoEm || (p.alteradoEm && (!p.talaoAlteracaoEm || p.alteradoEm > p.talaoAlteracaoEm)))) return { pedido: p, cancelamento: false };
  /* Só se o primeiro saiu: um pedido que nunca teve talão não está na cozinha. */
  if (p.estado === "cancelado" && p.impressoEm && !p.talaoCancelamentoEm) return { pedido: p, cancelamento: true };
  return null;
};

type Trabalho = { pedido: Pedido; cancelamento: boolean };

const chaveDoTrabalho = (p: Pedido, cancelamento: boolean) =>
  cancelamento ? `cancelado-${p.id}` : p.alteradoEm ? `alterado-${p.id}-${+p.alteradoEm}` : p.id;

export type AoImprimir = {
  /** Saiu: um pedido da fila ou um cancelamento (`fila`), ou alguém carregou em «Reimprimir». */
  impresso: (pedido: Pedido, cancelamento: boolean, origem: "fila" | "reimprimir") => void;
  falhou: (pedido: Pedido, cancelamento: boolean, motivo: string) => void;
};

/**
 * O motor: lê os pedidos que o balcão recebe a cada leitura do polling e manda
 * à impressora os que ainda não têm talão. Não acorda a base de dados (regra 6):
 * vive das leituras que o balcão já faz.
 */
export function useMotorDaImpressora(ip: string | null, pedidos: Pedido[], ao: AoImprimir) {
  const router = useRouter();
  const [esteImprime, setEsteImprime] = useState(false);
  const [estados, setEstados] = useState<Record<string, EstadoDoTalao>>({});
  /* Os que este aparelho já tentou nesta sessão: uma falha não se repete sozinha
     a cada leitura — é o alarme que chama alguém. */
  const tentados = useRef(new Set<string>());
  const fila = useRef<Trabalho[]>([]);
  const aCorrer = useRef(false);
  const aoAtual = useRef(ao);
  useEffect(() => {
    aoAtual.current = ao;
  });

  useEffect(() => {
    /* Um quadro à frente, como na página de teste: lido durante a renderização,
       o servidor e o browser davam marcação diferente. */
    const quadro = requestAnimationFrame(() => {
      try {
        setEsteImprime(localStorage.getItem(CHAVE) === "1");
      } catch {
        /* Sem armazenamento, o aparelho não imprime até alguém o ligar outra vez. */
      }
    });
    return () => cancelAnimationFrame(quadro);
  }, []);

  const ligar = (sim: boolean) => {
    setEsteImprime(sim);
    try {
      if (sim) localStorage.setItem(CHAVE, "1");
      else localStorage.removeItem(CHAVE);
    } catch {
      /* Fica ligado só até a página recarregar. */
    }
  };

  const correr = useCallback(async () => {
    if (aCorrer.current || !ip) return;
    aCorrer.current = true;
    let algumSaiu = false;
    /* Um de cada vez: a impressora imprime pela ordem em que recebe, e dois
       pedidos ao mesmo tempo podiam sair intercalados. */
    for (let trabalho = fila.current.shift(); trabalho; trabalho = fila.current.shift()) {
      const { pedido, cancelamento } = trabalho;
      const chave = chaveDoTrabalho(pedido, cancelamento);
      setEstados((e) => ({ ...e, [chave]: "a-imprimir" }));
      const resposta = await imprimirNoBrowser(ip, talaoPara(pedido, new Date()));
      if (resposta.ok) {
        await registar(pedido, cancelamento);
        algumSaiu = true;
        setEstados((e) => ({ ...e, [chave]: "impresso" }));
        aoAtual.current.impresso(pedido, cancelamento, "fila");
      } else {
        setEstados((e) => ({ ...e, [chave]: "falhou" }));
        aoAtual.current.falhou(pedido, cancelamento, descreverFalha(resposta));
      }
    }
    aCorrer.current = false;
    if (algumSaiu) router.refresh();
  }, [ip, router]);

  useEffect(() => {
    if (!esteImprime || !ip) return;
    for (const pedido of pedidos) {
      const trabalho = porImprimir(pedido);
      const chave = chaveDoTrabalho(pedido, trabalho?.cancelamento ?? false);
      if (trabalho && !tentados.current.has(chave)) {
        tentados.current.add(chave);
        fila.current.push(trabalho);
      }
    }
    void correr();
  }, [pedidos, esteImprime, ip, correr]);

  const reimprimir = useCallback(
    async (pedido: Pedido): Promise<string | null> => {
      if (!ip) return "A impressora ainda não está ligada ao painel.";
      const cancelamento = pedido.estado === "cancelado";
      const resposta = await imprimirNoBrowser(ip, talaoPara(pedido, new Date()));
      if (!resposta.ok) return descreverFalha(resposta);
      /* Um reimprimir de um talão que nunca tinha saído é o primeiro: tira-o da fila. */
      if (porImprimir(pedido)) {
        await registar(pedido, cancelamento);
        router.refresh();
      }
      setEstados((e) => ({ ...e, [chaveDoTrabalho(pedido, cancelamento)]: "impresso" }));
      aoAtual.current.impresso(pedido, cancelamento, "reimprimir");
      return null;
    },
    [ip, router],
  );

  const impressora: Impressora = { ip, esteImprime, estados, reimprimir };
  return { impressora, ligar };
}

/**
 * O fundo do balcão: a impressora e o interruptor deste aparelho. Diz o que
 * acontece em cada caso, para ninguém ficar à espera de um talão que não vem.
 */
export function ImpressoraDoAparelho({ impressora, ligar }: { impressora: Impressora; ligar: (sim: boolean) => void }) {
  const [resultado, setResultado] = useState<string | null>(null);
  const [aEnviar, iniciar] = useTransition();
  const { ip, esteImprime } = impressora;

  const teste = () =>
    iniciar(async () => {
      if (!ip) return;
      setResultado(null);
      const resposta = await imprimirNoBrowser(ip, linhasDeTeste("carateres", FUNDO_DO_TALAO, new Date()));
      setResultado(resposta.ok ? "Saiu ✓" : descreverFalha(resposta));
    });

  return (
    <aside className="mt-10 rounded-2xl border border-tinta/15 p-5">
      <p className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">Impressora</p>
      {!ip ? (
        <p className="mt-1 text-sm text-tinta-suave">
          A impressora ainda não está ligada ao painel: os talões não saem, e o aviso vermelho de cada pedido novo lembra de o
          escrever à mão.
        </p>
      ) : (
        <>
          <label className="mt-2 flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={esteImprime}
              onChange={(e) => ligar(e.target.checked)}
              className="size-5 accent-tinta"
            />
            <span>
              <strong>Este aparelho imprime os talões</strong> ({ip})
            </span>
          </label>
          <p className="mt-1 text-sm text-tinta-suave">
            {esteImprime
              ? "Os pedidos confirmados saem sozinhos enquanto esta página estiver aberta. Só um aparelho deve ter isto ligado: com dois, cada talão sai duas vezes."
              : "Ligue-o só no aparelho que fica ao pé da impressora. Neste, os talões não saem."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={teste} disabled={aEnviar} className={BOTAO_SECUNDARIO}>
              {aEnviar ? "A imprimir…" : "Imprimir talão de teste"}
            </button>
            {resultado && <p className="text-sm">{resultado}</p>}
          </div>
        </>
      )}
    </aside>
  );
}

/** «Reimprimir», no cartão do balcão e no detalhe da gerente. Só aparece com impressora e com um talão a dar. */
export function BotaoReimprimir({ pedido, className = BOTAO_SECUNDARIO }: { pedido: Pedido; className?: string }) {
  const impressora = useImpressora();
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState(false);
  const [aEnviar, iniciar] = useTransition();
  /* Um pedido a fazer tem o talão da cozinha; um cancelado só tem o de
     cancelamento se o primeiro chegou a sair. Os outros não têm talão. */
  const temTalao = aFazer(pedido) || pedido.estado === "entregue" || (pedido.estado === "cancelado" && pedido.impressoEm);
  if (!impressora?.ip || !temTalao) return null;

  const carregar = () =>
    iniciar(async () => {
      setErro(null);
      setFeito(false);
      const falha = await impressora.reimprimir(pedido);
      if (falha) setErro(falha);
      else setFeito(true);
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={carregar} disabled={aEnviar} className={className}>
        {aEnviar ? "A imprimir…" : pedido.impressoEm || pedido.estado === "cancelado" ? "Reimprimir o talão" : "Imprimir o talão"}
      </button>
      {feito && <span className="text-sm">Saiu ✓</span>}
      {erro && (
        <span role="alert" className="text-sm text-tijolo">
          {erro}
        </span>
      )}
    </div>
  );
}
