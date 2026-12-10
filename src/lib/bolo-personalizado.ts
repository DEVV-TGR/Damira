import { MINIMO_PESSOAS_BOLO, type CoberturaDoBolo, type EntradaBolo, type OpcaoBolo, type OpcaoComCoberturas, type OpcoesBolo } from "@/lib/dados/tipos";
import { URL_SITE } from "@/lib/site";

/**
 * # As regras do bolo personalizado
 *
 * O configurador (no browser) e o servidor usam **as mesmas funções**: o
 * configurador para mostrar só o que é possível, o servidor para recusar o que
 * não é (`bolos-personalizados.md` › Combinações). Por isso este ficheiro não
 * importa dados nenhuns — recebe as opções por argumento.
 *
 * A regra da casa, tal como veio no PDF: **a massa decide as coberturas**, e o
 * recheio, o «à volta» e o topping têm cada um a sua lista de coberturas. A
 * cobertura é o eixo: escolhida a massa, escolhe-se a cobertura, e é ela que
 * filtra o resto. A «Outras» do PDF antigo está expandida no JSON nas
 * coberturas que ela quer dizer (as 46 restantes do PDF «Todas as Coberturas»).
 */

/** As listas que dependem da cobertura, pela ordem do configurador. */
export const GRUPOS_DO_BOLO = ["recheios", "aVolta", "toppings"] as const;
export type GrupoDoBolo = (typeof GRUPOS_DO_BOLO)[number];

export const ativas = <T extends { ativa: boolean }>(lista: readonly T[]): T[] => lista.filter((o) => o.ativa);

/** As coberturas que a casa faz com esta massa, ligadas e pela ordem da casa. */
export function coberturasDaMassa(opcoes: OpcoesBolo, massaId: string | null): OpcaoBolo[] {
  const massa = opcoes.massas.find((m) => m.id === massaId && m.ativa);
  if (!massa) return [];
  return ativas(opcoes.coberturas).filter((c) => massa.coberturas.includes(c.id));
}

/** A restrição do produto junta-se à compatibilidade da casa, nunca a substitui. */
export function coberturasPermitidas(opcoes: OpcoesBolo, massaId: string | null, coberturaDoProduto: CoberturaDoBolo): OpcaoBolo[] {
  return coberturasDaMassa(opcoes, massaId).filter((c) =>
    coberturaDoProduto === null || (coberturaDoProduto === "outra"
      ? c.id !== "pasta-de-acucar" && c.id !== "butter-cream"
      : c.id === coberturaDoProduto),
  );
}

/** Uma massa sem cobertura possível deixava o cliente preso no passo seguinte. */
export function massasPermitidas(opcoes: OpcoesBolo, coberturaDoProduto: CoberturaDoBolo): OpcaoComCoberturas[] {
  return ativas(opcoes.massas).filter((m) => coberturasPermitidas(opcoes, m.id, coberturaDoProduto).length > 0);
}

/** As opções de uma lista que vão com esta cobertura. */
export function comCobertura(
  lista: readonly OpcaoComCoberturas[],
  coberturaId: string | null,
): OpcaoComCoberturas[] {
  if (!coberturaId) return [];
  return ativas(lista).filter((o) => o.coberturas.includes(coberturaId));
}

/**
 * Os toppings que podem ir **a mais**: os desta cobertura, sem o topping
 * principal e sem o que imprime a foto — esse tem regras próprias (a foto e a
 * autorização), e duas fotos impressas no mesmo bolo não é coisa que a casa
 * tenha dito que faz.
 */
export function toppingsExtraPossiveis(
  opcoes: OpcoesBolo,
  coberturaId: string | null,
  toppingId: string | null,
): OpcoesBolo["toppings"] {
  if (opcoes.toppingsExtra.maximo === 0 || !coberturaId) return [];
  return opcoes.toppings.filter(
    (t) =>
      t.ativa &&
      t.comoExtra &&
      t.coberturas.includes(coberturaId) &&
      t.id !== toppingId &&
      t.id !== opcoes.fotos.toppingQueImprime,
  );
}

/** Se este topping pede a foto para imprimir. */
export const imprimeFoto = (opcoes: OpcoesBolo, toppingId: string | null): boolean =>
  toppingId !== null && opcoes.fotos.toppingQueImprime === toppingId;

/**
 * Porque é que um bolo foi recusado. O nome é o do campo que falhou, para o
 * configurador o poder marcar.
 */
export type ErroBolo =
  | "pessoas"
  | "massa"
  | "cobertura"
  | "recheio"
  | "a-volta"
  | "topping"
  | "toppings-extra"
  | "fotos-referencia"
  | "foto-imprimir"
  | "autorizacao";

/**
 * Confere um bolo contra as opções da casa. `null` é válido.
 *
 * ⚠️ **Uma opção desligada é recusada** mesmo que o cesto a tenha guardado ontem:
 * a casa deixou de a fazer.
 */
export function validarBolo(
  opcoes: OpcoesBolo,
  escolha: EntradaBolo,
  coberturaDoProduto: CoberturaDoBolo = null,
  personalizavel = true,
): ErroBolo | null {
  if (escolha.pessoas === undefined || !Number.isSafeInteger(escolha.pessoas) || escolha.pessoas < MINIMO_PESSOAS_BOLO) {
    return "pessoas";
  }
  if (!personalizavel) {
    // O bolo da fotografia não aceita escolhas escondidas num cesto antigo ou adulterado.
    if (escolha.massaId !== null) return "massa";
    if (escolha.coberturaId !== null) return "cobertura";
    if (escolha.recheioId !== null) return "recheio";
    if (escolha.aVoltaId !== null) return "a-volta";
    if (escolha.toppingId !== null) return "topping";
    if ((escolha.toppingsExtra ?? []).length > 0) return "toppings-extra";
  } else {
    if (!massasPermitidas(opcoes, coberturaDoProduto).some((m) => m.id === escolha.massaId)) return "massa";
    if (!coberturasPermitidas(opcoes, escolha.massaId, coberturaDoProduto).some((c) => c.id === escolha.coberturaId)) return "cobertura";
    if (!comCobertura(opcoes.recheios, escolha.coberturaId).some((o) => o.id === escolha.recheioId)) return "recheio";
    if (!comCobertura(opcoes.aVolta, escolha.coberturaId).some((o) => o.id === escolha.aVoltaId)) return "a-volta";
    if (!comCobertura(opcoes.toppings, escolha.coberturaId).some((o) => o.id === escolha.toppingId)) return "topping";
    const extra = escolha.toppingsExtra ?? [];
    const possiveis = toppingsExtraPossiveis(opcoes, escolha.coberturaId, escolha.toppingId);
    if (
      extra.length > opcoes.toppingsExtra.maximo ||
      new Set(extra).size !== extra.length ||
      extra.some((id) => !possiveis.some((t) => t.id === id))
    ) {
      return "toppings-extra";
    }
  }

  const referencia = escolha.fotosReferencia;
  if (referencia.length > opcoes.fotos.referenciaMaximo || new Set(referencia).size !== referencia.length) {
    return "fotos-referencia";
  }
  /* A foto para imprimir é **opcional com qualquer topping** (26/11): o campo
     tem o seu nome, «Foto para imprimir no bolo», e não se confunde com as de
     referência. Com o topping que a imprime («Foto em folha de hóstia») é
     obrigatória — a cozinha não tem o que imprimir sem ela. */
  if (imprimeFoto(opcoes, escolha.toppingId) && escolha.fotoImprimir === null) return "foto-imprimir";
  if (escolha.fotoImprimir !== null && referencia.includes(escolha.fotoImprimir)) return "foto-imprimir";
  /* Sem a autorização, a foto de uma pessoa não se imprime (#52). */
  if (escolha.fotoImprimir !== null && !escolha.autorizaFoto) return "autorizacao";
  return null;
}

/** O nome de uma opção, desligadas incluídas: um pedido antigo continua a dizer o que se pediu. */
const nomeDe = (lista: readonly OpcaoBolo[], id: string | null): string | null =>
  lista.find((o) => o.id === id)?.nome ?? null;

/** Os rótulos de cada campo, na língua de quem lê. */
export type RotulosDoBolo = Record<
  "pessoas" | "massa" | "cobertura" | "recheio" | "aVolta" | "topping" | "toppingsExtra",
  string
>;

/**
 * O bolo escrito em linhas, «Massa: Red Velvet», pela ordem do configurador.
 * É o que vai no cesto, no email, no painel e no talão — sempre o mesmo texto.
 */
export function linhasDoBolo(opcoes: OpcoesBolo, escolha: EntradaBolo, rotulos: RotulosDoBolo): string[] {
  const pares: [string, string | null][] = [
    [rotulos.pessoas, escolha.pessoas === undefined ? null : String(escolha.pessoas)],
    [rotulos.massa, nomeDe(opcoes.massas, escolha.massaId)],
    [rotulos.cobertura, nomeDe(opcoes.coberturas, escolha.coberturaId)],
    [rotulos.recheio, nomeDe(opcoes.recheios, escolha.recheioId)],
    [rotulos.aVolta, nomeDe(opcoes.aVolta, escolha.aVoltaId)],
    [rotulos.topping, nomeDe(opcoes.toppings, escolha.toppingId)],
    [
      rotulos.toppingsExtra,
      (escolha.toppingsExtra ?? []).length > 0
        ? (escolha.toppingsExtra ?? []).map((id) => nomeDe(opcoes.toppings, id) ?? id).join(", ")
        : null,
    ],
  ];
  return pares.flatMap(([rotulo, nome]) => (nome ? [`${rotulo}: ${nome}`] : []));
}

/** Os rótulos em português: o email, o painel e o talão são para a casa. */
export const ROTULOS_PT: RotulosDoBolo = {
  pessoas: "Número de pessoas",
  massa: "Massa",
  cobertura: "Cobertura",
  recheio: "Recheio",
  aVolta: "À volta",
  topping: "Topping",
  toppingsExtra: "Toppings extra",
};

/**
 * O caminho de uma foto do bolo no site. As fotos não se mostram pelo endereço
 * do Blob: passam pela rota `/api/bolos/fotos`, que no modo de teste sem Blob as
 * lê da pasta temporária. As do pedido de exemplo já são caminhos do site.
 */
export const caminhoDaFotoDoBolo = (foto: string): string =>
  foto.startsWith("/") ? foto : `/api/bolos/fotos/${foto.replace(/^bolos\//, "")}`;

/** O mesmo, com o domínio: é o que vai no email. */
export const urlDaFotoDoBolo = (foto: string): string => `${URL_SITE}${caminhoDaFotoDoBolo(foto)}`;
