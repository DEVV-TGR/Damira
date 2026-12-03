/**
 * # Encomendar à unidade o que se paga ao kg (pedido da Andreia, 03/12/2026)
 *
 * Os clientes pedem «10 mini-salgados», e o site só lhes dava «0,25 kg»: escreviam
 * as unidades nas notas. Com o **peso aproximado de uma unidade** preenchido pela
 * gerente (`pesoUnidadeG`, migração `0021`), o produto encomenda-se em unidades e
 * paga-se na mesma ao peso real.
 *
 * Num produto assim:
 * - a `quantidade` que o cesto manda são **unidades**, inteiras; o mínimo e o
 *   múltiplo do produto também são em unidades (é o que a gerente escreve);
 * - o valor é uma **estimativa**: unidades × peso × preço do kg, arredondado ao
 *   cêntimo uma vez, no total da linha;
 * - a linha do pedido fica **ao kg** (`quantidade` em kg, estimada) com as
 *   `unidades` ao lado: o dinheiro, o talão que manda pesar e os emails «valor
 *   indicativo» já sabem ler o kg.
 *
 * Puro e sem dados: o browser e o servidor fazem a mesma conta (regra 1: quem
 * decide é o servidor; o browser só mostra).
 */

/** O que basta de um produto para saber se se encomenda à unidade. */
export type ComPeso = { unidade: "un" | "kg"; pesoUnidadeG?: number | null };

/** O peso de uma unidade, em gramas, se o produto se encomenda à unidade; senão `null`. */
export const pesoDaUnidade = (produto: ComPeso): number | null =>
  produto.unidade === "kg" && produto.pesoUnidadeG ? produto.pesoUnidadeG : null;

/**
 * Os quilos de `unidades` a `pesoG` cada. Em gramas inteiras até ao fim e só
 * depois em kg, para 10 × 25 g darem 0,25 e não 0,25000000000000006.
 */
export const kgDeUnidades = (unidades: number, pesoG: number): number => (unidades * pesoG) / 1000;

/**
 * O valor estimado de `unidades` a `pesoG` cada, com o kg a `precoKgCent`: uma
 * multiplicação de inteiros e um só arredondamento, no fim.
 */
export const totalAoPesoCent = (precoKgCent: number, unidades: number, pesoG: number): number =>
  Math.round((precoKgCent * unidades * pesoG) / 1000);

const numeroPt = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 3 });

/** «0,25 kg», ou «250 g» abaixo do quilo, que se lê melhor. */
export const pesoEmTexto = (kg: number): string => (kg < 1 ? `${numeroPt(Math.round(kg * 1000))} g` : `${numeroPt(kg)} kg`);

/**
 * A quantidade de uma linha **do pedido**, como o balcão, o talão e o email a
 * escrevem: «10 un. (≈ 250 g)» com unidades, «1,5 kg» ao kg, «12 ×» à unidade.
 * `vezes` é o que vai depois de um número à unidade («×» no painel, «x» no
 * talão, que não tem o carácter).
 */
export function quantidadeDaLinha(
  linha: { unidade: "un" | "kg"; quantidade: number; unidades?: number | null },
  vezes = "×",
): string {
  if (linha.unidade === "kg" && linha.unidades) return `${linha.unidades} un. (≈ ${pesoEmTexto(linha.quantidade)})`;
  if (linha.unidade === "kg") return `${numeroPt(linha.quantidade)} kg`;
  return `${linha.quantidade} ${vezes}`;
}

/** A quantidade antes do nome do artigo: «12 ×», «1,5 kg ×», «10 un. (≈ 250 g) ×». */
export const quantidadeComVezes = (linha: { unidade: "un" | "kg"; quantidade: number; unidades?: number | null }): string =>
  linha.unidade === "un" ? quantidadeDaLinha(linha) : `${quantidadeDaLinha(linha)} ×`;
