/**
 * # Os botões da conta: dois desenhos, e só dois
 *
 * A mesma altura, a mesma letra e o mesmo arredondamento em todos os botões da
 * página (pedido do Gonçalo a 02/12: estavam cada um à sua maneira). O
 * **principal** é cheio, e há no máximo um por bloco; o **secundário** tem só
 * o contorno.
 *
 * ⚠️ Os estados (`hover:`) vão em utilitários, nunca sobre uma classe de
 * `@layer components`: o Tailwind v4 não os aplica (armadilha 1 do AGENTS.md).
 */
const BASE =
  "premivel alvo-toque inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tijolo disabled:opacity-60";

export const BOTAO_PRINCIPAL = `${BASE} bg-tijolo text-papel hover:bg-tinta`;

export const BOTAO_SECUNDARIO = `${BASE} border border-tinta/25 bg-papel text-tinta hover:border-tinta hover:bg-tinta hover:text-papel`;
