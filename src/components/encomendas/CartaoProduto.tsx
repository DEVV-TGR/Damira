import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Produto } from "@/lib/dados/tipos";
import { formatarCent } from "@/lib/preco";
import { caminhoDoProduto, fotoDe, nomeDe, precoMinimoCent, textoDeProcura } from "@/lib/vista";
import type { Locale } from "@/i18n/routing";
import { FotoProduto, galeriaDoProduto } from "./FotoProduto";

/**
 * Um produto numa grelha.
 *
 * ## ⚠️ O cartão inteiro é a ligação, e o botão de juntar saiu daqui
 *
 * Antes cada cartão trazia a lista de tudo o que o kit leva **e** um botão de
 * juntar ao pedido. Com onze produtos isso dava uma página de cinco ecrãs onde a
 * única coisa que distinguia dois cartões era um preço no meio de vinte linhas
 * de miudezas.
 *
 * Agora o cartão diz o mínimo — nome, preço, e o que é numa frase — e quem
 * quiser saber mais **abre o produto**. Juntar ao pedido acontece na página do
 * produto, que é onde se escolhe o escalão e se escreve a mensagem do bolo. Um
 * botão de juntar num cartão sem essas escolhas punha no cesto uma versão do
 * produto que ninguém configurou.
 *
 * ## ⚠️ Do tamanho dos da carta, desde 25/11
 *
 * Decidido pelo Gonçalo: **todos os produtos das encomendas têm o mesmo tamanho
 * e a mesma grelha** (`GRELHA_CARTOES`) — kits, bolos, boxes e os artigos da
 * carta. O cartão perdeu a frase de resumo e a fotografia passou a 3/2: o que
 * é cada kit lê-se na página dele, para onde o cartão leva.
 *
 * ## ⚠️ Todos os cartões de uma linha têm a mesma altura (#83)
 *
 * Um nome de duas linhas ao lado de um de uma, ou um kit com frase ao lado de
 * uma box sem ela, davam cartões em degrau, com o preço a uma altura diferente
 * em cada um — e a comparação que a grelha existe para facilitar passava a ser
 * um exercício de leitura. Três peças, e as três fazem falta:
 *
 * 1. **o cartão estica**: o `<li>` estica até à altura da linha (é o que a
 *    grelha faz de origem) e o cartão é uma coluna flexível;
 * 2. **a fotografia tem proporção fixa**, 3/2 — ⚠️ e não quadrada: num cartão, a
 *    altura de uma imagem quadrada **é** a largura da coluna (armadilha 18);
 * 3. **o nome tem um máximo de linhas** (`line-clamp`), e o preço e o
 *    «ver» encostam-se ao fundo com `mt-auto`. O texto cortado continua inteiro
 *    na página do produto, que é para onde o cartão leva, e inteiro para o
 *    leitor de ecrã, que lê o DOM e não o recorte.
 *
 * ## `desde` nos kits de festa
 *
 * ⚠️ Um kit de festa não tem um preço, tem três — 20, 40 ou 70 pessoas. Escrever
 * «180 €» ao lado do Kit Básico é anunciar o preço de vinte pessoas a quem
 * precisa de setenta e paga o triplo. Ver `precoMinimo`.
 */
export function CartaoProduto({
  produto,
  locale,
}: {
  produto: Produto;
  locale: Locale;
}) {
  const t = useTranslations("produto");
  const preco = precoMinimoCent(produto);
  const nome = nomeDe(produto, locale);

  return (
    <li
      className="group relative flex h-full flex-col rounded-xl border border-tinta/25 bg-papel p-2.5 transition-colors hover:border-tijolo focus-within:border-tijolo"
      data-procura={textoDeProcura(produto)}
    >
      <FotoProduto foto={fotoDe(produto)} alt={nome} proporcao="3 / 2" cartao galeria={galeriaDoProduto(produto.fotos, nome)} />

      <h3 className="mt-2.5 line-clamp-3 text-sm font-semibold leading-snug group-hover:text-tijolo">{nome}</h3>
      {produto.vegan && (
        <span className="bloco-verde-texto mt-1.5 self-start rounded-full px-1.5 py-0.5 text-[0.58rem] font-bold uppercase tracking-wider">
          {t("vegan")}
        </span>
      )}

      {/* O preço e o «ver» num bloco só, encostado ao fundo: cartões da mesma
          fila com o preço à mesma altura. */}
      <div className="mt-auto pt-2.5">
        <p className="text-sm tabular-nums">
          {preco === null ? (
            t("sobOrcamento")
          ) : (
            <>
              {produto.familia === "festa" && <span className="mr-1 text-xs text-tinta-suave">{t("desde")}</span>}
              {formatarCent(preco, locale)}
            </>
          )}
        </p>
        <Link
          href={caminhoDoProduto(produto.id)}
          aria-label={`${t("ver")} — ${nome}`}
          className="mt-1.5 inline-block text-xs font-semibold uppercase tracking-widest text-tijolo underline underline-offset-4 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-tijolo"
        >
          {t("ver")}
        </Link>
      </div>
    </li>
  );
}
