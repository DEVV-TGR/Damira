// Os dados de cliente e pedido são inventados porque o repositório é público.
import type { Locale } from "../../i18n/routing";
import { MODELOS_EMAIL, type DadosCasa, type DadosEmailPedido, type ModeloEmail } from "./tipos";

type VarianteExemplo = "confirmado" | "por-confirmar" | "cliente" | "loja" | "entrega";

/**
 * Os modelos que uma entrega ao domicílio recebe com texto próprio (`textos-entrega.ts`): cada um
 * ganha a variante `entrega`. O cancelamento de uma entrega só muda já paga, e o exemplo é esse.
 */
const COM_ENTREGA: ModeloEmail[] = [
  "criado-loja", "criado-por-confirmar-cliente", "resposta-cliente", "aceite-cliente", "aceite-loja",
  "reagendado-cliente", "reagendado-loja", "lembrete-loja", "cancelado-cliente", "alterado-cliente",
];

export function exemplosEmail(): { modelo: ModeloEmail; locale: Locale; variante: VarianteExemplo | undefined }[] {
  return MODELOS_EMAIL.flatMap((modelo) => {
    const linguas: Locale[] = modelo.endsWith("-loja") ? ["pt"] : ["pt", "en"];
    const variantes: (VarianteExemplo | undefined)[] = [
      ...(modelo === "criado-loja" ? ["por-confirmar", "confirmado"] as const
        : modelo === "cancelado-cliente" ? ["cliente", "loja"] as const : [undefined]),
      ...(COM_ENTREGA.includes(modelo) ? ["entrega"] as const : []),
    ];
    return linguas.flatMap((locale) => variantes.map((variante) => ({ modelo, locale, variante })));
  });
}

/**
 * Uma entrega de exemplo: morada e conta inventadas (o repositório é público). ⚠️ O IBAN é de
 * zeros de propósito: nunca o da casa, nem num exemplo.
 */
const ENTREGA_EXEMPLO: NonNullable<DadosEmailPedido["entrega"]> = {
  morada: "Rua de Exemplo 12, 2.º esq., 4445-000 Ermesinde",
  distanciaM: 3240,
  taxaCent: null,
};
const CONTA_EXEMPLO = { iban: "PT50 0000 0000 0000 0000 0000 0", beneficiario: "Titular de exemplo" };

export const CASA_EXEMPLO: DadosCasa = {
  nome: "Confeitaria e Pão Quente Damira",
  morada: "Rua Dom António Castro Meireles 155",
  localidade: "Ermesinde",
  telefone: "+351 229 730 939",
};

export function exemploEmail(
  modelo: ModeloEmail,
  variante?: VarianteExemplo,
): DadosEmailPedido {
  const nata: DadosEmailPedido["linhas"][number] = {
    nome: "Pastel de nata", detalhe: null, quantidade: 12, unidade: "un",
    precoUnitCent: 130, totalCent: 1560, aoQuilo: false,
  };
  const bolo: DadosEmailPedido["linhas"][number] = {
    nome: "Bolo por medida", detalhe: null, quantidade: 1, unidade: "un",
    precoUnitCent: null, totalCent: null, aoQuilo: false,
  };
  const confirmado = {
    estado: "confirmado" as const,
    linhas: [nata, {
      nome: "Bolo de chocolate vegan", detalhe: null, quantidade: 2, unidade: "kg" as const,
      precoUnitCent: 1700, totalCent: 3400, aoQuilo: true,
    }],
    totalCent: 4960,
    faltamPrecos: false,
  };
  const dados: DadosEmailPedido = {
    referencia: "DAM-0212-K7Q2",
    estado: "por-confirmar",
    cliente: { nome: "Maria Exemplo", email: "maria@exemplo.pt", telefone: "+351912000000", nif: null },
    linhas: [nata, bolo], totalCent: 1560, faltamPrecos: true,
    criadoEm: new Date("2026-12-02T18:12:00Z"),
    levantamentoEm: new Date("2026-12-06T10:30:00Z"),
    expiraEm: new Date("2026-12-04T18:12:00Z"),
    observacoes: null, modoDeTeste: false,
  };
  switch (modelo) {
    case "criado-confirmado-cliente":
    case "confirmado-cliente":
      Object.assign(dados, confirmado);
      break;
    case "resposta-cliente":
    case "aceite-cliente":
    case "aceite-loja":
      dados.linhas = [nata, { ...bolo, precoUnitCent: 4500, totalCent: 4500, fixadoAgora: true }];
      dados.totalCent = 6060;
      dados.faltamPrecos = false;
      dados.levantamentoAnteriorEm = new Date(dados.levantamentoEm);
      dados.levantamentoEm = new Date("2026-12-06T12:00:00Z");
      dados.aceiteEm = new Date("2026-12-03T09:40:00Z");
      if (modelo === "resposta-cliente") {
        dados.linkAceitar = "https://damira.pt/pedido/aceitar/exemplo";
      } else {
        dados.estado = "confirmado";
      }
      break;
    case "reagendado-cliente":
    case "reagendado-loja":
      Object.assign(dados, confirmado);
      dados.levantamentoAnteriorEm = new Date(dados.levantamentoEm);
      dados.levantamentoEm = new Date("2026-12-07T10:30:00Z");
      dados.reagendadoEm = new Date("2026-12-04T11:05:00Z");
      break;
    case "criado-loja":
      if (variante === "confirmado") Object.assign(dados, confirmado);
      break;
    case "cancelado-cliente":
      dados.canceladoPor = variante === "loja" ? "loja" : "cliente";
      break;
    case "alterado-cliente": {
      Object.assign(dados, confirmado);
      const depois = {
        linhas: dados.linhas.map((l, i) => ({ linhaId: i, produtoId: String(i), varianteId: "unica",
          nome: l.nome, variante: null, quantidade: l.quantidade, unidades: null, totalCent: l.totalCent })),
        levantamentoEm: dados.levantamentoEm.toISOString(), entregaAte: null, totalCent: dados.totalCent,
      };
      dados.edicao = { antes: { ...depois, linhas: [{ ...depois.linhas[0], quantidade: 6, totalCent: 780 }, depois.linhas[1]], totalCent: 4180 }, depois };
      break;
    }
    case "transferencia-recebida-cliente":
      Object.assign(dados, confirmado);
      break;
  }
  // O T08 só existe numa entrega; os outros, só na variante.
  if (variante === "entrega" || modelo === "transferencia-recebida-cliente") entregaDoExemplo(modelo, dados);
  return dados;
}

/** A entrega por cima do exemplo do modelo, no ponto do fluxo em que esse email sai. */
function entregaDoExemplo(modelo: ModeloEmail, dados: DadosEmailPedido) {
  const entrega = { ...ENTREGA_EXEMPLO };
  dados.entrega = entrega;
  // Antes do orçamento (a entrada, o lembrete) a taxa não se sabe; depois dele, 7 € e um intervalo de uma hora.
  if (["criado-loja", "criado-por-confirmar-cliente", "lembrete-loja"].includes(modelo)) return;
  entrega.taxaCent = 700;
  entrega.ate = new Date(+dados.levantamentoEm + 3_600_000);
  if (modelo === "resposta-cliente") return;
  // O aceite às 9h40 de quinta: 24 horas para transferir.
  dados.aceiteEm ??= new Date("2026-12-03T09:40:00Z");
  entrega.prazoTransferencia = new Date(+dados.aceiteEm + 24 * 3_600_000);
  if (modelo === "aceite-cliente") entrega.conta = CONTA_EXEMPLO;
  // Pago: o «pagamento recebido» e o cancelamento que tem de falar da devolução.
  entrega.transferenciaRecebida = modelo === "transferencia-recebida-cliente" || modelo === "cancelado-cliente";
  if (modelo === "cancelado-cliente") dados.canceladoPor = "loja";
}
