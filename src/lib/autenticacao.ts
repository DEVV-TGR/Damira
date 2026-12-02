import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Facebook from "next-auth/providers/facebook";
import { FORNECEDORES } from "./conta";

/**
 * # Entrar com o Google ou o Facebook
 *
 * ## A sessão é um JWT; a conta, desde a `0020`, vive na base de dados
 *
 * A sessão é um **JWT assinado num cookie**, que é o que o `next-auth` faz
 * quando não lhe damos um adaptador. Não há tabela de sessões.
 *
 * ⚠️ **O dia em que a casa quis histórico chegou** (02/12/2026): a conta passa a
 * mostrar os pedidos e o estado de cada um, e a guardar quem aceita receber
 * campanhas. As tabelas `contas`, `contas_identidades` e
 * `consentimentos_marketing` existem desde a migração `0020`, mas **este
 * ficheiro ainda não as usa**: o PR que liga a entrada grava a conta ao entrar e
 * põe o id dela na sessão, em vez do id do Google (`base-de-dados.md` › As
 * contas de cliente). Até lá, a conta continua suspensa (`CONTA_SUSPENSA`).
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
 * O nome, o email e a fotografia que o fornecedor devolve — o mínimo do
 * `profile` padrão. **Não pedimos `scopes` nenhuns além disso**: nem contactos,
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
    /**
     * ⚠️ **O `sub` do token vai para a sessão, e é isso que separa os cestos.**
     *
     * Sem um identificador estável, duas pessoas que usem o mesmo telemóvel
     * partilhavam o cesto — e a segunda encontrava o bolo da primeira já lá
     * dentro. Ver `chaveDoCesto` em `cesto.ts`.
     */
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});
