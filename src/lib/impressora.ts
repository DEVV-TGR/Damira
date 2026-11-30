import type { Pedido } from "@/lib/dados/tipos";
import { type Fundo, type Linha, talaoDeCancelamento, talaoDoPedido } from "@/lib/talao";
import { emEposPrint, enderecoDoServico, envelopeSoap, lerResposta, type RespostaImpressora } from "@/lib/talao-epos";

/**
 * # Mandar o talão à impressora, do browser (`impressao.md`)
 *
 * A impressora da loja (TM-m30II base) não vai buscar talões ao servidor, e um
 * servidor na Vercel não chega à rede da loja: quem imprime é o aparelho do
 * balcão, que está no mesmo WiFi e fala com o IP dela. Serve o balcão (o talão
 * sai sozinho quando um pedido fica confirmado) e a página de teste.
 *
 * Sem dados nem `server-only`: corre no browser.
 */

/**
 * O fundo do talão a sério. `bloco` — só o «HOJE» invertido — até se ver o
 * talão inteiro a preto no papel: imprime mais devagar e pode manchar
 * (`impressao.md` › Decidido). Muda-se aqui, num sítio só.
 */
export const FUNDO_DO_TALAO: Fundo = "bloco";

/** O talão que um pedido leva agora: o de cancelamento, se foi cancelado; o da cozinha, nos outros. */
export const talaoPara = (pedido: Pedido, agora: Date): Linha[] =>
  pedido.estado === "cancelado"
    ? talaoDeCancelamento(pedido, { agora, fundo: FUNDO_DO_TALAO })
    : talaoDoPedido(pedido, { agora, fundo: FUNDO_DO_TALAO });

export type ResultadoNoBrowser = RespostaImpressora | { ok: false; codigo: "sem-ligacao-browser"; estado: null };

/**
 * Manda as linhas ao IP da impressora, no protocolo da página: numa página em
 * https o browser recusa http, e por isso a impressora tem de ter o https
 * ligado (e o certificado dela aceite uma vez no aparelho). `ok` só quando ela
 * responde que imprimiu — é isso que conta para o `impressoEm`.
 */
export async function imprimirNoBrowser(ip: string, linhas: Linha[]): Promise<ResultadoNoBrowser> {
  const protocolo = location.protocol === "https:" ? "https" : "http";
  try {
    const resposta = await fetch(enderecoDoServico(ip.trim(), protocolo), {
      method: "POST",
      /* Os mesmos cabeçalhos que o `epos-print.js` da Epson manda. */
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        "If-Modified-Since": "Thu, 01 Jan 1970 00:00:00 GMT",
        SOAPAction: '""',
      },
      body: envelopeSoap(emEposPrint(linhas)),
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
    return lerResposta(await resposta.text());
  } catch {
    return { ok: false, codigo: "sem-ligacao-browser", estado: null };
  }
}

/** O que cada código quer dizer, em português de balcão. */
export const ERROS_DA_IMPRESSORA: Record<string, string> = {
  EPTR_COVER_OPEN: "A tampa da impressora está aberta.",
  EPTR_REC_EMPTY: "A impressora está sem papel.",
  EX_TIMEOUT: "A impressora não respondeu a tempo.",
  DeviceNotFound: "A impressora diz que não encontra o dispositivo «local_printer».",
  SchemaError: "A impressora não percebeu o talão (SchemaError).",
  "sem-ligacao-browser":
    "Não chegou à impressora. Confirmar que este aparelho está no WiFi da loja e que a impressora está ligada. Se for a primeira vez neste aparelho: o certificado da impressora aceite neste browser e a autorização de rede local dada ao Chrome (impressao.md).",
};

export const descreverFalha = (r: { codigo: string; estado: string | null }): string =>
  `${ERROS_DA_IMPRESSORA[r.codigo] ?? `Erro ${r.codigo}`}${r.estado ? ` (estado ${r.estado})` : ""}`;
