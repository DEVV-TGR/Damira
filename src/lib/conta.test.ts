import { afterEach, describe, expect, it, vi } from "vitest";

/* O `conta.ts` lê as variáveis quando é importado (no `build`), por isso cada
   caso importa-o de novo, depois de pôr as chaves. */
async function lerConta() {
  vi.resetModules();
  return import("./conta");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a conta suspensa (abertura da loja, 29/11/2026)", () => {
  it("fica suspensa mesmo com as chaves do Google e do Facebook postas", async () => {
    vi.stubEnv("AUTH_SECRET", "segredo-de-teste");
    vi.stubEnv("AUTH_GOOGLE_ID", "id-de-teste");
    vi.stubEnv("AUTH_GOOGLE_SECRET", "segredo-de-teste");
    vi.stubEnv("AUTH_FACEBOOK_ID", "id-de-teste");
    vi.stubEnv("AUTH_FACEBOOK_SECRET", "segredo-de-teste");

    const conta = await lerConta();

    expect(conta.CONTA_SUSPENSA).toBe(true);
    expect(conta.MODO_CONTA).toBe("suspensa");
    expect(conta.CONTA_ATIVA).toBe(false);
    /* Sem fornecedores, a rota `/api/auth` não deixa entrar ninguém pelas
       traseiras de uma conta que o site já não mostra. */
    expect(conta.FORNECEDORES).toEqual([]);
  });

  it("e sem chaves também: nunca volta à demonstração enquanto estiver suspensa", async () => {
    vi.stubEnv("AUTH_GOOGLE_ID", "");
    vi.stubEnv("AUTH_FACEBOOK_ID", "");

    const conta = await lerConta();

    expect(conta.MODO_CONTA).toBe("suspensa");
  });
});
