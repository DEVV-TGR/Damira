import { afterEach, describe, expect, it, vi } from "vitest";

/* O `conta.ts` lê as variáveis quando é importado (no `build`), por isso cada
   caso importa-o de novo, depois de pôr as variáveis. */
async function lerConta() {
  vi.resetModules();
  return import("./conta");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Tudo o que a conta precisa para ligar (`conta.ts`). */
function tudo() {
  vi.stubEnv("CONTA_CLIENTE", "1");
  vi.stubEnv("DATABASE_URL", "postgres://teste");
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste");
  vi.stubEnv("AUTH_GOOGLE_ID", "id-de-teste");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "segredo-de-teste");
}

describe("quando a conta liga", () => {
  it("com o interruptor, a base de dados, o segredo e as chaves do Google, entra-se com o Google", async () => {
    tudo();
    const conta = await lerConta();
    expect(conta.MODO_CONTA).toBe("fornecedores");
    expect(conta.CONTA_ATIVA).toBe(true);
    expect(conta.FORNECEDORES).toEqual(["google"]);
  });

  it("o Facebook fica de fora mesmo com as chaves postas: não diz se o email vem confirmado", async () => {
    tudo();
    vi.stubEnv("AUTH_FACEBOOK_ID", "id-de-teste");
    vi.stubEnv("AUTH_FACEBOOK_SECRET", "segredo-de-teste");
    expect((await lerConta()).FORNECEDORES).toEqual(["google"]);
  });

  it.each([
    ["sem o interruptor", "CONTA_CLIENTE"],
    ["sem base de dados", "DATABASE_URL"],
    ["sem o segredo da sessão", "AUTH_SECRET"],
    ["sem as chaves do Google", "AUTH_GOOGLE_ID"],
  ])("%s fica suspensa, e a rota de entrar não deixa entrar ninguém", async (_, variavel) => {
    tudo();
    vi.stubEnv(variavel, "");
    const conta = await lerConta();
    expect(conta.MODO_CONTA).toBe("suspensa");
    expect(conta.CONTA_ATIVA).toBe(false);
    expect(conta.FORNECEDORES).toEqual([]);
  });

  it("nunca há demonstração: sem nada posto, está suspensa", async () => {
    for (const variavel of ["CONTA_CLIENTE", "DATABASE_URL", "AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"]) vi.stubEnv(variavel, "");
    expect((await lerConta()).MODO_CONTA).toBe("suspensa");
  });
});
