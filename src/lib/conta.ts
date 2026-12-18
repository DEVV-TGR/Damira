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
 * conta suspensa (`CONTA_SUSPENSA`), o botão de entrar não aparece, `/entrar` e
 * `/conta` dão 404, e o cesto e o pedido continuam a funcionar exactamente como
 * antes — porque **a conta nunca foi obrigatória para encomendar** e não pode
 * passar a sê-lo.
 *
 * ## ⚠️ Isto lê-se no `build` e não a pedido
 *
 * As páginas são geradas estaticamente. `process.env` é lido quando o site é
 * construído, o que quer dizer que **ligar a conta obriga a um novo *deploy***.
 * É o preço de não ter renderização a pedido, e é um preço justo: as chaves não
 * mudam mais do que uma vez.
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
 * # ⚠️ A conta está suspensa até haver entrada a sério (decidido a 29/11/2026)
 *
 * A loja abre a 30/11 **sem conta de cliente**: sem o botão «Entrar», sem
 * `/entrar` e sem `/conta`. Encomendar nunca precisou de conta, por isso nada
 * mais muda — o cesto e a lista dos pedidos feitos neste browser (na
 * `/encomendas`) continuam como estão.
 *
 * Porquê: a demonstração não pode ir para o ar (ver `MODO_CONTA`), o código por
 * email (#120) não chegou a tempo, e o Google e o Facebook pedem o link da
 * política de privacidade, que ainda está com a advogada (#52). A conta pouco
 * dava a quem encomenda — preencher o nome e o email — e não valia o risco no
 * dia da abertura.
 *
 * **Suspensa e não apagada:** o código fica todo. Para a voltar a ligar, pôr
 * isto a `false`, rever as regras 2 e 3 de «A conta de cliente» no `AGENTS.md`
 * e fazer deploy. Com as chaves postas, entra-se com o Google ou o Facebook;
 * sem elas, volta a demonstração — que **não** pode estar no ar.
 *
 * ⚠️ **Desde a migração `0026` (02/12) não se liga só com isto.** O
 * `pedidos.conta_id` aponta para a tabela `contas`, e hoje a sessão leva o id do
 * Google: com a conta ligada antes de a entrada gravar a conta e pôr o id dela na
 * sessão, **todo o pedido de quem entrou era recusado pela base de dados**. A
 * conta volta no PR que faz as duas coisas (`base-de-dados.md` › As contas de
 * cliente).
 */
export const CONTA_SUSPENSA = true;

/**
 * Os fornecedores com chaves postas. ⚠️ Com a conta suspensa, nenhum — mesmo
 * que as chaves estejam na Vercel: senão a rota `/api/auth` continuava a deixar
 * entrar pelo Google quem soubesse o endereço, numa conta que o site já não
 * mostra.
 */
export const FORNECEDORES: Fornecedor[] = CONTA_SUSPENSA ? [] : [
  ...(definida(process.env.AUTH_GOOGLE_ID) &&
  definida(process.env.AUTH_GOOGLE_SECRET)
    ? (["google"] as const)
    : []),
  ...(definida(process.env.AUTH_FACEBOOK_ID) &&
  definida(process.env.AUTH_FACEBOOK_SECRET)
    ? (["facebook"] as const)
    : []),
];

/**
 * # Como é que a conta funciona nesta instalação
 *
 * Três hipóteses, e nunca duas ao mesmo tempo:
 *
 * - **`suspensa`** — a conta não aparece em lado nenhum (`CONTA_SUSPENSA`). É o
 *   modo da abertura da loja, e ganha às outras duas;
 * - **`fornecedores`** — há `AUTH_SECRET` e pelo menos um par de chaves. Entra-se
 *   com o Google ou o Facebook a sério, e a sessão é um JWT assinado num cookie;
 * - **`demonstracao`** — não há chaves. A conta existe na mesma, **só no
 *   browser**: escreve-se um nome e um email, e fica guardado no `localStorage`
 *   como o cesto e o histórico.
 *
 * ## ⚠️ Porque é que a demonstração existe, e porque é que não é uma mentira
 *
 * Porque **o cliente tem de ver a funcionalidade**, e criar um projeto no Google
 * Cloud e outro no Facebook Developers para mostrar um ecrã numa reunião é
 * trabalho e é uma conta em nome de alguém. Antes disto, a instalação sem
 * chaves — que é a que está no ar — escondia a conta por inteiro: ninguém via o
 * botão, o histórico não tinha onde aparecer, e a funcionalidade não existia
 * para quem a devia avaliar.
 *
 * O que a impede de ser uma mentira é **dizer o que é, no sítio onde alguém
 * escreve os seus dados**. A página de entrada, em demonstração, diz que não há
 * registo nem palavra-passe e que aquilo fica só neste browser. Um ecrã de
 * entrada que finge autenticar e não avisa é outra coisa — e essa não se faz.
 *
 * ## ⚠️ E é um bloqueador de lançamento
 *
 * No dia em que o site for para o ar a sério, ou entram chaves e o modo passa a
 * `fornecedores`, **ou a conta sai**. Publicar uma pastelaria com um ecrã de
 * entrada que não autentica ninguém é pior do que não ter conta nenhuma. Está na
 * lista do README e na #3.
 */
export type ModoConta = "fornecedores" | "demonstracao" | "suspensa";

/** `suspensa` ganha a tudo: ver `CONTA_SUSPENSA`. */
export const MODO_CONTA: ModoConta = CONTA_SUSPENSA
  ? "suspensa"
  : FORNECEDORES.length > 0 && definida(process.env.AUTH_SECRET)
    ? "fornecedores"
    : "demonstracao";

/**
 * Se o site mostra a conta. Só não mostra quando está suspensa: quem precisa de
 * saber *qual* dos modos usa o `MODO_CONTA`.
 */
export const CONTA_ATIVA = MODO_CONTA !== "suspensa";
