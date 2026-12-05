/**
 * # A conta de cliente: o que está ligado, e o que acontece quando não está
 *
 * Este ficheiro **não importa o `next-auth`** de propósito. É lido pelo layout,
 * que é um componente de servidor gerado no `build`, e pelo `autenticacao.ts`,
 * que é o que fala com os fornecedores. Se aqui entrasse a biblioteca, metade
 * do site passava a arrastá-la — e um componente de cliente que a importasse
 * por engano rebentava o `build` com um erro que não diz o que se passou.
 *
 * ## ⚠️ Sem conta, o site não se parte
 *
 * **Uma funcionalidade que não está pronta esconde-se, não avaria.** Com a
 * conta suspensa, o botão de entrar não aparece, `/entrar` e `/conta` dão 404,
 * e o cesto e o pedido continuam a funcionar exactamente como antes — porque
 * **a conta nunca foi obrigatória para encomendar** e não pode passar a sê-lo.
 *
 * ## ⚠️ Isto lê-se no `build` e não a pedido
 *
 * `process.env` é lido quando o site é construído, o que quer dizer que **ligar
 * a conta obriga a um novo *deploy***.
 */
import type { FORNECEDORES_CONTA } from "@/lib/dados/tipos";

const definida = (valor: string | undefined): boolean =>
  typeof valor === "string" && valor.trim().length > 0;

/**
 * Os fornecedores de identidade. A lista vive em `FORNECEDORES_CONTA`, que o
 * `CHECK` da base de dados usa: escrita duas vezes, separava-se no dia em que
 * entrasse outro. O `import type` não leva o `tipos.ts` para o browser.
 */
export type Fornecedor = (typeof FORNECEDORES_CONTA)[number];

/**
 * # ⚠️ A conta só liga com tudo o que ela precisa, e com o interruptor
 *
 * Esteve suspensa desde a abertura (29/11/2026). Volta com histórico e
 * campanhas (decidido a 02/12, `base-de-dados.md` › As contas de cliente), e
 * liga-se quando **as quatro** coisas estão na Vercel:
 *
 * - **`CONTA_CLIENTE=1`**, o interruptor. É ele que deixa pôr as chaves sem a
 *   conta aparecer no site antes de a política de privacidade falar dela (#52):
 *   o Google pede o link dessa política, e ela ainda diz que não há conta;
 * - **`DATABASE_URL`**: a conta lê os pedidos e grava as campanhas na base de
 *   dados. ⚠️ Sem ela não há conta nenhuma — a demonstração no browser, que
 *   havia antes, **saiu**: não sabia dos pedidos, e uma conta que mostra
 *   histórico não pode inventar um;
 * - **`AUTH_SECRET`**, que assina o cookie da sessão;
 * - **as chaves do Google** (`AUTH_GOOGLE_ID` e `AUTH_GOOGLE_SECRET`).
 *
 * Faltando uma, fica suspensa, em silêncio. Nunca meia ligada.
 */
const LIGADA =
  process.env.CONTA_CLIENTE === "1" &&
  definida(process.env.DATABASE_URL) &&
  definida(process.env.AUTH_SECRET);

/**
 * Os fornecedores com chaves postas. Só o Google, por agora.
 *
 * ⚠️ **O Facebook fica de fora até se saber se o email vem confirmado.** A conta
 * mostra os pedidos feitos com o mesmo email, e só se entra com um email que o
 * fornecedor garante (`src/lib/contas/bd.ts`). O Google diz-o
 * (`email_verified`); o Facebook não diz. O código do `autenticacao.ts` já o
 * conhece: entra aqui no dia em que essa pergunta tiver resposta.
 *
 * ⚠️ Com a conta suspensa, nenhum — mesmo com as chaves na Vercel: senão a rota
 * `/api/auth` deixava entrar pelo Google quem soubesse o endereço, numa conta
 * que o site não mostra.
 */
export const FORNECEDORES: Fornecedor[] =
  LIGADA && definida(process.env.AUTH_GOOGLE_ID) && definida(process.env.AUTH_GOOGLE_SECRET) ? ["google"] : [];

/** Se a conta está desligada. Ver acima o que a liga. */
export const CONTA_SUSPENSA = FORNECEDORES.length === 0;

/**
 * Como é que a conta funciona nesta instalação: entra-se com o Google e a
 * sessão é um JWT assinado num cookie, ou não há conta.
 */
export type ModoConta = "fornecedores" | "suspensa";

export const MODO_CONTA: ModoConta = CONTA_SUSPENSA ? "suspensa" : "fornecedores";

/** Se o site mostra a conta. */
export const CONTA_ATIVA = MODO_CONTA !== "suspensa";
