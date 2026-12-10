import { describe, expect, it } from "vitest";
import type { Pedido } from "@/lib/dados/tipos";
import { aplicarDesconto } from "@/lib/desconto";
import { COLUNAS, type Linha, normalizar, PESAR_AO_KG, partir, talaoDeCancelamento, talaoDeCarateres, talaoDoPedido } from "./talao";
import { emEposPrint, enderecoDoServico, envelopeSoap, ipDaRedeLocal, lerResposta } from "./talao-epos";
import { pedidoDeExemplo } from "./talao-exemplo";

/** Quinta-feira, 8 de outubro de 2026, 10:00 em Lisboa (verão: UTC+1). */
const QUINTA = new Date("2026-10-08T09:00:00Z");

const textos = (linhas: Linha[]) => linhas.map((l) => l.texto.trim());
/** O talão como texto corrido, para procurar uma frase que a largura do papel partiu. */
const corrido = (linhas: Linha[]) => textos(linhas).join(" ");
const largura = (l: Linha) => (l.grande ? COLUNAS / 2 : COLUNAS);
/** O pedido de exemplo sem o bolo ao kg, com o desconto refeito: para o que se testa sem a balança. */
const semKg = (pedido: Pedido): Pedido => {
  const linhas = pedido.linhas.filter((l) => l.unidade !== "kg");
  const { descontoCent, totalCent } = aplicarDesconto(linhas.reduce((s, l) => s + (l.totalCent ?? 0), 0), pedido.descontoPercentagem);
  return { ...pedido, linhas, descontoCent, totalCent };
};
/**
 * O desconto da loja esteve ligado a 10 % de 27/11 a 08/12/2026 e está desligado desde
 * 09/12 (`src/lib/desconto.ts`). Um pedido novo, como os do `pedidoDeExemplo`, já não o
 * tem; os pedidos feitos nesses dias guardam-no (`desconto_percentagem`) e o talão deles
 * continua a mostrá-lo. É esse caso que isto monta.
 */
const DESCONTO_DE_27_11 = 10;
const comDescontoGravado = (pedido: Pedido): Pedido => {
  const subtotal = pedido.linhas.reduce((s, l) => s + (l.totalCent ?? 0), 0);
  const { descontoPercentagem, descontoCent, totalCent } = aplicarDesconto(subtotal, DESCONTO_DE_27_11);
  return { ...pedido, descontoPercentagem, descontoCent, totalCent };
};

describe("o talão de um pedido para hoje", () => {
  const pedido = pedidoDeExemplo(QUINTA, "hoje");
  const talao = talaoDoPedido(pedido, { agora: QUINTA, fundo: "bloco" });

  it("abre com o bloco invertido «HOJE · QUINTA 14:30», da largura do papel", () => {
    const bloco = talao.find((l) => l.invertido)!;
    expect(bloco.texto.trim()).toBe("HOJE · QUINTA 14:30");
    expect(bloco.grande).toBe(true);
    expect(bloco.texto).toHaveLength(COLUNAS / 2);
  });

  it("só o bloco e o aviso de pesar são invertidos", () => {
    expect(textos(talao.filter((l) => l.invertido))).toEqual(["HOJE · QUINTA 14:30", PESAR_AO_KG]);
  });

  it("nenhuma linha passa da largura do papel", () => {
    for (const linha of talao) expect(linha.texto.length).toBeLessThanOrEqual(largura(linha));
  });

  it("leva o que o impressao.md pede", () => {
    const tudo = corrido(talao);
    expect(tudo).toContain(pedido.referencia);
    expect(tudo).toContain("Levantamento: quinta-feira, 8 de outubro, 14:30");
    expect(tudo).toContain("Cliente de Teste");
    expect(tudo).toContain("Tel. +351900000000");
    expect(tudo).toContain("Nota: Escrever \"Parabéns, Leonor!\" no bolo");
    expect(tudo).toContain("1,5 kg Bolo vegan de chocolate");
    expect(tudo).toContain("OBSERVAÇÕES");
    expect(tudo).toContain("Documento sem valor fiscal");
    expect(tudo).not.toContain("NIF");
  });

  it("diz que se paga na loja, e quanto, em linhas grandes", () => {
    const i = talao.findIndex((l) => l.texto.trim() === "A PAGAR NA LOJA");
    expect(talao[i].grande).toBe(true);
    /* 207,80 € sem o bolo ao kg, que se pesa à parte. Sem desconto: desligou a 09/12. */
    expect(talao[i + 1].texto.trim()).toBe("207,80 €");
    expect(talao[i + 2].texto.trim()).toBe("+ PRODUTOS AO KG");
  });

  it("nunca diz PAGO nem SINAL: desde 04/11 paga-se na loja", () => {
    const tudo = corrido(talao);
    expect(tudo).not.toMatch(/\bPAGO\b/);
    expect(tudo).not.toContain("SINAL");
  });

  it("o preço fica à direita, na primeira linha de um nome que não cabe", () => {
    const i = talao.findIndex((l) => l.texto.includes("Kit Premium"));
    expect(talao[i].texto).toMatch(/185,00 €$/);
    expect(talao[i].texto).toHaveLength(COLUNAS);
    expect(talao[i + 1].texto).not.toContain("€");
  });

  it("o total em cêntimos chega ao papel sem espaço inquebrável", () => {
    const total = talao.find((l) => l.texto.startsWith("TOTAL"))!;
    expect(total.texto).toMatch(/ 207,80 €$/);
    expect(total.texto).not.toMatch(/ /);
  });
});

describe("um pedido feito com o desconto da loja (27/11 a 08/12)", () => {
  const talao = talaoDoPedido(comDescontoGravado(semKg(pedidoDeExemplo(QUINTA, "hoje"))), { agora: QUINTA, fundo: "bloco" });

  it("mostra o subtotal e o desconto antes do total, para o balcão não o descontar outra vez", () => {
    const t = textos(talao);
    const subtotal = t.findIndex((l) => l.startsWith("Subtotal"));
    const desconto = t.findIndex((l) => l.startsWith("Desconto (10%)"));
    const total = t.findIndex((l) => l.startsWith("TOTAL"));
    expect(t[subtotal]).toMatch(/207,80 €$/);
    expect(t[desconto]).toMatch(/-20,78 €$/);
    expect(subtotal).toBeLessThan(desconto);
    expect(desconto).toBeLessThan(total);
  });

  it("um pedido de hoje, sem desconto, não tem linhas de subtotal nem de desconto", () => {
    const pedido = pedidoDeExemplo(QUINTA, "hoje");
    expect(pedido.descontoPercentagem).toBe(0);
    const t = corrido(talaoDoPedido(pedido, { agora: QUINTA, fundo: "bloco" }));
    expect(t).not.toContain("Subtotal");
    expect(t).not.toContain("Desconto");
  });
});

describe("os produtos ao kg (pedido da Andreia, 03/12)", () => {
  const pedido = pedidoDeExemplo(QUINTA, "hoje");
  const talao = talaoDoPedido(pedido, { agora: QUINTA, fundo: "bloco" });

  it("a linha diz o preço do quilo, e não o valor estimado", () => {
    const i = talao.findIndex((l) => l.texto.includes("1,5 kg Bolo vegan de chocolate"));
    expect(talao[i].texto).toMatch(/ 17,00 €\/kg$/);
    expect(corrido(talao)).not.toContain("25,50 €");
  });

  it("no fim do artigo, o aviso da Andreia, invertido e da largura do papel", () => {
    const i = talao.findIndex((l) => l.texto.includes("1,5 kg Bolo vegan de chocolate"));
    expect(talao[i + 1].texto).toBe(PESAR_AO_KG.padEnd(COLUNAS));
    expect(talao[i + 1].invertido).toBe(true);
  });

  it("com escolhas, o aviso vem depois delas, sem as separar do artigo", () => {
    const comEscolha = {
      ...pedido,
      linhas: pedido.linhas.map((l) => (l.unidade === "kg" ? { ...l, escolhas: ["Cobertura: Ganache"], notas: "Sem frutos secos" } : l)),
    };
    const t = textos(talaoDoPedido(comEscolha, { agora: QUINTA, fundo: "bloco" }));
    const i = t.findIndex((l) => l.startsWith("1,5 kg Bolo vegan de chocolate"));
    expect(t.slice(i + 1, i + 4)).toEqual(["- Cobertura: Ganache", "Nota: Sem frutos secos", PESAR_AO_KG]);
  });

  it("o total estimado nunca chega ao papel: nem o subtotal, nem o total com o kg", () => {
    /* Num pedido com o desconto gravado, que é o que tem subtotal para mostrar. */
    const tudo = corrido(talaoDoPedido(comDescontoGravado(pedido), { agora: QUINTA, fundo: "bloco" }));
    expect(tudo).not.toContain("233,30 €");
    expect(tudo).not.toContain("209,97 €");
    expect(tudo).not.toContain("Subtotal");
    expect(tudo).toMatch(/Produtos à unidade +207,80 €/);
    expect(tudo).toContain("Produtos ao kg: pesar, multiplicar pelo preço/kg e descontar 10%.");
  });

  it("só com produtos ao kg, não há número nenhum para cobrar", () => {
    const soKg = { ...pedido, linhas: pedido.linhas.filter((l) => l.unidade === "kg"), totalCent: 2_295, descontoCent: 255 };
    const t = talaoDoPedido(soKg, { agora: QUINTA, fundo: "bloco" });
    const i = t.findIndex((l) => l.texto.trim() === "A PAGAR NA LOJA");
    expect(t[i + 1].texto.trim()).toBe("PRODUTOS AO KG");
    expect(textos(t).some((l) => l.startsWith("TOTAL"))).toBe(false);
    expect(corrido(t)).not.toMatch(/\d,\d\d €(?!\/kg)/);
  });

  it("sem o desconto da loja, a conta do kg não fala em descontar", () => {
    const semDesconto = { ...pedido, descontoCent: 0, descontoPercentagem: 0, totalCent: 23_330 };
    const tudo = corrido(talaoDoPedido(semDesconto, { agora: QUINTA, fundo: "bloco" }));
    expect(tudo).toContain("Produtos ao kg: pesar, multiplicar pelo preço/kg.");
    expect(tudo).toMatch(/TOTAL sem os produtos ao kg +207,80 €/);
  });

  it("numa entrega, que se paga por transferência, fica como estava", () => {
    const entrega = pedidoDeExemplo(QUINTA, "entrega");
    const comKg = { ...entrega, linhas: [...entrega.linhas, pedido.linhas.find((l) => l.unidade === "kg")!] };
    const tudo = corrido(talaoDoPedido(comKg, { agora: QUINTA, fundo: "bloco" }));
    expect(tudo).not.toContain("PESAR");
    expect(tudo).toContain("25,50 €");
  });

  it("o cancelamento não leva o aviso: lá não se cobra nada", () => {
    expect(corrido(talaoDeCancelamento(pedido, { agora: QUINTA, fundo: "bloco" }))).not.toContain("PESAR");
  });
});

describe("o bolo personalizado", () => {
  const talao = talaoDoPedido(pedidoDeExemplo(QUINTA, "bolo"), { agora: QUINTA, fundo: "bloco" });

  it("leva as escolhas, e anuncia as fotos sem as imprimir", () => {
    const tudo = corrido(talao);
    expect(tudo).toContain("- Massa: Chocolate");
    expect(tudo).toContain("2 fotos de referência - ver no painel");
  });

  it("a foto para imprimir vai invertida, na sua linha: é um passo da produção", () => {
    const linha = talao.find((l) => l.texto.includes("FOTO PARA IMPRIMIR NO BOLO"))!;
    expect(linha.invertido).toBe(true);
    expect(linha.texto).toHaveLength(COLUNAS);
  });

  it("nenhuma linha passa da largura do papel", () => {
    for (const linha of talao) expect(linha.texto.length).toBeLessThanOrEqual(largura(linha));
  });
});

describe("a entrega ao domicílio", () => {
  const pedido = pedidoDeExemplo(QUINTA, "entrega");
  const talao = talaoDoPedido(pedido, { agora: QUINTA, fundo: "bloco" });

  it("diz que é entrega, com o intervalo e a morada, em vez do levantamento", () => {
    const tudo = corrido(talao);
    expect(talao.find((l) => l.texto.includes("ENTREGA AO DOMICÍLIO"))!.invertido).toBe(true);
    expect(tudo).toContain("Entrega: quinta-feira, 8 de outubro, 14:30-16:00");
    expect(tudo).toContain("Rua de Exemplo, 123, 2.º Esq.");
    expect(tudo).toContain("4000-000 Porto");
    expect(tudo).not.toContain("Levantamento:");
  });

  it("a partir de 100 € em produtos, a entrega sai «grátis» e não soma nada", () => {
    const t = textos(talao);
    expect(t.find((l) => l.startsWith("Entrega "))).toMatch(/ grátis$/);
    expect(t.find((l) => l.startsWith("TOTAL"))).toMatch(/ 207,80 €$/);
  });

  it("soma a taxa ao total, sem lhe aplicar o desconto (num pedido com o desconto gravado)", () => {
    const comTaxa = { ...comDescontoGravado(pedido), entrega: { ...pedido.entrega!, custoCent: 800 } };
    const t = textos(talaoDoPedido(comTaxa, { agora: QUINTA, fundo: "bloco" }));
    expect(t.find((l) => l.startsWith("Entrega ") && l.endsWith("€"))).toMatch(/8,00 €$/);
    /* 185 € + 22,80 € = 207,80 €; menos 10 % = 187,02 €; mais 8 € de entrega. */
    expect(t.find((l) => l.startsWith("TOTAL"))).toMatch(/ 195,02 €$/);
  });

  it("diz que a transferência está por receber, e nunca «a pagar na loja»", () => {
    const tudo = corrido(talao);
    expect(tudo).toContain("TRANSFERÊNCIA POR RECEBER 207,80 €");
    expect(tudo).not.toContain("A PAGAR NA LOJA");
  });

  it("depois de marcada, diz que a transferência foi recebida", () => {
    const paga = { ...pedido, entrega: { ...pedido.entrega!, transferenciaRecebidaEm: QUINTA, transferenciaRecebidaPor: "funcionario" as const } };
    expect(corrido(talaoDoPedido(paga, { agora: QUINTA, fundo: "bloco" }))).toContain("TRANSFERÊNCIA RECEBIDA");
  });

  it("o cancelamento diz «entrega prevista»", () => {
    expect(corrido(talaoDeCancelamento(pedido, { agora: QUINTA, fundo: "bloco" }))).toContain("Entrega prevista:");
  });
});

describe("o dia é o de Lisboa", () => {
  it("à 00:30 de sexta em Lisboa (23:30 de quinta em UTC), um levantamento de quinta já não é «HOJE»", () => {
    const pedido = pedidoDeExemplo(QUINTA, "hoje");
    const sextaMeiaNoite = new Date("2026-10-08T23:30:00Z");
    const talao = talaoDoPedido(pedido, { agora: sextaMeiaNoite, fundo: "bloco" });
    expect(textos(talao).some((t) => t.startsWith("HOJE"))).toBe(false);
    expect(textos(talao)).toContain("QUINTA 08/10 14:30");
  });
});

describe("o talão de um pedido para amanhã", () => {
  const pedido = pedidoDeExemplo(QUINTA, "amanha");
  const talao = talaoDoPedido(pedido, { agora: QUINTA, fundo: "bloco" });

  it("diz o dia e a data em grande, sem bloco invertido", () => {
    expect(talao.some((l) => l.invertido && l.grande)).toBe(false);
    expect(textos(talao)).toContain("SEXTA 09/10 14:30");
  });

  it("leva o NIF quando o cliente o deu", () => {
    expect(textos(talao)).toContain("NIF 999999990");
  });
});

describe("uma linha sem preço", () => {
  it("diz «a definir» em vez de 0,00 €", () => {
    const pedido = pedidoDeExemplo(QUINTA, "hoje");
    const semPreco = { ...pedido, linhas: [{ ...pedido.linhas[0], precoUnitarioCent: null, totalCent: null }] };
    const linha = talaoDoPedido(semPreco, { agora: QUINTA, fundo: "bloco" }).find((l) => l.texto.includes("Kit Premium"))!;
    expect(linha.texto).toMatch(/a definir$/);
  });
});

describe("o pagamento online, a dormir", () => {
  it("um pedido do Stripe continua a dizer PAGO", () => {
    const pedido = { ...pedidoDeExemplo(QUINTA, "hoje"), modoPagamento: "total" as const };
    const pago = { ...pedido, pagoOnlineCent: pedido.totalCent };
    expect(textos(talaoDoPedido(pago, { agora: QUINTA, fundo: "bloco" }))).toContain("PAGO");
  });
});

describe("o talão inteiro a preto", () => {
  const talao = talaoDoPedido(pedidoDeExemplo(QUINTA, "hoje"), { agora: QUINTA, fundo: "inteiro" });

  it("inverte todas as linhas, cada uma da largura do papel", () => {
    for (const linha of talao) {
      expect(linha.invertido).toBe(true);
      expect(linha.texto).toHaveLength(largura(linha));
    }
  });
});

describe("o talão de cancelamento", () => {
  const talao = talaoDeCancelamento(pedidoDeExemplo(QUINTA, "hoje"), { agora: QUINTA, fundo: "bloco" });

  it("leva CANCELADO invertido, a referência e o levantamento previsto", () => {
    expect(talao.find((l) => l.invertido)?.texto.trim()).toBe("CANCELADO");
    expect(corrido(talao)).toContain("Levantamento previsto: quinta-feira, 8 de outubro, 14:30");
  });

  it("leva os artigos, sem preços", () => {
    const tudo = corrido(talao);
    expect(tudo).toContain("24 x Salgados fritos - Rissol de leitão");
    expect(tudo).not.toContain("€");
  });
});

describe("partir e normalizar", () => {
  it("parte pelas palavras", () => {
    expect(partir("um dois três quatro", 9)).toEqual(["um dois", "três", "quatro"]);
  });

  it("corta uma palavra maior do que a linha", () => {
    expect(partir("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });

  it("uma linha vazia continua a ser uma linha", () => {
    expect(partir("", 10)).toEqual([""]);
  });

  it("troca o que nenhuma tabela da impressora tem", () => {
    expect(normalizar("12,50 € — já…")).toBe("12,50 € - já...");
  });
});

describe("ePOS-Print", () => {
  it("põe a margem de 1,5 mm antes do talão, e volta à de origem depois do corte", () => {
    const xml = emEposPrint(talaoDeCarateres());
    /* GS L 12 0 · GS W 552 (0x0228) */
    expect(xml.indexOf("<command>1d4c0c001d572802</command>")).toBeLessThan(xml.indexOf("<text"));
    /* GS L 0 0 · GS W 576 (0x0240) */
    expect(xml.indexOf("<command>1d4c00001d574002</command>")).toBeGreaterThan(xml.indexOf("<cut"));
  });

  it("escapa o XML e marca o invertido", () => {
    const xml = emEposPrint([{ texto: "A & B <C>", grande: false, negrito: true, invertido: true }]);
    expect(xml).toContain("<text>A &amp; B &lt;C&gt;&#10;</text>");
    expect(xml).toContain('reverse="true"');
    expect(xml).toContain('em="true"');
  });

  it("cola as linhas só quando há fundo preto seguido", () => {
    /* Sem o bolo ao kg: o aviso de pesar é outra linha invertida, e com duas o
       talão já sai colado, como o do bolo com foto para imprimir. */
    const hoje = semKg(pedidoDeExemplo(QUINTA, "hoje"));
    expect(emEposPrint(talaoDoPedido(hoje, { agora: QUINTA, fundo: "bloco" }))).not.toContain("linespc");
    expect(emEposPrint(talaoDoPedido(hoje, { agora: QUINTA, fundo: "inteiro" }))).toContain(
      'linespc="24"',
    );
  });

  it("fala com a impressora no protocolo pedido", () => {
    expect(enderecoDoServico("192.168.1.50", "https")).toMatch(/^https:\/\/192\.168\.1\.50\/cgi-bin\/epos\/service\.cgi\?/);
    expect(enderecoDoServico("192.168.1.50", "http")).toMatch(/^http:\/\//);
  });

  it("vai num envelope SOAP", () => {
    expect(envelopeSoap("<epos-print/>")).toContain("<s:Body><epos-print/></s:Body>");
  });

  it("lê a resposta da impressora", () => {
    expect(lerResposta('<response success="true" code="" status="251658262"/>')).toEqual({ ok: true });
    expect(lerResposta('<response success="false" code="EPTR_REC_EMPTY" status="5"/>')).toEqual({
      ok: false,
      codigo: "EPTR_REC_EMPTY",
      estado: "5",
    });
  });
});

describe("o envio pelo portátil só vai para a rede local", () => {
  it.each(["192.168.1.50", "10.0.0.7", "172.16.4.2", "172.31.255.255"])("aceita %s", (ip) => {
    expect(ipDaRedeLocal(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "172.32.0.1", "169.254.169.254", "127.0.0.1", "192.168.1.300", "impressora.local", "192.168.1.5:80"])(
    "recusa %s",
    (ip) => {
      expect(ipDaRedeLocal(ip)).toBe(false);
    },
  );
});


it("o bolo da fotografia só imprime pessoas, notas e avisos das fotos", () => {
  const pedido = pedidoDeExemplo(QUINTA, "hoje");
  pedido.linhas = [{ ...pedido.linhas[0], variante: null, escolhas: ["Número de pessoas: 8"], notas: "Parabéns", personalizacao: {
    variancias: [], opcoes: [], extras: [], leva: [],
    bolo: { fotos: { referencia: ["bolos/11111111-1111-4111-8111-111111111111.webp"], imprimir: "bolos/22222222-2222-4222-8222-222222222222.jpg" } },
  } }];
  const texto = corrido(talaoDoPedido(pedido, { agora: QUINTA, fundo: "bloco" }));
  expect(texto).toContain("Número de pessoas: 8");
  expect(texto).toContain("FOTO PARA IMPRIMIR NO BOLO");
  expect(texto).toContain("1 foto de referência");
  expect(texto).not.toMatch(/Massa:|Cobertura:|Recheio:|Topping:/);
});
