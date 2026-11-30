import { afterEach, describe, expect, it, vi } from "vitest";
const { enviar } = vi.hoisted(() => ({ enviar: vi.fn() }));
vi.mock("@/lib/emails/recuperacao-servidor", () => ({ recuperarEmailsDoAmbiente: enviar }));
import { GET } from "./route";

const endereco = "https://hc-ping.com/00000000-0000-4000-a000-000000000001";
const segredo = "segredo-inventado-exclusivo-dos-testes-123456";
const pedido = (autorizado = true) => new Request("https://exemplo.test/api/tarefas/emails", {
  headers: autorizado ? { authorization: `Bearer ${segredo}` } : {},
});

function configurar() {
  for (const [nome, valor] of Object.entries({
    VERCEL_ENV: "production", EMAILS_RECUPERACAO_ATIVA: "1", CRON_SECRET: segredo,
    DATABASE_URL: "postgresql://inventado:inventado@ep-inventado.neon.tech/neondb",
    RESEND_API_KEY: "inventada", EMAIL_REMETENTE: "emissor@example.com",
    LOJA_EM_TESTE: "1", EMAILS_SO_PARA: "ensaio@example.com",
  })) vi.stubEnv(nome, valor);
  enviar.mockResolvedValue({ enviados: 0, falhados: 0, saltados: 0, voltas: 1, paragem: "sem-trabalho" });
  const ping = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", ping);
  return ping;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  enviar.mockReset();
});
describe("rota da recuperação", () => {
  it("um pedido sem autorização nunca chega ao emissor", async () => {
    const ping = configurar();
    vi.stubEnv("EMAILS_HEARTBEAT_URL", endereco);
    expect((await GET(pedido(false))).status).toBe(401);
    expect(enviar).not.toHaveBeenCalled();
    expect(ping).not.toHaveBeenCalled();
  });
  it("liga a execução ao emissor e responde sem cache nem ping quando falta a variável", async () => {
    const ping = configurar();
    vi.stubEnv("EMAILS_HEARTBEAT_URL", undefined);
    const resposta = await GET(pedido());
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("Cache-Control")).toBe("no-store");
    expect(enviar).toHaveBeenCalledExactlyOnceWith(expect.any(Date));
    expect(ping).not.toHaveBeenCalled();
  });

  it("sinaliza sucesso após o emissor terminar, sem enviar dados do pedido", async () => {
    const ping = configurar();
    vi.stubEnv("EMAILS_HEARTBEAT_URL", endereco);
    expect((await GET(pedido())).status).toBe(200);
    expect(enviar).toHaveBeenCalledBefore(ping);
    expect(ping).toHaveBeenCalledExactlyOnceWith(endereco, {
      method: "POST", redirect: "error", signal: expect.any(AbortSignal),
    });
  });

  it("sinaliza 503 quando falta o destino de teste em Production sem consultar o emissor", async () => {
    const ping = configurar();
    vi.stubEnv("EMAILS_HEARTBEAT_URL", endereco);
    vi.stubEnv("EMAILS_SO_PARA", undefined);
    const resposta = await GET(pedido());
    expect(resposta.status).toBe(503);
    expect(await resposta.json()).toEqual({ ok: false, erro: "sem-destino-seguro" });
    expect(enviar).not.toHaveBeenCalled();
    expect(ping).toHaveBeenCalledExactlyOnceWith(`${endereco}/fail`, expect.any(Object));
  });

  it("sinaliza falha quando o emissor devolve uma paragem com erro", async () => {
    const ping = configurar();
    vi.stubEnv("EMAILS_HEARTBEAT_URL", endereco);
    enviar.mockResolvedValue({ paragem: "intervencao-necessaria" });
    expect((await GET(pedido())).status).toBe(503);
    expect(ping).toHaveBeenCalledExactlyOnceWith(`${endereco}/fail`, expect.any(Object));
  });

  it("não sinaliza a partir de Preview", async () => {
    const ping = configurar();
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("EMAILS_HEARTBEAT_URL", endereco);
    expect((await GET(pedido())).status).toBe(404);
    expect(ping).not.toHaveBeenCalled();
  });

  it("regista um aviso sem expor a credencial se o ping falhar e preserva o 200", async () => {
    const ping = configurar();
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("EMAILS_HEARTBEAT_URL", endereco);
    ping.mockRejectedValue(new Error(endereco));
    expect((await GET(pedido())).status).toBe(200);
    expect(aviso).toHaveBeenCalledExactlyOnceWith("[emails-recuperacao] heartbeat-indisponivel");
  });

  it("recusa endereços fora do serviço", async () => {
    const ping = configurar();
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("EMAILS_HEARTBEAT_URL", endereco.replace("hc-ping.com", "exemplo.test"));
    expect((await GET(pedido())).status).toBe(200);
    expect(ping).not.toHaveBeenCalled();
    expect(aviso).toHaveBeenCalledExactlyOnceWith("[emails-recuperacao] heartbeat-endereco-invalido");
  });
});
