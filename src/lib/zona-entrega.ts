import { FORMATO_CODIGO_POSTAL } from "@/lib/dados/tipos";

/**
 * # A zona de entrega: se uma morada fica dentro do raio da loja (#186)
 *
 * A política diz que a entrega está «sujeita à disponibilidade e a orçamento», e quem
 * decide a sério é a gerente, ao responder. Isto é **o primeiro filtro**, no servidor:
 * uma morada fora do raio nem chega a ser pedido, e uma que não se consegue situar
 * também não — o cliente fica com o levantamento, sem perder o cesto.
 *
 * Aqui não há rede: o geocodificador (`geocodificador.ts`) entra como argumento, e a
 * decisão sobre o que ele devolve é pura, para se provar sem depender de um serviço de
 * fora.
 */

/**
 * A porta da loja: o pino da «Confeitaria Damira» no Google Maps (lido a 29/11/2026).
 * O OpenStreetMap conhece a rua mas não o número 155, e o ponto dele fica ~40 m ao lado.
 * ⚠️ Mede-se tudo a partir daqui: se a loja mudar, muda isto.
 */
export const PORTA_DA_LOJA: Ponto = { lat: 41.2184876, lon: -8.5527949 };

/**
 * O raio da entrega, em metros, em linha reta (a Andreia: 6 km, a 26/11 e outra vez a 29/11).
 * Inclusivo: 6 000 m entram, 6 001 m não. Vive aqui e não na base de dados, porque é uma
 * regra da casa e muda sem migração (`base-de-dados.md` › A entrega ao domicílio).
 *
 * ⚠️ Por fechar com ela (29/11): disse «inclui Maia, Valongo e Rio Tinto», mas a Maia não
 * cabe toda. A praça da Câmara da Maia fica **em cima da linha** (5 971 a 6 044 m, consoante
 * o troço), e o norte do concelho fica fora (Castêlo da Maia ~7,3 km, Moreira ~8,5). Valongo
 * (~5,5) e Rio Tinto (~3,8) cabem.
 */
export const RAIO_ENTREGA_M = 6000;

/**
 * **O interruptor das entregas ao domicílio** (#186). Desligado, a compra recusa
 * qualquer pedido de entrega (`entrega-indisponivel`) e o levantamento continua.
 *
 * ⚠️ A fronteira já cria a entrega (etapa 3) e a gerente já a orçamenta, com o aceite
 * a contar o prazo da transferência (etapa 4). Falta a transferência recebida, o
 * cancelamento por falta de pagamento, o ecrã da resposta com a taxa e os emails do
 * #185 com o IBAN: ligar isto antes dava um orçamento que a gerente não consegue
 * escrever e um aceite sem os dados para pagar. Liga-se no PR que fechar o percurso
 * inteiro, depois dos cenários 13 e 14 do `fluxo-do-pedido.md`.
 */
export const ENTREGAS_ATIVAS = false;

/** Os limites da morada, os mesmos do formulário (#185). */
export const LIMITES_MORADA = { rua: 160, porta: 24, codigoPostal: 8, localidade: 100 } as const;

export type Ponto = { lat: number; lon: number };

/** Um retângulo de latitudes e longitudes: a área que o geocodificador diz cobrir. */
export type Caixa = { sul: number; norte: number; oeste: number; este: number };

export type MoradaEntrega = {
  rua: string;
  porta: string | null;
  codigoPostal: string;
  localidade: string;
};

/** A morada numa linha, como num envelope: «Rua…, 2.º esq., 4445-397 Ermesinde». Para os emails e o painel. */
export const moradaNumaLinha = (morada: MoradaEntrega): string =>
  [morada.rua, morada.porta, `${morada.codigoPostal} ${morada.localidade}`].filter(Boolean).join(", ");

/**
 * Um candidato devolvido pelo geocodificador. `exato` é quando ele encontrou a porta
 * (o número da casa); sem ela, o ponto é o meio de uma rua, de um código postal ou de uma
 * localidade, e só a `caixa` diz até onde aquilo vai.
 */
export type Candidato = {
  ponto: Ponto;
  caixa: Caixa | null;
  exato: boolean;
  /** O código postal do sítio encontrado, quando o geocodificador o sabe. */
  codigoPostal: string | null;
};

/** O que o geocodificador devolve: os candidatos, ou que não conseguiu responder. */
export type RespostaGeocodificador = { ok: true; candidatos: Candidato[] } | { ok: false };

export type Geocodificar = (morada: MoradaEntrega) => Promise<RespostaGeocodificador>;

/**
 * O veredicto, com os três casos de «não» separados (#186): fora do raio, morada que não
 * se consegue situar, e o serviço em baixo. Cada um tem a sua mensagem — dizer «fora da
 * zona» a quem escreveu mal o código postal, ou a quem apanhou o serviço em baixo, era
 * mandar embora um cliente que podia ser servido.
 */
export type ZonaDeEntrega =
  | { tipo: "dentro"; distanciaM: number }
  | { tipo: "fora"; distanciaM: number }
  | { tipo: "inconclusiva"; motivo: "sem-resultado" | "codigo-postal" | "ambigua" | "imprecisa" }
  | { tipo: "falha-servico" }
  | { tipo: "morada-invalida"; campo: keyof MoradaEntrega };

const RAIO_DA_TERRA_M = 6_371_008.8;
const radianos = (graus: number) => (graus * Math.PI) / 180;

/** A distância em linha reta (pela superfície da Terra, fórmula de *haversine*), em metros. */
export function distanciaM(a: Ponto, b: Ponto): number {
  const dLat = radianos(b.lat - a.lat);
  const dLon = radianos(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radianos(a.lat)) * Math.cos(radianos(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO_DA_TERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Se uma distância cabe no raio. ⚠️ Compara-se o valor exato, **sem arredondar antes**
 * (#186): arredondado ao metro, 6 000,4 m passava a 6 000 e entrava.
 */
export const dentroDoRaio = (distancia: number, raio = RAIO_ENTREGA_M) => distancia <= raio;

/**
 * Onde fica uma área em relação ao raio: toda dentro, toda fora, ou a cavalo da linha.
 * O ponto mais longe de um retângulo é um dos cantos; o mais perto é o próprio ponto da
 * loja, se estiver lá dentro, ou o ponto do retângulo mais chegado a ele.
 */
function situarCaixa(caixa: Caixa, raio: number): "dentro" | "fora" | "a-cavalo" {
  const cantos: Ponto[] = [
    { lat: caixa.sul, lon: caixa.oeste },
    { lat: caixa.sul, lon: caixa.este },
    { lat: caixa.norte, lon: caixa.oeste },
    { lat: caixa.norte, lon: caixa.este },
  ];
  const maisLonge = Math.max(...cantos.map((canto) => distanciaM(PORTA_DA_LOJA, canto)));
  const maisPerto = distanciaM(PORTA_DA_LOJA, {
    lat: Math.min(Math.max(PORTA_DA_LOJA.lat, caixa.sul), caixa.norte),
    lon: Math.min(Math.max(PORTA_DA_LOJA.lon, caixa.oeste), caixa.este),
  });
  if (dentroDoRaio(maisLonge, raio)) return "dentro";
  if (!dentroDoRaio(maisPerto, raio)) return "fora";
  return "a-cavalo";
}

/**
 * Onde fica um candidato. Com a porta encontrada, conta o ponto. Sem ela, conta a área
 * inteira: uma rua comprida, ou um código postal, pode começar a 5 km e acabar a 7, e o
 * meio dela não diz de que lado fica a casa do cliente.
 */
function situar(candidato: Candidato, raio: number): "dentro" | "fora" | "a-cavalo" {
  if (candidato.exato || candidato.caixa === null) {
    return dentroDoRaio(distanciaM(PORTA_DA_LOJA, candidato.ponto), raio) ? "dentro" : "fora";
  }
  return situarCaixa(candidato.caixa, raio);
}

/** Os quatro primeiros algarismos: a zona do código postal (`4445` em `4445-397`). */
const zonaPostal = (codigo: string) => codigo.replace(/\D/g, "").slice(0, 4);

/**
 * O veredicto sobre o que o geocodificador encontrou. Puro: sem rede e sem relógio.
 *
 * 1. **Código postal.** Um candidato cuja zona postal não é a que o cliente escreveu é
 *    outra rua com o mesmo nome noutra terra, e sai. Se saírem todos, é inconclusiva.
 * 2. **A porta primeiro.** Havendo candidatos com o número da casa, só esses contam.
 * 3. **Ambígua.** Se os candidatos que ficam não concordam (um dentro e outro fora), não
 *    se escolhe por eles.
 * 4. **Imprecisa.** Sem a porta, uma área a cavalo do limite não decide.
 *
 * A distância devolvida é a do primeiro candidato que ficou (o mais relevante para o
 * geocodificador), para a gerente a ver no painel.
 */
export function avaliarCandidatos(
  candidatos: readonly Candidato[],
  morada: Pick<MoradaEntrega, "codigoPostal">,
  raio = RAIO_ENTREGA_M,
): ZonaDeEntrega {
  if (candidatos.length === 0) return { tipo: "inconclusiva", motivo: "sem-resultado" };

  const zona = zonaPostal(morada.codigoPostal);
  const daZona = candidatos.filter((c) => c.codigoPostal === null || zonaPostal(c.codigoPostal) === zona);
  if (daZona.length === 0) return { tipo: "inconclusiva", motivo: "codigo-postal" };

  const exatos = daZona.filter((c) => c.exato);
  const contam = exatos.length > 0 ? exatos : daZona;
  const situacoes = new Set(contam.map((c) => situar(c, raio)));

  if (situacoes.has("dentro") && situacoes.has("fora")) return { tipo: "inconclusiva", motivo: "ambigua" };
  if (situacoes.has("a-cavalo")) return { tipo: "inconclusiva", motivo: "imprecisa" };

  const distancia = distanciaM(PORTA_DA_LOJA, contam[0].ponto);
  return situacoes.has("dentro") ? { tipo: "dentro", distanciaM: distancia } : { tipo: "fora", distanciaM: distancia };
}

/**
 * A morada como chega do formulário, limpa e conferida — ou o primeiro campo errado.
 * O browser também confere, mas quem decide é o servidor: o formulário só ajuda.
 */
export function lerMorada(
  bruta: Partial<Record<keyof MoradaEntrega, unknown>>,
): { ok: true; morada: MoradaEntrega } | { ok: false; campo: keyof MoradaEntrega } {
  const texto = (valor: unknown) => (typeof valor === "string" ? valor.replace(/\s+/g, " ").trim() : "");
  const rua = texto(bruta.rua);
  const porta = texto(bruta.porta);
  const codigoPostal = texto(bruta.codigoPostal);
  const localidade = texto(bruta.localidade);

  if (rua.length === 0 || rua.length > LIMITES_MORADA.rua) return { ok: false, campo: "rua" };
  if (porta.length > LIMITES_MORADA.porta) return { ok: false, campo: "porta" };
  if (!FORMATO_CODIGO_POSTAL.test(codigoPostal)) return { ok: false, campo: "codigoPostal" };
  if (localidade.length === 0 || localidade.length > LIMITES_MORADA.localidade) return { ok: false, campo: "localidade" };

  return { ok: true, morada: { rua, porta: porta.length > 0 ? porta : null, codigoPostal, localidade } };
}

/**
 * A morada de uma entrega, do formulário ao veredicto: confere os campos, pergunta ao
 * geocodificador e decide. É o que a fronteira chama antes de criar o pedido.
 */
export async function avaliarMorada(
  bruta: Partial<Record<keyof MoradaEntrega, unknown>>,
  geocodificar: Geocodificar,
  raio = RAIO_ENTREGA_M,
): Promise<{ morada: MoradaEntrega | null; zona: ZonaDeEntrega }> {
  const lida = lerMorada(bruta);
  if (!lida.ok) return { morada: null, zona: { tipo: "morada-invalida", campo: lida.campo } };
  const resposta = await geocodificar(lida.morada);
  if (!resposta.ok) return { morada: lida.morada, zona: { tipo: "falha-servico" } };
  return { morada: lida.morada, zona: avaliarCandidatos(resposta.candidatos, lida.morada, raio) };
}
