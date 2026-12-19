"use client";

import Image from "next/image";
import { useState } from "react";
import { flushSync } from "react-dom";
import { useTranslations } from "next-intl";
import type { EstadoDoCliente } from "@/lib/contas/estado";
import { BOTAO_PRINCIPAL } from "./botoes";

/**
 * O que a página da conta já preparou no servidor para cada encomenda: os
 * textos traduzidos, as datas no fuso de Lisboa e os preços formatados. O
 * browser só desenha e abre e fecha.
 */
export type EncomendaVista = {
  id: string;
  referencia: string;
  estado: EstadoDoCliente;
  rotulo: string;
  explicacao: string;
  /** «Levantamento: domingo, 6 de dezembro, às 10h30», ou o da entrega. */
  quando: string;
  feitaEm: string;
  /** Uma por produto da encomenda, sem repetir, para a fila de miniaturas. */
  fotos: { src: string | null; nome: string }[];
  linhas: { texto: string; preco: string }[];
  total: string;
  indicativo: boolean;
  /** O link da proposta, só numa proposta por responder. */
  proposta: string | null;
};

/* Todas as etiquetas com o mesmo tamanho e o mesmo fundo claro: o estado
   distingue-se pelo ponto e pela cor da letra, e a palavra está sempre escrita.
   Uma etiqueta cheia de cor ao lado de um botão parecia outro botão, e maior
   (pedido do Gonçalo a 02/12). ⚠️ Sem o verde da folha: esse é do vegan
   (AGENTS.md › Cores e contraste). */
const COR_DO_ESTADO: Record<EstadoDoCliente, { ponto: string; letra: string }> = {
  "a-espera-de-orcamento": { ponto: "bg-tinta-suave", letra: "text-tinta" },
  "a-espera-de-confirmacao": { ponto: "bg-tinta-suave", letra: "text-tinta" },
  proposta: { ponto: "bg-tijolo", letra: "text-tijolo" },
  "aguarda-transferencia": { ponto: "bg-tijolo", letra: "text-tijolo" },
  confirmado: { ponto: "bg-tinta", letra: "text-tinta" },
  entregue: { ponto: "bg-tinta/40", letra: "text-tinta-suave" },
  expirado: { ponto: "bg-tinta/25", letra: "text-tinta-suave" },
  recusado: { ponto: "bg-tinta/25", letra: "text-tinta-suave" },
  cancelado: { ponto: "bg-tinta/25", letra: "text-tinta-suave" },
  "por-pagar": { ponto: "bg-tijolo", letra: "text-tijolo" },
};

/** Quantas miniaturas cabem no cartão fechado; as outras contam-se em «+N». */
const MINIATURAS = 2;

/**
 * # As encomendas: uma grelha de cartões pequenos que abrem por extenso
 *
 * Fechado, um cartão diz só a referência, o estado e as fotografias dos
 * produtos: cabem muitas encomendas num ecrã. Ao clicar, abre na largura toda
 * da grelha, com o resto (o dia, o que leva, os preços, o total), e o cartão do
 * lado desce. Pedido do Gonçalo a 02/12.
 *
 * ## ⚠️ Abre ao clicar, nunca ao passar o rato
 *
 * Passar por cima só acende o cartão. Abrir ao passar fazia a grelha mexer
 * debaixo do rato a caminho de outro cartão, e no telemóvel não há rato.
 *
 * ## A animação
 *
 * A grelha reorganiza-se com uma transição de vista (`startViewTransition`):
 * cada cartão tem o seu nome, e o browser anima a passagem de um sítio para o
 * outro. Quem pede menos movimento, ou um browser sem a API, vê a mudança sem
 * animação, e funciona igual.
 */
export function ListaEncomendas({ encomendas }: { encomendas: EncomendaVista[] }) {
  const [aberta, setAberta] = useState<string | null>(null);

  const alternar = (id: string) => {
    const seguinte = aberta === id ? null : id;
    const mudar = () => flushSync(() => setAberta(seguinte));
    const semMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (semMovimento || !document.startViewTransition) {
      mudar();
    } else {
      document.startViewTransition(mudar);
    }
    /* O cartão aberto pode ter descido para a linha de baixo: traz-se à vista. */
    if (seguinte) {
      requestAnimationFrame(() =>
        document.getElementById(`encomenda-${seguinte}`)?.scrollIntoView({ block: "nearest", behavior: semMovimento ? "auto" : "smooth" }),
      );
    }
  };

  return (
    <ul className="mt-3 grid gap-3 sm:grid-cols-2">
      {encomendas.map((encomenda) => (
        <Cartao key={encomenda.id} encomenda={encomenda} aberta={aberta === encomenda.id} alternar={() => alternar(encomenda.id)} />
      ))}
    </ul>
  );
}

function Cartao({ encomenda, aberta, alternar }: { encomenda: EncomendaVista; aberta: boolean; alternar: () => void }) {
  const t = useTranslations("conta.pedidos");
  const detalhe = `detalhe-${encomenda.id}`;
  const resto = encomenda.fotos.length - MINIATURAS;

  return (
    <li
      id={`encomenda-${encomenda.id}`}
      style={{ viewTransitionName: `encomenda-${encomenda.referencia}` }}
      /* ⚠️ `min-w-0`: um filho de grelha não encolhe abaixo do conteúdo, e a fila
         de miniaturas arrastava a página para o lado (armadilha 16 do AGENTS.md). */
      className={`min-w-0 scroll-mt-28 rounded-2xl border bg-papel transition-[border-color,box-shadow] duration-200 ${
        aberta ? "border-tinta/40 shadow-lg sm:col-span-2" : "border-tinta/15 hover:border-tijolo/60 hover:shadow-md"
      }`}
    >
      <button
        type="button"
        onClick={alternar}
        aria-expanded={aberta}
        aria-controls={detalhe}
        /* Três peças numa grelha: no telemóvel as miniaturas descem para uma linha
           própria, por baixo do estado; a partir do `sm` ficam à direita, entre o
           texto e a seta. Ao lado da referência num ecrã de 390 px não cabiam. */
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 rounded-2xl p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tijolo sm:grid-cols-[minmax(0,1fr)_auto_auto]"
      >
        <div className="min-w-0">
          <p className="whitespace-nowrap font-semibold tracking-wide">{encomenda.referencia}</p>
          <span
            className={`mt-1.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-tinta/6 px-2.5 py-1 text-xs font-medium ${COR_DO_ESTADO[encomenda.estado].letra}`}
          >
            <span aria-hidden className={`size-1.5 rounded-full ${COR_DO_ESTADO[encomenda.estado].ponto}`} />
            {encomenda.rotulo}
          </span>
        </div>

        <div className="col-span-2 row-start-2 flex items-center gap-1.5 sm:col-span-1 sm:col-start-2 sm:row-start-1" aria-hidden>
          {encomenda.fotos.slice(0, MINIATURAS).map((foto, i) => (
            <Miniatura key={`${foto.nome}-${i}`} foto={foto} />
          ))}
          {resto > 0 && (
            <span className="flex size-10 items-center justify-center rounded-lg bg-tinta/6 text-xs font-semibold text-tinta-suave">
              +{resto}
            </span>
          )}
        </div>

        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className={`col-start-2 row-start-1 size-4 text-tinta-suave transition-transform duration-200 sm:col-start-3 ${aberta ? "rotate-180" : ""}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
        <span className="sr-only">{aberta ? t("fechar") : t("abrir")}</span>
      </button>

      {aberta && (
        <div id={detalhe} className="grid gap-6 border-t border-tinta/10 px-4 pb-5 pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-10">
          <div className="min-w-0">
            <p>{encomenda.explicacao}</p>
            <p className="mt-3 text-sm">{encomenda.quando}</p>
            <p className="mt-1 text-sm text-tinta-suave">{encomenda.feitaEm}</p>
            {encomenda.proposta && (
              <a href={encomenda.proposta} className={`${BOTAO_PRINCIPAL} mt-5 w-full sm:w-auto`}>
                {t("verProposta")}
              </a>
            )}
          </div>

          <div className="min-w-0">
            <ul className="grid gap-2 text-sm">
              {encomenda.linhas.map((linha, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span>{linha.texto}</span>
                  <span className="shrink-0 tabular-nums">{linha.preco}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex justify-between gap-4 border-t border-tinta/10 pt-3 font-semibold">
              <span>
                {t("total")}
                {encomenda.indicativo && <span className="font-normal text-tinta-suave"> ({t("indicativo")})</span>}
              </span>
              <span className="tabular-nums">{encomenda.total}</span>
            </p>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * ⚠️ **`next/image`, e nunca um `<img>` direto ao Blob**: a CSP da loja só deixa
 * carregar imagens da própria origem, e pelo otimizador a fotografia chega já
 * reduzida (ver `FotoProduto`). Sem fotografia, um quadrado com a inicial.
 */
function Miniatura({ foto }: { foto: EncomendaVista["fotos"][number] }) {
  if (!foto.src) {
    return (
      <span className="flex size-10 items-center justify-center rounded-lg border border-tinta/12 bg-papel-fundo text-sm font-semibold text-tinta-suave">
        {foto.nome.trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <span className="relative block size-10 overflow-hidden rounded-lg">
      <Image src={foto.src} alt="" fill sizes="40px" className="object-cover" />
    </span>
  );
}
