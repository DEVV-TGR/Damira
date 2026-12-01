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
  const cartoes = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const pista = percurso.current;
    const quadro = palco.current;
    const fila = carril.current;
    const lista = cartoes.current;
    if (!pista || !quadro || !fila || !lista) return;

    const movimento = matchMedia("(prefers-reduced-motion: no-preference) and (scripting: enabled)");
    let quadroPedido = 0;
    let focoPedido = 0;
    let deslocamento = 0;

    function medir() {
      if (!movimento.matches || !pista || !quadro || !fila || !lista) return;
      const zona = pista.getBoundingClientRect();
      const curso = zona.height - quadro.getBoundingClientRect().height;
      const largura = lista.getBoundingClientRect().width - fila.clientWidth;
      const topo = Number.parseFloat(getComputedStyle(quadro).top);
      if (curso <= 0 || largura <= 0 || !Number.isFinite(topo)) return;
      const inicio = zona.top - topo;
      const avanco = Math.max(0, Math.min(1, -inicio / curso));
      return { curso, largura, inicio, posicao: avanco * largura };
    }

    function desenhar() {
      quadroPedido = 0;
      const posicao = medir()?.posicao ?? 0;
      if (lista && posicao !== deslocamento) {
        deslocamento = posicao;
        lista.style.setProperty("--reels-deslocamento", `${-posicao}px`);
      }
    }

    function pedirQuadro() {
      if (!quadroPedido && movimento.matches) quadroPedido = requestAnimationFrame(desenhar);
    }

    function mostrarFoco(evento: FocusEvent) {
      const alvo = evento.target;
      if (!(alvo instanceof HTMLElement) || !alvo.matches(":focus-visible")) return;

      // Espera pelo scroll nativo do foco antes de alinhar a página com o link.
      cancelAnimationFrame(focoPedido);
      focoPedido = requestAnimationFrame(() => {
        const medidas = medir();
        if (!medidas || !fila || document.activeElement !== alvo) return;
        const caixa = alvo.getBoundingClientRect();
        const esquerda = caixa.left - fila.getBoundingClientRect().left + deslocamento;
        const folga = 8;
        const minimo = esquerda + caixa.width - fila.clientWidth + folga;
        const posicao = Math.max(0, Math.min(medidas.largura,
          Math.max(minimo, Math.min(esquerda - folga, medidas.posicao))));
        if (Math.abs(posicao - medidas.posicao) > 1) {
          window.scrollBy({ top: medidas.inicio + posicao / medidas.largura * medidas.curso, behavior: "instant" });
        }
        pedirQuadro();
      });
    }

    const observador = new ResizeObserver(pedirQuadro);
    observador.observe(pista);
    observador.observe(fila);
    observador.observe(lista);
    window.addEventListener("scroll", pedirQuadro, { passive: true });
    movimento.addEventListener("change", pedirQuadro);
    fila.addEventListener("focusin", mostrarFoco);
    pedirQuadro();

    return () => {
      cancelAnimationFrame(quadroPedido);
      cancelAnimationFrame(focoPedido);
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
          <ul ref={cartoes} className="reels__fila">{children}</ul>
        </div>
        {seguir && <div className="reels__instagram reels__instagram--rodape">{seguir}</div>}
      </div>
    </div>
  );
}
