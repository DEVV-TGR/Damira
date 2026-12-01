"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

export function PercursoReels({ titulo, total, seguir, children }: {
  titulo: string;
  total: number;
  seguir: ReactNode;
  children: ReactNode;
}) {
  const percurso = useRef<HTMLDivElement>(null);
  const palco = useRef<HTMLDivElement>(null);
  const carril = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const pista = percurso.current;
    const quadro = palco.current;
    const fila = carril.current;
    if (!pista || !quadro || !fila) return;

    const movimento = matchMedia("(prefers-reduced-motion: no-preference) and (scripting: enabled)");
    let quadroPedido = 0;

    function medir() {
      if (!movimento.matches || !pista || !quadro || !fila) return;
      const zona = pista.getBoundingClientRect();
      const curso = zona.height - quadro.getBoundingClientRect().height;
      const largura = fila.scrollWidth - fila.clientWidth;
      if (curso <= 0 || largura <= 0) return;
      const inicio = zona.top - Number.parseFloat(getComputedStyle(quadro).top);
      const avanco = Math.max(0, Math.min(1, -inicio / curso));
      return { curso, largura, inicio, posicao: avanco * largura };
    }

    function desenhar() {
      quadroPedido = 0;
      const medidas = medir();
      if (medidas && fila && Math.abs(fila.scrollLeft - medidas.posicao) > 0.5) {
        fila.scrollLeft = medidas.posicao;
      }
    }

    function pedirQuadro() {
      if (!quadroPedido && movimento.matches) quadroPedido = requestAnimationFrame(desenhar);
    }

    function mostrarFoco(evento: FocusEvent) {
      const medidas = medir();
      const alvo = evento.target;
      if (!medidas || !fila || !(alvo instanceof HTMLElement) || !alvo.matches(":focus-visible")) return;

      // O browser pode deslocar a fila ao focar. Alinha a página com o cartão
      // para a próxima rolagem vertical não o voltar a esconder.
      const caixa = alvo.getBoundingClientRect();
      const esquerda = caixa.left - fila.getBoundingClientRect().left + fila.scrollLeft;
      const direita = esquerda + caixa.width;
      const minimo = direita - fila.clientWidth;
      const posicao = Math.max(0, Math.min(medidas.largura,
        Math.max(minimo, Math.min(esquerda, medidas.posicao))));
      if (Math.abs(posicao - medidas.posicao) > 1) {
        window.scrollBy({ top: medidas.inicio + posicao / medidas.largura * medidas.curso, behavior: "instant" });
      }
      pedirQuadro();
    }

    const observador = new ResizeObserver(pedirQuadro);
    observador.observe(pista);
    observador.observe(fila);
    window.addEventListener("scroll", pedirQuadro, { passive: true });
    movimento.addEventListener("change", pedirQuadro);
    fila.addEventListener("focusin", mostrarFoco);
    pedirQuadro();

    return () => {
      cancelAnimationFrame(quadroPedido);
      observador.disconnect();
      window.removeEventListener("scroll", pedirQuadro);
      movimento.removeEventListener("change", pedirQuadro);
      fila.removeEventListener("focusin", mostrarFoco);
    };
  }, []);

  return (
    <div ref={percurso} className="reels__percurso" style={{ "--reels-total": total } as CSSProperties}>
      <div ref={palco} className="reels__palco">
        <div className="reels__abertura">
          <h2 id="reels" className="cap__titulo">{titulo}</h2>
        </div>
        <div ref={carril} className="reels__carril" role="group" aria-labelledby="reels" tabIndex={0}>
          {children}
        </div>
        {seguir && <div className="reels__instagram reels__instagram--rodape">{seguir}</div>}
      </div>
    </div>
  );
}
