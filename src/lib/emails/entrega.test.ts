import { describe, expect, it } from "vitest";
import { CASA_EXEMPLO, exemploEmail } from "./exemplo";
import { escreverEmail } from "./modelos";

const morada = "Rua de Exemplo 1 <porta azul>, 4000-000 Porto";
const transferencia = {
  iban: "[IBAN DE ENSAIO]",
  beneficiario: "Beneficiário de ensaio",
  prazoEm: new Date("2026-11-30T12:00:00Z"),
};

describe("emails de entrega", () => {
  it("avisa a loja de que a morada elegível ainda aguarda avaliação", () => {
    const dados = exemploEmail("criado-loja", "por-confirmar");
    dados.entrega = { morada, taxaCent: null };
    const email = escreverEmail("criado-loja", dados, CASA_EXEMPLO, "en");
    expect(email.texto).toContain("Dentro da zona de entrega");
    expect(email.html).toContain("&lt;porta azul&gt;");
    expect(email.texto).not.toContain("DATA DE LEVANTAMENTO");
  });

  it("apresenta a taxa e o total da proposta, com link e sem dados bancários", () => {
    const dados = exemploEmail("resposta-cliente");
    dados.linhas = dados.linhas.filter((linha) => linha.totalCent !== null);
    dados.faltamPrecos = false;
    dados.totalCent = 5000;
    dados.entrega = { morada, taxaCent: 700, transferencia };
    const email = escreverEmail("resposta-cliente", dados, CASA_EXEMPLO, "pt");
    expect(email.texto).toMatch(/Taxa de entrega: 7,00/);
    expect(email.texto).toMatch(/Total a pagar: 57,00/);
    expect(email.html).toContain(dados.linkAceitar);
    expect(email.texto).not.toContain(transferencia.iban);
    expect(email.html).not.toContain(transferencia.iban);
  });

  it("exige os dados de transferência e usa-os no email após o aceite", () => {
    const dados = exemploEmail("aceite-cliente");
    dados.entrega = { morada, taxaCent: 0 };
    expect(() => escreverEmail("aceite-cliente", dados, CASA_EXEMPLO, "en")).toThrow("beneficiario");
    dados.entrega.transferencia = transferencia;
    const { aceiteEm } = dados;
    delete dados.aceiteEm;
    expect(() => escreverEmail("aceite-cliente", dados, CASA_EXEMPLO, "en")).toThrow("aceite registado");
    dados.aceiteEm = aceiteEm;
    const email = escreverEmail("aceite-cliente", dados, CASA_EXEMPLO, "en");
    expect(email.texto).toContain(transferencia.iban);
    expect(email.html).toContain(transferencia.beneficiario);
    expect(email.texto).toContain(dados.referencia);
  });
});
