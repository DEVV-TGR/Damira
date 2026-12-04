/** A gerente escolhe como se conta; o preço de um produto ao kg continua ao kg. */
export type ComEncomenda = { unidade: "un" | "kg"; encomendaEm?: "kg" | "un" };
export const encomendaAUnidade = (produto: ComEncomenda): boolean =>
  produto.unidade === "kg" && produto.encomendaEm === "un";

/** Só as linhas novas ao kg à unidade têm preço do kg e total por saber. */
export const pesaNaLoja = (linha: { unidade: string; quantidade: number; unidades?: number | null; totalCent: number | null }): boolean =>
  linha.unidade === "kg" && !!linha.unidades && linha.totalCent === null && linha.quantidade === linha.unidades;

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
  linha: { unidade: "un" | "kg"; quantidade: number; unidades?: number | null; totalCent: number | null },
  vezes = "×",
): string {
  if (pesaNaLoja(linha)) return `${linha.unidades} un.`;
  if (linha.unidade === "kg" && linha.unidades) return `${linha.unidades} un. (≈ ${pesoEmTexto(linha.quantidade)})`;
  if (linha.unidade === "kg") return `${numeroPt(linha.quantidade)} kg`;
  return `${linha.quantidade} ${vezes}`;
}

/** A quantidade antes do nome do artigo: «12 ×», «1,5 kg ×», «10 un. (≈ 250 g) ×». */
export const quantidadeComVezes = (linha: { unidade: "un" | "kg"; quantidade: number; unidades?: number | null; totalCent: number | null }): string =>
  linha.unidade === "un" ? quantidadeDaLinha(linha) : `${quantidadeDaLinha(linha)} ×`;
