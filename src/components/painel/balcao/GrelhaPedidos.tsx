"use client";

import { Children, useLayoutEffect, useRef, type ReactNode } from "react";

/** Os cartões crescem com as fotos e as respostas: o seguinte ocupa a coluna
 * livre, mantendo a ordem dos pedidos no DOM e na navegação por teclado. */
export function GrelhaPedidos({ children }: { children: ReactNode }) {
  const grelha = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const elemento = grelha.current;
    if (!elemento) return;
    const medir = (conteudo: Element) => {
      const celula = conteudo.parentElement;
      if (celula) celula.style.gridRowEnd = `span ${Math.max(1, Math.ceil(conteudo.getBoundingClientRect().height))}`;
    };
    const observador = new ResizeObserver((entradas) => {
      for (const entrada of entradas) medir(entrada.target);
    });
    for (const celula of elemento.children) {
      const conteudo = celula.firstElementChild;
      if (conteudo) {
        medir(conteudo);
        observador.observe(conteudo);
      }
    }
    /* Até medir, o HTML mantém uma grelha normal, legível antes da hidratação. */
    elemento.style.gridAutoRows = "1px";
    return () => observador.disconnect();
  }, [children]);

  return (
    <div ref={grelha} className="grid items-start gap-x-4 md:grid-cols-2">
      {Children.map(children, (cartao) => (
        <div className="min-w-0">
          <div className="pb-4">{cartao}</div>
        </div>
      ))}
    </div>
  );
}
