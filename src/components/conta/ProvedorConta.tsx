"use client";

import { createContext, useContext, useMemo } from "react";
import { SessionProvider, useSession, signOut } from "next-auth/react";
import type { ModoConta } from "@/lib/conta";

/**
 * # A conta, do lado do cliente
 *
 * ## ⚠️ Porque não se usa o `useSession` directamente em lado nenhum
 *
 * Porque **o `useSession` atira** quando não há `SessionProvider` por cima, e
 * com a conta suspensa não há: não se monta o `next-auth` nem se faz pedido
 * nenhum ao `/api/auth/session`. Um `useSession` espalhado por cinco componentes
 * dava cinco ecrãs brancos nessa instalação.
 *
 * Este contexto é a camada que absorve isso: responde sempre, com o mesmo
 * feitio. Quem o usa não tem de saber de nada disto.
 *
 * ## ⚠️ E é o cliente que vai buscar a sessão, não o servidor
 *
 * De propósito. Ler a sessão no servidor obrigava **todas as páginas** a passar
 * de estáticas a dinâmicas, porque quem lê cookies não pode ser gerado no
 * `build`. Trocávamos a página inicial inteira — que é um cartaz com rolagem
 * conduzida e vive de ser servida instantaneamente — por um nome no canto
 * superior direito. O nome aparece um instante depois; a página aparece já.
 *
 * A exceção é a página da conta, que lê a sessão no servidor: mostra pedidos, e
 * esses só se dão a quem o servidor confirmou que entrou.
 */
export type Utilizador = {
  id: string | null;
  nome: string | null;
  email: string | null;
  imagem: string | null;
};

type Conta = {
  /** Se a conta está ligada. Ver `conta.ts`. */
  modo: ModoConta;
  /** `null` enquanto carrega e quando ninguém entrou. */
  utilizador: Utilizador | null;
  /** `true` enquanto a sessão está a ser lida — para não piscar o botão. */
  aCarregar: boolean;
  sair: () => void;
};

/**
 * A conta suspensa: ninguém entrou, nem pode entrar, e não há nada a carregar.
 *
 * ⚠️ **A conta de demonstração que ficou guardada nalguns browsers
 * (`damira:conta-demonstracao`) não se lê.** A demonstração saiu: lê-la
 * separava o cesto dessa pessoa numa chave de uma conta que já não existe.
 */
const SUSPENSA: Conta = {
  modo: "suspensa",
  utilizador: null,
  aCarregar: false,
  sair: () => {},
};

const ContextoConta = createContext<Conta>(SUSPENSA);

/** Nunca atira e nunca devolve `undefined`. É esse o ponto. */
export const useConta = (): Conta => useContext(ContextoConta);

export function ProvedorConta({ modo, children }: { modo: ModoConta; children: React.ReactNode }) {
  if (modo === "suspensa") {
    return <ContextoConta.Provider value={SUSPENSA}>{children}</ContextoConta.Provider>;
  }
  return (
    <SessionProvider>
      <PonteFornecedores>{children}</PonteFornecedores>
    </SessionProvider>
  );
}

/**
 * A tradução do que o `next-auth` devolve para o que o site usa.
 *
 * Fica num componente à parte porque o `useSession` **tem** de estar dentro do
 * `SessionProvider`, e o `ProvedorConta` é justamente quem decide se ele existe.
 */
function PonteFornecedores({ children }: { children: React.ReactNode }) {
  const { data: sessao, status } = useSession();

  const valor = useMemo<Conta>(
    () => ({
      modo: "fornecedores",
      aCarregar: status === "loading",
      sair: () => void signOut({ callbackUrl: "/" }),
      utilizador: sessao?.user
        ? {
            id: sessao.user.id ?? null,
            nome: sessao.user.name ?? null,
            email: sessao.user.email ?? null,
            imagem: sessao.user.image ?? null,
          }
        : null,
    }),
    [sessao, status],
  );

  return <ContextoConta.Provider value={valor}>{children}</ContextoConta.Provider>;
}
