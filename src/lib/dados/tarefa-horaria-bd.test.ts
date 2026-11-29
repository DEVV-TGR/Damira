import { describe, expect, it, vi } from "vitest";
import { emailsPorEnviar, pedidos } from "@/db/esquema";
import { loteEmTransacao } from "@/db/lote";
import { executarEmissor } from "@/lib/emails/executar";
import { agora, pedidoDeEmail } from "@/lib/emails/exemplo-emissor-teste";
import { DESTINO_PEDIDOS } from "@/lib/pedidos";
import { criarEmailsBd } from "./bd-emails";
import { prepararTarefaHoraria } from "./bd-pedidos";
import { baseComPedidos } from "./fontes-de-teste";
import type { Pedido } from "./tipos";

/*
 * O pedido de exemplo entra a 24/10 às 09:00 UTC e expira 48 h depois. A janela
 * passa pela mudança de hora de 25/10 (Lisboa volta às 01:00): se alguém trocar
 * as horas corridas por hora de parede, as marcas das 24 h e das 40 h saem uma
 * hora ao lado e estes testes apanham-no.
 */
const hora = (n: number) => new Date(+agora + n * 3_600_000);

async function montar(lista: Pedido[] = [pedidoDeEmail()]) {
  const { db } = await baseComPedidos(lista);
  const emLote = loteEmTransacao(db);
  const correr = (n: number) => prepararTarefaHoraria(emLote, hora(n));
  const lembretes = async () => (await db.select().from(emailsPorEnviar))
    .filter((e) => e.modelo === "lembrete-loja")
    .map((e) => ({ pedido: e.pedidoId, para: e.destinatario, criado: (+e.criadoEm - +agora) / 3_600_000 }))
    .sort((a, b) => a.criado - b.criado);
  return { db, correr, lembretes };
}

describe("a tarefa horária: lembretes à loja", () => {
  it("lembra às 24 h e às 40 h de espera, uma vez cada, para o endereço dos pedidos", async () => {
    const { correr, lembretes } = await montar();
    for (const n of [1, 12, 23]) await correr(n);
    expect(await lembretes()).toEqual([]);
    await correr(24);
    await correr(25);
    await correr(39);
    const id = pedidoDeEmail().id;
    expect(await lembretes()).toEqual([{ pedido: id, para: DESTINO_PEDIDOS, criado: 24 }]);
    await correr(40);
    for (const n of [41, 46, 47]) await correr(n);
    expect(await lembretes()).toEqual([
      { pedido: id, para: DESTINO_PEDIDOS, criado: 24 },
      { pedido: id, para: DESTINO_PEDIDOS, criado: 40 },
    ]);
  });

  it("uma tarefa atrasada não manda dois de seguida: passadas as 40 h sem nenhum, sai só um", async () => {
    const { correr, lembretes } = await montar();
    await correr(41.5);
    await correr(42.5);
    expect((await lembretes()).map((l) => l.criado)).toEqual([41.5]);
  });

  it("às 48 h o pedido expira com o T10 e já não leva lembrete", async () => {
    const { db, correr, lembretes } = await montar();
    await correr(48);
    expect(await lembretes()).toEqual([]);
    const [pedido] = await db.select().from(pedidos);
    expect(pedido).toMatchObject({ estado: "expirado", causaExpiracao: "sem-resposta-da-casa" });
    const fila = await db.select().from(emailsPorEnviar);
    expect(fila.map((e) => [e.modelo, e.destinatario, e.criadoEm])).toEqual([["expirado-cliente", "pessoa@example.com", hora(48)]]);
    // Correr outra vez não volta a expirar nem a avisar.
    await correr(49);
    expect(await db.select().from(emailsPorEnviar)).toHaveLength(1);
  });

  it("um minuto antes do prazo ainda lembra; no prazo, expira", async () => {
    const { db, correr, lembretes } = await montar();
    await correr(47 + 59 / 60);
    expect((await lembretes()).map((l) => l.criado)).toEqual([47 + 59 / 60]);
    await correr(48);
    expect((await db.select().from(pedidos))[0].estado).toBe("expirado");
  });

  it("só lembra o que espera pela casa: um confirmado ou uma proposta à espera do cliente não", async () => {
    const base = pedidoDeEmail();
    const confirmado: Pedido = { ...base, estado: "confirmado", confirmadoEm: hora(2), expiraEm: null };
    const proposta: Pedido = {
      ...base, id: "00000000-0000-4000-8000-0000000000b2", referencia: "DAM-2410-BBBB",
      estado: "a-aguardar-aceite", propostaVersao: 1, propostaEm: hora(3), expiraEm: hora(50),
    };
    const { correr, lembretes } = await montar([confirmado, proposta]);
    await correr(30);
    await correr(45);
    expect(await lembretes()).toEqual([]);
  });

  it("duas tarefas ao mesmo tempo gravam um lembrete só", async () => {
    const { correr, lembretes } = await montar();
    await Promise.all([correr(24), correr(24), correr(24.1)]);
    expect(await lembretes()).toHaveLength(1);
  });

  it("o lembrete sai pelo emissor com o assunto da loja, e é saltado se a casa responder antes", async () => {
    const { db, correr } = await montar();
    await correr(24);
    const enviados: { to: string[]; subject: string }[] = [];
    const buscar = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      enviados.push(JSON.parse(String(init?.body)));
      return new Response('{"id":"inventado"}', { status: 200 });
    });
    const fonte = criarEmailsBd(db);
    const ambiente = { VERCEL_ENV: "preview", EMAILS_SO_PARA: "ensaio@example.com", RESEND_API_KEY: "inventada", LOJA_EM_TESTE: "1" };
    const casa = { nome: "Casa", morada: "Rua", localidade: "Local", telefone: "+351912000000", email: "casa@example.com" };
    const emitir = (n: number) => executarEmissor({ agora: hora(n), limite: 10 },
      { fonte, ambiente, casa, buscar, decorrido: () => 0, esperar: async () => {}, corte: new Date(0) });
    expect(await emitir(24)).toMatchObject({ enviados: 1, falhados: 0 });
    expect(enviados[0].to).toEqual(["ensaio@example.com"]);
    expect(enviados[0].subject).toContain("DAM-2410-AAAA ainda sem resposta");

    // O das 40 h fica na fila, mas a casa confirma antes de ele sair.
    await correr(40);
    await db.update(pedidos).set({ estado: "confirmado", confirmadoEm: hora(40.2) });
    expect(await emitir(40.5)).toMatchObject({ enviados: 0, saltados: 1 });
    const fila = (await db.select().from(emailsPorEnviar)).filter((e) => e.criadoEm.getTime() === +hora(40));
    expect(fila).toMatchObject([{ modelo: "lembrete-loja", ultimoErro: "saltado: lembrete-sem-espera", enviadoEm: null }]);
  });
});
