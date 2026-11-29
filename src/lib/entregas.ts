/**
 * # As regras da entrega que o browser também precisa (#186)
 *
 * Sem imports, de propósito: o checkout é um componente de cliente, e o resto das regras
 * (`zona-entrega.ts`, o geocodificador) puxava o `zod` e o contrato da fronteira para o
 * bundle. O servidor lê as mesmas constantes daqui, para o formulário e a fonte nunca
 * discordarem.
 */

/** Os limites da morada, os mesmos do formulário (#185) e do `EsquemaMoradaEntrega`. */
export const LIMITES_MORADA = { rua: 160, porta: 24, codigoPostal: 8, localidade: 100 } as const;

/** Os campos da morada, pela ordem do formulário, com o preenchimento automático do browser. */
export const CAMPOS_MORADA = [
  { nome: "rua", autoComplete: "address-line1" },
  { nome: "porta", autoComplete: "address-line2" },
  { nome: "codigoPostal", autoComplete: "postal-code" },
  { nome: "localidade", autoComplete: "address-level2" },
] as const satisfies readonly { nome: keyof typeof LIMITES_MORADA; autoComplete: string }[];

/**
 * **Quando a casa entrega: todos os dias, das 7h00 às 19h00** (a Andreia, 29/11), em hora
 * de Lisboa. As 19h00 contam: é a última hora em que uma entrega pode começar.
 *
 * ⚠️ Não é o horário da loja (7h30–20h00), e não se deduz dele: a hora pedida de uma entrega
 * tem de caber nos dois — no da loja porque o calendário só oferece as horas em que a cozinha
 * consegue ter o pedido pronto, e neste porque é quando há quem leve. Na prática, das 7h30
 * às 19h00.
 */
export const HORARIO_ENTREGA = { abre: "07:00", fecha: "19:00" } as const;

/** Se uma hora «HH:mm» de Lisboa cabe no horário das entregas. */
export const naHoraDeEntrega = (hora: string): boolean =>
  /^\d{2}:\d{2}$/.test(hora) && hora >= HORARIO_ENTREGA.abre && hora <= HORARIO_ENTREGA.fecha;

/** Uma hora «HH:mm» como se escreve no site: «7h00» em português, «7:00» em inglês. */
export const horaEmTexto = (hora: string, locale: string): string => {
  const [h, m] = hora.split(":");
  return locale === "pt" ? `${Number(h)}h${m}` : `${Number(h)}:${m}`;
};

/** O horário das entregas pronto para os textos (`{abre}` e `{fecha}`). */
export const horarioEntregaEmTexto = (locale: string) => ({
  abre: horaEmTexto(HORARIO_ENTREGA.abre, locale),
  fecha: horaEmTexto(HORARIO_ENTREGA.fecha, locale),
});

/**
 * O que o cliente paga por um pedido com orçamento: os produtos, **já com o desconto**, e numa
 * entrega a taxa, que não leva desconto (`pedidos.md` › O desconto). É o montante da
 * transferência, o mesmo que o T07 escreve.
 *
 * ⚠️ Numa entrega sem taxa (`custoCent: null`, antes do orçamento) devolve `null`: a taxa não se
 * sabe, e somá-la como zero anunciava uma entrega grátis que a casa não deu.
 */
export const totalAPagarCent = (pedido: { totalCent: number; entrega: { custoCent: number | null } | null }): number | null => {
  if (pedido.entrega === null) return pedido.totalCent;
  return pedido.entrega.custoCent === null ? null : pedido.totalCent + pedido.entrega.custoCent;
};
