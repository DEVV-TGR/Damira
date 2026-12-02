"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { signIn } from "next-auth/react";
import type { Fornecedor } from "@/lib/conta";

/**
 * A entrada: um botão por fornecedor (hoje, só o Google).
 *
 * ## ⚠️ Para onde se volta depois de entrar
 *
 * Lê-se do `?voltar=` **no momento do clique** e não com o `useSearchParams`. O
 * gancho obrigava a página a ter uma fronteira de `Suspense` à volta para
 * continuar a ser gerada no `build` — uma complicação inteira para ler um
 * parâmetro que só interessa quando alguém carrega no botão.
 *
 * Sem `?voltar=`, vai-se para a conta: é lá que quem acabou de a criar responde
 * à pergunta das campanhas.
 *
 * E é validado: só se aceita um caminho que comece por uma barra e não por duas.
 * ⚠️ Sem isso, `?voltar=https://outro-sitio` fazia deste botão um
 * **redireccionador aberto** — alguém manda o link com o nome da Damira, a
 * pessoa entra, e sai noutro sítio qualquer a achar que ainda está aqui.
 */
const CAMINHO_SEGURO = /^\/(?!\/)/;

function paraOndeVoltar(): string {
  if (typeof window === "undefined") return "/conta";
  const pedido = new URLSearchParams(window.location.search).get("voltar");
  return pedido && CAMINHO_SEGURO.test(pedido) ? pedido : "/conta";
}

/* O endereço não muda enquanto a página está aberta: não há nada a que assinar. */
const semAssinatura = () => () => {};

export function Entrada({ fornecedores }: { fornecedores: Fornecedor[] }) {
  const t = useTranslations("conta");
  /* Qual deles está a meio, para desligar os botões e mostrar em qual se
     carregou. Um botão que não reage durante os dois segundos da redirecção é
     um botão em que se carrega outra vez. */
  const [aEntrar, setAEntrar] = useState<Fornecedor | null>(null);
  /* O `next-auth` volta aqui com `?error=` quando a entrada é recusada — sobretudo
     um email que o Google não confirmou. Lido depois de montar, pela mesma razão
     do `voltar`. */
  const recusada = useSyncExternalStore(
    semAssinatura,
    () => new URLSearchParams(window.location.search).has("error"),
    () => false,
  );

  return (
    <div className="grid gap-3">
      {recusada && (
        <p role="alert" className="rounded-xl border border-tijolo/30 bg-tijolo/5 px-5 py-4 text-sm">
          {t("recusada")}
        </p>
      )}
      {fornecedores.map((fornecedor) => (
        <button
          key={fornecedor}
          type="button"
          disabled={aEntrar !== null}
          onClick={() => {
            setAEntrar(fornecedor);
            void signIn(fornecedor, { callbackUrl: paraOndeVoltar() });
          }}
          className="premivel alvo-toque flex min-h-14 items-center justify-center gap-3 rounded-full border-2 border-tinta px-6 font-semibold hover:bg-tinta hover:text-papel disabled:opacity-60"
        >
          {aEntrar === fornecedor ? t("aEntrar") : t(`entrarCom.${fornecedor}`)}
        </button>
      ))}
    </div>
  );
}
