import type { Pedido } from "@/lib/dados/tipos";
import { registoDoTalao, rotuloRegisto } from "@/lib/painel";
import { quantidadeDaLinha } from "@/lib/ao-peso";
import { descontoCent } from "@/lib/desconto";
import { totalAPagarCent } from "@/lib/entregas";
import { FUSO } from "@/lib/horarios";
import { cobrancaNaLoja, diaDeLisboa, diaPorExtenso, rotuloPagamento } from "@/lib/painel";
import { horaDeLisboa } from "@/lib/painel-ligacao";
import { formatarCent } from "@/lib/preco";

/**
 * # O talão (`impressao.md`)
 *
 * O talão é composto aqui como uma lista de linhas já com a largura do papel,
 * e só depois traduzido para a impressora (`talao-epos.ts`). A divisão é de
 * propósito: o que o talão diz decide-se uma vez, e a forma de o mandar — do
 * tablet pelo IP, ou do servidor pelo Server Direct Print — ainda depende do
 * modelo que a loja tem. Os dois caminhos falam ePOS-Print, e os dois leem
 * daqui.
 *
 * Puro e sem dados: `agora` entra como argumento, e as horas são as de Lisboa
 * (regra 3 do AGENTS.md).
 */

/**
 * Colunas de uma TM-m30 em papel de 80 mm, na letra normal (Font A), **já
 * descontada a margem**. A impressora imprime 576 pontos de largura (48
 * colunas de 12); na visita, o talão a preto saía colado às bordas do papel, e
 * o `talao-epos.ts` tira 12 pontos (1,5 mm) a cada lado. Ficam 46. Com
 * `grande` a letra tem o dobro da largura, e cabe metade.
 */
export const COLUNAS = 46;

export type Linha = {
  texto: string;
  /** Letra de altura e largura duplas: cabem `COLUNAS / 2`. */
  grande: boolean;
  negrito: boolean;
  /**
   * Fundo preto, texto branco. A linha já vem preenchida com espaços até à
   * largura toda — a impressora só inverte onde há carateres, e sem isso a
   * faixa ficava do tamanho da palavra.
   */
  invertido: boolean;
};

/**
 * - `bloco`: só o «HOJE · QUINTA 14:30» invertido.
 * - `inteiro`: o talão inteiro a preto, como se pediu na reunião de 23/09.
 *
 * Os dois existem até se testarem na impressora verdadeira: um fundo todo
 * preto imprime mais devagar e pode manchar (`impressao.md`).
 */
export type Fundo = "bloco" | "inteiro";

export type OpcoesTalao = { agora: Date; fundo: Fundo };

type Estilo = Partial<Omit<Linha, "texto">> & { centro?: boolean; recuo?: number };

const larguraDe = (grande: boolean) => (grande ? COLUNAS / 2 : COLUNAS);

/**
 * O que a impressora não tem na tabela de carateres sai como «?». O
 * `formatarCent` escreve o «€» depois de um espaço inquebrável, e o
 * `Intl` de outros sítios usa o espaço estreito: os dois passam a espaço.
 */
export const normalizar = (texto: string): string =>
  texto
    .replace(/[  ]/g, " ")
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");

/**
 * Parte um texto em linhas de `largura`, pelas palavras; uma palavra maior do
 * que a linha é cortada. Parte só nos espaços normais: o inquebrável do
 * «12,50 €» mantém o «€» agarrado ao número, e só depois passa a espaço.
 */
export function partir(texto: string, largura: number): string[] {
  const linhas: string[] = [];
  for (const paragrafo of texto.split("\n")) {
    let atual = "";
    for (let palavra of paragrafo.split(/ +/).filter(Boolean).map(normalizar)) {
      while (palavra.length > largura) {
        if (atual) linhas.push(atual);
        linhas.push(palavra.slice(0, largura));
        palavra = palavra.slice(largura);
        atual = "";
      }
      if (!atual) atual = palavra;
      else if (atual.length + 1 + palavra.length <= largura) atual += ` ${palavra}`;
      else {
        linhas.push(atual);
        atual = palavra;
      }
    }
    linhas.push(atual);
  }
  return linhas;
}

/** Texto à esquerda e à direita na mesma linha; se não couberem, a esquerda parte-se e a direita fica na primeira. */
function emColunas(esquerda: string, direita: string, largura: number): string[] {
  const espaco = largura - direita.length - 1;
  const [primeira, ...resto] = partir(esquerda, espaco);
  return [primeira.padEnd(espaco + 1) + direita, ...resto];
}

class Composicao {
  readonly linhas: Linha[] = [];
  constructor(private readonly tudoInvertido: boolean) {}

  /** Uma ou mais linhas, partidas à largura do papel. */
  escrever(texto: string, { recuo = 0, ...estilo }: Estilo = {}) {
    const largura = larguraDe(estilo.grande ?? false) - recuo;
    for (const linha of partir(texto, largura)) this.linhaPronta(" ".repeat(recuo) + linha, estilo);
  }

  linhaPronta(texto: string, { centro = false, ...estilo }: Estilo = {}) {
    const grande = estilo.grande ?? false;
    const invertido = this.tudoInvertido || (estilo.invertido ?? false);
    const largura = larguraDe(grande);
    let linha = normalizar(texto);
    /* O centro faz-se aqui e não na impressora: assim o mesmo talão sai igual
       pelos dois caminhos, e a faixa invertida fica com o texto ao meio. */
    if (centro) linha = " ".repeat(Math.max(0, Math.floor((largura - linha.length) / 2))) + linha;
    if (invertido) linha = linha.padEnd(largura);
    this.linhas.push({ texto: linha, grande, negrito: estilo.negrito ?? false, invertido });
  }

  separador() {
    this.linhaPronta("-".repeat(COLUNAS));
  }

  vazia() {
    this.linhaPronta("");
  }
}

const DIA_DA_SEMANA = new Intl.DateTimeFormat("pt-PT", { weekday: "long", timeZone: FUSO });
const DATA_CURTA = new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit", timeZone: FUSO });

/** «QUINTA», «SÁBADO» — o «-feira» não cabe na faixa em letra grande. */
const diaDaSemanaCurto = (instante: Date): string => DIA_DA_SEMANA.format(instante).split("-")[0].toUpperCase();

/** «quinta-feira, 8 de outubro, 14:30» */
const levantamentoPorExtenso = (instante: Date): string => `${diaPorExtenso(instante)}, ${horaDeLisboa(instante)}`;

/** «12 x», «1,5 kg», ou «10 un. (≈ 250 g)» num produto ao kg pedido à unidade (`ao-peso.ts`). */
const quantidade = (linha: Pedido["linhas"][number]): string => quantidadeDaLinha(linha, "x");

function cabecalho(c: Composicao, subtitulo: string) {
  c.linhaPronta("DAMIRA", { grande: true, negrito: true, centro: true });
  c.linhaPronta(subtitulo, { centro: true });
  c.separador();
}

/**
 * O que o balcão lê num produto ao kg pago na loja: o texto é o da Andreia (Notion,
 * «Talão - Produtos vendidos kg», 03/12), com o hífen curto do resto do site. Cabe
 * numa linha de 46 colunas, e vai invertido pela mesma razão da foto para imprimir:
 * se passar despercebido, o balcão cobra o valor estimado.
 */
export const PESAR_AO_KG = "VENDA AO KG - PESAR E COBRAR PELO PESO REAL";

function artigos(c: Composicao, pedido: Pedido, comPrecos: boolean) {
  const pesaNaLoja = pedido.modoPagamento === "na-loja";
  for (const linha of pedido.linhas) {
    const nome = `${quantidade(linha)} ${linha.nome}${linha.variante ? ` (${linha.variante})` : ""}`;
    const aoKg = pesaNaLoja && linha.unidade === "kg";
    /* Uma linha sem preço só existe num pedido que a casa ainda não confirmou,
       e esse não imprime (`pedidos.md`). Se chegar aqui, o talão diz que falta
       o preço, em vez de escrever «0,00 €» à frente da cozinha.
       Ao kg, o preço é o do quilo, e não o da linha: o total da linha é uma
       estimativa, e um número à direita lê-se como o que se cobra. */
    const preco =
      linha.precoUnitarioCent === null
        ? "a definir"
        : aoKg
          ? `${formatarCent(linha.precoUnitarioCent, "pt")}/kg`
          : linha.totalCent === null ? "a definir" : formatarCent(linha.totalCent, "pt");
    for (const texto of comPrecos ? emColunas(nome, normalizar(preco), COLUNAS) : partir(nome, COLUNAS)) {
      c.linhaPronta(texto, { negrito: true });
    }
    for (const escolha of linha.escolhas) c.escrever(`- ${escolha}`, { recuo: 3 });
    if (linha.notas) c.escrever(`Nota: ${linha.notas}`, { recuo: 3 });
    fotosDoBolo(c, linha);
    /* No fim do artigo, e não logo a seguir ao nome: as escolhas e as notas são
       da cozinha e leem-se coladas ao artigo; o aviso é do balcão. */
    if (comPrecos && aoKg) c.escrever(PESAR_AO_KG, { negrito: true, invertido: true });
  }
}

/**
 * As fotos do bolo personalizado não saem no papel — uma térmica a preto e
 * branco imprime-as ilegíveis —, mas o talão diz que existem, uma linha por
 * tipo (`impressao.md` › Bolos personalizados). A de imprimir vai invertida:
 * é um passo da produção, e se passar despercebida o bolo sai sem ela.
 */
function fotosDoBolo(c: Composicao, linha: Pedido["linhas"][number]) {
  const fotos = linha.personalizacao?.bolo?.fotos;
  if (!fotos) return;
  if (fotos.imprimir) c.escrever("FOTO PARA IMPRIMIR NO BOLO - ver no painel", { negrito: true, invertido: true });
  const n = fotos.referencia.length;
  if (n > 0) c.escrever(`${n} ${n === 1 ? "foto" : "fotos"} de referência - ver no painel`, { recuo: 3 });
}

/** A morada de uma entrega, como se escreve num envelope. */
function moradaDaEntrega(entrega: NonNullable<Pedido["entrega"]>): string[] {
  return [
    [entrega.rua, entrega.porta].filter(Boolean).join(", "),
    `${entrega.codigoPostal} ${entrega.localidade}`,
  ];
}

/**
 * O que o cliente ainda tem de pagar, nas linhas grandes do fim do talão.
 *
 * Desde 04/11 paga-se na loja: o talão de um levantamento diz
 * `A PAGAR NA LOJA` e o valor (`pedidos.md` › Dinheiro), e **nunca** `PAGO`,
 * que era o pagamento online e mandava o balcão entregar sem cobrar. O `total`
 * e o `sinal` são do Stripe, que está a dormir: ficam com o rótulo de antes
 * para o dia em que voltar.
 */
function linhasDoPagamento(pedido: Pedido): string[] {
  /* Uma entrega paga-se por transferência, e a cozinha prepara sem esperar por
     ela (`pedidos.md` › O orçamento e o aceite): o talão diz se já chegou, para
     a casa ver o risco que aceitou. */
  if (pedido.modoPagamento === "transferencia") {
    if (pedido.entrega?.transferenciaRecebidaEm) return ["TRANSFERÊNCIA", "RECEBIDA"];
    return ["TRANSFERÊNCIA", "POR RECEBER", normalizar(formatarCent(totalAPagar(pedido), "pt"))];
  }
  if (pedido.modoPagamento !== "na-loja") return partir(rotuloPagamento(pedido), COLUNAS / 2);
  /* Com produtos ao kg, o número grande é só o que se cobra sem pesar, e diz-se
     que o resto vem da balança (`cobrancaNaLoja`). */
  const { aoKg, fixoCent } = cobrancaNaLoja(pedido);
  if (aoKg) {
    return fixoCent > 0
      ? ["A PAGAR NA LOJA", normalizar(formatarCent(fixoCent, "pt")), "+ PRODUTOS AO KG"]
      : ["A PAGAR NA LOJA", "PRODUTOS AO KG"];
  }
  return ["A PAGAR NA LOJA", normalizar(formatarCent(fixoCent, "pt"))];
}

/**
 * O que o cliente paga ao todo: a conta das entregas (`totalAPagarCent`), a mesma
 * da página do orçamento e dos emails. Uma taxa por fixar dá `null` lá; um pedido
 * assim não está confirmado e não imprime, e se chegar aqui o talão mostra só os
 * produtos, com a linha da entrega a dizer «a definir».
 */
const totalAPagar = (pedido: Pedido): number => totalAPagarCent(pedido) ?? pedido.totalCent;

/**
 * O talão de um pedido confirmado — é a ordem para a cozinha (`pedidos.md` ›
 * Estados). Leva o que `impressao.md` › Decidido diz, por esta ordem:
 * primeiro o que a cozinha procura de relance (quando e qual), e por fim o
 * dinheiro.
 */
export function talaoDoPedido(pedido: Pedido, { agora, fundo }: OpcoesTalao): Linha[] {
  const c = new Composicao(fundo === "inteiro");
  const hora = horaDeLisboa(pedido.levantamentoEm);
  const ehHoje = diaDeLisboa(pedido.levantamentoEm) === diaDeLisboa(agora);

  cabecalho(c, "Pedido online");
  if (pedido.impressoEm && pedido.alteradoEm) {
    c.linhaPronta("ALTERAÇÃO DE PEDIDO", { negrito: true, invertido: true, centro: true });
    c.escrever("Substitui o talão anterior", { negrito: true });
  }
  if (ehHoje) {
    c.linhaPronta(`HOJE · ${diaDaSemanaCurto(pedido.levantamentoEm)} ${hora}`, {
      grande: true,
      negrito: true,
      invertido: true,
      centro: true,
    });
  } else {
    c.linhaPronta(`${diaDaSemanaCurto(pedido.levantamentoEm)} ${DATA_CURTA.format(pedido.levantamentoEm)} ${hora}`, {
      grande: true,
      negrito: true,
      centro: true,
    });
  }
  c.linhaPronta(pedido.referencia, { grande: true, negrito: true, centro: true });
  for (const edicao of registoDoTalao(pedido)) {
    c.escrever(rotuloRegisto(edicao), { negrito: true });
    c.escrever(`${DATA_CURTA.format(edicao.em)} ${horaDeLisboa(edicao.em)}`);
  }
  const { entrega } = pedido;
  if (entrega) {
    /* Uma entrega sai da cozinha para fora: a palavra vai no topo, invertida,
       para ninguém a pôr na prateleira dos levantamentos. */
    c.linhaPronta("ENTREGA AO DOMICÍLIO", { negrito: true, invertido: true, centro: true });
    const ate = entrega.ate ? `-${horaDeLisboa(entrega.ate)}` : "";
    c.escrever(`Entrega: ${levantamentoPorExtenso(pedido.levantamentoEm)}${ate}`);
  } else {
    c.escrever(`Levantamento: ${levantamentoPorExtenso(pedido.levantamentoEm)}`);
  }
  c.separador();

  c.escrever(pedido.cliente.nome, { negrito: true });
  if (pedido.cliente.telefone) c.escrever(`Tel. ${pedido.cliente.telefone}`);
  if (entrega) for (const linha of moradaDaEntrega(entrega)) c.escrever(linha);
  if (pedido.cliente.nif) c.escrever(`NIF ${pedido.cliente.nif}`);
  c.separador();

  artigos(c, pedido, true);

  if (pedido.observacoes) {
    c.separador();
    c.escrever("OBSERVAÇÕES", { negrito: true });
    c.escrever(pedido.observacoes);
  }
  c.separador();

  /* O desconto da loja (`pedidos.md` › Dinheiro): o `totalCent` já o tem, e o
     subtotal é a soma dos dois. Diz-se no papel para o balcão não o descontar
     outra vez ao cobrar. */
  const valor = (cent: number) => normalizar(formatarCent(cent, "pt"));
  const emLinhas = (esquerda: string, direita: string, negrito = false) => {
    for (const texto of emColunas(esquerda, direita, COLUNAS)) c.linhaPronta(texto, { negrito });
  };
  const { aoKg, fixoCent } = cobrancaNaLoja(pedido);
  if (pedido.modoPagamento === "na-loja" && aoKg) {
    /* Ao kg (`cobrancaNaLoja`): o subtotal e o total do pedido trazem o valor
       estimado, e não se imprimem. O que se imprime é a parte que se cobra sem
       pesar, e como se faz a conta do resto, desconto incluído. */
    const fixoSemDesconto = pedido.linhas.reduce((s, l) => s + (l.unidade === "kg" ? 0 : (l.totalCent ?? 0)), 0);
    if (fixoSemDesconto > 0) {
      if (pedido.descontoPercentagem > 0) {
        emLinhas("Produtos à unidade", valor(fixoSemDesconto));
        emLinhas(`Desconto (${pedido.descontoPercentagem}%)`, `-${valor(descontoCent(fixoSemDesconto, pedido.descontoPercentagem))}`);
      }
      emLinhas("TOTAL sem os produtos ao kg", valor(fixoCent), true);
    }
    const desconto = pedido.descontoPercentagem > 0 ? ` e descontar ${pedido.descontoPercentagem}%` : "";
    c.escrever(`Produtos ao kg: pesar, multiplicar pelo preço/kg${desconto}.`, { negrito: true });
  } else {
    if (pedido.descontoCent > 0) {
      emLinhas("Subtotal", valor(pedido.totalCent + pedido.descontoCent));
      emLinhas(`Desconto (${pedido.descontoPercentagem}%)`, `-${valor(pedido.descontoCent)}`);
    }
    if (entrega) emLinhas("Entrega", entrega.custoCent === null ? "a definir" : entrega.custoCent === 0 ? "grátis" : valor(entrega.custoCent));
    emLinhas("TOTAL", valor(totalAPagar(pedido)), true);
  }
  c.vazia();
  for (const texto of linhasDoPagamento(pedido)) c.linhaPronta(texto, { grande: true, negrito: true, centro: true });
  c.vazia();
  c.linhaPronta("Documento sem valor fiscal", { centro: true });
  c.linhaPronta(`Impresso ${DATA_CURTA.format(agora)} ${horaDeLisboa(agora)}`, { centro: true });
  return c.linhas;
}

/**
 * O talão de cancelamento (`pedidos.md` › Cancelar): o outro já está na
 * cozinha, e é este que diz para parar. Leva os artigos, sem preços, para quem
 * o lê não ter de ir procurar o primeiro.
 */
export function talaoDeCancelamento(pedido: Pedido, { agora, fundo }: OpcoesTalao): Linha[] {
  const c = new Composicao(fundo === "inteiro");
  cabecalho(c, "Pedido online");
  c.linhaPronta("CANCELADO", { grande: true, negrito: true, invertido: true, centro: true });
  c.linhaPronta(pedido.referencia, { grande: true, negrito: true, centro: true });
  for (const edicao of registoDoTalao(pedido)) {
    c.escrever(rotuloRegisto(edicao), { negrito: true });
    c.escrever(`${DATA_CURTA.format(edicao.em)} ${horaDeLisboa(edicao.em)}`);
  }
  c.escrever(`${pedido.entrega ? "Entrega prevista" : "Levantamento previsto"}: ${levantamentoPorExtenso(pedido.levantamentoEm)}`);
  c.escrever(pedido.cliente.nome, { negrito: true });
  c.separador();
  artigos(c, pedido, false);
  c.separador();
  c.linhaPronta(`Impresso ${DATA_CURTA.format(agora)} ${horaDeLisboa(agora)}`, { centro: true });
  return c.linhas;
}

/**
 * Só para o teste na loja: todos os carateres que o talão usa, para se ver
 * quais a impressora não tem. Na visita de 15/11 não saiu nenhum «?», e por
 * isso o `talao-epos.ts` ficou só com o modo de texto. Fica para confirmar se
 * um dia a impressora mudar.
 */
export function talaoDeCarateres(): Linha[] {
  const c = new Composicao(false);
  cabecalho(c, "Teste de carateres");
  c.escrever("minúsculas: á à â ã é ê í ó ô õ ú ç ü");
  c.escrever("MAIÚSCULAS: Á À Â Ã É Ê Í Ó Ô Õ Ú Ç");
  c.escrever("outros: € º ª « » · ×");
  c.escrever("Pastelaria · Leitão · Pão de Ló · Açúcar");
  c.linhaPronta("ÇÃO € 12,50", { grande: true, negrito: true });
  c.linhaPronta("ÇÃO € 12,50", { grande: true, negrito: true, invertido: true });
  return c.linhas;
}
