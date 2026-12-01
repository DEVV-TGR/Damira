import { useTranslations } from "next-intl";
import Image from "next/image";
import { redes } from "@/data/redes";
import { marca } from "@/data/marca";

export function Reels() {
  const t = useTranslations("cartaz.reels");
  const conta = marca.instagram;
  const seguir = conta && (
    <a className="cap__accao cap__accao--claro" href={conta} target="_blank" rel="noopener noreferrer">
      {t("seguir", { utilizador: marca.instagramUtilizador ?? "" })}
    </a>
  );

  return (
    <section
      id="cap-reels"
      className="cap cap--reels"
      data-capitulo
      aria-labelledby="reels"
    >
      <div className="reels__abertura">
        <h2 id="reels" className="cap__titulo">{t("titulo")}</h2>
      </div>
      <div className="reels__carril" role="group" aria-labelledby="reels" tabIndex={0}>
        <ul className="reels__fila">
          {redes.reels.map((reel) => (
            <li key={reel.id} className="reels__cela">
              <a
                href={reel.url}
                target="_blank"
                rel="noopener noreferrer"
                className={reel.capa ? "reels__com-capa" : undefined}
              >
                {reel.capa && (
                  <Image
                    src={reel.capa}
                    alt=""
                    fill
                    sizes="(max-width: 48rem) 46vw, (max-width: 58rem) 11rem, (max-width: 105rem) 19vw, 20rem"
                    className="reels__capa"
                  />
                )}
                <span className="reels__play" aria-hidden="true">▶</span>
                <span className="reels__titulo">{t(`videos.${reel.id}`)}</span>
                <span className="reels__rotulo">{t("verNoInstagram")}</span>
              </a>
            </li>
          ))}
          {seguir && <li className="reels__instagram reels__instagram--fila">{seguir}</li>}
        </ul>
      </div>
      {seguir && <div className="reels__instagram reels__instagram--rodape">{seguir}</div>}
    </section>
  );
}
