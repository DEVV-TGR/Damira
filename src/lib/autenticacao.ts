import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Facebook from "next-auth/providers/facebook";
import { FORNECEDORES } from "./conta";
import { contasCliente } from "./contas";
import type { FornecedorConta } from "./contas/tipos";

/**
 * # Entrar com o Google ou o Facebook
 *
 * ## A sessão é um JWT; a conta, desde a `0020`, vive na base de dados
 *
 * A sessão é um **JWT assinado num cookie**, que é o que o `next-auth` faz
 * quando não lhe damos um adaptador. Não há tabela de sessões.
 *
 * ⚠️ **O dia em que a casa quis histórico chegou** (02/12/2026): a conta mostra
 * os pedidos e o estado de cada um, e guarda quem aceita receber campanhas
 * (`base-de-dados.md` › As contas de cliente). Por isso, **ao entrar, grava-se a
 * conta** (`contasCliente.entrar`), e o `sub` da sessão passa a ser **o id da
 * conta**, e não o do Google. É esse id que vai no `pedidos.conta_id`, que
 * aponta para `contas` desde a migração `0020`: com o id do Google, a base de
 * dados recusava o pedido.
 *
 * ⚠️ **Só entra quem tem o email confirmado pelo Google.** A conta mostra os
 * pedidos feitos com o mesmo email; um email por confirmar deixava ver os de
 * outra pessoa. O `signIn` recusa logo, antes de se gravar seja o que for.
 *
 * ## ⚠️ A conta nunca é obrigatória para encomendar
 *
 * É a regra que não se negoceia. Quem não quiser entrar encomenda na mesma, com
 * o mesmo formulário e o mesmo resultado: obrigar uma pessoa a criar conta para
 * pedir um bolo de anos numa pastelaria de bairro é pôr um balcão à frente da
 * porta. A conta é uma comodidade para quem volta, e mais nada.
 *
 * ## O que se guarda da pessoa
 *
 * O nome e o email que o fornecedor devolve — o mínimo do `profile` padrão. A
 * fotografia vem, e deita-se fora no `jwt`. **Não pedimos `scopes` nenhuns além disso**: nem contactos,
 * nem calendário, nem publicar seja o que for. Cada permissão a mais é um ecrã
 * de consentimento mais assustador, e a taxa de quem desiste sobe com ele.
 */
const fornecedores: NextAuthConfig["providers"] = [
  ...(FORNECEDORES.includes("google")
    ? [
        Google({
          clientId: process.env.AUTH_GOOGLE_ID,
          clientSecret: process.env.AUTH_GOOGLE_SECRET,
          /* `consent` só na primeira vez; nas seguintes o Google entra directo.
             Pedir consentimento a cada visita é o que faz uma pessoa desconfiar
             de um site que já usou. */
          authorization: {
            params: { prompt: "select_account", access_type: "online" },
          },
        }),
      ]
    : []),
  ...(FORNECEDORES.includes("facebook")
    ? [
        Facebook({
          clientId: process.env.AUTH_FACEBOOK_ID,
          clientSecret: process.env.AUTH_FACEBOOK_SECRET,
        }),
      ]
    : []),
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: fornecedores,
  /* ⚠️ Sem isto, o `next-auth` recusa-se a funcionar atrás do proxy da Vercel:
     o `Host` que chega não é o que ele espera e a devolução do Google morre com
     um erro de `UntrustedHost`. */
  trustHost: true,
  session: { strategy: "jwt" },
  pages: {
    /* A página de entrada é nossa e não a do `next-auth`. A dele é funcional e
       é cinzenta; esta tem a marca da casa e diz porque é que vale a pena. */
    signIn: "/entrar",
    error: "/entrar",
  },
  callbacks: {
    /** Só um email confirmado pelo fornecedor entra (ver acima). */
    signIn({ account, profile }) {
      if (!account) return false;
      return emailConfirmado(account.provider, profile);
    },
    /**
     * Ao entrar (só aí há `account`), grava a conta e troca o `sub` pelo id
     * dela. Nas leituras seguintes da sessão, o token já o traz e não se vai à
     * base de dados: a regra 6 (a base dorme) vale também para quem só navega.
     */
    async jwt({ token, account, profile }) {
      if (!account || !profile) return token;
      if (!contasCliente) throw new Error("[conta] entrar sem base de dados: a conta devia estar suspensa");
      const resultado = await contasCliente.entrar(
        {
          fornecedor: account.provider as FornecedorConta,
          sujeito: account.providerAccountId,
          email: typeof profile.email === "string" ? profile.email : null,
          emailVerificado: emailConfirmado(account.provider, profile),
          nome: typeof profile.name === "string" ? profile.name : null,
        },
        new Date(),
      );
      if (!resultado.ok) throw new Error(`[conta] entrada recusada: ${resultado.erro}`);
      token.sub = resultado.conta.id;
      token.email = resultado.conta.email;
      /* A fotografia do Google não se guarda nem se mostra: a política diz que
         recebemos o nome e o email, e o CSP (`img-src 'self'`) bloqueava-a. */
      token.picture = null;
      return token;
    },
    /**
     * ⚠️ **O `sub` do token vai para a sessão, e é isso que separa os cestos.**
     *
     * Sem um identificador estável, duas pessoas que usem o mesmo telemóvel
     * partilhavam o cesto — e a segunda encontrava o bolo da primeira já lá
     * dentro. Ver `chaveDoCesto` em `cesto.ts`. Desde a `0020` é o id da
     * conta, e é também o que o pedido grava em `conta_id`.
     */
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});

/**
 * Se o fornecedor garante que o email é desta pessoa. O Google diz
 * (`email_verified`); qualquer outro conta como não confirmado até se saber o
 * contrário — é por isso que o Facebook está fora dos `FORNECEDORES`.
 */
function emailConfirmado(fornecedor: string, perfil: unknown): boolean {
  if (fornecedor !== "google" || !perfil || typeof perfil !== "object") return false;
  return (perfil as { email_verified?: unknown }).email_verified === true;
}
