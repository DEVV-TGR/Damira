"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

/**
 * Uma pergunta que abre e fecha a resposta.
 *
 * ## Porque um botão dentro de um `<h3>` e não um `<details>`
 *
 * Armadilha 23 do AGENTS.md: o que está dentro de um `<summary>` passa a texto
 * de um botão, e as perguntas desapareciam da navegação por títulos dos
 * leitores de ecrã. É o padrão de acordeão da WAI-ARIA: o título é o título, o
 * botão diz se está aberto (`aria-expanded`).
 *
 * ## A animação
 *
 * A altura anima com `grid-template-rows` de `0fr` para `1fr`: o browser sabe
 * a altura de chegada sem a medirmos, e a resposta mais comprida demora o mesmo
 * que a mais curta. O texto entra a seguir, com um deslize curto: abrir é
 * responder a um toque, e o `--ease-saida` começa depressa, que é quando quem
 * tocou está a olhar. Fechar é mais rápido que abrir: ninguém fica a ver uma
 * resposta ir embora. Com menos movimento pedido, a regra global de
 * `globals.css` corta as durações e fica a troca seca.
 *
 * ⚠️ **A resposta está sempre no HTML**, fechada ou aberta: a página existe
 * para o Google ler as respostas. Fechada leva `inert`, para não se chegar lá
 * com o Tab nem o leitor de ecrã a ler o que não se vê.
 */
export function Pergunta({
  id,
  pergunta,
  children,
}: {
  id: string;
  pergunta: string;
  children: ReactNode;
}) {
  const [aberta, setAberta] = useState(false);
  const resposta = useId();

  /* `/perguntas-frequentes#cancelar` abre a pergunta: é o link que se manda a
     quem pergunta por mensagem. Também a meio da página, por um link dela. */
  useEffect(() => {
    const abrirSeFor = () => {
      if (decodeURIComponent(location.hash.slice(1)) === id) setAberta(true);
    };
    abrirSeFor();
    window.addEventListener("hashchange", abrirSeFor);
    return () => window.removeEventListener("hashchange", abrirSeFor);
  }, [id]);

  return (
    <div id={id} className="scroll-mt-28 border-b border-tinta/15">
      <h3>
        <button
          type="button"
          aria-expanded={aberta}
          aria-controls={resposta}
          onClick={() => setAberta((a) => !a)}
          className="group flex min-h-14 w-full items-center justify-between gap-4 py-4 text-left font-semibold leading-snug transition-colors duration-200 hover:text-tijolo focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tijolo"
        >
          <span>{pergunta}</span>
          <span
            aria-hidden="true"
            className={`relative grid size-8 shrink-0 place-items-center rounded-full border transition-[transform,background-color,border-color,color] duration-300 ease-[var(--ease-saida)] ${
              aberta
                ? "rotate-45 border-tijolo bg-tijolo text-papel"
                : "border-tinta/25 text-tijolo group-hover:border-tijolo"
            }`}
          >
            {/* Um «+» que roda para «×»: diz que abre e, aberto, que fecha. */}
            <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
              <path d="M6 1v10M1 6h10" />
            </svg>
          </span>
        </button>
      </h3>
      <div
        id={resposta}
        role="region"
        aria-label={pergunta}
        className={`grid transition-[grid-template-rows] ease-[var(--ease-saida)] ${
          aberta ? "grid-rows-[1fr] duration-[420ms]" : "grid-rows-[0fr] duration-[260ms]"
        }`}
      >
        <div className="overflow-hidden" inert={!aberta}>
          <div
            className={`pb-6 sm:pr-12 leading-relaxed text-tinta-suave transition-[opacity,translate] ease-[var(--ease-saida)] ${
              aberta ? "translate-y-0 opacity-100 delay-75 duration-[380ms]" : "-translate-y-1.5 opacity-0 duration-150"
            }`}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
