import { useTranslations } from "next-intl";
import { DESCONTO_PERCENTAGEM } from "@/lib/desconto";

/**
 * A faixa do desconto da loja (10 % em toda a loja, decidido a 27/11), no topo
 * de todas as páginas. Com o desconto a `0` (`src/lib/desconto.ts`), não aparece.
 *
 * Fica **por baixo do cabeçalho**, e não no lugar da faixa do modo de teste:
 * aquela é a que impede o site de afirmar um prazo que a casa não deu, e não se
 * apaga enquanto o interruptor estiver ligado (`src/lib/modo-teste.ts`).
 */
export function FaixaDesconto() {
  const t = useTranslations("desconto");
  if (DESCONTO_PERCENTAGEM === 0) return null;

  return (
    <div className="faixa-desconto grid place-items-center px-2 py-2 text-center text-xs font-semibold leading-5 sm:text-sm">
      <p className="flex flex-wrap justify-center gap-x-1 gap-y-0.5">
        {t.rich("faixa", {
          n: DESCONTO_PERCENTAGEM,
          parte: (texto) => <span className="whitespace-nowrap">{texto}</span>,
          destaque: (texto) => (
            <span className="faixa-desconto__destaque mx-0.5 inline-block whitespace-nowrap rounded-full px-2 font-bold uppercase tracking-wide sm:px-2.5">
              {texto}
            </span>
          ),
        })}
      </p>
    </div>
  );
}
