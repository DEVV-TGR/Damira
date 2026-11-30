import { describe, expect, it, vi } from "vitest";
import {
  avaliarCandidatos,
  avaliarMorada,
  type Candidato,
  dentroDoRaio,
  distanciaM,
  lerMorada,
  type Ponto,
  PORTA_DA_LOJA,
  RAIO_ENTREGA_M,
} from "./zona-entrega";

/** O ponto a `metros` da porta da loja, no rumo dado (graus, 0 = norte). */
function aDistancia(metros: number, rumo = 90): Ponto {
  const R = 6_371_008.8;
  const d = metros / R;
  const t = (rumo * Math.PI) / 180;
  const la1 = (PORTA_DA_LOJA.lat * Math.PI) / 180;
  const lo1 = (PORTA_DA_LOJA.lon * Math.PI) / 180;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(t));
  const lo2 = lo1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
  return { lat: (la2 * 180) / Math.PI, lon: (lo2 * 180) / Math.PI };
}

const MORADA = { codigoPostal: "4445-397" };

/** Um candidato com a porta encontrada, no ponto dado. */
const porta = (ponto: Ponto, codigoPostal: string | null = "4445-397"): Candidato => ({
  ponto,
  caixa: null,
  exato: true,
  codigoPostal,
});

/** Um candidato sem a porta (uma rua, um código postal), com a área à volta do ponto. */
const area = (centro: Ponto, meiaLarguraGraus: number): Candidato => ({
  ponto: centro,
  caixa: {
    sul: centro.lat - meiaLarguraGraus,
    norte: centro.lat + meiaLarguraGraus,
    oeste: centro.lon - meiaLarguraGraus,
    este: centro.lon + meiaLarguraGraus,
  },
  exato: false,
  codigoPostal: "4445-397",
});

describe("a distância e o raio", () => {
  it("mede em metros, em linha reta", () => {
    expect(distanciaM(PORTA_DA_LOJA, PORTA_DA_LOJA)).toBe(0);
    expect(distanciaM(PORTA_DA_LOJA, aDistancia(5000))).toBeCloseTo(5000, 6);
  });

  it("6 000 m entram e 6 001 m não, sem arredondar antes de comparar", () => {
    expect(RAIO_ENTREGA_M).toBe(6000);
    expect(dentroDoRaio(5999)).toBe(true);
    expect(dentroDoRaio(6000)).toBe(true);
    /* Arredondado ao metro, isto dava 6 000 e entrava. */
    expect(dentroDoRaio(6000.4)).toBe(false);
    expect(dentroDoRaio(6001)).toBe(false);
  });
});

describe("o veredicto sobre o que o geocodificador encontrou", () => {
  it("uma porta a 5 999 m está dentro, e a 6 001 m está fora", () => {
    expect(avaliarCandidatos([porta(aDistancia(5999))], MORADA)).toMatchObject({ tipo: "dentro" });
    expect(avaliarCandidatos([porta(aDistancia(6001, 200))], MORADA)).toMatchObject({ tipo: "fora" });
  });

  it("devolve a distância medida, para a gerente a ver", () => {
    const zona = avaliarCandidatos([porta(aDistancia(1850, 30))], MORADA);
    expect(zona.tipo).toBe("dentro");
    expect(zona.tipo === "dentro" && zona.distanciaM).toBeCloseTo(1850, 3);
  });

  it("nada encontrado é inconclusivo, não «fora»", () => {
    expect(avaliarCandidatos([], MORADA)).toEqual({ tipo: "inconclusiva", motivo: "sem-resultado" });
  });

  it("uma rua com o mesmo nome noutra zona postal não conta", () => {
    /* A «Rua 25 de Abril» há em todas as terras: a de Lisboa não diz nada sobre esta morada. */
    expect(avaliarCandidatos([porta(aDistancia(900), "1100-123")], MORADA)).toEqual({
      tipo: "inconclusiva",
      motivo: "codigo-postal",
    });
    /* Sem código postal no candidato, não há com que comparar: fica. */
    expect(avaliarCandidatos([porta(aDistancia(900), null)], MORADA)).toMatchObject({ tipo: "dentro" });
    /* Dentro da mesma zona (os quatro primeiros algarismos), o resto pode diferir. */
    expect(avaliarCandidatos([porta(aDistancia(900), "4445-001")], MORADA)).toMatchObject({ tipo: "dentro" });
  });

  it("com a porta encontrada, os candidatos sem ela não contam", () => {
    const longe = area(aDistancia(9000), 0.02);
    expect(avaliarCandidatos([longe, porta(aDistancia(2000))], MORADA)).toMatchObject({ tipo: "dentro" });
  });

  it("duas portas que não concordam são ambíguas", () => {
    expect(avaliarCandidatos([porta(aDistancia(2000)), porta(aDistancia(8000, 270))], MORADA)).toEqual({
      tipo: "inconclusiva",
      motivo: "ambigua",
    });
  });

  it("sem a porta, conta a área inteira", () => {
    /* Uma rua curta perto da loja: toda dentro. */
    expect(avaliarCandidatos([area(aDistancia(2000), 0.002)], MORADA)).toMatchObject({ tipo: "dentro" });
    /* Uma área longe: toda fora. */
    expect(avaliarCandidatos([area(aDistancia(12000), 0.002)], MORADA)).toMatchObject({ tipo: "fora" });
    /* Uma rua comprida que atravessa o limite: o meio dela não diz de que lado está a casa. */
    expect(avaliarCandidatos([area(aDistancia(5900), 0.01)], MORADA)).toEqual({
      tipo: "inconclusiva",
      motivo: "imprecisa",
    });
  });

  it("os sítios de referência à volta da loja", () => {
    /* Pontos públicos do OpenStreetMap (centros e estações), medidos a 29/11. */
    const sitio = (lat: number, lon: number) => avaliarCandidatos([porta({ lat, lon }, null)], MORADA).tipo;
    expect(sitio(41.2007136, -8.5565286)).toBe("dentro"); // Águas Santas (Maia), ~2 km
    expect(sitio(41.1845518, -8.557176)).toBe("dentro"); // Rio Tinto, estação, ~3,8 km
    expect(sitio(41.1909794, -8.4980511)).toBe("dentro"); // Valongo, centro, ~5,5 km
    /* ⚠️ A Maia não cabe toda (por fechar com a Andreia). A praça da Câmara fica em cima da
       linha: um troço a 5 971 m, outro a 6 044 m. */
    expect(sitio(41.2327298, -8.6216282)).toBe("dentro");
    expect(sitio(41.2326664, -8.6225625)).toBe("fora");
    expect(sitio(41.2627387, -8.6169735)).toBe("fora"); // Castêlo da Maia, ~7,3 km
    expect(sitio(41.2474218, -8.6468626)).toBe("fora"); // Moreira da Maia, ~8,5 km
  });
});

describe("a morada que chega do formulário", () => {
  it("limpa os espaços, e uma porta vazia é «sem porta»", () => {
    expect(lerMorada({ rua: "  Rua  de Exemplo ", porta: " ", codigoPostal: "4445-397", localidade: "Ermesinde" })).toEqual({
      ok: true,
      morada: { rua: "Rua de Exemplo", porta: null, codigoPostal: "4445-397", localidade: "Ermesinde" },
    });
  });

  it("recusa o primeiro campo errado, e diz qual", () => {
    const certa = { rua: "Rua de Exemplo", porta: "12", codigoPostal: "4445-397", localidade: "Ermesinde" };
    expect(lerMorada({ ...certa, rua: "" })).toEqual({ ok: false, campo: "rua" });
    expect(lerMorada({ ...certa, rua: "x".repeat(161) })).toEqual({ ok: false, campo: "rua" });
    expect(lerMorada({ ...certa, porta: "1".repeat(25) })).toEqual({ ok: false, campo: "porta" });
    expect(lerMorada({ ...certa, codigoPostal: "4445397" })).toEqual({ ok: false, campo: "codigoPostal" });
    expect(lerMorada({ ...certa, codigoPostal: undefined })).toEqual({ ok: false, campo: "codigoPostal" });
    expect(lerMorada({ ...certa, localidade: 42 })).toEqual({ ok: false, campo: "localidade" });
  });
});

describe("do formulário ao veredicto", () => {
  const certa = { rua: "Rua de Exemplo", porta: "12", codigoPostal: "4445-397", localidade: "Ermesinde" };

  it("uma morada inválida nem chega ao geocodificador", async () => {
    const geocodificar = vi.fn();
    expect(await avaliarMorada({ ...certa, codigoPostal: "x" }, geocodificar)).toEqual({
      morada: null,
      zona: { tipo: "morada-invalida", campo: "codigoPostal" },
    });
    expect(geocodificar).not.toHaveBeenCalled();
  });

  it("o serviço em baixo é uma falha do serviço, e não «fora da zona»", async () => {
    const { zona } = await avaliarMorada(certa, async () => ({ ok: false }));
    expect(zona).toEqual({ tipo: "falha-servico" });
  });

  it("uma morada encontrada dentro do raio", async () => {
    const { morada, zona } = await avaliarMorada(certa, async () => ({
      ok: true,
      candidatos: [porta(aDistancia(3000))],
    }));
    expect(morada).toEqual(certa);
    expect(zona).toMatchObject({ tipo: "dentro" });
  });
});
