import "server-only";
import { z } from "zod";
import type { Candidato, Geocodificar, MoradaEntrega, RespostaGeocodificador } from "@/lib/zona-entrega";

/**
 * # O geocodificador: de uma morada a um ponto no mapa (#186)
 *
 * Usa o Nominatim, o serviço público do OpenStreetMap: não pede conta nem chave, e com
 * as poucas entregas por dia de uma pastelaria fica muito abaixo do limite dele. Escolhido
 * para a abertura (29/11); a troca por um serviço pago (o do Google conhece mais números
 * de porta) é trocar esta função, porque a decisão vive em `zona-entrega.ts` e só recebe
 * um `Geocodificar`.
 *
 * As regras de uso do Nominatim que isto cumpre
 * (https://operations.osmfoundation.org/policies/nominatim/):
 * - **no máximo um pedido por segundo**, e por isso uma morada faz até três pedidos em
 *   fila, nunca em paralelo;
 * - **identifica-se** com um `User-Agent` próprio e o endereço do site;
 * - **nada de pedidos em massa**: só se pergunta quando um cliente envia uma entrega.
 *
 * ⚠️ **A morada do cliente vai para um serviço de fora.** Não se guarda em cache nem se
 * escreve nos registos: um erro regista o estado HTTP, nunca a morada. A política de
 * privacidade tem de o dizer (#136).
 */

/** Quanto se espera pelo Nominatim antes de dizer ao cliente que o serviço falhou. */
const ESPERA_MAXIMA_MS = 4000;

/** O intervalo mínimo entre dois pedidos desta instância (a regra diz um por segundo). */
const INTERVALO_MS = 1100;

const ENDERECO = "https://nominatim.openstreetmap.org/search";

/* O que se lê da resposta. O resto ignora-se, e uma resposta com outra forma é uma
   falha do serviço — não se adivinha um ponto a partir dela. */
const Numero = z.string().regex(/^-?\d+(\.\d+)?$/).transform(Number);
const EsquemaResultado = z.object({
  lat: Numero,
  lon: Numero,
  boundingbox: z.tuple([Numero, Numero, Numero, Numero]).optional(),
  address: z.object({ house_number: z.string().optional(), postcode: z.string().optional() }).optional(),
});
const EsquemaResposta = z.array(EsquemaResultado);

/** O número de porta, do campo como o cliente o escreve: «12», «12A», «12, 3.º esq.». «s/n» não tem. */
export const numeroDePorta = (porta: string | null) => porta?.match(/^\s*(\d+[A-Za-z]?)\b/)?.[1] ?? null;

type Opcoes = {
  fetch?: typeof fetch;
  esperar?: (ms: number) => Promise<void>;
  agora?: () => number;
};

let ultimoPedidoEm = 0;

/**
 * Os pedidos a fazer, do mais preciso para o mais largo, e só se avança quando o anterior
 * não encontrou nada: com o número da porta; só com a rua; só com o código postal e a
 * localidade (uma rua nova que o mapa ainda não tem — e aí só decide se a área inteira
 * couber num dos lados do raio).
 */
function pesquisas(morada: MoradaEntrega): URLSearchParams[] {
  const comuns = { country: "Portugal", countrycodes: "pt", format: "jsonv2", addressdetails: "1", limit: "5" };
  const numero = numeroDePorta(morada.porta);
  const lista: Record<string, string>[] = [];
  if (numero) {
    lista.push({ ...comuns, street: `${numero} ${morada.rua}`, postalcode: morada.codigoPostal, city: morada.localidade });
  }
  lista.push({ ...comuns, street: morada.rua, postalcode: morada.codigoPostal, city: morada.localidade });
  lista.push({ ...comuns, postalcode: morada.codigoPostal, city: morada.localidade });
  return lista.map((p) => new URLSearchParams(p));
}

const paraCandidato = (r: z.infer<typeof EsquemaResultado>): Candidato => ({
  ponto: { lat: r.lat, lon: r.lon },
  /* O Nominatim dá a caixa como [sul, norte, oeste, este]. */
  caixa: r.boundingbox
    ? { sul: r.boundingbox[0], norte: r.boundingbox[1], oeste: r.boundingbox[2], este: r.boundingbox[3] }
    : null,
  exato: Boolean(r.address?.house_number),
  codigoPostal: r.address?.postcode ?? null,
});

/** Um pedido ao Nominatim, com a espera da regra e o tempo máximo. `null` é falha do serviço. */
async function perguntar(parametros: URLSearchParams, opcoes: Required<Opcoes>): Promise<Candidato[] | null> {
  const falta = ultimoPedidoEm + INTERVALO_MS - opcoes.agora();
  if (falta > 0) await opcoes.esperar(falta);
  ultimoPedidoEm = opcoes.agora();

  const site = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    const resposta = await opcoes.fetch(`${ENDERECO}?${parametros}`, {
      headers: {
        "User-Agent": `encomendas-online/1.0${site ? ` (+${site})` : ""}`,
        "Accept-Language": "pt-PT,pt",
        ...(site && { Referer: site }),
      },
      /* Nunca em cache: é a morada de uma pessoa, e uma resposta guardada podia servir a outra. */
      cache: "no-store",
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
    });
    if (!resposta.ok) {
      console.error("[entregas] o geocodificador respondeu com erro", { estado: resposta.status });
      return null;
    }
    const lida = EsquemaResposta.safeParse(await resposta.json());
    if (!lida.success) {
      console.error("[entregas] o geocodificador respondeu com outra forma");
      return null;
    }
    return lida.data.map(paraCandidato);
  } catch (erro) {
    /* O tempo esgotado e a rede em baixo chegam aqui. Regista-se o tipo, não a morada. */
    console.error("[entregas] o geocodificador não respondeu", { erro: (erro as Error)?.name });
    return null;
  }
}

/** A morada no mapa: os candidatos do primeiro pedido que encontrar alguma coisa. */
export function criarGeocodificador(opcoes: Opcoes = {}): Geocodificar {
  const completas: Required<Opcoes> = {
    fetch: opcoes.fetch ?? fetch,
    esperar: opcoes.esperar ?? ((ms) => new Promise((resolver) => setTimeout(resolver, ms))),
    agora: opcoes.agora ?? Date.now,
  };
  return async (morada): Promise<RespostaGeocodificador> => {
    for (const parametros of pesquisas(morada)) {
      const candidatos = await perguntar(parametros, completas);
      if (candidatos === null) return { ok: false };
      if (candidatos.length > 0) return { ok: true, candidatos };
    }
    return { ok: true, candidatos: [] };
  };
}

export const geocodificar = criarGeocodificador();
