"use client";

import { TZDate } from "@date-fns/tz";
import { useId, useState, useTransition } from "react";
import { catalogoParaEdicao, guardarAlteracao, preverAlteracao } from "@/app/painel/acoes-balcao";
import type { EdicaoPedido, LinhaCesto, Pedido, Produto, IniciativaCancelamento } from "@/lib/dados/tipos";
import { diaDeLisboa } from "@/lib/painel";
import { FUSO } from "@/lib/horarios";
import { horaDeLisboa } from "@/lib/painel-ligacao";
import { formatarCent } from "@/lib/preco";
import { comecaPelaProcura, correspondeAProcura, paraPersonalizar } from "@/lib/vista";
import { perguntas } from "@/components/encomendas/Personalizar";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO, MENSAGENS, quantidade } from "./comum";
import { usePainel } from "../PainelAberto";

const CAMPO = "w-full rounded-lg border border-tinta/20 bg-papel p-2";
const AVISOS: Record<EdicaoPedido["avisos"][number]["tipo"], string> = {
  "tempo-producao": "Tempo de produção insuficiente",
  "dia-sem-encomenda": "Produto sem encomendas nesse dia",
  "esgotado-hoje": "Produto esgotado hoje",
  "minimo-loja": "Abaixo do mínimo da loja",
  "minimo-entrega": "Abaixo do mínimo de entrega",
  "entrega-gratis": "Rever a taxa de entrega com a gerente",
  "diferenca-a-acertar": "Há uma diferença a acertar com o cliente",
};

/**
 * Juntar um produto ao pedido: procura-se pelo nome, como na loja e nos Esgotados (pedido de
 * 18/12). Uma lista de setenta produtos num `<select>` obrigava a rolar até ao que se queria.
 * Procura o início das palavras (`correspondeAProcura`, em `vista.ts`): «t» encontra «Tarte» e
 * não «Croissant»; os que começam pelo que se escreveu vêm primeiro, e o resto por ordem
 * alfabética, como a lista de produtos do painel.
 */
function ProdutoNovo({ catalogo, juntar }: { catalogo: Produto[]; juntar: (linha: LinhaCesto) => void }) {
  const [id, setId] = useState("");
  const [procura, setProcura] = useState("");
  const idLista = useId();
  const vendaveis = catalogo.filter(p => !p.arquivado && !p.familiaOculta && !p.foraDeVenda && p.aVendaOnline && p.familia !== "medida" && p.variantes.some(v => v.ativa && v.precoCent !== null));
  const produto = vendaveis.find(p => p.id === id);
  const encontrados = vendaveis
    .filter(p => correspondeAProcura(p.nome.pt, procura))
    .sort((a, b) =>
      Number(comecaPelaProcura(b.nome.pt, procura)) - Number(comecaPelaProcura(a.nome.pt, procura)) ||
      a.nome.pt.localeCompare(b.nome.pt, "pt"));
  return (
    <div className="space-y-2 rounded-xl border border-tinta/15 p-3">
      {produto ? (
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">Juntar {produto.nome.pt}</p>
          <button type="button" className="underline" onClick={() => setId("")}>Trocar de produto</button>
        </div>
      ) : (
        <div role="search">
          <label className="block font-semibold" htmlFor={`${idLista}-procura`}>Juntar produto</label>
          <div className="relative mt-2">
            <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave">
              <circle cx="8.5" cy="8.5" r="5.75" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="m13 13 4.25 4.25" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input
              id={`${idLista}-procura`}
              type="search"
              value={procura}
              onChange={e => setProcura(e.target.value)}
              placeholder="Procurar pelo nome…"
              autoComplete="off"
              aria-controls={idLista}
              className={`${CAMPO} pl-10`}
            />
          </div>
          <ul id={idLista} aria-label="Produtos encontrados" className="mt-2 max-h-64 divide-y divide-tinta/10 overflow-y-auto rounded-lg border border-tinta/15">
            {encontrados.map(p => (
              <li key={p.id}>
                <button type="button" className="w-full px-3 py-2 text-left hover:bg-tinta/5" onClick={() => { setId(p.id); setProcura(""); }}>
                  {p.nome.pt}
                </button>
              </li>
            ))}
            {encontrados.length === 0 && <li className="px-3 py-2 text-tinta-suave">Nenhum produto com esse nome.</li>}
          </ul>
        </div>
      )}
      {produto && <Configurar key={produto.id} produto={produto} catalogo={catalogo} juntar={linha => { juntar(linha); setId(""); }} />}
    </div>
  );
}

function Configurar({ produto, catalogo, juntar }: { produto: Produto; catalogo: Produto[]; juntar: (linha: LinhaCesto) => void }) {
  const variantes = produto.variantes.filter(v => v.ativa && v.precoCent !== null);
  const [variante, setVariante] = useState(variantes[0].id);
  const [q, setQ] = useState(String(produto.quantidadeMinima));
  const [escolhas, setEscolhas] = useState<NonNullable<LinhaCesto["variancias"]>>([]);
  const [opcoes, setOpcoes] = useState<string[]>([]);
  const [extras, setExtras] = useState<Record<string, number>>({});
  const [notas, setNotas] = useState("");
  const composto = produto.tipo === "composto";
  const dados = paraPersonalizar(produto, catalogo);
  const questoes = perguntas(dados, variante, composto, "pt");
  return (
    <div className="space-y-2">
      <label className="block">Variante
        <select className={CAMPO} value={variante} onChange={e => { setVariante(e.target.value); setEscolhas([]); }}>
          {variantes.map(v => <option key={v.id} value={v.id}>{v.rotulo?.pt ?? "Única"}</option>)}
        </select>
      </label>
      <label className="block">Quantidade {produto.unidade === "kg" && produto.encomendaEm !== "un" ? "(kg)" : "(un.)"}
        <input className={CAMPO} type="number" min={produto.quantidadeMinima} step={produto.multiplo} value={q} onChange={e => setQ(e.target.value)} />
      </label>
      {questoes.map(p => {
        const igual = (v: NonNullable<LinhaCesto["variancias"]>[number]) => v.produtoId === p.produtoId && v.varianciaId === p.variancia.id;
        return <label key={`${p.produtoId}-${p.variancia.id}`} className="block">{p.titulo}
          <select className={CAMPO} value={escolhas.find(igual)?.escolhaId ?? ""} onChange={e => setEscolhas(v => [...v.filter(x => !igual(x)), ...(e.target.value ? [{ produtoId: p.produtoId, varianciaId: p.variancia.id, escolhaId: e.target.value }] : [])])}>
            <option value="">Escolher…</option>
            {p.variancia.escolhas.map(e => <option key={e.id} value={e.id}>{e.nome.pt}</option>)}
          </select>
        </label>;
      })}
      {!composto && dados.opcoes.map(o => <label key={o.id} className="flex items-center gap-2">
        <input type="checkbox" checked={opcoes.includes(o.id)} onChange={e => setOpcoes(v => e.target.checked ? [...v, o.id] : v.filter(id => id !== o.id))} /> Sem {o.nome.pt}
      </label>)}
      {!composto && dados.extras.map(e => <label key={e.id} className="block">Extra: {e.nome.pt}
        <input className={CAMPO} type="number" min={0} max={e.maximo} value={extras[e.id] ?? 0} onChange={ev => setExtras(v => ({ ...v, [e.id]: Number(ev.target.value) }))} />
      </label>)}
      <label className="block">Observações do produto<input className={CAMPO} maxLength={500} value={notas} onChange={e => setNotas(e.target.value)} /></label>
      <button type="button" className={BOTAO_SECUNDARIO} disabled={escolhas.length !== questoes.length || !q || +q <= 0} onClick={() => juntar({
        produtoId: produto.id, varianteId: variante, quantidade: +q, variancias: escolhas, opcoes,
        extras: Object.entries(extras).filter(([, n]) => n > 0).map(([id, quantidade]) => ({ id, quantidade })), notas: notas || null,
      })}>Juntar ao pedido</button>
    </div>
  );
}

export function EditarPedido({ pedido, onFeito, onFechar }: { pedido: Pedido; onFeito: (p: Pedido) => void; onFechar: () => void }) {
  const [original] = useState(pedido);
  const [quantidades, setQuantidades] = useState(() => original.linhas.map(l => String(l.quantidade)));
  const [novas, setNovas] = useState<LinhaCesto[]>([]);
  const [dia, setDia] = useState(diaDeLisboa(original.levantamentoEm));
  const [hora, setHora] = useState(horaDeLisboa(original.levantamentoEm).replace("h", ":"));
  const [catalogo, setCatalogo] = useState<Produto[] | null>(null);
  const [previsao, setPrevisao] = useState<EdicaoPedido | null>(null);
  const [iniciativa, setIniciativa] = useState<IniciativaCancelamento | null>(null);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const { ocupado } = usePainel();
  const entrada = () => {
    const [a, m, d] = dia.split("-").map(Number);
    const [h, min] = hora.split(":").map(Number);
    const levantamentoEm = dia === diaDeLisboa(original.levantamentoEm) && hora === horaDeLisboa(original.levantamentoEm).replace("h", ":")
      ? original.levantamentoEm.toISOString() : new TZDate(a, m - 1, d, h, min, FUSO).toISOString();
    return { versao: original.versao, levantamentoEm, linhas: [
      ...original.linhas.map((l, i) => ({ linhaId: l.posicao ?? i, quantidade: Number(quantidades[i]) })),
      ...novas.map(nova => ({ nova })),
    ] };
  };
  const executar = (gravar: boolean) => iniciar(async () => {
    const libertar = ocupado();
    setErro("");
    try {
      const dados = entrada();
      const resultado = gravar ? await guardarAlteracao(original.id, { ...dados, iniciativa }) : await preverAlteracao(original.id, dados);
      if (!resultado.ok) { setErro(MENSAGENS[resultado.erro]); return; }
      if (gravar) onFeito(resultado.valor.pedido);
      else setPrevisao(resultado.valor);
    } catch { setErro("Não foi possível concluir. Confirme a ligação e tente novamente."); }
    finally { libertar(); }
  });

  return <section className="mt-4 space-y-3 rounded-xl border-2 border-tijolo p-4" aria-label="Editar pedido">
    <h3 className="titulo-display text-xl">Editar pedido {original.referencia}</h3>
    {!previsao ? <>
      {original.linhas.map((l, i) => <div key={l.posicao ?? i} className="flex items-center gap-2">
        <label className="min-w-0 flex-1">{l.nome} {l.variante}<span className="block text-xs">{quantidade(l)} · {l.escolhas.join(", ")}</span></label>
        <input aria-label={`Quantidade de ${l.nome}`} className="w-24 rounded-lg border border-tinta/20 p-2" type="number" min={0} step="any" value={quantidades[i]} onChange={e => setQuantidades(q => q.map((v, j) => i === j ? e.target.value : v))} />
        <button type="button" className="underline" onClick={() => setQuantidades(q => q.map((v, j) => i === j ? "0" : v))}>Retirar</button>
      </div>)}
      {novas.map((l, i) => <div key={i} className="flex justify-between gap-2">
        <span>{l.quantidade} × {catalogo?.find(p => p.id === l.produtoId)?.nome.pt}</span>
        <button type="button" className="underline" onClick={() => setNovas(v => v.filter((_, j) => i !== j))}>Retirar</button>
      </div>)}
      {catalogo ? <ProdutoNovo catalogo={catalogo} juntar={linha => setNovas(v => [...v, linha])} /> :
        <button type="button" className={BOTAO_SECUNDARIO} disabled={pendente} onClick={() => iniciar(async () => {
          try { const r = await catalogoParaEdicao(); if (r.ok) setCatalogo(r.valor); else setErro(MENSAGENS[r.erro]); }
          catch { setErro("Não foi possível carregar o catálogo."); }
        })}>Juntar produtos</button>}
      <div className="grid grid-cols-2 gap-2">
        <label>{original.entrega ? "Dia da entrega" : "Dia de levantamento"}<input type="date" className={CAMPO} value={dia} onChange={e => setDia(e.target.value)} /></label>
        <label>Hora<input type="time" className={CAMPO} value={hora} onChange={e => setHora(e.target.value)} /></label>
      </div>
      <button type="button" className={BOTAO_PRINCIPAL} disabled={pendente || !dia || !hora || quantidades.some(q => q === "" || +q < 0)} onClick={() => executar(false)}>Rever alteração</button>
    </> : <>
      <p className="font-semibold">{previsao.mudou ? "Resumo atualizado" : "O pedido está igual."}</p>
      {previsao.pedido.linhas.map((l, i) => <p key={i}>{quantidade(l)} {l.nome} {l.variante} {l.escolhas.join(", ")}</p>)}
      <p>{diaDeLisboa(previsao.pedido.levantamentoEm)} · {horaDeLisboa(previsao.pedido.levantamentoEm)}</p>
      <p>Total conhecido: {formatarCent(original.totalCent,"pt")} → {formatarCent(previsao.pedido.totalCent,"pt")}</p>
      {previsao.avisos.map((a, i) => <p key={i} className="font-semibold text-tijolo">{AVISOS[a.tipo]}{a.produtoId ? ` (${catalogo?.find(p => p.id === a.produtoId)?.nome.pt ?? previsao.pedido.linhas.find(l => l.produtoId === a.produtoId)?.nome ?? a.produtoId})` : ""}{a.diferencaCent !== undefined ? ` · ${formatarCent(a.diferencaCent,"pt")}` : ""}</p>)}
      {previsao.mudou && <fieldset className="space-y-2">
        <legend className="font-semibold">De quem foi a iniciativa?</legend>
        {(["cliente","loja"] as const).map(v => <label key={v} className="flex gap-2"><input type="radio" checked={iniciativa === v} name={`iniciativa-edicao-${original.id}`} onChange={() => setIniciativa(v)} />{v === "cliente" ? "A pedido do cliente" : "Por iniciativa da loja"}</label>)}
      </fieldset>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BOTAO_SECUNDARIO} disabled={pendente} onClick={() => { setPrevisao(null); setIniciativa(null); }}>Voltar à edição</button>
        <button type="button" className={BOTAO_PRINCIPAL} disabled={pendente || !iniciativa || !previsao.mudou} onClick={() => executar(true)}>Guardar alteração</button>
      </div>
    </>}
    {erro && <p role="alert" className="text-tijolo font-semibold">{erro}</p>}
    <button type="button" className={BOTAO_SECUNDARIO} disabled={pendente} onClick={onFechar}>Fechar</button>
  </section>;
}
