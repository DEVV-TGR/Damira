"use client";

import { diaPorExtenso } from "@/lib/painel";
import { horaDeLisboa } from "@/lib/painel-ligacao";
import {
  eAvisoALoja,
  nomeDoEmail,
  oQueFazer,
  razaoDaFalha,
  type EmailFalhado,
  type EmailsArrumados,
  type PedidoDoEmail,
} from "@/lib/painel-emails";
import { telefoneArrumado } from "@/lib/telefone";
import { BOTAO } from "../balcao/comum";

/**
 * # Loja › Emails que não saíram (#119)
 *
 * O alerta da recuperação horária avisa **uma vez** de cada falha e remete para
 * aqui (`recuperacao-emails.md`): o histórico é deste ecrã. Três grupos, por
 * ordem do que pede à gerente:
 *
 * 1. **Não chegaram** — o site desistiu. É o único que pede uma ação: ligar ao
 *    cliente, que não sabe o que o email lhe ia dizer.
 * 2. **Ainda a tentar** — sai sozinho no próximo envio do site. Mostra-se para
 *    a gerente saber, quando um cliente ligar, que o email vem a caminho.
 * 3. **Não enviados de propósito**, fechado — já não faziam sentido (uma
 *    proposta mais nova saiu no lugar deles). Ficam para responder a «porque é
 *    que o cliente não recebeu aquele?».
 *
 * ⚠️ **Não há «Tentar outra vez».** Um email de que o site desistiu pode já ter
 * passado a janela de 24 horas do Resend contra repetições, ou ter sido recusado
 * pelo próprio serviço: repô-lo podia mandá-lo duas vezes, ou escrito com um
 * pedido que entretanto mudou. O remédio é o telefone. Um botão de repetir pede
 * regras próprias (`recuperacao-emails.md`: hoje não se repõem `tentativas`).
 */
export function EmailsFalhados({
  emails,
  onAbrir,
}: {
  emails: EmailsArrumados & { pedidos: Record<string, PedidoDoEmail> };
  onAbrir: (pedidoId: string) => void;
}) {
  const { desistiu, aTentar, deProposito, pedidos } = emails;

  if (desistiu.length === 0 && aTentar.length === 0 && deProposito.length === 0) {
    return (
      <p className="rounded-2xl border border-tinta/15 bg-papel p-8 text-tinta-suave">
        Todos os emails dos pedidos saíram. Quando um não sair, aparece aqui.
      </p>
    );
  }

  return (
    <div className="space-y-8">
      <p className="max-w-prose text-sm text-tinta-suave">
        «Saiu» quer dizer que o serviço de email o aceitou, não que chegou à caixa de entrada: um cliente que diz que
        não recebeu nada pode tê-lo no spam.
      </p>

      <Grupo
        titulo="Não chegaram"
        explicacao="O site desistiu de os enviar e não volta a tentar."
        vazio="Nenhum email ficou por enviar."
        linhas={desistiu}
        pedidos={pedidos}
        onAbrir={onAbrir}
        destaque
      />

      {aTentar.length > 0 && (
        <Grupo
          titulo="Ainda a tentar"
          explicacao="Falharam, mas o site volta a tentar no próximo envio. Se continuarem a falhar, passam para cima."
          linhas={aTentar}
          pedidos={pedidos}
          onAbrir={onAbrir}
        />
      )}

      {deProposito.length > 0 && (
        <details className="rounded-2xl border border-tinta/15 bg-papel p-4">
          <summary className="cursor-pointer font-semibold">Não enviados de propósito · {deProposito.length}</summary>
          <p className="mt-2 text-sm text-tinta-suave">
            Quando chegou a vez deles, já não faziam sentido. Não é preciso fazer nada.
          </p>
          <ul className="mt-3 divide-y divide-tinta/10">
            {deProposito.map((linha) => (
              <li key={linha.id} className="py-3 text-sm">
                <p className="font-semibold">{nomeDoEmail(linha.modelo)}</p>
                <p className="text-tinta-suave">{razaoDaFalha(linha.ultimoErro).texto}</p>
                <p className="mt-1 text-tinta-suave">
                  {linha.destinatario} · {quando(linha)} ·{" "}
                  <button type="button" onClick={() => onAbrir(linha.pedidoId)} className="underline underline-offset-4">
                    Abrir o pedido
                  </button>
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Grupo({
  titulo,
  explicacao,
  vazio,
  linhas,
  pedidos,
  onAbrir,
  destaque = false,
}: {
  titulo: string;
  explicacao: string;
  vazio?: string;
  linhas: EmailFalhado[];
  pedidos: Record<string, PedidoDoEmail>;
  onAbrir: (pedidoId: string) => void;
  destaque?: boolean;
}) {
  return (
    <section aria-label={titulo}>
      <h2 className="text-lg font-semibold">
        {titulo} · {linhas.length}
      </h2>
      <p className="text-sm text-tinta-suave">{explicacao}</p>
      {linhas.length === 0 && vazio ? (
        <p className="mt-3 rounded-2xl border border-tinta/15 bg-papel p-4 text-tinta-suave">{vazio}</p>
      ) : (
        <div className="mt-3 space-y-3">
          {linhas.map((linha) => {
            const pedido = pedidos[linha.pedidoId];
            const razao = razaoDaFalha(linha.ultimoErro);
            return (
              <article
                key={linha.id}
                className={`rounded-2xl bg-papel p-4 ${destaque ? "border-2 border-tijolo" : "border border-tinta/15"}`}
              >
                <h3 className="font-semibold">{nomeDoEmail(linha.modelo)}</h3>
                {/* A referência e o telefone não se partem a meio: lêem-se ao telefone, num telemóvel. */}
                <p className="text-sm [overflow-wrap:anywhere]">
                  Para {linha.destinatario}
                  {pedido && (
                    <>
                      {" · "}
                      <span className="whitespace-nowrap">{pedido.referencia}</span> · {pedido.cliente}
                    </>
                  )}
                  {pedido && !eAvisoALoja(linha.modelo) && (
                    <>
                      {" · "}
                      <span className="whitespace-nowrap">{telefoneArrumado(pedido.telefone)}</span>
                    </>
                  )}
                </p>
                <p className="mt-2 text-sm">{razao.texto}</p>
                {destaque && <p className="mt-1 text-sm font-semibold">{oQueFazer(linha)}</p>}
                <p className="mt-1 text-xs text-tinta-suave">
                  {linha.tentativas === 1 ? "1 tentativa" : `${linha.tentativas} tentativas`} · a última {quando(linha)}
                </p>
                <button
                  type="button"
                  onClick={() => onAbrir(linha.pedidoId)}
                  className={`${BOTAO} -ml-5 underline underline-offset-4`}
                >
                  Abrir o pedido
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

const quando = (linha: EmailFalhado): string => {
  const instante = linha.ultimaTentativaEm ?? linha.criadoEm;
  return `${diaPorExtenso(instante)}, às ${horaDeLisboa(instante)}`;
};
