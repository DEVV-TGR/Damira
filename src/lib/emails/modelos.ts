/**
 * Texto simples abre em qualquer cliente de correio e adapta-se ao telemóvel.
 * A loja recebe sempre português porque a mensagem é para a equipa, seja qual for a língua do cliente.
 * Não se fazem contas de dinheiro: o pedido guarda os valores do momento e o servidor dá os totais.
 * As datas usam Lisboa porque é aí que se prepara e levanta o pedido, independentemente do fuso do servidor.
 */
import { quantidadeDaLinha, pesaNaLoja } from "@/lib/ao-peso";
import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import { enGB, pt } from "date-fns/locale";
import type { Locale } from "@/i18n/routing";
import { ENTREGA_GRATIS_CENT, entregaGratis } from "@/lib/entregas";
import { FUSO } from "@/lib/horarios";
import { formatarCent } from "@/lib/preco";
import { urlDosEmails } from "./endereco";
import { telefoneArrumado } from "@/lib/telefone";
import { BLOCOS, NOME_REMETENTE, TEXTOS_EN, TEXTOS_LOJA, TEXTOS_PT, type ModeloCliente, type TextoModelo } from "./textos";
import { BLOCOS_ENTREGA, SO_DE_ENTREGA, textoDaEntrega } from "./textos-entrega";
import { avisoDeTeste, escreverHtmlEmail } from "./html";
import type { DadosCasa, DadosEmailPedido, ModeloEmail } from "./tipos";

export function escreverEmail(
  modelo: ModeloEmail,
  dados: DadosEmailPedido,
  casa: DadosCasa,
  locale: Locale,
): { assunto: string; texto: string; html: string } {
  const entrega = dados.entrega;
  const notaDaLoja = dados.observacoesDaLoja?.trim() || null;
  // O T07 pede dinheiro com um prazo que conta do aceite: sem aceite registado não há prazo que valha.
  if (entrega && modelo === "aceite-cliente" &&
    (dados.estado !== "confirmado" || !dados.aceiteEm || !Number.isFinite(+dados.aceiteEm))) {
    throw new Error("aceite-cliente: a transferência exige um aceite registado.");
  }
  // Uma entrega paga-se por transferência, num montante certo: a proposta e o «pagamento recebido»
  // não saem com preços por fixar (a fonte já os recusa; isto é a segunda tranca).
  const exigePrecos = (entrega !== undefined && (modelo === "resposta-cliente" || modelo === "transferencia-recebida-cliente")) || [
    "criado-confirmado-cliente", "confirmado-cliente", "aceite-cliente", "aceite-loja",
    "reagendado-cliente", "reagendado-loja", "alterado-cliente",
  ].includes(modelo) || (modelo === "criado-loja" && dados.estado === "confirmado");
  // Uma confirmação com montantes incompletos anuncia ao cliente um pedido que ainda não pode seguir.
  if (exigePrecos && (dados.faltamPrecos || dados.linhas.some((linha) => linha.precoUnitCent === null || (linha.totalCent === null && !pesaNaLoja(linha))))) {
    throw new Error(`${modelo}: um pedido confirmado tem de ter todas as linhas com preço.`);
  }
  const loja = modelo.endsWith("-loja");
  const lingua = loja ? "pt" : locale;
  const blocos = BLOCOS[lingua];
  const geral: TextoModelo = lingua === "pt" ? TEXTOS_PT[modelo] : TEXTOS_EN[modelo as ModeloCliente];
  const deEntrega = entrega ? textoDaEntrega(modelo, lingua, entrega) : null;
  /* ⚠️ Um texto geral com `{levantamento}` diz «Na loja» e «levantar»: numa entrega mandava o
     cliente buscar à loja o que a casa lhe leva a casa. Sem texto de entrega, falha (o emissor
     regista `dados-do-modelo`) em vez de sair. */
  if (entrega && !deEntrega && !SO_DE_ENTREGA.includes(modelo) && geral.corpo.includes("{levantamento}")) {
    throw new Error(`${modelo}: não tem texto de entrega.`);
  }
  const textos = deEntrega ?? geral;
  const opcoes = { in: tz(FUSO), locale: lingua === "pt" ? pt : enGB };
  // «10h30», como a Andreia escreve e como se diz em Portugal; o inglês fica com «10:30».
  const data = (instante: Date) => format(instante,
    lingua === "pt" ? "EEEE, d 'de' MMMM 'de' yyyy, 'às' HH'h'mm" : "EEEE d MMMM yyyy 'at' HH:mm", opcoes);
  const dataSemAno = (instante: Date) => format(instante,
    lingua === "pt" ? "EEEE, d 'de' MMMM, 'às' HH'h'mm" : "EEEE d MMMM 'at' HH:mm", opcoes);
  const hora = (instante: Date) => format(instante, lingua === "pt" ? "HH'h'mm" : "HH:mm", opcoes);
  const mesmoDia = (a: Date, b: Date) => format(a, "yyyy-MM-dd", opcoes) === format(b, "yyyy-MM-dd", opcoes);
  // A data do levantamento abre a linha debaixo do título («DATA DE LEVANTAMENTO»): começa por maiúscula.
  const maiuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase(lingua === "pt" ? "pt-PT" : "en-GB") + texto.slice(1);
  const dataCurta = (instante: Date) => format(instante, "EEE d/M HH:mm", opcoes).replace(".", "");
  const dinheiro = (cent: number) => {
    if (!Number.isSafeInteger(cent) || cent < 0) throw new Error("O dinheiro do email tem de chegar em cêntimos inteiros não negativos.");
    return formatarCent(cent, lingua);
  };
  const obrigatorio = <T,>(valor: T | undefined, campo: string): T => {
    if (valor === undefined || valor === "") throw new Error(`${modelo}: falta ${campo}.`);
    return valor;
  };
  const taxaEntrega = () => {
    const taxa = obrigatorio(entrega?.taxaCent ?? undefined, "taxaEntrega");
    if (!Number.isSafeInteger(taxa) || taxa < 0) throw new Error("A taxa de entrega tem de chegar em cêntimos inteiros não negativos.");
    return taxa;
  };
  /* O que se paga: os produtos (já com o desconto) e, numa entrega com orçamento, a taxa, que não
     leva desconto. Antes do orçamento a taxa não se sabe, e o valor é só o dos produtos. */
  const aPagar = () => dados.totalCent + (entrega && entrega.taxaCent !== null ? taxaEntrega() : 0);
  /* Numa entrega com intervalo, «entre as 10h00 e as 11h00»: o início é a hora gravada, o fim o
     `ate` do orçamento. Sem intervalo, a data como num levantamento. */
  const quando = (inicio: Date) => {
    const ate = entrega?.ate;
    if (!ate || !mesmoDia(inicio, ate)) return data(inicio);
    const dia = format(inicio, lingua === "pt" ? "EEEE, d 'de' MMMM 'de' yyyy" : "EEEE d MMMM yyyy", opcoes);
    return lingua === "pt" ? `${dia}, entre as ${hora(inicio)} e as ${hora(ate)}` : `${dia}, between ${hora(inicio)} and ${hora(ate)}`;
  };
  const nomeLinha = (linha: DadosEmailPedido["linhas"][number]) =>
    linha.detalhe ? `${linha.nome} (${linha.detalhe})` : linha.nome;
  const partesLinhas = (paraLoja: boolean, comUnitario: boolean) => dados.linhas.map((linha) => {
    const nome = nomeLinha(linha);
    const quantidade = linha.unidade === "kg" && linha.unidades
      ? quantidadeDaLinha(linha).replace("un.", lingua === "pt" ? "un." : "pcs")
      : linha.unidade === "kg"
      ? `${new Intl.NumberFormat(lingua === "pt" ? "pt-PT" : "en-GB", { maximumFractionDigits: 20 }).format(linha.quantidade)} kg`
      : String(linha.quantidade);
    const unitario = linha.precoUnitCent === null ? null : dinheiro(linha.precoUnitCent);
    const inicio = `${quantidade} × ${nome}`;
    if (linha.totalCent === null && linha.aoQuilo && linha.unidades && unitario !== null) return { nome: `${inicio} (${unitario}/kg)`, valor: lingua === "pt" ? "Pesa-se na loja" : "Weighed in store" };
    if (linha.totalCent === null) return { nome: inicio, valor: paraLoja ? TEXTOS_LOJA.semPreco : blocos.semPreco };
    const total = dinheiro(linha.totalCent);
    if (linha.aoQuilo && unitario !== null) return { nome: `${inicio} (${unitario}/kg)`, valor: total };
    if (paraLoja && comUnitario && unitario !== null && !linha.fixadoAgora) return { nome: `${inicio} - ${unitario}`, valor: total };
    return { nome: inicio, valor: total };
  });
  const linhas = (paraLoja: boolean, comUnitario: boolean) => partesLinhas(paraLoja, comUnitario)
    .map((linha) => `${linha.nome} - ${linha.valor}`).join("\n");
  /* ⚠️ Numa entrega com orçamento, o total é o que o cliente transfere: não é «indicativo», nem leva
     a nota de que se acerta pelo peso. Com produtos ao quilo, a casa combina o valor final com o
     cliente antes do aceite (`pedidos.md` › O orçamento e o aceite), e o orçamento já o traz. O
     preço ao quilo fica na linha. */
  const temAoQuilo = dados.linhas.some((linha) => linha.aoQuilo) && !(entrega && entrega.taxaCent !== null);
  const indicativo = temAoQuilo ? blocos.sufixoIndicativo : "";
  const campos: Record<string, string | (() => string)> = {
    referencia: dados.referencia,
    primeiroNome: dados.cliente.nome.trim().split(/\s+/)[0],
    nomeCompleto: dados.cliente.nome,
    email: dados.cliente.email,
    telefoneCliente: telefoneArrumado(dados.cliente.telefone),
    nif: dados.cliente.nif || TEXTOS_LOJA.naoIndicado,
    nomeCasa: casa.nome,
    morada: [casa.morada, casa.localidade].filter(Boolean).join(", "),
    telefoneCasa: casa.telefone,
    moradaEntrega: () => obrigatorio(entrega?.morada.trim(), "moradaEntrega"),
    // Para a casa pôr a taxa: «A 3,2 km da loja, em linha reta.» Sem medida, a linha fica vazia.
    distanciaEntrega: () => entrega?.distanciaM === undefined ? "" : `A ${new Intl.NumberFormat("pt-PT", {
      minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(entrega.distanciaM / 1000)} km da loja, em linha reta.`,
    taxaEntrega: () => {
      const taxa = taxaEntrega();
      if (taxa > 0) return dinheiro(taxa);
      return entregaGratis(dados.totalCent + (dados.descontoCent ?? 0))
        ? BLOCOS_ENTREGA[lingua].gratisAPartir.replace("{valor}", dinheiro(ENTREGA_GRATIS_CENT))
        : BLOCOS_ENTREGA[lingua].gratis;
    },
    // O montante da transferência: tem de haver taxa, mesmo que seja zero.
    montanteEntrega: () => dinheiro(dados.totalCent + taxaEntrega()),
    iban: () => obrigatorio(entrega?.conta?.iban.trim(), "iban"),
    beneficiario: () => obrigatorio(entrega?.conta?.beneficiario.trim(), "beneficiario"),
    prazoTransferencia: () => data(obrigatorio(entrega?.prazoTransferencia, "prazoTransferencia")),
    estadoTransferencia: () => entrega?.transferenciaRecebida ? "recebida." : "ainda por receber.",
    pagamentoEntregaLoja: () => [
      ...linhasAntesDoTotal().map((linha) => linha.texto),
      dados.faltamPrecos
        ? preencher("Por transferência, depois de o cliente aceitar o orçamento. Produtos, conhecido até agora: {valor}{indicativo} (sem preço: {semPrecos}).")
        : preencher("Por transferência, depois de o cliente aceitar o orçamento. Produtos, sem a taxa de entrega: {valor}{indicativo}"),
    ].join("\n"),
    rodapeEntrega: () => preencher(BLOCOS_ENTREGA[lingua].rodape),
    levantamento: maiuscula(quando(dados.levantamentoEm)),
    dataAssunto: format(dados.levantamentoEm,
      lingua === "pt" ? "EEEE, d 'de' MMMM, HH:mm" : "EEEE d MMMM, HH:mm", opcoes),
    dataCurta: dataCurta(dados.levantamentoEm),
    criado: data(dados.criadoEm),
    anterior: () => maiuscula(data(obrigatorio(dados.levantamentoAnteriorEm, "levantamentoAnteriorEm"))),
    expira: () => data(obrigatorio(dados.expiraEm, "expiraEm")),
    expiraCurta: () => dataCurta(obrigatorio(dados.expiraEm, "expiraEm")),
    aceite: () => data(obrigatorio(dados.aceiteEm, "aceiteEm")),
    reagendado: () => data(obrigatorio(dados.reagendadoEm, "reagendadoEm")),
    linkPainel: () => `${urlDosEmails()}/painel?pedido=${encodeURIComponent(obrigatorio(dados.pedidoId, "pedidoId"))}`,
    linkAceitar: () => obrigatorio(dados.linkAceitar, "linkAceitar"),
    linhas: () => linhas(false, false),
    linhasLoja: () => linhas(true, true),
    linhasLembrete: () => linhas(true, false),
    observacoes: dados.observacoes || TEXTOS_LOJA.naoIndicado,
    // Entra como valor, numa só passagem: chavetas ou HTML que a gerente escreva ficam texto.
    observacoesLoja: () => obrigatorio(notaDaLoja ?? undefined, "observacoesDaLoja"),
    valor: () => aPagar() === 0 && dados.linhas.some(pesaNaLoja)
      ? lingua === "pt" ? "A calcular na loja" : "Calculated in store" : dinheiro(aPagar()),
    indicativo,
    semPrecos: () => dados.linhas.filter((linha) => linha.precoUnitCent === null)
      .map((linha) => nomeLinha(linha)).join(", "),
    // Sem o pedido guardado (`soPorEmail`) não há prazo, nem painel, nem talão, e nada o confirmou: o
    // assunto leva sempre a data, que é o que a casa procura, e o fim diz como se responde hoje.
    estado: dados.estado === "confirmado" ? (dados.soPorEmail ? TEXTOS_LOJA.novo : TEXTOS_LOJA.confirmado) : TEXTOS_LOJA.porConfirmar,
    estadoAssunto: () => dados.estado === "confirmado"
      ? (dados.soPorEmail ? TEXTOS_LOJA.novo : TEXTOS_LOJA.confirmado)
      : dados.soPorEmail ? TEXTOS_LOJA.porConfirmar : preencher(TEXTOS_LOJA.porConfirmarAte),
    levantamentoAssunto: dados.estado === "confirmado" || dados.soPorEmail ? ` · ${dataCurta(dados.levantamentoEm)}` : "",
    avisoPrazo: () => dados.estado === "por-confirmar" && !dados.soPorEmail ? `\n${preencher(TEXTOS_LOJA.avisoPrazo)}` : "",
    pretendida: dados.estado === "por-confirmar" ? TEXTOS_LOJA.pretendida : "",
    fimLoja: dados.soPorEmail ? TEXTOS_LOJA.fimSoPorEmail
      : dados.estado === "confirmado" ? TEXTOS_LOJA.fimConfirmado : TEXTOS_LOJA.fimPorConfirmar,
    pagamentoLoja: () => [
      ...linhasAntesDoTotal().map((linha) => linha.texto),
      preencher(dados.faltamPrecos ? TEXTOS_LOJA.pagamentoIncompleto : TEXTOS_LOJA.pagamento),
    ].join("\n"),
    saudacao: () => preencher(blocos.saudacao),
    pagar: blocos.pagar,
    fila: blocos.fila,
    rodape: () => preencher(blocos.rodape),
    rodapePendente: () => preencher(blocos.rodapePendente),
    assinatura: () => preencher(blocos.assinatura),
    nomeRemetente: NOME_REMETENTE,
    blocoIndicativo: temAoQuilo ? `\n\n${blocos.indicativo}` : "",
    total: () => [...linhasAntesDoTotal().map((linha) => linha.texto), preencher(dados.faltamPrecos ? blocos.totalConhecido : blocos.total)].join("\n"),
    subtotal: () => dinheiro(dados.totalCent + (dados.descontoCent ?? 0)),
    desconto: () => dinheiro(dados.descontoCent ?? 0),
    percentagem: String(dados.descontoPercentagem ?? 0),
    alteracoes: () => {
      if (!dados.edicao) return "";
      const { antes, depois } = dados.edicao;
      const pt = lingua === "pt";
      const linhas: string[] = [];
      const nome = (l: typeof antes.linhas[number]) => l.variante ? `${l.nome} (${l.variante})` : l.nome;
      for (const l of antes.linhas) {
        const atual = depois.linhas.find(n => n.linhaId === l.linhaId);
        if (!atual) linhas.push(`${pt ? "Retirado" : "Removed"}: ${nome(l)} (${l.quantidade})`);
        else if (atual.quantidade !== l.quantidade) linhas.push(`${nome(l)}: ${l.quantidade} → ${atual.quantidade}`);
      }
      for (const l of depois.linhas) {
        if (!antes.linhas.some(a => a.linhaId === l.linhaId)) linhas.push(`${pt ? "Acrescentado" : "Added"}: ${nome(l)} (${l.quantidade})`);
      }
      const data = (iso: string, ate: string | null) => `${dataSemAno(new Date(iso))} ${hora(new Date(iso))}${ate ? ` - ${hora(new Date(ate))}` : ""}`;
      if (antes.levantamentoEm !== depois.levantamentoEm || antes.entregaAte !== depois.entregaAte) {
        linhas.push(`${pt ? "Data e hora" : "Date and time"}: ${data(antes.levantamentoEm, antes.entregaAte)} → ${data(depois.levantamentoEm, depois.entregaAte)}`);
      }
      if (antes.totalCent !== depois.totalCent) linhas.push(`${pt ? "Total conhecido" : "Known total"}: ${dinheiro(antes.totalCent)} → ${dinheiro(depois.totalCent)}`);
      return linhas.join("\n");
    },
    mudancas: () => {
      const precos = dados.linhas.filter((linha) => linha.fixadoAgora).map((linha) =>
        `${nomeLinha(linha)}: ${pesaNaLoja(linha) && linha.precoUnitCent !== null ? `${dinheiro(linha.precoUnitCent)}/kg · ${lingua === "pt" ? "Pesa-se na loja" : "Weighed in store"}` : linha.totalCent === null ? blocos.semPreco : dinheiro(linha.totalCent)}`);
      const antes = dados.levantamentoAnteriorEm;
      // No mesmo dia basta a hora («12h00 (em vez das 10h30)»); noutro dia, a data inteira.
      if (antes) precos.push(mesmoDia(antes, dados.levantamentoEm)
        ? preencher(blocos.mudancaHora, { antes: hora(antes), depois: hora(dados.levantamentoEm) })
        : preencher(blocos.mudancaData, { antes: dataSemAno(antes), depois: maiuscula(dataSemAno(dados.levantamentoEm)) }));
      return precos.join("\n");
    },
  };
  /**
   * O que vai por cima do total. O desconto da loja: «Subtotal» e «Desconto (10%): −…», só num
   * pedido que o teve; com preços por fixar não há subtotal que valha, e diz-se só que se aplica ao
   * total final. Depois, numa entrega com orçamento, a taxa, que não leva desconto. O `destaque` é o
   * do desconto, a tijolo no HTML; a taxa vai como as linhas.
   */
  function linhasAntesDoTotal(): { texto: string; destaque: boolean }[] {
    const linhas: { texto: string; destaque: boolean }[] = [];
    if (dados.linhas.some(l => l.aoQuilo && l.unidades && l.totalCent === null && l.precoUnitCent !== null)) {
      linhas.push({ texto: lingua === "pt"
        ? "Os produtos pedidos à unidade que se pagam ao kg não estão incluídos no total."
        : "Products ordered by the piece and priced per kg are excluded from the total.", destaque: false });
    }
    if (dados.descontoPercentagem ?? 0) {
      if (dados.faltamPrecos) linhas.push({ texto: preencher(blocos.descontoAConfirmar), destaque: true });
      else if (dados.descontoCent ?? 0) {
        linhas.push({ texto: preencher(blocos.subtotal), destaque: false }, { texto: preencher(blocos.desconto), destaque: true });
      }
    }
    if (entrega && entrega.taxaCent !== null) linhas.push({ texto: preencher(BLOCOS_ENTREGA[lingua].taxa), destaque: false });
    return linhas;
  }
  function preencher(texto: string, adicionais: Partial<Record<string, string>> = {}): string {
    // Uma só passagem: um nome ou uma observação com chavetas nunca vira um marcador.
    return texto.replace(/\{(\w+)\}/g, (_, chave: string) => {
      const valor = adicionais[chave] ?? campos[chave];
      if (valor === undefined) throw new Error(`Marcador de email desconhecido: ${chave}`);
      return typeof valor === "function" ? valor() : valor;
    });
  }
  const corpoEscolhido = modelo === "cancelado-cliente" && obrigatorio(dados.canceladoPor, "canceladoPor") === "loja"
    ? (textos.corpoGerente ?? textos.corpo) : textos.corpo;
  /* Sem mensagem da gerente, o parágrafo inteiro sai (título incluído), e não fica um título
     solto por cima de nada. Corta-se no modelo, antes de preencher: o texto e o HTML partem os
     parágrafos do mesmo corpo. */
  const corpoModelo = notaDaLoja ? corpoEscolhido
    : corpoEscolhido.split("\n\n").filter((parte) => !parte.includes("{observacoesLoja}")).join("\n\n");
  // A encomenda que existe apenas por email não tem detalhe no painel.
  const corpo = loja && dados.pedidoId && !dados.soPorEmail
    ? `${corpoModelo}\n\n{linkPainel}`
    : corpoModelo;
  const texto = preencher(corpo);
  return {
    // Num pedido só por email (o site em modo de teste) o assunto fica sem «[TESTE]»: pode ser verdadeiro.
    assunto: `${dados.modoDeTeste && !dados.soPorEmail ? "[TESTE] " : ""}${preencher(textos.assunto)}`,
    texto: `${dados.modoDeTeste ? `${avisoDeTeste(dados, blocos)}\n\n` : ""}${texto}`,
    html: escreverHtmlEmail({ corpo, campos, partesLinhas, linhasAntesDoTotal, blocos, dados, casa, lingua }),
  };
}
