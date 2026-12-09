import Image from "next/image";
import { AmpliarFotografia } from "@/components/PreviaFotografia";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/* As cinco fotografias do desenho da Andreia (01/12), pela ordem em que as
   setas da ampliação as percorrem. `celula` é o sítio de cada uma na grelha
   (`.bolos__*` em `cartaz.css`); `foco` é o `object-position` do recorte. */
const FOTOS = [
  { ficheiro: "bolos-morangos", chave: "morangos", celula: "morangos", largura: 2000, altura: 770, foco: "center" },
  { ficheiro: "bolos-red-velvet", chave: "redVelvet", celula: "alto", largura: 2000, altura: 3138, foco: "center 70%" },
  { ficheiro: "bolos-brigadeiros", chave: "brigadeiros", celula: "canto", largura: 2000, altura: 1467, foco: "center" },
  { ficheiro: "bolos-ana", chave: "ana", celula: "ana", largura: 1273, altura: 2000, foco: "center" },
  { ficheiro: "bolos-framboesas", chave: "framboesas", celula: "framboesas", largura: 2000, altura: 1467, foco: "30% center" },
] as const;

/**
 * # Bolos comemorativos — o desenho da Andreia (01/12/2026)
 *
 * A casa mandou o desenho feito e pediu-o **tal como está**: uma grelha de
 * fotografias juntas, com o título no canto e um bloco tijolo com o convite e
 * o «Pedir orçamento». A grelha é de quatro colunas e três filas no
 * computador, e as mesmas peças em duas colunas no telemóvel — a ordem de
 * leitura (título, fotografias, convite) é a mesma nos dois.
 *
 * O botão leva ao **bolo personalizado** (`/encomendas/bolo-por-medida`): o
 * convite diz «escolhe a massa, o recheio e a cobertura», e é aí que isso se
 * faz. Antes levava à família dos bolos decorados (`#kits-bolo`).
 */
export function Bolos() {
  const t = useTranslations("cartaz.bolos");

  const galeria = {
    titulo: t("titulo"),
    fotos: FOTOS.map((foto) => ({ src: `/fotos/${foto.ficheiro}.webp`, alt: t(`legendas.${foto.chave}`) })),
  };

  return (
    <section id="cap-bolos" className="cap cap--porta cap--bolos" data-capitulo data-sc-act="flow" aria-labelledby="bolos">
      {/* As peças entram uma a uma com a rolagem, como as da vitrine
          (`[data-sc-stagger] > *`, «AS ENTRADAS PRESAS À ROLAGEM»). */}
      <div className="bolos__grelha" data-sc-in data-sc-stagger="40">
        <div className="bolos__caixa">
          <h2 id="bolos" className="cap__titulo bolos__titulo">{t("titulo")}</h2>
          <p className="bolos__texto">{t("texto")}</p>
        </div>

        {FOTOS.map((foto, i) => (
          <div key={foto.ficheiro} className={`bolos__foto bolos__${foto.celula}`}>
            <AmpliarFotografia src={galeria.fotos[i].src} alt={galeria.fotos[i].alt} galeria={galeria} className="block size-full">
              <Image
                src={galeria.fotos[i].src}
                alt=""
                width={foto.largura}
                height={foto.altura}
                loading="lazy"
                style={{ objectPosition: foto.foco }}
                /* As células medem um quarto da grelha (metade no telemóvel),
                   e a grelha vai de margem a margem; o morango ocupa duas
                   colunas. */
                sizes={
                  foto.celula === "morangos"
                    ? "(max-width: 48rem) 92vw, 46vw"
                    : "(max-width: 48rem) 46vw, 23vw"
                }
              />
            </AmpliarFotografia>
          </div>
        ))}

        <div className="bolos__convite">
          <p className="bolos__convite-texto">{t("convite")}</p>
          <Link href="/encomendas/bolo-por-medida" className="cap__accao bolos__accao">
            {t("accao")}
          </Link>
        </div>
      </div>
    </section>
  );
}
