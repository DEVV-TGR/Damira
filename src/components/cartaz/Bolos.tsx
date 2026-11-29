import Image from "next/image";
import { AmpliarFotografia } from "@/components/PreviaFotografia";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export function Bolos() {
  const t = useTranslations("cartaz.bolos");
  const tVitrine = useTranslations("cartaz.vitrine.legendas");

  return (
    <section id="cap-bolos" className="cap cap--porta cap--bolos" data-capitulo data-sc-act="flow" aria-labelledby="bolos">
      <div className="cap__duas">
        <div className="cap__caixa" data-sc-in data-sc-stagger="60">
          <h2 id="bolos" className="cap__titulo">{t("titulo")}</h2>
          <p className="cap__texto">
            {t.rich("texto", {
              ligacao: (texto) => <Link className="cap__ligacao cap__ligacao--em-linha" href="/encomendas#kits-bolo">{texto}</Link>,
            })}
          </p>
        </div>

        <div className="cap__estampa" data-sc-reveal="up" data-sc-reveal-at="0.15 0.55">
          <AmpliarFotografia
            src="/vitrine/bolo-frutos-vermelhos.webp"
            alt={tVitrine("boloFrutosVermelhos")}
            className="block w-full"
          >
            <Image
              src="/vitrine/bolo-frutos-vermelhos.webp"
              alt=""
              width={1067}
              height={1600}
              sizes="(max-width: 25rem) 80vw, 20rem"
            />
          </AmpliarFotografia>
        </div>
      </div>
    </section>
  );
}
