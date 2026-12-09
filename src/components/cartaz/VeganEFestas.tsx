import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ANCORA_VEGAN } from "@/lib/vista";

/**
 * O vegan e as festas, **numa secção só**: dois cartazes lado a lado no
 * computador (verde e tijolo), um por cima do outro no telemóvel, com o selo
 * da casa cosido na junção.
 *
 * ## ⚠️ O vegan era um palco preso de 2,2 ecrãs, e saiu (01/12)
 *
 * Pedido do Tomás: o capítulo do vegan tinha o «100%» em letra de 15rem, preso
 * enquanto se rolava mais de dois ecrãs, para três linhas de texto. Passou a
 * ter o tamanho das «Festas e eventos», e as duas formam um bloco.
 *
 * ## Os dois títulos rimam
 *
 * «Opções **100%** vegan» e «Festas **&** eventos»: em cada um, uma palavra por
 * cima e, por baixo, um sinal gigante em contorno seguido da última palavra. O
 * sinal enche-se de papel, de baixo para cima, quando passa no ecrã: o motor
 * escreve o progresso de cada cartaz em `--sc-p`, e o `cartaz.css` lê-o. Sem
 * JavaScript, ou com movimento reduzido, aparece cheio.
 *
 * ⚠️ **Não passar isto para `animation-timeline: view()`.** Foi a primeira
 * versão (01/12) e no Chromium andava, mas o Safari só o tem a partir do 26 e
 * o Firefox não o liga: no site no ar, num Mac com o Safari 18, os sinais
 * apareciam cheios e o selo parado. O motor corre em todos. ⚠️ Não voltar a pôr ali um contador de 0
 * a 100: a meio do percurso afirmava «37% vegan», um valor que a casa não deu.
 *
 * ⚠️ **Vegan primeiro, festas depois**: é a ordem do comentário da Damira de
 * 25/11 (Bolos → Vegan → Catering), e no telemóvel continua a ser.
 */
export function VeganEFestas() {
  const vegan = useTranslations("cartaz.raro");
  const festas = useTranslations("cartaz.catering");
  const t = useTranslations("cartaz.dupla");

  /* O sinal gigante, desenhado duas vezes: o contorno é o chão (está lá antes
     de a animação começar) e o enchimento sobe por cima dele. */
  const sinal = (texto: string) => (
    <span className="dupla__sinal" aria-hidden="true">
      <span className="dupla__sinal-contorno">{texto}</span>
      <span className="dupla__sinal-cheio">{texto}</span>
    </span>
  );
  const partes = {
    antes: (texto: ReactNode) => <span className="dupla__antes">{texto}</span>,
    depois: (texto: ReactNode) => <span className="dupla__depois">{texto}</span>,
  };

  return (
    <section id="cap-vegan-festas" className="cap-dupla" data-capitulo>
      {/* ⚠️ **Cada cartaz é um acto do motor**, e não a secção. O motor
          escreve o `--sc-p` de cada um, medido pela passagem dele no ecrã: no
          telemóvel, empilhados, o «&» enche quando chega a ele e não ao mesmo
          tempo que o «100%». */}
      <div className="dupla__cartaz cap--raro" role="group" aria-labelledby="raro" data-sc-act="flow">
        {/* O `aria-label` dá a frase inteira: o sinal desenhado está duas
            vezes (contorno e enchimento), e um leitor de ecrã ouvia-o duas. */}
        <h2 id="raro" className="dupla__titulo" aria-label={vegan("titulo")}>
          {vegan.rich("tituloAnimado", { ...partes, cem: () => sinal("100%") })}
        </h2>
        <p className="dupla__texto">
          {vegan("texto")} {vegan("exemplo")}
        </p>
        <p className="dupla__accao">
          {/* ⚠️ **`#vegan`, uma âncora fixa**, e não uma por categoria: só as
              famílias têm `id` (armadilha 8). No ar é a família «Vegan» da
              gerente; sem ela, o catálogo põe a âncora na primeira categoria
              toda vegan (`categoriaDaAncoraVegan`, 02/12). Antes
              levava a `#da-ementa`, ao princípio da carta toda. */}
          <Link href={`/encomendas#${ANCORA_VEGAN}`} className="cap__accao cap__accao--claro dupla__botao">
            {vegan("ligacao")}
            <span className="dupla__seta" aria-hidden="true">→</span>
          </Link>
        </p>
        {/* Vive no cartaz verde, preso à berma dele: é aí que está a costura,
            ao lado no computador e por baixo no telemóvel. */}
        <Selo texto={t("selo")} />
      </div>

      <div className="dupla__cartaz cap--festa" role="group" aria-labelledby="catering" data-sc-act="flow">
        <h2 id="catering" className="dupla__titulo" aria-label={festas("titulo")}>
          {festas.rich("tituloAnimado", { ...partes, e: () => sinal("&") })}
        </h2>
        <p className="dupla__texto">{festas("texto")}</p>
        <p className="dupla__accao">
          <Link href="/encomendas#festas" className="cap__accao cap__accao--claro dupla__botao">
            {festas("ligacao")}
            <span className="dupla__seta" aria-hidden="true">→</span>
          </Link>
        </p>
      </div>
    </section>
  );
}

/**
 * O selo cosido na junção das duas cores: o nome da casa à volta e, ao meio,
 * as três ondas do vapor, que são o **m** do logótipo. Roda com a rolagem.
 * É decorativo — o nome e o ano estão no cabeçalho —, por isso fica fora da
 * árvore de acessibilidade.
 */
function Selo({ texto }: { texto: string }) {
  return (
    <div className="dupla__selo" aria-hidden="true">
      <svg viewBox="0 0 200 200" className="dupla__selo-anel">
        <defs>
          <path id="dupla-selo-volta" d="M100,100 m-72,0 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0" />
        </defs>
        {/* 2π × 72 ≈ 452: o texto estica-se à volta inteira, em qualquer
            língua, sem sobrar nem encavalitar o fim no princípio. */}
        <text className="dupla__selo-texto">
          <textPath href="#dupla-selo-volta" textLength="450" lengthAdjust="spacing">
            {texto}
          </textPath>
        </text>
      </svg>
      <span className="dupla__selo-ondas traco" />
    </div>
  );
}
