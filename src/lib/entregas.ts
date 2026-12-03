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

/**
 * **O valor mínimo para entregar: 20 €** (o Tomás, a 01/12, a pedido da casa: ninguém leva
 * uma cookie a casa). Substitui o «não há valor mínimo» de 30/11. Vale só para a entrega; o
 * levantamento continua sem mínimo, a não ser o da loja (`valorMinimoCent`), que a gerente
 * define no painel e é outra coisa.
 *
 * Vive aqui e não na base de dados pela mesma razão do raio (`RAIO_ENTREGA_M`): é uma regra
 * da casa que muda raramente, e mudá-la é um deploy, sem migração. Está neste ficheiro e não
 * no `zona-entrega.ts` porque o checkout também a lê, e o browser não importa o mapa.
 */
export const MINIMO_ENTREGA_CENT = 2_000;

/**
 * Quanto falta a um cesto para poder ser entregue, em cêntimos; `0` é que já pode.
 *
 * ⚠️ Conta o **subtotal, a preço normal, antes do desconto** — como o mínimo da loja: 21,60 €
 * de produtos entregam-se, mesmo que se paguem 19,44 €. A taxa de entrega não conta.
 *
 * ⚠️ **Com uma linha por orçar, não falta nada.** O único produto assim é o bolo
 * personalizado, que nunca sai por menos de 20 € (a casa, 01/12); e a parte conhecida não diz
 * quanto o pedido vai custar. Quem decide é a gerente, ao orçamentar.
 *
 * Quem recusa é o servidor (`conferirPedido`); o checkout usa a mesma conta para desligar a
 * opção antes de a pessoa escrever a morada (e diz só o mínimo, não quanto falta).
 */
export const faltaParaEntregarCent = ({ subtotalCent, semPreco }: { subtotalCent: number; semPreco: number }): number =>
  semPreco > 0 ? 0 : Math.max(0, MINIMO_ENTREGA_CENT - subtotalCent);

/**
 * **A entrega é grátis a partir de 100 € em produtos** (a Andreia no F3, e o Tomás a 02/12).
 * Conta como o mínimo de cima: o **subtotal a preço normal, antes do desconto**, sem a taxa.
 *
 * ⚠️ Não se decide no checkout, decide-se **quando a gerente responde**. Toda a entrega passa
 * por ela, e só então o preço fica fechado: um bolo personalizado não tem preço quando se
 * encomenda, e dois deles podem passar os 100 € só no orçamento. Por isso a regra vive no
 * `planearResposta`, que recusa uma taxa acima de zero, e o painel tranca o campo.
 *
 * Abaixo dos 100 € nada muda: a gerente põe a taxa, e pode pôr zero se quiser oferecer.
 */
export const ENTREGA_GRATIS_CENT = 10_000;

/** Se um pedido com este subtotal (a preço normal, antes do desconto) tem a entrega grátis. */
export const entregaGratis = (subtotalCent: number): boolean => subtotalCent >= ENTREGA_GRATIS_CENT;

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
