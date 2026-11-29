import { TZDate } from "@date-fns/tz";

/**
 * # As regras da entrega que o browser também precisa (#186)
 *
 * O checkout e o painel leem estas regras sem importar o geocodificador.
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

const dataEHoraDaEntrega = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

/** O início e o fim cabem no mesmo dia de entregas, em Lisboa. */
export function naJanelaDeEntrega(inicio: Date, ate: Date | null = null): boolean {
  const [dia, hora] = dataEHoraDaEntrega.format(inicio).split(" ");
  if (hora < `${HORARIO_ENTREGA.abre}:00` || hora > `${HORARIO_ENTREGA.fecha}:00`) return false;
  if (ate === null) return true;
  const [diaAte, horaAte] = dataEHoraDaEntrega.format(ate).split(" ");
  return ate > inicio && diaAte === dia && horaAte <= `${HORARIO_ENTREGA.fecha}:00`;
}

/** O fim que a gerente escreve pertence ao dia do início em Lisboa. */
export function fimDoIntervaloDeEntrega(inicio: Date, hora: string): Date {
  const [dia] = dataEHoraDaEntrega.format(inicio).split(" ");
  const [ano, mes, numero] = dia.split("-").map(Number);
  const [horas, minutos] = hora.split(":").map(Number);
  return new TZDate(ano, mes - 1, numero, horas, minutos, "Europe/Lisbon");
}

/** O fim acompanha o início quando a gerente muda a data de uma entrega aceite. */
export const fimDaEntregaReagendada = (anterior: Date, inicio: Date, ate: Date | null): Date | null =>
  ate === null ? null : new Date(ate.getTime() + inicio.getTime() - anterior.getTime());

/** A morada numa linha, para o balcão, a página e os emails. */
export const moradaNumaLinha = (morada: { rua: string; porta: string | null; codigoPostal: string; localidade: string }): string =>
  [morada.rua, morada.porta, `${morada.codigoPostal} ${morada.localidade}`].filter(Boolean).join(", ");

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
