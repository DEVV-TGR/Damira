"use client";

import { useState } from "react";
import type { DiasSemEncomenda as Intervalo } from "@/lib/horarios";
import { diaDeLisboa } from "@/lib/painel";
import { BOTAO_SECUNDARIO } from "../balcao/comum";

const dataLegivel = (data: string) => data.split("-").reverse().join("/");
const numero = (valor: number) => new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 3 }).format(valor);

/* O que a gerente escreve no campo do mínimo: vazio é «sem mínimo», e um valor
   que não é um número positivo também — nunca se grava `0` nem `NaN`, que o
   esquema recusava e a gerente não percebia porquê. */
const lerMinimo = (texto: string): number | undefined => {
  const valor = Number(texto.replace(",", "."));
  return texto.trim() !== "" && Number.isFinite(valor) && valor > 0 ? valor : undefined;
};

const comMinimo = (dia: Intervalo, minimo: number | undefined): Intervalo =>
  minimo === undefined ? { de: dia.de, ate: dia.ate } : { de: dia.de, ate: dia.ate, minimo };

/**
 * Os dias em que o produto não se encomenda — ou, com um mínimo, em que só se
 * encomenda a partir dele (o bolo-rei no Natal, só a partir de 2 kg). O mínimo
 * conta por linha do cesto; o servidor volta a conferi-lo ao criar o pedido.
 */
export function DiasSemEncomenda({ dias, unidade, aoMudar }: {
  dias: readonly Intervalo[];
  unidade: "kg" | "un";
  aoMudar: (dias: Intervalo[]) => void;
}) {
  const [novo, setNovo] = useState({ de: "", ate: "", minimo: "" });
  const [emEdicao, setEmEdicao] = useState<{ indice: number; minimo: string } | null>(null);
  const [hoje] = useState(() => diaDeLisboa(new Date()));
  const campo = "mt-1 block min-h-12 w-full min-w-0 rounded-xl border border-tinta/20 bg-papel px-3 py-2";
  const sufixo = unidade === "kg" ? "kg" : "un.";
  const comUnidade = (valor: number) => `${numero(valor)} ${sufixo}`;
  return (
    <fieldset className="min-w-0 rounded-2xl border border-tinta/15 bg-papel p-4 sm:p-5">
      <legend className="px-1 text-base font-semibold">Dias em que não se encomenda</legend>
      <p className="text-sm text-tinta-suave">
        O produto continua no site, com uma nota. Sem mínimo, nestes dias não se pode escolher para levantar. Com mínimo,
        encomenda-se só a partir dessa quantidade. Os pedidos que já existem não mudam.
      </p>
      <ul className="mt-3 space-y-2">
        {dias.map((dia, i) => (
          <li key={`${dia.de}/${dia.ate}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="tabular-nums">{dataLegivel(dia.de)}{dia.ate !== dia.de ? ` a ${dataLegivel(dia.ate)}` : ""}</span>
            {emEdicao?.indice === i ? (
              <>
                <label className="flex items-center gap-2">
                  <span className="sr-only">Mínimo nestes dias</span>
                  <input
                    type="number" inputMode="decimal" min="0" step="any" autoFocus
                    value={emEdicao.minimo}
                    onChange={e => setEmEdicao({ indice: i, minimo: e.target.value })}
                    placeholder="sem mínimo"
                    className="min-h-12 w-28 rounded-xl border border-tinta/20 bg-papel px-3 py-2"
                  />
                  <span className="text-tinta-suave">{sufixo}</span>
                </label>
                <button type="button" className="min-h-12 px-3 font-semibold underline underline-offset-4" onClick={() => {
                  aoMudar(dias.map((d, j) => j === i ? comMinimo(d, lerMinimo(emEdicao.minimo)) : d));
                  setEmEdicao(null);
                }}>Guardar</button>
                <button type="button" className="min-h-12 px-3 underline underline-offset-4" onClick={() => setEmEdicao(null)}>Cancelar</button>
              </>
            ) : (
              <>
                <span className={dia.minimo === undefined ? "text-tinta-suave" : "font-semibold"}>
                  {dia.minimo === undefined ? "· não se encomenda" : `· só a partir de ${comUnidade(dia.minimo)}`}
                </span>
                {dia.ate < hoje && <span className="text-tinta-suave">já passou</span>}
                {/* Os dois juntos: a 320 px, soltos, o «Tirar» caía sozinho noutra linha. */}
                <span className="flex">
                  <button type="button" className="min-h-12 px-3 underline underline-offset-4"
                    onClick={() => setEmEdicao({ indice: i, minimo: dia.minimo === undefined ? "" : String(dia.minimo) })}>
                    Editar
                  </button>
                  <button type="button" onClick={() => { setEmEdicao(null); aoMudar(dias.filter((_, j) => j !== i)); }} className="min-h-12 px-3 underline underline-offset-4">Tirar</button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <label className="min-w-0 text-sm font-semibold">De<input type="date" value={novo.de} onChange={e => setNovo({ ...novo, de: e.target.value })} className={campo} /></label>
        <label className="min-w-0 text-sm font-semibold">Até <span className="font-normal text-tinta-suave">· opcional</span><input type="date" value={novo.ate} onChange={e => setNovo({ ...novo, ate: e.target.value })} className={campo} /></label>
        <label className="min-w-0 text-sm font-semibold">
          Mínimo <span className="font-normal text-tinta-suave">· opcional, {sufixo}</span>
          <input type="number" inputMode="decimal" min="0" step="any" placeholder="sem mínimo" value={novo.minimo}
            onChange={e => setNovo({ ...novo, minimo: e.target.value })} className={campo} />
        </label>
        <button type="button" disabled={!novo.de} className={BOTAO_SECUNDARIO} onClick={() => {
          const ate = novo.ate || novo.de;
          aoMudar([...dias, comMinimo({ de: novo.de, ate }, lerMinimo(novo.minimo))].sort((a, b) => a.de.localeCompare(b.de)));
          setNovo({ de: "", ate: "", minimo: "" });
          setEmEdicao(null);
        }}>Juntar</button>
      </div>
      <p className="mt-2 text-xs text-tinta-suave">
        Deixe «Até» vazio para marcar só um dia. Deixe o mínimo vazio para o produto não se encomendar nesses dias. As datas
        só mudam no site ao gravar o produto.
      </p>
    </fieldset>
  );
}
