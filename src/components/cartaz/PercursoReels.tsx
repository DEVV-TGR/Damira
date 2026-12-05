"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

// Como no Preguiça: o browser conduz o movimento mesmo antes de entregar
// o evento scroll. Os tipos DOM ainda não declaram ViewTimeline e os ranges.
type ConstrutorDaLinha = new (opcoes: {
  subject: Element;
  axis: "block";
  inset: string;
}) => AnimationTimeline;
type OpcoesDaRolagem = KeyframeAnimationOptions & { rangeStart: string; rangeEnd: string };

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
    let animacao: Animation | undefined;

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
      if (!animacao && !quadroPedido && movimento.matches) quadroPedido = requestAnimationFrame(desenhar);
    }

    function montar() {
      if (!lista || !quadro || !pista) return;
      animacao?.cancel();
      animacao = undefined;
      cancelAnimationFrame(quadroPedido);
      quadroPedido = 0;
      deslocamento = 0;
      lista.style.removeProperty("--reels-deslocamento");
      if (!movimento.matches) return;

      const Linha = (window as Window & { ViewTimeline?: ConstrutorDaLinha }).ViewTimeline;
      const medidas = medir();
      if (Linha && CSS.supports("animation-range", "contain 0% contain 100%") && medidas) {
        const topo = Number.parseFloat(getComputedStyle(quadro).top);
        const altura = quadro.getBoundingClientRect().height;
        // O palco começa sob o cabeçalho, e usa svh. Ajustar as duas margens
        // mantém a timeline no percurso real mesmo com a barra móvel do Safari.
        const linha = new Linha({
          subject: pista, axis: "block",
          inset: `${topo}px ${window.innerHeight - topo - altura}px`,
        });
        const opcoes: OpcoesDaRolagem = {
          timeline: linha, rangeStart: "contain 0%", rangeEnd: "contain 100%",
          fill: "both", easing: "linear",
        };
        animacao = lista.animate([
          { transform: "translate3d(0,0,0)" },
          { transform: `translate3d(${-medidas.largura}px,0,0)` },
        ], opcoes);
      } else {
        pedirQuadro();
      }
    }

    function mostrarFoco(evento: FocusEvent) {
      const alvo = evento.target;
      if (!(alvo instanceof HTMLElement) || !alvo.matches(":focus-visible")) return;

      // Espera pelo scroll nativo do foco antes de alinhar a página com o link.
      cancelAnimationFrame(focoPedido);
      focoPedido = requestAnimationFrame(() => {
        const medidas = medir();
        if (!medidas || !fila || !lista || document.activeElement !== alvo) return;
        const caixa = alvo.getBoundingClientRect();
        // Na via nativa não há uma posição JavaScript atualizada por quadro.
        const deslocamentoAtual = -new DOMMatrixReadOnly(getComputedStyle(lista).transform).m41;
        const esquerda = caixa.left - fila.getBoundingClientRect().left + deslocamentoAtual;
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

    const observador = new ResizeObserver(montar);
    observador.observe(pista);
    observador.observe(fila);
    observador.observe(lista);
    window.addEventListener("scroll", pedirQuadro, { passive: true });
    movimento.addEventListener("change", montar);
    window.addEventListener("resize", montar, { passive: true });
    fila.addEventListener("focusin", mostrarFoco);
    montar();

    return () => {
      animacao?.cancel();
      lista.style.removeProperty("--reels-deslocamento");
      cancelAnimationFrame(quadroPedido);
      cancelAnimationFrame(focoPedido);
      observador.disconnect();
      window.removeEventListener("scroll", pedirQuadro);
      movimento.removeEventListener("change", montar);
      window.removeEventListener("resize", montar);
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
