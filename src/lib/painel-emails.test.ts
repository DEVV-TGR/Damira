import { describe, expect, it } from "vitest";
import { MAXIMO_TENTATIVAS } from "@/lib/emails/emissor";
import { MODELOS_EMAIL } from "@/lib/emails/tipos";
import { arrumarEmailsFalhados, nomeDoEmail, oQueFazer, razaoDaFalha, type EmailFalhado } from "./painel-emails";

const linha = (id: string, extra: Partial<EmailFalhado>): EmailFalhado => ({
  id,
  pedidoId: "p1",
  modelo: "criado-confirmado-cliente",
  destinatario: "cliente@example.com",
  criadoEm: new Date("2026-11-28T10:00:00Z"),
  tentativas: MAXIMO_TENTATIVAS,
  ultimaTentativaEm: new Date("2026-11-28T10:00:00Z"),
  ultimoErro: "resend-422",
  enviadoEm: null,
  saltado: false,
  ...extra,
});

describe("arrumarEmailsFalhados", () => {
  it("separa os que o site desistiu, os que ainda tenta e os que não saíram de propósito", () => {
    const arrumados = arrumarEmailsFalhados(
      [
        linha("a", {}),
        linha("b", { tentativas: 2, ultimoErro: "resend-rede" }),
        linha("c", { ultimoErro: "saltado: proposta-substituida", saltado: true }),
        /* Cinco reservas abandonadas, sem erro gravado: o site também desistiu. */
        linha("d", { ultimoErro: null }),
      ],
      MAXIMO_TENTATIVAS,
    );
    expect(arrumados.desistiu.map((l) => l.id).sort()).toEqual(["a", "d"]);
    expect(arrumados.aTentar.map((l) => l.id)).toEqual(["b"]);
    expect(arrumados.deProposito.map((l) => l.id)).toEqual(["c"]);
  });

  it("põe os mais recentes primeiro, pela última tentativa", () => {
    const arrumados = arrumarEmailsFalhados(
      [
        linha("antigo", { ultimaTentativaEm: new Date("2026-11-27T09:00:00Z") }),
        linha("novo", { ultimaTentativaEm: new Date("2026-11-28T18:00:00Z") }),
        linha("sem-tentativa", { ultimaTentativaEm: null, criadoEm: new Date("2026-11-28T12:00:00Z") }),
      ],
      MAXIMO_TENTATIVAS,
    );
    expect(arrumados.desistiu.map((l) => l.id)).toEqual(["novo", "sem-tentativa", "antigo"]);
  });
});

describe("as palavras", () => {
  it("dá nome a todos os modelos da fila", () => {
    for (const modelo of MODELOS_EMAIL) expect(nomeDoEmail(modelo)).not.toBe(modelo);
  });

  it("explica os códigos do Resend pela família do estado", () => {
    expect(razaoDaFalha("resend-401").avisarDevPlus).toBe(true);
    expect(razaoDaFalha("resend-422").texto).toMatch(/endereço/);
    expect(razaoDaFalha("resend-503").texto).toMatch(/avaria/);
    expect(razaoDaFalha("resend-429").avisarDevPlus).toBe(false);
  });

  it("explica os saltados sem pedir à loja que faça nada", () => {
    expect(razaoDaFalha("saltado: anterior-ao-emissor")).toEqual({ texto: expect.stringMatching(/26\/11/), avisarDevPlus: false });
    expect(razaoDaFalha("saltado: outro-motivo").texto).toMatch(/outro-motivo/);
  });

  it("um código desconhecido aparece tal como está e pede a DevPlus", () => {
    expect(razaoDaFalha("algo-novo")).toEqual({ texto: expect.stringMatching(/algo-novo/), avisarDevPlus: true });
  });

  it("diz a quem ligar: ao cliente, ou a ninguém se era um aviso à loja", () => {
    expect(oQueFazer(linha("a", {}))).toMatch(/ligue-lhe/);
    expect(oQueFazer(linha("a", { modelo: "criado-loja" }))).toMatch(/aviso à loja/);
    expect(oQueFazer(linha("a", { ultimoErro: "dados-do-modelo" }))).toMatch(/DevPlus/);
  });
});
