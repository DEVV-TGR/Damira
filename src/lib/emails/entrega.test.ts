import { describe, expect, it } from "vitest";
import type { Pedido } from "@/lib/dados/tipos";
import { formatarCent } from "@/lib/preco";
import { dadosDoEmail } from "./emissor";
import { agora, linhaDeEmail, pedidoDeEmail } from "./exemplo-emissor-teste";
import { CASA_EXEMPLO, exemploEmail } from "./exemplo";
import { escreverEmail } from "./modelos";
import { ibanEmGrupos, ibanValido, lerContaDaTransferencia } from "./transferencia";
import type { ModeloEmail } from "./tipos";

const morada = "Rua de Exemplo 1 <porta azul>, 4000-000 Porto";
// O exemplo da norma ISO 13616 para Portugal: público, e não é a conta de ninguém.
const IBAN_DE_ENSAIO = "PT50000201231234567890154";
const conta = { iban: ibanEmGrupos(IBAN_DE_ENSAIO), beneficiario: "Beneficiário de ensaio" };

describe("emails de entrega", () => {
  it("avisa a loja de que a morada está na zona, com a distância, e escapa a morada no HTML", () => {
    const dados = exemploEmail("criado-loja", "por-confirmar");
    dados.entrega = { morada, distanciaM: 3240, taxaCent: null };
    const email = escreverEmail("criado-loja", dados, CASA_EXEMPLO, "en");
    expect(email.texto).toContain("Dentro da zona de entrega");
    expect(email.texto).toContain("A 3,2 km da loja, em linha reta.");
    expect(email.html).toContain("&lt;porta azul&gt;");
    expect(email.texto).not.toContain("LEVANTAMENTO NA LOJA");
  });

  it("apresenta a taxa e o total da proposta, com link e sem dados bancários", () => {
    const dados = exemploEmail("resposta-cliente");
    dados.linhas = dados.linhas.filter((linha) => linha.totalCent !== null);
    dados.faltamPrecos = false;
    dados.totalCent = 5000;
    dados.entrega = { morada, taxaCent: 700, conta };
    const email = escreverEmail("resposta-cliente", dados, CASA_EXEMPLO, "pt");
    expect(email.texto).toMatch(/Taxa de entrega: 7,00/);
    expect(email.texto).toMatch(/Total: 57,00/);
    expect(email.html).toContain(dados.linkAceitar);
    expect(email.texto).not.toContain(conta.iban);
    expect(email.html).not.toContain(conta.iban);
    expect(email.texto).not.toContain("Na loja");
  });

  it("põe a taxa depois do desconto, sem desconto nela, e só o desconto a tijolo", () => {
    const dados = exemploEmail("resposta-cliente", "entrega");
    // 60,60 € de produtos, 10 % de desconto: paga 54,54 € e mais a taxa.
    Object.assign(dados, { descontoPercentagem: 10, descontoCent: 606, totalCent: 5454 });
    const { texto, html } = escreverEmail("resposta-cliente", dados, CASA_EXEMPLO, "pt");
    const euros = (cent: number) => formatarCent(cent, "pt");
    expect(texto).toContain(`Subtotal: ${euros(6060)}\nDesconto (10%): −${euros(606)}\nTaxa de entrega: ${euros(700)}\nTotal: ${euros(6154)}`);
    const taxa = html.split("<tr").find((linha) => linha.includes("Taxa de entrega")) ?? "";
    expect(taxa).toContain("linha-desconto");
    expect(taxa).not.toContain("font-weight:bold");
    expect(html).toContain(formatarCent(6154, "pt"));
  });

  it("a partir de 200 € em produtos diz que a entrega é grátis, e porquê, na proposta e no T07", () => {
    const euros = (cent: number) => formatarCent(cent, "pt");
    for (const modelo of ["resposta-cliente", "aceite-cliente"] as const) {
      const dados = exemploEmail(modelo, "entrega");
      // 200,00 € de produtos a preço normal: com o desconto paga 180,00 €, e a entrega não se cobra.
      Object.assign(dados, { descontoPercentagem: 10, descontoCent: 2_000, totalCent: 18_000 });
      dados.entrega!.taxaCent = 0;
      const { texto } = escreverEmail(modelo, dados, CASA_EXEMPLO, "pt");
      expect(texto).toContain(`Taxa de entrega: grátis (pedido a partir de ${euros(20_000)})`);
      expect(texto).not.toContain(`Taxa de entrega: ${euros(0)}`);
      expect(escreverEmail(modelo, dados, CASA_EXEMPLO, "en").texto).toContain(`Delivery fee: free (orders from ${formatarCent(20_000, "en")})`);
    }
    const t07 = exemploEmail("aceite-cliente", "entrega");
    Object.assign(t07, { descontoPercentagem: 10, descontoCent: 2_000, totalCent: 18_000 });
    t07.entrega!.taxaCent = 0;
    expect(escreverEmail("aceite-cliente", t07, CASA_EXEMPLO, "pt").texto).toContain(`Montante: ${euros(18_000)}`);
  });

  it("abaixo dos 200 €, uma entrega que a gerente ofereceu diz só “grátis”", () => {
    const dados = exemploEmail("resposta-cliente", "entrega");
    dados.entrega!.taxaCent = 0;
    expect(escreverEmail("resposta-cliente", dados, CASA_EXEMPLO, "pt").texto).toMatch(/Taxa de entrega: grátis\n/);
  });

  it("escreve o intervalo da entrega, nas duas línguas", () => {
    const dados = exemploEmail("resposta-cliente", "entrega");
    expect(escreverEmail("resposta-cliente", dados, CASA_EXEMPLO, "pt").texto).toContain("entre as 12h00 e as 13h00");
    expect(escreverEmail("resposta-cliente", dados, CASA_EXEMPLO, "en").texto).toContain("between 12:00 and 13:00");
  });

  it("exige a conta e um aceite registado, e usa-os no email após o aceite", () => {
    const dados = exemploEmail("aceite-cliente", "entrega");
    delete dados.entrega!.conta;
    expect(() => escreverEmail("aceite-cliente", dados, CASA_EXEMPLO, "en")).toThrow("beneficiario");
    dados.entrega!.conta = conta;
    const { aceiteEm } = dados;
    delete dados.aceiteEm;
    expect(() => escreverEmail("aceite-cliente", dados, CASA_EXEMPLO, "en")).toThrow("aceite registado");
    dados.aceiteEm = aceiteEm;
    const email = escreverEmail("aceite-cliente", dados, CASA_EXEMPLO, "pt");
    expect(email.texto).toContain(`IBAN: ${conta.iban}`);
    expect(email.html).toContain(conta.beneficiario);
    // 60,60 € de produtos e 7 € de taxa.
    expect(email.texto).toContain(`Montante: ${formatarCent(6760, "pt")}`);
    expect(email.texto).toContain(`Referência da transferência: ${dados.referencia}`);
    expect(email.texto).toContain("Prazo de pagamento: sexta-feira, 4 de dezembro de 2026, às 09h40");
  });

  it("numa entrega com orçamento o total é o da transferência, sem “indicativo”", () => {
    const dados = exemploEmail("aceite-cliente", "entrega");
    dados.linhas[1] = { ...dados.linhas[1], aoQuilo: true, unidade: "kg", quantidade: 2, precoUnitCent: 2250 };
    const { texto, html } = escreverEmail("aceite-cliente", dados, CASA_EXEMPLO, "pt");
    expect(texto).toContain("/kg)");
    expect(`${texto}${html}`).not.toMatch(/indicativo|peso real/);
    // Antes do orçamento (a entrada) ainda é.
    expect(escreverEmail("criado-por-confirmar-cliente", { ...exemploEmail("criado-por-confirmar-cliente", "entrega"),
      linhas: dados.linhas, faltamPrecos: false }, CASA_EXEMPLO, "pt").texto).toContain("indicativo");
  });

  it("o “pagamento recebido” confirma o valor pago com a taxa, e não existe sem entrega", () => {
    const dados = exemploEmail("transferencia-recebida-cliente");
    const { texto } = escreverEmail("transferencia-recebida-cliente", dados, CASA_EXEMPLO, "pt");
    expect(texto).toContain("será entregue na data e hora combinadas");
    expect(texto).toContain(`Pagamento: Confirmado - ${formatarCent(5660, "pt")}`);
    delete dados.entrega;
    expect(() => escreverEmail("transferencia-recebida-cliente", dados, CASA_EXEMPLO, "pt")).toThrow("moradaEntrega");
  });

  it("o cancelamento só fala da devolução com a transferência recebida", () => {
    const dados = exemploEmail("cancelado-cliente", "entrega");
    expect(escreverEmail("cancelado-cliente", dados, CASA_EXEMPLO, "pt").texto).toContain("tratar da devolução");
    dados.entrega!.transferenciaRecebida = false;
    const { texto } = escreverEmail("cancelado-cliente", dados, CASA_EXEMPLO, "pt");
    expect(texto).not.toContain("devolução");
    expect(texto).toContain("Não será necessário efetuar qualquer pagamento.");
  });

  it.each<ModeloEmail>(["confirmado-cliente", "criado-confirmado-cliente", "alterado-cliente"])(
    "recusa %s numa entrega em vez de mandar o cliente à loja",
    (modelo) => {
      const dados = { ...exemploEmail(modelo), entrega: { morada, taxaCent: 700 } };
      expect(() => escreverEmail(modelo, dados, CASA_EXEMPLO, "pt")).toThrow("não tem texto de entrega");
    },
  );

  it.each<ModeloEmail>(["criado-loja", "criado-por-confirmar-cliente", "resposta-cliente", "aceite-cliente",
    "aceite-loja", "reagendado-cliente", "reagendado-loja", "lembrete-loja", "transferencia-recebida-cliente"])(
    "%s numa entrega não fala da loja nem do levantamento",
    (modelo) => {
      const { texto } = escreverEmail(modelo, exemploEmail(modelo, "entrega"), CASA_EXEMPLO, "pt");
      expect(texto).not.toMatch(/Na loja|levantar|LEVANTAMENTO/);
      expect(texto).toContain("Rua de Exemplo 12");
    },
  );
});

describe("a conta da transferência", () => {
  it("confere os dígitos de controlo do IBAN", () => {
    expect(ibanValido(IBAN_DE_ENSAIO)).toBe(true);
    expect(ibanValido("gb82 west 1234 5698 7654 32")).toBe(true);
    // Um algarismo trocado, e o de zeros dos exemplos.
    expect(ibanValido("PT50000201231234567890155")).toBe(false);
    expect(ibanValido("PT50 0000 0000 0000 0000 0000 0")).toBe(false);
    expect(ibanValido("PT50")).toBe(false);
  });

  it("lê as duas variáveis, e nenhuma conta sem uma delas ou com um IBAN errado", () => {
    expect(lerContaDaTransferencia({ ENTREGA_IBAN: ` ${IBAN_DE_ENSAIO} `, ENTREGA_BENEFICIARIO: " Casa " }))
      .toEqual({ iban: "PT50 0002 0123 1234 5678 9015 4", beneficiario: "Casa" });
    expect(lerContaDaTransferencia({ ENTREGA_IBAN: IBAN_DE_ENSAIO })).toBeNull();
    expect(lerContaDaTransferencia({ ENTREGA_BENEFICIARIO: "Casa" })).toBeNull();
    expect(lerContaDaTransferencia({ ENTREGA_IBAN: "PT50000201231234567890155", ENTREGA_BENEFICIARIO: "Casa" })).toBeNull();
  });
});

describe("o emissor numa entrega", () => {
  /** Uma entrega aceite há pouco: 7 € de taxa, prazo de 24 horas, transferência por receber. */
  function entregaAceite(): Pedido {
    const pedido = pedidoDeEmail();
    return {
      ...pedido, estado: "confirmado", confirmadoEm: agora, aceiteEm: agora, modoPagamento: "transferencia",
      entrega: {
        rua: "Rua de Exemplo 12", porta: null, codigoPostal: "4445-000", localidade: "Ermesinde", distanciaM: 3240,
        custoCent: 700, ate: null, transferenciaPrazo: new Date(+agora + 24 * 3_600_000),
        transferenciaRecebidaEm: null, transferenciaRecebidaPor: null,
      },
    };
  }
  const aceite = { ...linhaDeEmail(), modelo: "aceite-cliente" as const };

  it("o T07 sem a conta falha, e com ela leva a conta, a morada e o prazo", () => {
    expect(() => dadosDoEmail(entregaAceite(), aceite, { agora, modoDeTeste: false, conta: null })).toThrow("sem-conta");
    const dados = dadosDoEmail(entregaAceite(), aceite, { agora, modoDeTeste: false, conta });
    expect(dados).toMatchObject({ entrega: {
      morada: "Rua de Exemplo 12, 4445-000 Ermesinde", taxaCent: 700, conta,
      prazoTransferencia: new Date(+agora + 24 * 3_600_000), transferenciaRecebida: false,
    } });
    if (!("saltar" in dados)) expect(escreverEmail("aceite-cliente", dados, CASA_EXEMPLO, "pt").texto).toContain(`Montante: ${formatarCent(4100, "pt")}`);
  });

  it("nenhum outro email leva a conta", () => {
    for (const modelo of ["aceite-loja", "transferencia-recebida-cliente", "reagendado-cliente"] as const) {
      const dados = dadosDoEmail(entregaAceite(), { ...linhaDeEmail(), modelo }, { agora, modoDeTeste: false, conta });
      expect(dados).not.toHaveProperty("entrega.conta");
    }
  });

  it("um levantamento aceite não precisa de conta", () => {
    const pedido = { ...pedidoDeEmail(), estado: "confirmado" as const, confirmadoEm: agora, aceiteEm: agora };
    expect(dadosDoEmail(pedido, aceite, { agora, modoDeTeste: false })).not.toHaveProperty("entrega");
  });

  it("não pede o dinheiro que já chegou, nem o de um pedido cancelado", () => {
    const paga = entregaAceite();
    paga.entrega!.transferenciaRecebidaEm = agora;
    expect(dadosDoEmail(paga, aceite, { agora, modoDeTeste: false, conta })).toEqual({ saltar: "transferencia-ja-recebida" });
    const cancelada = { ...entregaAceite(), estado: "cancelado" as const };
    expect(dadosDoEmail(cancelada, aceite, { agora, modoDeTeste: false, conta })).toEqual({ saltar: "transferencia-fechada" });
  });

  it("o “será entregue” não sai de uma entrega que já não está por entregar", () => {
    const entregue = { ...entregaAceite(), estado: "entregue" as const };
    expect(dadosDoEmail(entregue, { ...linhaDeEmail(), modelo: "transferencia-recebida-cliente" }, { agora, modoDeTeste: false }))
      .toEqual({ saltar: "transferencia-fechada" });
  });
});
