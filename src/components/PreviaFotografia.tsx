"use client";

import Image, { getImageProps } from "next/image";
import { useTranslations } from "next-intl";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

type Fotografia = { src: string; alt: string };
export type GaleriaFotografias = { titulo: string; fotos: readonly Fotografia[] };

type Miniatura = { src: string; proporcao: number };
type Abertura = {
  galeria: GaleriaFotografias;
  indice: number;
  miniatura?: Miniatura;
};

const AbrirFotografia = createContext<(abertura: Abertura) => void>(() => {});
const TAMANHOS_PREVIA = "(max-width: 44rem) calc(100vw - 3rem), min(calc(100vw - 10rem), 58rem)";

function FotoAmpliada({
  foto,
  miniatura,
  vizinhas,
}: {
  foto: Fotografia;
  miniatura?: Miniatura;
  vizinhas: readonly string[];
}) {
  const t = useTranslations("fotografia");
  const [estado, definirEstado] = useState<"a-carregar" | "pronta" | "indisponivel">("a-carregar");
  const mostrarMiniatura = !!miniatura && estado !== "pronta";

  // A fotografia escolhida tem prioridade. Só depois se pedem as vizinhas.
  useEffect(() => {
    if (estado !== "pronta") return;
    const preparar = () => {
      for (const src of vizinhas) {
        const { props } = getImageProps({ src, alt: "", width: 0, height: 0, sizes: TAMANHOS_PREVIA });
        const imagem = new window.Image();
        imagem.fetchPriority = "low";
        imagem.sizes = TAMANHOS_PREVIA;
        imagem.srcset = props.srcSet ?? "";
        imagem.src = props.src;
      }
    };
    const pedido = window.requestIdleCallback?.(preparar);
    if (pedido !== undefined) return () => window.cancelIdleCallback(pedido);
    const tempo = window.setTimeout(preparar, 250);
    return () => window.clearTimeout(tempo);
  }, [estado, vizinhas]);

  return (
    <div
      className="previa-fotografia__quadro"
      data-visivel={mostrarMiniatura || estado === "pronta" ? "" : undefined}
      style={miniatura && { "--proporcao-foto": miniatura.proporcao } as CSSProperties}
    >
      {mostrarMiniatura && (
        // O src já foi carregado pela grelha. O recorte que lá se vê é CSS.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={miniatura.src} alt={foto.alt} />
      )}
      <Image
        src={foto.src}
        alt={foto.alt}
        width={0}
        height={0}
        sizes={TAMANHOS_PREVIA}
        loading="eager"
        fetchPriority="high"
        hidden={estado !== "pronta"}
        onLoad={() => definirEstado("pronta")}
        onError={() => definirEstado("indisponivel")}
      />
      {!mostrarMiniatura && estado !== "pronta" && (
        <p role="status" className="previa-fotografia__estado">
          {t(estado === "a-carregar" ? "aCarregar" : "indisponivel")}
        </p>
      )}
    </div>
  );
}

export function ComPreviaFotografia({ children }: { children: ReactNode }) {
  const t = useTranslations("fotografia");
  const dialogo = useRef<HTMLDialogElement>(null);
  const [abertura, abrir] = useState<Abertura | null>(null);
  const aberta = abertura !== null;

  useLayoutEffect(() => {
    if (aberta) dialogo.current?.showModal();
  }, [aberta]);

  function mudar(passo: number) {
    abrir((atual) => {
      if (!atual) return atual;
      const indice = atual.indice + passo;
      if (indice < 0 || indice >= atual.galeria.fotos.length) return atual;
      return { ...atual, indice, miniatura: undefined };
    });
  }

  const galeria = abertura?.galeria;
  const indice = abertura?.indice ?? 0;
  const total = galeria?.fotos.length ?? 0;
  const foto = galeria?.fotos[indice];
  const anterior = galeria?.fotos[indice - 1];
  const seguinte = galeria?.fotos[indice + 1];
  const vizinhas = [anterior?.src, seguinte?.src].filter((src) => src !== undefined);
  const titulo = galeria?.titulo || t("titulo");

  return (
    <AbrirFotografia.Provider value={abrir}>
      {children}
      <dialog
        ref={dialogo}
        className="previa-fotografia"
        aria-label={titulo}
        onClose={() => abrir(null)}
        onKeyDown={(evento) => {
          if (evento.key !== "ArrowLeft" && evento.key !== "ArrowRight") return;
          evento.preventDefault();
          mudar(evento.key === "ArrowLeft" ? -1 : 1);
        }}
      >
        {foto && (
          <>
            <header className="previa-fotografia__barra">
              <p className="previa-fotografia__titulo">
                <span>{titulo}</span>
                {total > 1 && (
                  <span className="previa-fotografia__contador" role="status" aria-label={t("posicao", { numero: indice + 1, total })}>
                    {String(indice + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
                  </span>
                )}
              </p>
              <button type="button" className="previa-fotografia__fechar" onClick={() => dialogo.current?.close()}>
                {t("fechar")} <span aria-hidden>×</span>
              </button>
            </header>
            <div
              className="previa-fotografia__palco"
              onClick={(evento) => {
                if (evento.target === evento.currentTarget) dialogo.current?.close();
              }}
            >
              <FotoAmpliada key={foto.src} foto={foto} miniatura={abertura?.miniatura} vizinhas={vizinhas} />
            </div>
            {total > 1 && (
              <div className="previa-fotografia__setas">
                <button type="button" aria-label={t("anterior")} aria-disabled={!anterior} onClick={() => mudar(-1)}>←</button>
                <button type="button" aria-label={t("seguinte")} aria-disabled={!seguinte} onClick={() => mudar(1)}>→</button>
              </div>
            )}
          </>
        )}
      </dialog>
    </AbrirFotografia.Provider>
  );
}

export function AmpliarFotografia({
  src,
  alt,
  galeria,
  children,
  className,
  aoAbrir,
  atual,
}: Fotografia & {
  galeria?: GaleriaFotografias;
  children: ReactNode;
  className?: string;
  aoAbrir?: () => void;
  atual?: boolean;
}) {
  const t = useTranslations("fotografia");
  const abrir = useContext(AbrirFotografia);

  return (
    <button
      type="button"
      className={`ampliar-fotografia ${className ?? ""}`}
      aria-haspopup="dialog"
      aria-label={t("ampliar", { nome: alt })}
      aria-current={atual || undefined}
      onClick={(evento) => {
        const imagem = evento.currentTarget.querySelector("img");
        const miniatura = imagem?.naturalWidth && imagem.naturalHeight
          ? { src: imagem.currentSrc, proporcao: imagem.naturalWidth / imagem.naturalHeight }
          : undefined;
        const indice = galeria?.fotos.findIndex((foto) => foto.src === src) ?? -1;
        aoAbrir?.();
        abrir({
          galeria: galeria && indice >= 0 ? galeria : { titulo: alt, fotos: [{ src, alt }] },
          indice: Math.max(0, indice),
          miniatura,
        });
      }}
    >
      {children}
    </button>
  );
}
