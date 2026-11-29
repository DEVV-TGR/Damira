import { afterEach, describe, expect, it, vi } from "vitest";
import { criarGeocodificador, numeroDePorta } from "./geocodificador";

const MORADA = { rua: "Rua de Exemplo", porta: "12, 3.º esq.", codigoPostal: "4445-397", localidade: "Ermesinde" };

/** Um resultado do Nominatim, como ele o escreve (números em texto). */
const resultado = (extra: Record<string, unknown> = {}) => ({
  lat: "41.2201",
  lon: "-8.5490",
  boundingbox: ["41.2196", "41.2206", "-8.5495", "-8.5485"],
  address: { house_number: "12", postcode: "4445-397" },
  ...extra,
});

const respostaJson = (corpo: unknown, estado = 200) =>
  new Response(JSON.stringify(corpo), { status: estado, headers: { "content-type": "application/json" } });

/* Um relógio que salta uma hora a cada leitura: nenhum teste espera pela regra do
   segundo, a não ser o que a prova (com o seu próprio relógio). */
let hora = 1_800_000_000_000;
const relogio = () => (hora += 3_600_000);

afterEach(() => vi.restoreAllMocks());

describe("o número de porta", () => {
  it("lê o número do início do campo, como o cliente o escreve", () => {
    expect(numeroDePorta("12")).toBe("12");
    expect(numeroDePorta("12A")).toBe("12A");
    expect(numeroDePorta("12, 3.º esq.")).toBe("12");
    expect(numeroDePorta("s/n")).toBeNull();
    expect(numeroDePorta(null)).toBeNull();
  });
});

describe("o geocodificador", () => {
  it("pergunta com o número da porta, identifica-se e não guarda em cache", async () => {
    const fetch = vi.fn(async () => respostaJson([resultado()]));
    const resposta = await criarGeocodificador({ fetch, agora: relogio })(MORADA);

    expect(resposta).toEqual({
      ok: true,
      candidatos: [
        {
          ponto: { lat: 41.2201, lon: -8.549 },
          caixa: { sul: 41.2196, norte: 41.2206, oeste: -8.5495, este: -8.5485 },
          exato: true,
          codigoPostal: "4445-397",
        },
      ],
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [endereco, pedido] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const parametros = new URL(endereco).searchParams;
    expect(parametros.get("street")).toBe("12 Rua de Exemplo");
    expect(parametros.get("postalcode")).toBe("4445-397");
    expect(parametros.get("city")).toBe("Ermesinde");
    expect(parametros.get("countrycodes")).toBe("pt");
    expect((pedido.headers as Record<string, string>)["User-Agent"]).toMatch(/^encomendas-online\//);
    expect(pedido.cache).toBe("no-store");
    expect(pedido.signal).toBeInstanceOf(AbortSignal);
  });

  it("sem nada com a porta, tenta a rua, e depois o código postal", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respostaJson([]))
      .mockResolvedValueOnce(respostaJson([]))
      .mockResolvedValueOnce(respostaJson([resultado({ address: { postcode: "4445-397" } })]));
    const resposta = await criarGeocodificador({ fetch, agora: relogio })(MORADA);

    expect(resposta.ok && resposta.candidatos[0].exato).toBe(false);
    const ruas = fetch.mock.calls.map(([endereco]) => new URL(endereco as string).searchParams.get("street"));
    expect(ruas).toEqual(["12 Rua de Exemplo", "Rua de Exemplo", null]);
  });

  it("uma morada sem número não pergunta pela porta", async () => {
    const fetch = vi.fn(async () => respostaJson([resultado()]));
    await criarGeocodificador({ fetch, agora: relogio })({ ...MORADA, porta: "s/n" });
    const [endereco] = fetch.mock.calls[0] as unknown as [string];
    expect(new URL(endereco).searchParams.get("street")).toBe("Rua de Exemplo");
  });

  it("nada encontrado em lado nenhum é uma resposta, com zero candidatos", async () => {
    const fetch = vi.fn(async () => respostaJson([]));
    expect(await criarGeocodificador({ fetch, agora: relogio })(MORADA)).toEqual({ ok: true, candidatos: [] });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("um erro do serviço, uma resposta estranha ou o tempo esgotado são falhas, e param logo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const erro = vi.fn(async () => respostaJson({ erro: "ocupado" }, 503));
    expect(await criarGeocodificador({ fetch: erro, agora: relogio })(MORADA)).toEqual({ ok: false });
    expect(erro).toHaveBeenCalledTimes(1);

    const estranha = vi.fn(async () => respostaJson([{ lat: "norte", lon: "-8.5" }]));
    expect(await criarGeocodificador({ fetch: estranha, agora: relogio })(MORADA)).toEqual({ ok: false });

    const esgotado = vi.fn(async () => {
      throw new DOMException("O tempo acabou", "TimeoutError");
    });
    expect(await criarGeocodificador({ fetch: esgotado, agora: relogio })(MORADA)).toEqual({ ok: false });
  });

  it("os registos de erro nunca levam a morada", async () => {
    const registo = vi.spyOn(console, "error").mockImplementation(() => {});
    await criarGeocodificador({ fetch: vi.fn(async () => respostaJson({}, 500)), agora: relogio })(MORADA);
    await criarGeocodificador({
      fetch: vi.fn(async () => {
        throw new TypeError("rede em baixo");
      }),
      agora: relogio,
    })(MORADA);
    const escrito = JSON.stringify(registo.mock.calls);
    expect(registo).toHaveBeenCalled();
    expect(escrito).not.toContain("Exemplo");
    expect(escrito).not.toContain("4445");
  });

  it("espera mais de um segundo entre dois pedidos seguidos", async () => {
    let agora = 2_000_000_000_000;
    const esperas: number[] = [];
    const geocodificar = criarGeocodificador({
      fetch: vi.fn(async () => respostaJson([])),
      agora: () => agora,
      esperar: async (ms) => {
        esperas.push(ms);
        agora += ms;
      },
    });
    await geocodificar(MORADA);
    /* Três pedidos: o primeiro sai logo, os outros dois esperam a vez. */
    expect(esperas).toHaveLength(2);
    expect(esperas.every((ms) => ms >= 1000)).toBe(true);
  });
});
