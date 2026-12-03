"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { gravarFamilias } from "@/app/painel/acoes-gestao";
import type { EntradaFamilias, Familia, Produto } from "@/lib/dados/tipos";
import { moverNaLista } from "@/lib/ordenar";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO, MENSAGENS } from "../balcao/comum";
import { Ajuda } from "../Ajuda";
import { ExemploLoja } from "../ExemploLoja";

/**
 * # Famílias e categorias (pedido de 26/11)
 *
 * Um sítio só para a gerente arrumar a `/encomendas`: **as famílias pela ordem
 * em que aparecem** — Kit Festas, Bolo e mesa decorada, Boxes, Da carta,
 * Natal… — e, dentro de cada uma, **as categorias pela ordem dela**. Cria
 * famílias e categorias, muda-lhes o nome, passa uma categoria para outra
 * família (os produtos vão com ela) e apaga as que estão vazias. Substitui a
 * «Ordem das categorias» (#87), que só ordenava as da carta.
 *
 * - **Subir e descer, e não arrastar**, pela mesma razão da #87: arrastar num
 *   telemóvel briga com a rolagem, não se faz com o teclado e pede uma
 *   biblioteca.
 * - **Tudo num rascunho, gravado de uma vez.** Um toque a mais não mexe na loja
 *   de ninguém, e a gravação é a árvore inteira (`EsquemaFamilias`): o servidor
 *   confere-a toda, e nunca fica meia gravada.
 * - **Apagar tudo, mas os produtos nunca ficam sem sítio** (27/11). Uma
 *   categoria ou família com produtos apaga-se, e ao lado aparece «A apagar ao
 *   gravar», onde a gerente escolhe para que categoria passam os produtos de
 *   cada uma (arquivados incluídos). Sem destino, o «Gravar» não se liga, e o
 *   servidor recusa na mesma (`EsquemaFamilias` › `destinos`).
 * - **Os produtos escolhem a categoria no editor** («Onde aparece na loja»):
 *   aqui não se mexe em produtos.
 * - ⚠️ **Uma família ou categoria vazia não aparece na loja.** O Natal criado
 *   hoje só se vê no site quando tiver o primeiro produto. Diz-se ao lado.
 */

type SeccaoRascunho = { chave: string; id?: string; nome: string };
type CategoriaRascunho = { chave: string; id?: string; nome: string; seccoes: SeccaoRascunho[] };
type FamiliaRascunho = { chave: string; id?: string; nome: string; oculta: boolean; categorias: CategoriaRascunho[] };

const paraRascunho = (familias: Familia[]): FamiliaRascunho[] =>
  familias.map((f) => ({
    chave: f.id,
    id: f.id,
    nome: f.nome.pt,
    oculta: f.oculta === true,
    categorias: f.categorias.map((c) => ({
      chave: c.id,
      id: c.id,
      nome: c.nome.pt,
      seccoes: c.seccoes.map((x) => ({ chave: x.id, id: x.id, nome: x.nome.pt })),
    })),
  }));

/* O que vai para o servidor: só ids e nomes, e o destino dos produtos das que
   saem. A chave é do browser. */
const paraEntrada = (rascunho: FamiliaRascunho[], destinos: Record<string, string> = {}): EntradaFamilias => ({
  familias: rascunho.map((f) => ({
    ...(f.id ? { id: f.id } : {}),
    nome: f.nome.trim(),
    oculta: f.oculta,
    categorias: f.categorias.map((c) => ({
      ...(c.id ? { id: c.id } : {}),
      nome: c.nome.trim(),
      seccoes: c.seccoes.map((x) => ({ ...(x.id ? { id: x.id } : {}), nome: x.nome.trim() })),
    })),
  })),
  ...(Object.keys(destinos).length > 0 ? { destinos } : {}),
});

const assinatura = (rascunho: FamiliaRascunho[]) => JSON.stringify(paraEntrada(rascunho));

export function FamiliasCategorias({ familias, produtos }: { familias: Familia[]; produtos: Produto[] }) {
  const router = useRouter();
  const ids = useId();
  const [gravada, setGravada] = useState(() => paraRascunho(familias));
  const [rascunho, setRascunho] = useState(() => paraRascunho(familias));
  /* ⚠️ Como na «Ordem das categorias»: o painel faz `router.refresh` a cada
     pedido novo, e cada volta traz uma lista nova com o mesmo conteúdo.
     Compara-se o conteúdo, e o rascunho só se substitui se não houver nada por
     gravar. */
  const doServidor = assinatura(paraRascunho(familias));
  const [base, setBase] = useState(doServidor);
  const mudou = assinatura(rascunho) !== assinatura(gravada);
  if (base !== doServidor) {
    setBase(doServidor);
    setGravada(paraRascunho(familias));
    if (!mudou) setRascunho(paraRascunho(familias));
  }

  const [anuncio, setAnuncio] = useState("");
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const [aGravar, iniciar] = useTransition();
  const [novaFamilia, setNovaFamilia] = useState("");
  const [novasCategorias, setNovasCategorias] = useState<Record<string, string>>({});
  const [novasSeccoes, setNovasSeccoes] = useState<Record<string, string>>({});
  const contador = useRef(0);
  const novaChave = () => `nova-${++contador.current}`;
  /* Para onde vão os produtos de cada categoria apagada: id → id. */
  const [destinos, setDestinos] = useState<Record<string, string>>({});

  /* Arquivados incluídos: uma categoria com um produto arquivado também não se
     apaga (a chave estrangeira não deixa). */
  const quantos = (categoriaId: string | undefined) =>
    categoriaId === undefined ? 0 : produtos.filter((p) => p.categoriaId === categoriaId).length;
  /* O que a `/encomendas` mostra: os das encomendas e os da carta à venda online
     (`familiasDaLoja`). Contar os outros dizia «95 no site» onde há 70. */
  const quantosNaLoja = (categoriaId: string | undefined) =>
    categoriaId === undefined
      ? 0
      : produtos.filter(
          (p) => p.categoriaId === categoriaId && !p.arquivado && (p.origem === "encomendas" || p.aVendaOnline),
        ).length;
  const contar = (n: number) => (n === 1 ? "1 produto" : `${n} produtos`);

  const mudar = (novo: FamiliaRascunho[], aviso: string) => {
    setRascunho(novo);
    setMensagem(null);
    setAnuncio(aviso);
  };

  const mudarFamilia = (chave: string, mudanca: (f: FamiliaRascunho) => FamiliaRascunho) =>
    rascunho.map((f) => (f.chave === chave ? mudanca(f) : f));

  const juntarFamilia = () => {
    const nome = novaFamilia.trim();
    if (!nome) return;
    mudar([...rascunho, { chave: novaChave(), nome, oculta: false, categorias: [] }], `Família “${nome}” juntada no fim.`);
    setNovaFamilia("");
  };

  const juntarCategoria = (familia: FamiliaRascunho) => {
    const nome = (novasCategorias[familia.chave] ?? "").trim();
    if (!nome) return;
    mudar(
      mudarFamilia(familia.chave, (f) => ({ ...f, categorias: [...f.categorias, { chave: novaChave(), nome, seccoes: [] }] })),
      `Categoria “${nome}” juntada a ${familia.nome}.`,
    );
    setNovasCategorias((atuais) => ({ ...atuais, [familia.chave]: "" }));
  };

  /* As secções de uma categoria, mudadas no rascunho. */
  const mudarSeccoes = (
    familia: FamiliaRascunho,
    categoria: CategoriaRascunho,
    mudanca: (seccoes: SeccaoRascunho[]) => SeccaoRascunho[],
  ) =>
    mudarFamilia(familia.chave, (f) => ({
      ...f,
      categorias: f.categorias.map((c) => (c.chave === categoria.chave ? { ...c, seccoes: mudanca(c.seccoes) } : c)),
    }));
  const juntarSeccao = (familia: FamiliaRascunho, categoria: CategoriaRascunho) => {
    const nome = (novasSeccoes[categoria.chave] ?? "").trim();
    if (!nome) return;
    mudar(
      mudarSeccoes(familia, categoria, (seccoes) => [...seccoes, { chave: novaChave(), nome }]),
      `Secção “${nome}” juntada a ${categoria.nome}.`,
    );
    setNovasSeccoes((atuais) => ({ ...atuais, [categoria.chave]: "" }));
  };
  const naSeccao = (seccaoId: string | undefined) =>
    seccaoId === undefined ? 0 : produtos.filter((p) => p.seccaoId === seccaoId).length;

  const passarCategoria = (de: FamiliaRascunho, categoria: CategoriaRascunho, para: string) => {
    const destino = rascunho.find((f) => f.chave === para);
    if (!destino) return;
    mudar(
      rascunho.map((f) =>
        f.chave === de.chave
          ? { ...f, categorias: f.categorias.filter((c) => c.chave !== categoria.chave) }
          : f.chave === para
            ? { ...f, categorias: [...f.categorias, categoria] }
            : f,
      ),
      `${categoria.nome} passou para ${destino.nome}, no fim.`,
    );
  };

  /* As que saem ao gravar: as gravadas que já não estão no rascunho — apagadas
     sozinhas ou com a família. Sai-se da conta, e não de uma lista à parte:
     o «Desfazer» e o «Passar para» não a deixam desacertada. */
  const noRascunho = new Set(rascunho.flatMap((f) => f.categorias.flatMap((c) => (c.id ? [c.id] : []))));
  const aApagar = gravada.flatMap((f) =>
    f.categorias.filter((c) => c.id && !noRascunho.has(c.id)).map((c) => ({ ...c, id: c.id!, familia: f.nome })),
  );
  const comProdutos = aApagar.filter((c) => quantos(c.id) > 0);
  /* Só uma que já existe e que fica pode receber produtos: uma nova ainda não tem id. */
  const destinosPossiveis = rascunho.flatMap((f) =>
    f.categorias.flatMap((c) => (c.id ? [{ id: c.id, rotulo: `${f.nome} · ${c.nome}` }] : [])),
  );
  const destinosValidos = Object.fromEntries(
    comProdutos.flatMap((c) =>
      destinos[c.id] && destinosPossiveis.some((d) => d.id === destinos[c.id]) ? [[c.id, destinos[c.id]]] : [],
    ),
  );
  const semDestino = comProdutos.filter((c) => !destinosValidos[c.id]);

  /* Os nomes repetidos recusa-os o servidor; aqui avisa-se antes, ao lado. */
  const repetido = (nomes: string[], nome: string) =>
    nomes.filter((n) => n.trim().toLocaleLowerCase("pt") === nome.trim().toLocaleLowerCase("pt")).length > 1;
  const nomesFamilias = rascunho.map((f) => f.nome);
  const problema =
    rascunho.some((f) => !f.nome.trim() || f.categorias.some((c) => !c.nome.trim() || c.seccoes.some((x) => !x.nome.trim())))
      ? "Há um nome em branco."
      : rascunho.some((f) => repetido(nomesFamilias, f.nome))
        ? "Há duas famílias com o mesmo nome."
        : rascunho.some((f) => f.categorias.some((c) => repetido(f.categorias.map((x) => x.nome), c.nome)))
          ? "Há duas categorias com o mesmo nome na mesma família."
          : rascunho.some((f) =>
                f.categorias.some((c) => c.seccoes.some((x) => repetido(c.seccoes.map((y) => y.nome), x.nome))),
              )
            ? "Há duas secções com o mesmo nome na mesma categoria."
          : semDestino.length > 0
            ? "Escolha para onde vão os produtos das categorias a apagar."
            : null;

  const gravar = () =>
    iniciar(async () => {
      const resultado = await gravarFamilias(paraEntrada(rascunho, destinosValidos));
      if (resultado.ok) {
        const nova = paraRascunho(resultado.valor);
        setGravada(nova);
        setRascunho(nova);
        setDestinos({});
        setMensagem({ ok: true, texto: "Gravado." });
        setAnuncio("Famílias e categorias gravadas.");
        router.refresh();
      } else {
        const texto =
          resultado.erro === "dados-invalidos"
            ? "Não foi possível gravar: há um nome repetido, ou uma categoria apagada sem sítio para os produtos. Tente outra vez."
            : MENSAGENS[resultado.erro];
        setMensagem({ ok: false, texto });
        setAnuncio(texto);
      }
    });

  const botao =
    "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-tinta/20 bg-papel text-lg disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tijolo";
  const campo =
    "min-h-11 w-full min-w-0 rounded-xl border border-tinta/25 bg-papel px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tijolo";
  const pequeno = "text-sm font-semibold text-tijolo underline-offset-2 hover:underline disabled:opacity-40";

  return (
    <section aria-labelledby={`${ids}-titulo`} className="rounded-2xl border border-tinta/15 bg-papel p-5">
      <h3 id={`${ids}-titulo`} className="titulo-display text-xl">
        Famílias, categorias e secções
      </h3>
      <p className="mt-2 max-w-[62ch] text-tinta-suave">
        Como a página das encomendas se arruma, de cima para baixo. A ordem daqui é a do site; os produtos ficam sempre
        por ordem alfabética. Cada produto escolhe a categoria e a secção no editor (“Todos os produtos”).{" "}
        <strong>Uma família, categoria ou secção sem produtos não aparece no site.</strong>
      </p>
      {/* As três ajudas com o desenho da loja (27/11): um nome solto não diz onde
          aquilo cai na página. */}
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
        <li className="flex items-center gap-1.5">
          Família
          <Ajuda titulo="Família">
            O nível de cima: um título grande na página, e um link no topo e no menu “Catálogo”. Ex.: Kit Festas, Da
            carta, Natal.
            <ExemploLoja realce="familia" />
          </Ajuda>
        </li>
        <li aria-hidden className="text-tinta-suave">›</li>
        <li className="flex items-center gap-1.5">
          Categoria
          <Ajuda titulo="Categoria">
            Dentro de uma família, agrupa os produtos com um título que fica colado no topo enquanto se desce. Ex.: em Da
            carta, Doces e Salgados.
            <ExemploLoja realce="categoria" />
          </Ajuda>
        </li>
        <li aria-hidden className="text-tinta-suave">›</li>
        <li className="flex items-center gap-1.5">
          Secção <span className="font-normal text-tinta-suave">(opcional)</span>
          <Ajuda titulo="Secção">
            Divide uma categoria. Ex.: em Doces, Da casa e Vegan. Apagar uma secção não tira os produtos do site: ficam na
            categoria, sem secção.
            <ExemploLoja realce="seccao" />
          </Ajuda>
        </li>
      </ul>

      <ol className="mt-5 space-y-4">
        {rascunho.map((familia, i) => {
          const naLoja = familia.categorias.reduce((soma, c) => soma + quantosNaLoja(c.id), 0);
          return (
            /* O olhinho fechado (ponto 45): a família fica à vista no painel,
               esbatida, para se perceber que está oculta — e o texto diz-o,
               para não depender só da cor. */
            <li
              key={familia.chave}
              className={`rounded-2xl border p-3 transition-opacity sm:p-4 ${
                familia.oculta ? "border-dashed border-tinta/25 bg-tinta/[0.04] opacity-55" : "border-tinta/15"
              }`}
            >
              {/* ⚠️ No telemóvel as setas descem para baixo do nome: lado a lado,
                  a 320 px, o nome ficava com quatro letras à vista. */}
              <div className="flex flex-wrap items-center gap-2">
                <span aria-hidden className="w-6 shrink-0 text-right tabular-nums text-tinta-suave">
                  {i + 1}
                </span>
                <label className="sr-only" htmlFor={`${ids}-f-${familia.chave}`}>
                  Nome da família {i + 1}
                </label>
                <input
                  id={`${ids}-f-${familia.chave}`}
                  value={familia.nome}
                  maxLength={60}
                  onChange={(e) => {
                    setRascunho(mudarFamilia(familia.chave, (f) => ({ ...f, nome: e.target.value })));
                    setMensagem(null);
                  }}
                  className={`${campo} titulo-display grow basis-40 text-lg`}
                />
                <span className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      mudar(
                        mudarFamilia(familia.chave, (f) => ({ ...f, oculta: !f.oculta })),
                        familia.oculta
                          ? `${familia.nome} volta a aparecer no site depois de gravar.`
                          : `${familia.nome} sai do site depois de gravar.`,
                      )
                    }
                    disabled={aGravar}
                    aria-pressed={familia.oculta}
                    aria-label={familia.oculta ? `Mostrar a família ${familia.nome} no site` : `Ocultar a família ${familia.nome} do site`}
                    title={familia.oculta ? "Mostrar no site" : "Ocultar do site"}
                    className={botao}
                  >
                    <Olho aberto={!familia.oculta} />
                  </button>
                  <button
                    type="button"
                    onClick={() => mudar(moverNaLista(rascunho, i, -1), `${familia.nome} passou para ${i}.º lugar.`)}
                    disabled={i === 0 || aGravar}
                    aria-label={`Subir a família ${familia.nome}`}
                    className={botao}
                  >
                    <span aria-hidden>↑</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => mudar(moverNaLista(rascunho, i, 1), `${familia.nome} passou para ${i + 2}.º lugar.`)}
                    disabled={i === rascunho.length - 1 || aGravar}
                    aria-label={`Descer a família ${familia.nome}`}
                    className={botao}
                  >
                    <span aria-hidden>↓</span>
                  </button>
                </span>
              </div>
              <p className="mt-1 pl-8 text-sm text-tinta-suave">
                {familia.oculta
                  ? `Oculta: não aparece no site${naLoja > 0 ? `, e ${contar(naLoja)} não se encomenda${naLoja === 1 ? "" : "m"}` : ""}.`
                  : naLoja === 0
                    ? "Sem produtos - ainda não aparece no site."
                    : `${contar(naLoja)} no site.`}
                {!familia.id && " Nova, por gravar."}
              </p>

              <ol className="mt-3 divide-y divide-tinta/10 rounded-xl border border-tinta/10 pl-0 sm:ml-8">
                {familia.categorias.map((categoria, j) => {
                  const n = quantos(categoria.id);
                  return (
                    <li key={categoria.chave} className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="sr-only" htmlFor={`${ids}-c-${categoria.chave}`}>
                          Nome da categoria {j + 1} de {familia.nome}
                        </label>
                        <input
                          id={`${ids}-c-${categoria.chave}`}
                          value={categoria.nome}
                          maxLength={60}
                          onChange={(e) => {
                            setRascunho(
                              mudarFamilia(familia.chave, (f) => ({
                                ...f,
                                categorias: f.categorias.map((c) =>
                                  c.chave === categoria.chave ? { ...c, nome: e.target.value } : c,
                                ),
                              })),
                            );
                            setMensagem(null);
                          }}
                          className={`${campo} grow basis-44`}
                        />
                        <span className="ml-auto flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              mudar(
                                mudarFamilia(familia.chave, (f) => ({ ...f, categorias: moverNaLista(f.categorias, j, -1) })),
                                `${categoria.nome} passou para ${j}.º lugar em ${familia.nome}.`,
                              )
                            }
                            disabled={j === 0 || aGravar}
                            aria-label={`Subir a categoria ${categoria.nome}`}
                            className={botao}
                          >
                            <span aria-hidden>↑</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              mudar(
                                mudarFamilia(familia.chave, (f) => ({ ...f, categorias: moverNaLista(f.categorias, j, 1) })),
                                `${categoria.nome} passou para ${j + 2}.º lugar em ${familia.nome}.`,
                              )
                            }
                            disabled={j === familia.categorias.length - 1 || aGravar}
                            aria-label={`Descer a categoria ${categoria.nome}`}
                            className={botao}
                          >
                            <span aria-hidden>↓</span>
                          </button>
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-tinta-suave">
                        <span>{categoria.id ? contar(n) : "Nova, por gravar"}</span>
                        {rascunho.length > 1 && (
                          <label className="inline-flex min-w-0 max-w-full items-center gap-2">
                            <span className="shrink-0">Passar para</span>
                            <select
                              value=""
                              disabled={aGravar}
                              onChange={(e) => passarCategoria(familia, categoria, e.target.value)}
                              className="min-h-9 min-w-0 max-w-full rounded-lg border border-tinta/25 bg-papel px-2"
                            >
                              <option value="">-</option>
                              {rascunho
                                .filter((f) => f.chave !== familia.chave)
                                .map((f) => (
                                  <option key={f.chave} value={f.chave}>
                                    {f.nome || "(sem nome)"}
                                  </option>
                                ))}
                            </select>
                          </label>
                        )}
                        <button
                          type="button"
                          disabled={aGravar}
                          onClick={() =>
                            mudar(
                              mudarFamilia(familia.chave, (f) => ({
                                ...f,
                                categorias: f.categorias.filter((c) => c.chave !== categoria.chave),
                              })),
                              n > 0
                                ? `Categoria ${categoria.nome} a apagar. Escolha em baixo para onde vão os ${n} produtos.`
                                : `Categoria ${categoria.nome} apagada do rascunho.`,
                            )
                          }
                          aria-label={`Apagar a categoria ${categoria.nome}`}
                          className={pequeno}
                        >
                          Apagar
                        </button>
                      </div>

                      {/* As secções desta categoria (27/11): o terceiro nível. */}
                      <ol className="mt-2 space-y-1 border-l-2 border-tijolo/20 pl-3" aria-label={`Secções de ${categoria.nome}`}>
                        {categoria.seccoes.map((seccao, k) => (
                          <li key={seccao.chave} className="flex flex-wrap items-center gap-2">
                            <label className="sr-only" htmlFor={`${ids}-s-${seccao.chave}`}>
                              Nome da secção {k + 1} de {categoria.nome}
                            </label>
                            <input
                              id={`${ids}-s-${seccao.chave}`}
                              value={seccao.nome}
                              maxLength={60}
                              onChange={(e) => {
                                setRascunho(
                                  mudarSeccoes(familia, categoria, (seccoes) =>
                                    seccoes.map((x) => (x.chave === seccao.chave ? { ...x, nome: e.target.value } : x)),
                                  ),
                                );
                                setMensagem(null);
                              }}
                              className={`${campo} min-h-10 grow basis-36 text-sm`}
                            />
                            <span className="ml-auto flex items-center gap-2">
                              <span className="text-xs text-tinta-suave">
                                {seccao.id ? contar(naSeccao(seccao.id)) : "Nova"}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  mudar(
                                    mudarSeccoes(familia, categoria, (seccoes) => moverNaLista(seccoes, k, -1)),
                                    `${seccao.nome} passou para ${k}.º lugar em ${categoria.nome}.`,
                                  )
                                }
                                disabled={k === 0 || aGravar}
                                aria-label={`Subir a secção ${seccao.nome}`}
                                className={`${botao} size-10`}
                              >
                                <span aria-hidden>↑</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  mudar(
                                    mudarSeccoes(familia, categoria, (seccoes) => moverNaLista(seccoes, k, 1)),
                                    `${seccao.nome} passou para ${k + 2}.º lugar em ${categoria.nome}.`,
                                  )
                                }
                                disabled={k === categoria.seccoes.length - 1 || aGravar}
                                aria-label={`Descer a secção ${seccao.nome}`}
                                className={`${botao} size-10`}
                              >
                                <span aria-hidden>↓</span>
                              </button>
                              {/* Sem destino a escolher: os produtos ficam na
                                  categoria, sem secção, e continuam à vista. */}
                              <button
                                type="button"
                                disabled={aGravar}
                                onClick={() =>
                                  mudar(
                                    mudarSeccoes(familia, categoria, (seccoes) =>
                                      seccoes.filter((x) => x.chave !== seccao.chave),
                                    ),
                                    naSeccao(seccao.id) > 0
                                      ? `Secção ${seccao.nome} apagada do rascunho: os produtos dela ficam em ${categoria.nome}, sem secção.`
                                      : `Secção ${seccao.nome} apagada do rascunho.`,
                                  )
                                }
                                aria-label={`Apagar a secção ${seccao.nome}`}
                                className={pequeno}
                              >
                                Apagar
                              </button>
                            </span>
                          </li>
                        ))}
                        <li className="flex flex-wrap items-center gap-2">
                          <label className="sr-only" htmlFor={`${ids}-ns-${categoria.chave}`}>
                            Nova secção em {categoria.nome}
                          </label>
                          <input
                            id={`${ids}-ns-${categoria.chave}`}
                            value={novasSeccoes[categoria.chave] ?? ""}
                            maxLength={60}
                            placeholder="Nova secção (opcional)"
                            onChange={(e) => setNovasSeccoes((atuais) => ({ ...atuais, [categoria.chave]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                juntarSeccao(familia, categoria);
                              }
                            }}
                            className={`${campo} min-h-10 grow basis-36 text-sm`}
                          />
                          <button
                            type="button"
                            onClick={() => juntarSeccao(familia, categoria)}
                            disabled={!(novasSeccoes[categoria.chave] ?? "").trim() || aGravar}
                            className={`${pequeno} min-h-10`}
                          >
                            Juntar secção
                          </button>
                        </li>
                      </ol>
                    </li>
                  );
                })}
                <li className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <label className="sr-only" htmlFor={`${ids}-nc-${familia.chave}`}>
                    Nova categoria em {familia.nome}
                  </label>
                  <input
                    id={`${ids}-nc-${familia.chave}`}
                    value={novasCategorias[familia.chave] ?? ""}
                    maxLength={60}
                    placeholder="Nova categoria"
                    onChange={(e) => setNovasCategorias((atuais) => ({ ...atuais, [familia.chave]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        juntarCategoria(familia);
                      }
                    }}
                    className={`${campo} flex-1`}
                  />
                  <button
                    type="button"
                    onClick={() => juntarCategoria(familia)}
                    disabled={!(novasCategorias[familia.chave] ?? "").trim() || aGravar}
                    className={BOTAO_SECUNDARIO}
                  >
                    Juntar categoria
                  </button>
                </li>
              </ol>

              {rascunho.length > 1 && (
                <button
                  type="button"
                  disabled={aGravar}
                  onClick={() =>
                    mudar(
                      rascunho.filter((f) => f.chave !== familia.chave),
                      familia.categorias.some((c) => quantos(c.id) > 0)
                        ? `Família ${familia.nome} a apagar. Escolha em baixo para onde vão os produtos dela.`
                        : `Família ${familia.nome} apagada do rascunho.`,
                    )
                  }
                  aria-label={`Apagar a família ${familia.nome}`}
                  className={`${pequeno} mt-3 sm:ml-8`}
                >
                  Apagar a família
                </button>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`${ids}-nova-familia`}>
          Nova família
        </label>
        <input
          id={`${ids}-nova-familia`}
          value={novaFamilia}
          maxLength={60}
          placeholder="Nova família (ex.: Páscoa)"
          onChange={(e) => setNovaFamilia(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              juntarFamilia();
            }
          }}
          className={`${campo} flex-1 sm:max-w-sm`}
        />
        <button type="button" onClick={juntarFamilia} disabled={!novaFamilia.trim() || aGravar} className={BOTAO_SECUNDARIO}>
          Juntar família
        </button>
      </div>

      {comProdutos.length > 0 && (
        /* ⚠️ Antes do «Gravar» e à vista: o que se apaga com produtos não grava
           sem destino, e quem não visse isto ficava com o botão desligado sem
           saber porquê. */
        <section
          aria-labelledby={`${ids}-apagar`}
          className="mt-6 rounded-2xl border border-tijolo/40 bg-tijolo/5 p-4"
        >
          <h4 id={`${ids}-apagar`} className="font-semibold">
            A apagar ao gravar
          </h4>
          <p className="mt-1 text-sm text-tinta-suave">
            Estas categorias têm produtos. Escolha para onde passam: nenhum produto se perde, e os pedidos antigos
            continuam iguais. Para os passar para uma categoria nova, grave-a primeiro.
          </p>
          <ul className="mt-3 space-y-3">
            {comProdutos.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="min-w-0">
                  <strong>
                    {c.familia} · {c.nome}
                  </strong>
                  <span className="block text-sm text-tinta-suave">{contar(quantos(c.id))}</span>
                </span>
                <label className="inline-flex min-w-0 max-w-full items-center gap-2 text-sm">
                  <span className="shrink-0">Passar para</span>
                  <select
                    value={destinosValidos[c.id] ?? ""}
                    disabled={aGravar}
                    onChange={(e) => {
                      setDestinos((atuais) => ({ ...atuais, [c.id]: e.target.value }));
                      setMensagem(null);
                    }}
                    className="min-h-11 min-w-0 max-w-full rounded-lg border border-tinta/25 bg-papel px-2"
                  >
                    <option value="">Escolha…</option>
                    {destinosPossiveis.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.rotulo}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p role="status" className="sr-only">
        {anuncio}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={gravar}
          disabled={!mudou || aGravar || problema !== null}
          className={`${BOTAO_PRINCIPAL} min-h-14 px-10`}
        >
          {aGravar ? "A gravar…" : "Gravar"}
        </button>
        {mudou && !aGravar && (
          <button
            type="button"
            onClick={() => {
              mudar(gravada, "O rascunho voltou ao que está gravado.");
              setDestinos({});
            }}
            className={BOTAO_SECUNDARIO}
          >
            Desfazer
          </button>
        )}
        {mensagem ? (
          /* Sem `role`: quem anuncia é a região de cima, sempre montada. */
          <p className={`font-semibold ${mensagem.ok ? "" : "text-tijolo"}`}>{mensagem.texto}</p>
        ) : problema ? (
          <p className="font-semibold text-tijolo">{problema}</p>
        ) : (
          mudou && <p className="text-sm text-tinta-suave">Por gravar - o site ainda mostra o que estava.</p>
        )}
      </div>
    </section>
  );
}

/** O olhinho (ponto 45): aberto é «no site», riscado é «oculta». */
function Olho({ aberto }: { aberto: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {!aberto && <path d="M3 3l18 18" />}
    </svg>
  );
}
