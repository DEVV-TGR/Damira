import { afterEach, expect, it, vi } from "vitest";
const { enviar, verificar, ligar, preparar } = vi.hoisted(() => ({
  enviar: vi.fn(), verificar: vi.fn(), ligar: vi.fn(() => ({ db: {}, emLote: {} })), preparar: vi.fn(),
}));
vi.mock("./enviar", () => ({ enviarEmailsPendentes: enviar }));
vi.mock("@/lib/dados/bd-neon", () => ({ baseDaNeon: ligar }));
vi.mock("@/lib/dados/bd-emails", () => ({ haEmailsDefinitivamenteFalhados: verificar }));
vi.mock("@/lib/dados/bd-pedidos", () => ({ prepararTarefaHoraria: preparar }));
import { recuperarEmailsDoAmbiente } from "./recuperacao-servidor";
afterEach(() => vi.clearAllMocks());
it("um cron sem trabalho elegível não dá verde enquanto houver intervenção pendente", async () => {
  enviar.mockResolvedValue({ enviados: 0, falhados: 0, saltados: 0 }); verificar.mockResolvedValue(true);
  expect(await recuperarEmailsDoAmbiente(new Date())).toMatchObject({ paragem: "intervencao-necessaria" });
});
it("uma fila sem falhas terminais pode terminar normalmente", async () => {
  enviar.mockResolvedValue({ enviados: 0, falhados: 0, saltados: 0 }); verificar.mockResolvedValue(false);
  expect(await recuperarEmailsDoAmbiente(new Date())).toMatchObject({ paragem: "sem-trabalho" });
});
it("não acrescenta uma consulta se o envio já encontrou uma avaria", async () => {
  enviar.mockResolvedValue({ enviados: 0, falhados: 1, saltados: 0 });
  expect(await recuperarEmailsDoAmbiente(new Date())).toMatchObject({ paragem: "falha" });
  expect(verificar).not.toHaveBeenCalled();
});
it("expira e lembra antes de enviar, com o mesmo instante, para o que entra na fila sair nesta volta", async () => {
  const ordem: string[] = [];
  preparar.mockImplementation(async () => { ordem.push("preparar"); });
  enviar.mockImplementation(async () => { ordem.push("enviar"); return { enviados: 0, falhados: 0, saltados: 0 }; });
  verificar.mockResolvedValue(false);
  const agora = new Date("2026-11-28T10:17:00Z");
  await recuperarEmailsDoAmbiente(agora);
  expect(ordem).toEqual(["preparar", "enviar"]);
  expect(preparar).toHaveBeenCalledWith(expect.anything(), agora);
});
it("uma preparação que falha não impede o envio, mas não dá verde nem põe a mensagem no log", async () => {
  const erro = vi.spyOn(console, "error").mockImplementation(() => {});
  preparar.mockRejectedValue(Object.assign(new Error("dados pessoais@example.com"), { code: "57P01" }));
  enviar.mockResolvedValueOnce({ enviados: 2, falhados: 0, saltados: 0 }).mockResolvedValueOnce({ enviados: 0, falhados: 0, saltados: 0 });
  verificar.mockResolvedValue(false);
  expect(await recuperarEmailsDoAmbiente(new Date())).toMatchObject({ enviados: 2, paragem: "preparacao-falhou" });
  expect(erro).toHaveBeenCalledWith("[emails-recuperacao] preparacao-falhou: 57P01 sem regra");
  expect(JSON.stringify(erro.mock.calls)).not.toContain("example.com");
  erro.mockRestore();
});
