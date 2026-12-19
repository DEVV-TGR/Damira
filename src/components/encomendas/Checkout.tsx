"use client";

import { encomendaAUnidade } from "@/lib/ao-peso";

import { startTransition, useActionState, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { enviarCompra, type Resultado } from "@/app/[locale]/encomendas/pedido/acoes";
import { consultarCompra } from "@/app/[locale]/encomendas/vagas";
import { useConta } from "@/components/conta/ProvedorConta";
import { pausaDaLoja } from "@/app/[locale]/encomendas/pedido/pausa";
import { CampoTelefone } from "./CampoTelefone";
import { linhasDoCesto, quantidadeEmTexto, totalDaLinha, type ItemCesto } from "@/lib/cesto";
import { itensGuardados } from "@/lib/historico";
import { formatarCent } from "@/lib/preco";
import type { ConsultaCompra, DiaSemEncomendaDoCalendario, VagaDoCalendario } from "@/lib/vagas-servidor";
import { mostrarEnvioDoPedido } from "@/components/espera/PassagemPublica";
import { CalendarioLevantamento } from "./CalendarioLevantamento";
import { useCesto } from "./CestoProvider";
import { useHistorico } from "./ProvedorHistorico";
import { chaveDaCompra, concluirCompra } from "@/lib/chave-compra";
import { apagarTentativa, guardarTentativa, lerTentativa, podeEsvaziarCesto, type TentativaCompra } from "@/lib/tentativa-compra";
import { DetalhesDoBolo } from "./DetalhesDoBolo";
import { CAMPOS_MORADA, ENTREGA_GRATIS_CENT, LIMITES_MORADA, MINIMO_ENTREGA_CENT, diaComEntregas, diasEmTexto, entregaGratis, faltaParaEntregarCent, horarioEntregaEmTexto, naHoraDeEntrega } from "@/lib/entregas";

/**
 * # A página de compra
 *
 * O fim do caminho do cesto: **o que leva, quando se levanta, quem é**, e enviar.
 * Substitui o formulário que vivia no fundo da página das encomendas (#37).
 *
 * Três coisas que o servidor decide e o browser só mostra:
 *
 * - **o preço** — o total ao lado é o do servidor, comparado
 *   linha a linha com o que o cesto guardou: se mudou, diz-se antes de enviar;
 * - **as vagas** — a mesma consulta traz o preço e as vagas sempre que
 *   o cesto muda, com a ocupação lida de novo;
 * - **o pedido** — com BD, a fonte reserva a vaga e grava o pedido e os emails
 *   por enviar; sem ela mantém-se o percurso provisório por email.
 *
 * A **entrega ao domicílio** (#186) só aparece com `entregas` (o interruptor e a base de
 * dados, decididos na página): a morada vai ao servidor, que a situa no mapa e decide a
 * zona, e o browser nunca calcula distâncias. Recusada a morada, o erro fica no bloco da
 * entrega e o resto do formulário fica como estava — escolher «levanto na loja» e voltar a
 * enviar não perde nada.
 *
 * ⚠️ **Um erro nunca esvazia o cesto nem apaga o que se escreveu**
 * (`robustez.md` › Erros): os campos guardam o que a pessoa escreveu entre
 * tentativas, e o cesto só se esvazia quando o pedido foi mesmo enviado.
 */

const INICIAL: Resultado = { estado: "inicial" };
const SEM_CESTO: ItemCesto[] = [];

function useConsultaCompra(chave: string, ativo: boolean, revisao: number) {
  const [resposta, setResposta] = useState<{ chave: string; revisao: number; valor: ConsultaCompra | null } | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let atual = true;
    const guardar = (valor: ConsultaCompra | null) => {
      if (atual) setResposta({ chave, revisao, valor });
    };
    void consultarCompra(JSON.parse(chave)).then(guardar, () => guardar(null));
    return () => {
      atual = false;
    };
  }, [chave, ativo, revisao]);
  const desteCesto = ativo && resposta?.chave === chave ? resposta : null;
  const destaRevisao = desteCesto?.revisao === revisao ? desteCesto : null;
  return {
    vagas: destaRevisao?.valor?.vagas ?? null,
    cotacao: desteCesto?.valor?.cotacao ?? null,
    falhaConsulta: destaRevisao?.valor === null,
  };
}

export function Checkout({ locale, telefone, comBaseDeDados = false, entregas = null }: {
  locale: Locale;
  telefone: string | null;
  comBaseDeDados?: boolean;
  /** As entregas ligadas, com o raio para o texto; `null` é só levantamento. */
  entregas?: { raioKm: number } | null;
}) {
  const t = useTranslations("encomendas.compra");
  const tf = useTranslations("encomendas.formulario");
  const td = useTranslations("desconto");
  const tc = useTranslations("encomendas.cesto");
  const tcal = useTranslations("encomendas.calendario");
  const id = useId();
  const contexto = useCesto();
  const caminho = usePathname();
  const historico = useHistorico();
  const { utilizador } = useConta();
  const tentativa = useRef<{ pessoa: string; chave: string } | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const [envioPendente, setEnvioPendente] = useState<TentativaCompra | null>(null);
  /* O envio em curso fica guardado logo no clique, mas o cartão de recuperação
     só aparece quando a resposta se perdeu (ou depois de recarregar): durante um
     envio normal a pessoa continua a ver o formulário, com o botão a enviar. */
  const [aRecuperar, setARecuperar] = useState(false);
  const [tentativaLida, setTentativaLida] = useState(false);
  const [revisaoVagas, setRevisaoVagas] = useState(0);
  /* O dia em que se carregou em «Passar para 2 kg»: a consulta refaz-se com a
     quantidade nova, o calendário volta a montar, e deve abrir neste dia. */
  const [diaPretendido, setDiaPretendido] = useState<string | null>(null);
  const [resultado, agir, aPendente] = useActionState(async (anterior: Resultado, dados: FormData): Promise<Resultado> => {
    try {
      const resposta = await enviarCompra(anterior, dados);
      const final = resposta.estado === "enviado" || (resposta.estado === "erro" && !resposta.repetirEnvio);
      if (tentativa.current && final) {
        try {
          apagarTentativa(window.sessionStorage, tentativa.current.chave);
          if (resposta.estado !== "erro") concluirCompra(window.sessionStorage, tentativa.current.pessoa, tentativa.current.chave);
        } catch { /* O armazenamento pode estar bloqueado. */ }
        /* Um pedido concluído não empresta a chave ao seguinte: reutilizá-la
           devolvia este mesmo pedido em vez de criar o novo. */
        if (resposta.estado !== "erro") tentativa.current = null;
        if (resposta.estado === "erro") setEnvioPendente(null);
      }
      setARecuperar(!final && comBaseDeDados);
      if (resposta.estado === "erro" && resposta.campos.data) setRevisaoVagas((antes) => antes + 1);
      return resposta;
    } catch {
      // Uma resposta perdida preserva os campos e a chave para recuperar o mesmo pedido.
      if (comBaseDeDados) setARecuperar(true);
      return { estado: "erro", campos: { geral: tf("erros.falha-registo") }, repetirEnvio: true };
    }
  }, INICIAL);

  useEffect(() => {
    if (resultado.estado !== "erro") return;
    // Os avisos podem ficar vários ecrãs acima do botão, sobretudo no telemóvel.
    const quadro = requestAnimationFrame(() => {
      const primeiroErro = formulario.current?.querySelector<HTMLElement>('[data-erro-campo], [aria-invalid="true"], [role="alert"]');
      primeiroErro?.focus({ preventScroll: true });
      primeiroErro?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(quadro);
  }, [resultado]);

  function enviar(dados: FormData) {
    mostrarEnvioDoPedido();
    startTransition(() => agir(dados));
  }

  const cesto = contexto?.cesto ?? SEM_CESTO;
  const pronto = contexto?.pronto ?? false;
  const comCesto = pronto && cesto.length > 0;
  const temProdutosAoKg = cesto.some((item) => item.unidade === "kg");
  const linhas = useMemo(() => JSON.stringify(linhasDoCesto(cesto)), [cesto]);

  const { vagas, cotacao, falhaConsulta } = useConsultaCompra(linhas, comCesto, revisaoVagas);

  /* As linhas vêm pelo índice do cesto que se consultou. Se o cesto mudou entretanto
     e a posição já não é do mesmo produto, não se sobe nada: consulta-se outra vez. */
  const subirParaOMinimo = (dia: string, aSubir: DiaSemEncomendaDoCalendario["aSubir"]) => {
    if (!contexto) return;
    if (aSubir.some((l) => cesto[l.linha]?.produtoId !== l.produtoId)) {
      setRevisaoVagas((antes) => antes + 1);
      return;
    }
    for (const l of aSubir) contexto.definirQuantidade(cesto[l.linha].id, l.quantidade);
    setDiaPretendido(dia);
  };
  /* ⚠️ **Com BD, uma hora «pretendida» não se pode gravar.** Sem a cozinha ou sem
     o tempo de um produto, o calendário oferece as horas da loja a confirmar,
     mas o `criarPedido` recusa-as (`indisponivel`): a pessoa escolhia, enviava e
     ouvia sempre «essa hora já não está disponível». Diz-se logo que não se
     marca online, com o telefone, e o botão fica desligado. */
  const semHorasNaBd = comBaseDeDados && vagas?.ok === true && vagas.aConfirmar;
  const [escolhida, setEscolhida] = useState<VagaDoCalendario | null>(null);
  /* A loja em pausa (o balcão com a cozinha cheia): diz-se até quando, e o botão
     fica desligado. O servidor confirma outra vez ao enviar. */
  const [pausa, setPausa] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void pausaDaLoja(locale).then((quando) => {
      if (vivo) setPausa(quando);
    });
    return () => {
      vivo = false;
    };
  }, [locale]);

  /* ⚠️ **Campos controlados, e o formulário não se reinicia sozinho.** No
     React 19 um `<form action>` limpa os campos depois de cada envio: com um
     erro do servidor (uma hora que entretanto encheu), a pessoa perdia o que
     tinha escrito — e a caixa da autorização ficava desmarcada mesmo com o
     estado a dizer o contrário. Por isso os valores vivem no estado e o envio
     é feito à mão (`onSubmit`, abaixo), sem o reinício. O nome e o email
     começam pelos da conta, se houver sessão, até a pessoa os mudar. */
  const [campos, setCampos] = useState<Record<string, string>>({});
  const valor = (nome: string, inicial = "") => campos[nome] ?? inicial;
  const mudar = (nome: string) => (evento: { target: { value: string } }) =>
    setCampos((antes) => ({ ...antes, [nome]: evento.target.value }));
  const [autorizado, setAutorizado] = useState(false);
  useEffect(() => {
    if (!comBaseDeDados) return;
    // Como no usePorPessoa: ler armazenamento depois da primeira pintura evita diferenças na hidratação.
    const quadro = requestAnimationFrame(() => {
      try {
        const guardada = lerTentativa(window.sessionStorage);
        if (guardada) {
          tentativa.current = guardada;
          setEnvioPendente(guardada);
          setARecuperar(true);
          setCampos(guardada.dados);
          setAutorizado(guardada.dados.consentimento === "sim");
        }
      } catch { /* No modo privado a tentativa continua apenas em memória. */ }
      setTentativaLida(true);
    });
    return () => cancelAnimationFrame(quadro);
  }, [comBaseDeDados]);
  /* ⚠️ O campo `entrega` só vai no envio quando a pessoa escolheu a entrega: a ação recusa
     qualquer pedido que o traga, seja com que valor for, para uma entrega nunca cair num
     levantamento. Por isso é um campo escondido e não o valor de um botão de rádio. */
  /* O mínimo para entregar (20 €, 01/12): a conta do servidor (`faltaParaEntregarCent`), com a
     cotação dele. Enquanto a cotação não chega não se desliga nada — o servidor confere ao
     criar o pedido. Abaixo do mínimo a entrega sai, mesmo que já estivesse escolhida (tiraram
     coisas do cesto): a opção fica à vista, desligada, a dizer o mínimo, e volta sozinha se
     o cesto voltar a chegar lá. */
  const faltaParaEntregar = cotacao?.ok ? faltaParaEntregarCent(cotacao.cotacao) : 0;
  const entrega = entregas !== null && valor("entrega") === "sim" && faltaParaEntregar === 0;
  /* As horas de uma entrega são as do calendário que cabem no horário das entregas, todas
     livres e sem cores: uma entrega não ocupa vaga de levantamento, e uma loja cheia às
     10h00 não diz nada sobre levar um bolo a casa às 10h00 (`pedidos.md` › Entrega). O
     servidor confere o mesmo horário ao criar o pedido. */
  const vagasDoModo = useMemo(() => {
    if (!vagas?.ok) return null;
    if (!entrega) return vagas.vagas;
    return vagas.vagas
      .filter((v) => naHoraDeEntrega(v.hora) && diaComEntregas(v.data))
      .map((v) => ({ ...v, livre: true, afluencia: null }));
  }, [vagas, entrega]);
  /* Os dias sem entregas (`DIAS_SEM_ENTREGA`, a Andreia a 18/12) somem do calendário da entrega,
     e a opção diz quais são — só os que o calendário alcança, para a frase sair sozinha quando
     os dias passarem. Lê-se das vagas, que chegam depois de montar: sem desacertos com o
     servidor à meia-noite.
     ⚠️ Somem também dos dias sem encomenda: um dia em que um produto pede mais quantidade (o
     Bolo-Rei a 23 e 24) não traz vagas, e oferecia «Passar para 2 kg» para um dia sem horas de
     entrega. E entra na frase, ou ela calava-se justamente nesses dias. */
  const diasSemEncomendaDoModo = useMemo(() => {
    if (!vagas?.ok) return [];
    return entrega ? vagas.diasSemEncomenda.filter((dia) => diaComEntregas(dia.data)) : vagas.diasSemEncomenda;
  }, [vagas, entrega]);
  const diasSemEntrega = useMemo(() => {
    if (!vagas?.ok) return [];
    const dias = [...vagas.vagas.map((v) => v.data), ...vagas.diasSemEncomenda.map((dia) => dia.data)];
    return [...new Set(dias.filter((dia) => !diaComEntregas(dia)))];
  }, [vagas]);
  const escolhidaValida =
    escolhida && vagasDoModo?.some((v) => v.inicio === escolhida.inicio && v.livre) ? escolhida : null;

  const registo = resultado.estado === "enviado" || resultado.estado === "sem-servico" ? resultado.registo : null;
  const enviado = resultado.estado === "enviado";
  /* O pedido entra no histórico deste browser assim que o servidor responde, e
     o cesto só se esvazia quando foi mesmo enviado: sem serviço de email, quem
     ainda tem de carregar em enviar no seu correio não pode ficar sem nada.
     ⚠️ **Desde a conta com histórico (#234) ninguém lê este registo**: a conta
     lê os pedidos da base de dados, e a `ListaHistorico` ficou sem uso. Fica por
     agora só porque tirá-lo mexe no layout, no checkout e no `historico.ts`, que
     têm trabalho em curso noutros ramos; sai num PR à parte, que também deixa de
     guardar dados pessoais no `localStorage` sem razão. */
  useEffect(() => {
    if (!registo || !historico?.pronto) return;
    historico.guardar({
      referencia: registo.referencia,
      quando: new Date().toISOString(),
      estado: enviado ? "enviado" : "por-enviar",
      tipo: registo.tipo,
      data: registo.data,
      pessoas: registo.pessoas,
      itens: itensGuardados(envioPendente?.itens ?? cesto),
      estimativaCent: registo.totalCent,
      semPreco: registo.semPreco,
    });
    if (enviado && cesto.length > 0 && (!envioPendente || podeEsvaziarCesto(envioPendente, cesto, utilizador?.id ?? "visitante"))) contexto?.esvaziar();
  }, [registo, enviado, historico, cesto, contexto, envioPendente, utilizador?.id]);

  const erros = resultado.estado === "erro" ? resultado.campos : {};
  const [primeiraConsultaTerminou, setPrimeiraConsultaTerminou] = useState(false);
  const primeiraConsultaResolvida = pronto && (!comCesto || vagas !== null || falhaConsulta);
  if (!primeiraConsultaTerminou && primeiraConsultaResolvida) {
    setPrimeiraConsultaTerminou(true);
  }
  const esperaPelaPrimeiraConsulta = !primeiraConsultaTerminou && !primeiraConsultaResolvida;

  if (resultado.estado === "enviado" || resultado.estado === "sem-servico") {
    return <Enviado resultado={resultado} />;
  }

  if (envioPendente && aRecuperar) {
    return (
      <div className="max-w-[40rem] rounded-2xl border border-tinta/15 p-8">
        {aPendente && <span hidden className="etapa-espera-envio" />}
        <h2 className="titulo-display titulo-gama">{tf("recuperar.titulo")}</h2>
        <p className="mt-3 text-tinta-suave">{tf("recuperar.texto")}</p>
        {erros.geral && <Erro>{erros.geral}</Erro>}
        <button type="button" disabled={aPendente} className="premivel mt-6 min-h-14 rounded-full bg-tijolo px-7 text-sm font-semibold text-papel disabled:opacity-60" onClick={() => {
          const dados = new FormData();
          for (const [campo, valor] of Object.entries(envioPendente.dados)) dados.set(campo, valor);
          dados.set("chaveIdempotencia", envioPendente.chave);
          enviar(dados);
        }}>{aPendente ? tf("aEnviar") : tf("recuperar.botao")}</button>
      </div>
    );
  }

  if (!pronto || (comBaseDeDados && !tentativaLida)) {
    return (
      <div aria-busy className="h-96 animate-pulse rounded-2xl bg-tinta/5">
        {esperaPelaPrimeiraConsulta && <span hidden className="etapa-espera-compra" />}
      </div>
    );
  }

  if (!comCesto) {
    return (
      <div className="rounded-2xl border border-tinta/15 p-8">
        <p className="titulo-display titulo-gama">{t("vazio")}</p>
        <p className="mt-3 max-w-[46ch] text-tinta-suave">{t("vazioTexto")}</p>
        <Link
          href="/encomendas"
          className="premivel mt-6 inline-flex min-h-12 items-center rounded-full bg-tijolo px-7 text-sm font-semibold uppercase tracking-widest text-papel"
        >
          {t("irEncomendas")}
        </Link>
      </div>
    );
  }

  const cotadas = cotacao?.ok ? cotacao.cotacao.linhas : null;
  /* Os três números são os do servidor: o subtotal, o desconto da loja e o total a
     pagar, que é o que o pedido grava. O browser não faz conta nenhuma ao dinheiro. */
  const totalCent = cotacao?.ok ? cotacao.cotacao.totalCent : null;
  const desconto = cotacao?.ok && cotacao.cotacao.descontoCent > 0 ? cotacao.cotacao : null;
  const semPreco = cotacao?.ok ? cotacao.cotacao.semPreco : cesto.filter((i) => i.precoCent === null).length;

  return (
    <form
      ref={formulario}
      onSubmit={(evento) => {
        evento.preventDefault();
        const dados = new FormData(evento.currentTarget);
        const pessoa = utilizador?.id ?? "visitante";
        let armazenamento: Storage | null = null;
        try { armazenamento = window.sessionStorage; } catch { /* Pode estar bloqueado. */ }
        const chave = chaveDaCompra(armazenamento, pessoa, tentativa.current?.pessoa === pessoa ? tentativa.current.chave : null);
        tentativa.current = { pessoa, chave };
        dados.set("chaveIdempotencia", chave);
        if (comBaseDeDados) {
          const pendente = { pessoa, chave, dados: Object.fromEntries(Array.from(dados.entries(), ([campo, valor]) => [campo, String(valor)])), itens: cesto };
          setEnvioPendente(pendente);
          guardarTentativa(armazenamento, pendente);
        }
        enviar(dados);
      }}
      className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start lg:gap-14">
      {aPendente && <span hidden className="etapa-espera-envio" />}
      {/* ── O resumo: primeiro no telemóvel, ao lado e colado no computador ── */}
      <aside className="min-w-0 rounded-2xl border border-tinta/15 p-5 lg:sticky lg:top-24 lg:order-2">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="titulo-display titulo-gama">{t("resumo")}</h2>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-controls="cartao-cesto"
            onClick={() => contexto?.definirCestoAbertoEm(caminho)}
            className="alvo-toque cursor-pointer text-left text-xs font-semibold uppercase tracking-widest text-tijolo underline underline-offset-4"
          >
            {t("alterar")}
          </button>
        </div>
        <ul className="mt-4 divide-y divide-tinta/10">
          {cesto.map((item, i) => {
            const cotada = cotadas?.[i];
            const agora = cotada ? cotada.precoUnitarioCent : item.precoCent;
            const emUnidades = cotada ? cotada.encomendaEm === "un" : encomendaAUnidade(item);
            const mudou = cotada && item.precoCent !== null && cotada.precoUnitarioCent !== null && cotada.precoUnitarioCent !== item.precoCent;
            return (
              <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <p className="min-w-0">
                    <span className="tabular-nums text-tinta-suave">{quantidadeEmTexto({ ...item, encomendaEm: emUnidades ? "un" : "kg" }, locale)}</span>{" "}
                    <span className="font-semibold">{item.nome}</span>
                    {item.variante && <span className="text-tinta-suave"> · {item.variante}</span>}
                    {item.escolha && <span className="text-tinta-suave"> · {item.escolha}</span>}
                  </p>
                  <span className="shrink-0 tabular-nums">
                    {emUnidades && agora !== null ? `${formatarCent(agora, locale)}/kg · ${tc("pesaNaLoja")}` : agora === null ? tc("semPreco") : cotada ? cotada.totalCent === null ? tc("semPreco") : formatarCent(cotada.totalCent, locale) : formatarCent(totalDaLinha(agora, item.quantidade), locale)}
                  </span>
                </div>
                <DetalhesDoBolo item={item} />
                {item.notas && <p className="mt-1 whitespace-pre-line text-sm text-tinta-suave">{item.notas}</p>}
                {mudou && (
                  <p className="mt-1 text-sm font-semibold text-tijolo">
                    {t("precoMudou", {
                      antes: formatarCent(item.precoCent!, locale),
                      agora: formatarCent(cotada.precoUnitarioCent!, locale),
                    })}
                  </p>
                )}
                {agora === null && <p className="mt-1 text-sm text-tinta-suave">{t("sobOrcamento")}</p>}
              </li>
            );
          })}
        </ul>
        {/* O desconto da loja, com os valores do servidor. Com artigos sob orçamento, o que se sabe já
            vem descontado, e o resto leva o mesmo desconto quando a casa fixar o preço: diz-se isso,
            para um bolo personalizado não parecer sem desconto. */}
        {desconto && (
          <div className="mt-2 grid gap-1 border-t border-tinta/15 pt-4 text-sm">
            <p className="flex items-baseline justify-between gap-4">
              <span>{td("subtotal")}</span>
              <span className="tabular-nums">{formatarCent(desconto.subtotalCent, locale)}</span>
            </p>
            <p className="flex items-baseline justify-between gap-4 font-semibold text-tijolo">
              <span>{td("linha", { n: desconto.descontoPercentagem })}</span>
              <span className="tabular-nums">−{formatarCent(desconto.descontoCent, locale)}</span>
            </p>
          </div>
        )}
        {cotacao?.ok && cotacao.cotacao.descontoPercentagem > 0 && semPreco > 0 && (
          <p className={`mt-2 text-sm font-semibold text-tijolo${desconto ? "" : " border-t border-tinta/15 pt-4"}`}>
            {td("aplicadoNoFim", { n: cotacao.cotacao.descontoPercentagem })}
          </p>
        )}
        <p className="mt-2 flex items-baseline justify-between gap-4 border-t border-tinta/15 pt-4 font-semibold">
          <span>
            {cesto.some(encomendaAUnidade) ? tc("totalComPreco") : totalCent === 0 && semPreco > 0 ? tc("total") : semPreco > 0 ? tc("aPartirDe") : tc("total")}
            {temProdutosAoKg && <span className="block text-sm font-normal text-tinta-suave">{tc("valorIndicativo")}</span>}
          </span>
          <span className="titulo-display text-2xl tabular-nums text-tijolo" aria-live="polite">
            {/* Só com artigos sob orçamento, «0,00 €» lia-se como um bolo de graça. */}
            {totalCent === null ? "…" : totalCent === 0 && semPreco === 0 && cesto.some(encomendaAUnidade) ? tc("porPesar") : totalCent === 0 && semPreco > 0 ? tc("semPreco") : formatarCent(totalCent, locale)}
          </span>
        </p>
        {cesto.some(encomendaAUnidade) && <p className="mt-2 text-sm text-tinta-suave">{tc("foraDoTotal")}</p>}
            {temProdutosAoKg && <p className="mt-2 text-sm text-tinta-suave">{tc("avisoPeso")}</p>}
        {/* As entregas mantêm o pagamento por transferência; os levantamentos pagam-se na loja. */}
        {/* Com 200 € em produtos já à vista, a entrega é grátis, e o servidor garante-o na resposta da
            gerente (`planearResposta`): diz-se já. Com o bolo personalizado por orçar, o que falta só
            soma, por isso a parte conhecida também chega. */}
        <p className="mt-2 text-sm text-tinta-suave">
          {t(entrega
            ? cotacao?.ok && entregaGratis(cotacao.cotacao.subtotalCent) ? "entrega.pagamentoGratis" : "entrega.pagamento"
            : comBaseDeDados ? "semPagamentoBd" : "semPagamento")}
        </p>
        {erros.cesto && <Erro>{erros.cesto}</Erro>}
      </aside>

      <div className="grid min-w-0 gap-12 lg:order-1">
        {/* ── 1 · Como recebe (só com as entregas ligadas) ─────────────── */}
        {entregas && (
          <section aria-labelledby={`${id}-modo`} className="grid gap-4">
            <h2 id={`${id}-modo`} className="titulo-display titulo-gama">
              <span className="text-tijolo">1</span> · {t("entrega.pergunta")}
            </h2>
            <div role="radiogroup" aria-labelledby={`${id}-modo`} className="grid gap-3 sm:grid-cols-2">
              {(["loja", "domicilio"] as const).map((modo) => {
                const marcado = modo === "domicilio" ? entrega : !entrega;
                const desligado = modo === "domicilio" && faltaParaEntregar > 0;
                const minimo = formatarCent(MINIMO_ENTREGA_CENT, locale);
                return (
                  <label
                    key={modo}
                    className={`flex min-h-14 items-start gap-3 rounded-2xl border p-4 ${desligado ? "cursor-not-allowed border-dashed border-tinta/25" : "cursor-pointer"} ${marcado ? "border-tinta" : desligado ? "" : "border-tinta/15"}`}
                  >
                    <input
                      type="radio"
                      name={`${id}-modo`}
                      value={modo}
                      checked={marcado}
                      disabled={desligado}
                      onChange={() => setCampos((antes) => ({ ...antes, entrega: modo === "domicilio" ? "sim" : "" }))}
                      aria-describedby={`${id}-${modo}-ajuda`}
                      className="mt-0.5 size-5 shrink-0 accent-tijolo"
                    />
                    <span className="grid gap-1">
                      <span className="font-semibold">{t(`entrega.${modo}`)}</span>
                      <span id={`${id}-${modo}-ajuda`} className="text-sm text-tinta-suave">
                        {modo === "domicilio"
                          ? t("entrega.domicilioAjuda", { km: entregas.raioKm, ...horarioEntregaEmTexto(locale) }).replace(/h00/g, "h")
                          : t("entrega.lojaAjuda")}
                        {/* Sem opacidade: tira contraste e não aparece em tabela nenhuma (armadilha 5).
                            O «desligado» diz-se pela borda tracejada e pelo texto, não pela cor. */}
                        {modo === "domicilio" && (
                          <span className={`mt-1 block ${desligado ? "font-semibold text-tijolo" : ""}`}>
                            {/* Só o mínimo, sem «faltam X» (o Tomás, 01/12): o cesto ao lado já diz o total. */}
                            {t("entrega.domicilioMinimo", { minimo })}
                          </span>
                        )}
                        {/* A Andreia: «visível, mas sem a incentivar» (F3). Uma frase, sem «faltam X». */}
                        {modo === "domicilio" && (
                          <span className="mt-1 block">{t("entrega.domicilioGratis", { valor: formatarCent(ENTREGA_GRATIS_CENT, locale) })}</span>
                        )}
                        {modo === "domicilio" && diasSemEntrega.length > 0 && (
                          <span className="mt-1 block font-semibold">{t("entrega.domicilioSemDias", { dias: diasEmTexto(diasSemEntrega, locale) })}</span>
                        )}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {/* Um erro da entrega com a entrega já desligada (o cesto desceu do mínimo entre a
                cotação e o envio) não tem morada ao pé de que aparecer: fica aqui. Só nesse caso:
                quem escolheu «Levanto na loja» depois de uma morada fora da zona já não o vê. */}
            {!entrega && faltaParaEntregar > 0 && erros.entrega && <Erro>{erros.entrega}</Erro>}
            {entrega && (
              <fieldset className="grid gap-5 sm:grid-cols-2">
                <legend className="mb-4 text-sm font-semibold">{t("entrega.morada")}</legend>
                <input type="hidden" name="entrega" value="sim" />
                {CAMPOS_MORADA.map(({ nome, autoComplete }) => {
                  const campo = `entrega-${nome}`;
                  return (
                    <div key={campo} className={nome === "rua" ? "sm:col-span-2" : undefined}>
                      <Campo
                        id={`${id}-${campo}`}
                        nome={campo}
                        rotulo={t(`entrega.${nome}`)}
                        erro={erros[campo]}
                        obrigatorio={nome !== "porta"}
                        autoComplete={`shipping ${autoComplete}`}
                        maxLength={LIMITES_MORADA[nome]}
                        /* Sem teclado numérico no código postal: o do iPhone não tem hífen. */
                        valor={valor(campo)}
                        aoMudar={mudar(campo)}
                      />
                    </div>
                  );
                })}
                {/* Os veredictos da zona (fora do raio, morada que não se situa, o mapa em baixo)
                    chegam aqui, ao pé da morada, e nada mais no formulário muda. */}
                {erros.entrega && <div className="sm:col-span-2"><Erro>{erros.entrega}</Erro></div>}
              </fieldset>
            )}
          </section>
        )}

        {/* ── Quando levanta, ou quando quer receber ───────────────────── */}
        <section
          aria-labelledby={`${id}-quando`}
          aria-describedby={erros.data ? `${id}-data-erro` : undefined}
          data-erro-campo={erros.data ? "data" : undefined}
          tabIndex={-1}
          className="grid gap-4"
        >
          {esperaPelaPrimeiraConsulta && !aPendente && <span hidden className="etapa-espera-compra" />}
          <h2 id={`${id}-quando`} className="titulo-display titulo-gama">
            <span className="text-tijolo">{entregas ? 2 : 1}</span> · {t(entrega ? "entrega.quando" : "quando")}
          </h2>
          {/* ⚠️ **Sempre o calendário embutido, com dia e hora, e nunca a janela
              de data do browser.** Com o horário da cozinha e os tempos, as
              horas são as que a cozinha consegue, com a procura em cores; sem
              eles (a casa ainda não os deu e o modo de teste está desligado), são
              as horas em que a loja abre, como hora **pretendida**, e o
              calendário di-lo — confirma-se com a pessoa. */}
          {falhaConsulta ? (
            <div role="alert" className="grid justify-items-start gap-3">
              <p>{tcal("falhaConsulta")}</p>
              <button type="button" className="min-h-11 underline" onClick={() => setRevisaoVagas(revisao => revisao + 1)}>
                {tcal("repetirConsulta")}
              </button>
            </div>
          ) : vagas === null ? (
            <p className="text-sm text-tinta-suave" aria-live="polite">
              {tcal("aCarregar")}
            </p>
          ) : semHorasNaBd ? (
            <p className="rounded-2xl bg-papel px-5 py-4 text-sm text-tinta">
              {t("semHorasBd")}{" "}
              {telefone && (
                <a href={`tel:${telefone.replace(/\s/g, "")}`} className="font-semibold underline underline-offset-4">
                  {telefone}
                </a>
              )}
            </p>
          ) : vagas.ok && vagasDoModo ? (
            <div className="rounded-2xl border border-tinta/15">
              <CalendarioLevantamento
                /* Trocar de modo recomeça o calendário: o dia aberto e o período eram do outro. */
                key={entrega ? "entrega" : "loja"}
                vagas={vagasDoModo}
                diasSemEncomenda={diasSemEncomendaDoModo}
                aConfirmar={entrega || vagas.aConfirmar}
                entrega={entrega}
                escolhida={escolhidaValida?.inicio ?? null}
                aoEscolher={setEscolhida}
                aoSubir={subirParaOMinimo}
                diaInicial={diaPretendido}
                locale={locale}
                telefone={telefone}
                comTitulo={false}
              />
              <input type="hidden" name="levantamento" value={escolhidaValida?.inicio ?? ""} />
              <input type="hidden" name="data" value={escolhidaValida?.data ?? ""} />
            </div>
          ) : (
            <Erro>{tf("erros.cesto-invalido")}</Erro>
          )}
          {erros.data && <Erro id={`${id}-data-erro`}>{erros.data}</Erro>}
        </section>

        {/* ── 2 · Os seus dados ────────────────────────────────────────── */}
        <section aria-labelledby={`${id}-dados`} className="grid gap-5">
          <h2 id={`${id}-dados`} className="titulo-display titulo-gama">
            <span className="text-tijolo">{entregas ? 3 : 2}</span> · {t("dados")}
          </h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <Campo
              id={`${id}-nome`}
              nome="nome"
              rotulo={tf("campos.nome")}
              erro={erros.nome}
              obrigatorio
              autoComplete="name"
              valor={valor("nome", utilizador?.nome ?? "")}
              aoMudar={mudar("nome")}
            />
            <Campo
              id={`${id}-email`}
              nome="email"
              tipo="email"
              rotulo={tf("campos.email")}
              erro={erros.email}
              obrigatorio
              autoComplete="email"
              valor={valor("email", utilizador?.email ?? "")}
              aoMudar={mudar("email")}
            />
            <CampoTelefone
              id={`${id}-telefone`}
              rotulo={tf("campos.telefone")}
              rotuloPais={tf("campos.pais")}
              locale={locale}
              pais={valor("pais", "PT")}
              numero={valor("telefone")}
              erro={erros.telefone}
              aoMudarPais={(pais) => setCampos((antes) => ({ ...antes, pais }))}
              aoMudarNumero={(telefone) => setCampos((antes) => ({ ...antes, telefone }))}
            />
            <Campo
              id={`${id}-nif`}
              nome="nif"
              rotulo={t("nif")}
              erro={erros.nif}
              inputMode="numeric"
              valor={valor("nif")}
              aoMudar={mudar("nif")}
            />
          </div>
          <div>
            <label htmlFor={`${id}-observacoes`} className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">
              {t("observacoes")}
            </label>
            <textarea
              id={`${id}-observacoes`}
              name="observacoes"
              rows={3}
              maxLength={1000}
              placeholder={t("observacoesDica")}
              value={valor("observacoes")}
              onChange={mudar("observacoes")}
              className="mt-2 w-full rounded-xl border border-tinta/20 bg-papel px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tijolo"
            />
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="consentimento"
              value="sim"
              required
              checked={autorizado}
              onChange={(evento) => setAutorizado(evento.target.checked)}
              aria-invalid={erros.consentimento ? true : undefined}
              className="mt-0.5 size-5 shrink-0 accent-tijolo"
            />
            <span>{tf("campos.consentimento")}</span>
          </label>
          {erros.consentimento && <Erro>{erros.consentimento}</Erro>}
        </section>

        {/* A armadilha: fora do ecrã, e não `display: none` — há robôs que
            ignoram campos escondidos assim, e este tem de parecer real. */}
        <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
          <label htmlFor={`${id}-armadilha`}>{tf("campos.armadilha")}</label>
          <input id={`${id}-armadilha`} name="armadilha" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <input type="hidden" name="linhas" value={linhas} />

        {pausa && (
          <p role="status" className="rounded-xl border-2 border-tinta bg-papel px-4 py-3 font-semibold">
            {t("pausa", { quando: pausa })}
          </p>
        )}
        {erros.geral && <Erro>{erros.geral}</Erro>}
        {/* ⚠️ **Antes do botão, e não depois.** A lei pede que o cliente saiba
            as condições e que não há livre resolução **antes** de ficar
            vinculado (ponto 7 das condições); por baixo do botão lê-se
            depois de carregar. */}
        <p className="text-sm text-tinta-suave">
          {t.rich("avisoLegal", {
            condicoes: (texto) => (
              <Link href="/condicoes" target="_blank" className="font-semibold text-tijolo underline underline-offset-4">
                {texto}
              </Link>
            ),
            privacidade: (texto) => (
              <Link href="/privacidade" target="_blank" className="font-semibold text-tijolo underline underline-offset-4">
                {texto}
              </Link>
            ),
          })}
        </p>
        <button
          type="submit"
          disabled={aPendente || pausa !== null || semHorasNaBd}
          className="premivel flex min-h-14 items-center justify-center rounded-full bg-tijolo px-8 text-sm font-semibold uppercase tracking-widest text-papel disabled:opacity-60"
        >
          {aPendente ? tf("aEnviar") : tf("enviar")}
        </button>
      </div>
    </form>
  );
}

/** Depois de enviar: a referência em grande, ou o pedido escrito para mandar à mão. */
function Enviado({ resultado }: { resultado: Extract<Resultado, { estado: "enviado" | "sem-servico" }> }) {
  const tf = useTranslations("encomendas.formulario");
  const confirmacao = useRef<HTMLElement>(null);
  const tituloId = useId();
  useLayoutEffect(() => {
    const elemento = confirmacao.current;
    if (!elemento) return;
    // O formulário encolhe e deixa o scroll no rodapé. Reposicionar antes de o mostrar.
    elemento.focus({ preventScroll: true });
    const pagina = document.documentElement;
    const folga = parseFloat(getComputedStyle(pagina).scrollPaddingTop) || 0;
    // Num ecrã baixo, centrar um cartão maior do que a área útil escondia o título.
    const cabeInteira = elemento.getBoundingClientRect().height <= pagina.clientHeight - folga;
    elemento.scrollIntoView({ block: cabeInteira ? "center" : "start", behavior: "instant" });
  }, []);
  const referencia = resultado.registo?.referencia;
  /* Com o pedido guardado, o ecrã diz em que ficou, com as palavras da Andreia (24/11): confirmado
     logo, ou em análise. Sem ele (o pedido ainda acaba num email), diz só que foi enviado.
     ⚠️ Um envio repetido (a resposta perdeu-se) devolve o pedido como está agora: se a loja já o
     cancelou ou propôs outra hora, dizer «confirmada» seria mentir — diz que já estava registado. */
  const estadoPedido = resultado.estado === "enviado" ? resultado.estadoPedido : undefined;
  const chave = estadoPedido === "confirmado" ? "recebido.confirmado"
    : estadoPedido === "por-confirmar" ? "recebido.porConfirmar"
    : estadoPedido ? "recebido.existente" : null;

  return (
    <div className="grid min-h-[calc(100svh-var(--altura-cabecalho))] content-center">
      <section ref={confirmacao} tabIndex={-1} aria-labelledby={tituloId} className="mx-auto w-full max-w-[40rem] rounded-2xl border border-tinta/15 p-6 sm:p-8">
        <h2 id={tituloId} className="titulo-display titulo-gama">
          {chave ? tf(`${chave}.titulo`) : resultado.estado === "enviado" ? tf("sucesso.titulo") : tf("semServico.titulo")}
        </h2>
        <p className="mt-3 max-w-[52ch] text-tinta-suave">
          {chave ? tf(`${chave}.texto`) : resultado.estado === "enviado" ? tf("sucesso.texto") : tf("semServico.texto")}
        </p>
        {/* A referência é o que a pessoa pode precisar de dizer ao telefone: em
            grande, e a mesma que foi no assunto do email. */}
        {referencia && (
          <p className="mt-6 rounded-xl border border-tinta/15 px-4 py-4 sm:px-5">
            <span className="block text-xs font-semibold uppercase tracking-widest text-tinta-suave">{tf("referencia")}</span>
            <span className="titulo-display mt-1 block select-all text-xl tracking-[0.08em] sm:text-2xl sm:tracking-[0.12em]">{referencia}</span>
          </p>
        )}
        {resultado.estado === "sem-servico" && (
          <>
            <a
              href={`mailto:${resultado.destino}?subject=${encodeURIComponent(resultado.assunto)}&body=${encodeURIComponent(resultado.corpo)}`}
              className="premivel mt-6 inline-block rounded-full bg-tijolo px-7 py-4 text-sm font-semibold uppercase tracking-widest text-papel"
            >
              {tf("semServico.abrir")}
            </a>
            <details className="mt-6">
              <summary className="cursor-pointer text-sm text-tinta-suave">{tf("semServico.verTexto")}</summary>
              <pre className="mt-3 max-w-full overflow-x-auto whitespace-pre-wrap rounded-xl bg-tinta/5 p-4 text-sm">
                {resultado.corpo}
              </pre>
            </details>
          </>
        )}
      </section>
    </div>
  );
}

function Campo({
  id,
  nome,
  rotulo,
  erro,
  ajuda,
  tipo = "text",
  obrigatorio = false,
  autoComplete,
  valor,
  aoMudar,
  inputMode,
  maxLength,
}: {
  id: string;
  nome: string;
  rotulo: string;
  erro?: string;
  ajuda?: string;
  tipo?: string;
  obrigatorio?: boolean;
  autoComplete?: string;
  valor: string;
  aoMudar: (evento: { target: { value: string } }) => void;
  inputMode?: "numeric";
  maxLength?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-xs font-semibold uppercase tracking-widest text-tinta-suave">
        {rotulo}
      </label>
      <input
        id={id}
        name={nome}
        type={tipo}
        required={obrigatorio}
        value={valor}
        onChange={aoMudar}
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        aria-describedby={erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined}
        aria-invalid={erro ? true : undefined}
        className="mt-2 w-full rounded-xl border border-tinta/20 bg-papel px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tijolo"
      />
      {ajuda && !erro && (
        <p id={`${id}-ajuda`} className="mt-1.5 text-sm text-tinta-suave">
          {ajuda}
        </p>
      )}
      {erro && <Erro id={`${id}-erro`}>{erro}</Erro>}
    </div>
  );
}

/** `role="alert"`: o leitor de ecrã anuncia o erro quando ele aparece. */
function Erro({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" tabIndex={-1} className="mt-1.5 text-sm font-semibold text-tijolo">
      {children}
    </p>
  );
}
