import type { LinhaEmail } from "@/lib/dados/tipos";
import type { ModeloEmail } from "@/lib/emails/tipos";

/**
 * # O ecrã dos emails que não saíram (#119) — as palavras e a arrumação
 *
 * A fila guarda códigos (`resend-422`, `saltado: proposta-substituida`) e nomes
 * de modelos (`criado-confirmado-cliente`). A gerente não lê nenhum dos dois:
 * precisa de saber **que email era, a quem, porque não saiu e o que fazer**.
 * Este ficheiro é essa tradução, sem dados nem servidor, para o componente do
 * painel o poder importar.
 *
 * ⚠️ Não importa o `emissor.ts`: ele puxa as regras da fonte, e isso ia parar
 * ao bundle do browser. Quem arruma recebe o máximo de tentativas por argumento
 * (`page.tsx`, no servidor).
 */

export type EmailFalhado = LinhaEmail & { saltado: boolean };

/** O resumo do pedido de cada email: o bastante para a gerente o reconhecer e ligar ao cliente. */
export type PedidoDoEmail = { referencia: string; cliente: string; telefone: string };

export type EmailsArrumados = {
  /** O site desistiu: o destinatário não o recebeu, e não volta a tentar. */
  desistiu: EmailFalhado[];
  /** Falhou, mas ainda tem tentativas: sai sozinho no próximo envio do site, ou passa a `desistiu`. */
  aTentar: EmailFalhado[];
  /** Não saiu porque já não fazia sentido (uma proposta mais nova, um pedido já respondido). */
  deProposito: EmailFalhado[];
};

const quando = (l: EmailFalhado) => +(l.ultimaTentativaEm ?? l.criadoEm);

/** Os mais recentes primeiro: é o que a gerente procura quando um cliente liga a dizer que não recebeu nada. */
export function arrumarEmailsFalhados(linhas: EmailFalhado[], maximoTentativas: number): EmailsArrumados {
  const ordenadas = [...linhas].sort((a, b) => quando(b) - quando(a) || b.id.localeCompare(a.id));
  return {
    desistiu: ordenadas.filter((l) => !l.saltado && l.tentativas >= maximoTentativas),
    aTentar: ordenadas.filter((l) => !l.saltado && l.tentativas < maximoTentativas),
    deProposito: ordenadas.filter((l) => l.saltado),
  };
}

/* Um `Record` e não um `switch`: um modelo novo em `MODELOS_EMAIL` sem nome aqui
   rebenta no `build`, em vez de aparecer à gerente como `alterado-cliente`. */
const MODELOS: Record<ModeloEmail, string> = {
  "criado-confirmado-cliente": "Encomenda confirmada, ao cliente",
  "criado-por-confirmar-cliente": "Pedido recebido, por confirmar, ao cliente",
  "criado-loja": "Pedido novo, à loja",
  "confirmado-cliente": "A loja confirmou o pedido, ao cliente",
  "resposta-cliente": "Proposta da loja, ao cliente",
  "aceite-cliente": "Proposta aceite, ao cliente",
  "aceite-loja": "Proposta aceite, à loja",
  "reagendado-cliente": "Data mudada, ao cliente",
  "reagendado-loja": "Data mudada, à loja",
  "lembrete-loja": "Lembrete de pedido por responder, à loja",
  "expirado-cliente": "Pedido expirado sem resposta, ao cliente",
  "cancelado-cliente": "Pedido cancelado, ao cliente",
  "recusado-cliente": "Pedido recusado pela loja, ao cliente",
  "cancelado-sem-pagamento-cliente": "Cancelado por falta de pagamento, ao cliente",
  "proposta-recusada-cliente": "Proposta recusada, ao cliente",
  "proposta-expirada-cliente": "Proposta expirada, ao cliente",
  "alterado-cliente": "Pedido alterado, ao cliente",
  "transferencia-recebida-cliente": "Transferência recebida, ao cliente",
};

export const nomeDoEmail = (modelo: string): string => MODELOS[modelo as ModeloEmail] ?? modelo;

/** Os avisos à loja acabam em `-loja` (é a mesma regra que escolhe o «responder para» no `executar.ts`). */
export const eAvisoALoja = (modelo: string): boolean => modelo.endsWith("-loja");

/**
 * Porque não saiu, em palavras. `avisarDevPlus` marca o que a loja não resolve
 * sozinha: uma chave, uma configuração ou um erro do site.
 */
export function razaoDaFalha(codigo: string | null): { texto: string; avisarDevPlus: boolean } {
  if (codigo === null) return { texto: "As tentativas ficaram a meio, sem resposta do serviço de email.", avisarDevPlus: true };
  const saltado = codigo.startsWith("saltado: ") ? codigo.slice("saltado: ".length) : null;
  if (saltado !== null) return { texto: SALTADOS[saltado] ?? `Não saiu de propósito (${saltado}).`, avisarDevPlus: false };

  const resend = /^resend-(\d{3})$/.exec(codigo);
  if (resend) {
    const estado = Number(resend[1]);
    if (estado === 401 || estado === 403) return { texto: "O serviço de email recusou a conta da loja (chave ou domínio).", avisarDevPlus: true };
    if (estado === 429) return { texto: "Demasiados emails de uma vez: o serviço pediu para esperar.", avisarDevPlus: false };
    if (estado >= 500) return { texto: "O serviço de email estava com uma avaria.", avisarDevPlus: false };
    return { texto: "O serviço de email recusou esta mensagem — muitas vezes, um endereço que não existe.", avisarDevPlus: false };
  }
  return ERROS[codigo] ?? { texto: `Erro sem explicação (${codigo}).`, avisarDevPlus: true };
}

const ERROS: Record<string, { texto: string; avisarDevPlus: boolean }> = {
  "resend-rede": { texto: "Não houve ligação ao serviço de email.", avisarDevPlus: false },
  "idempotencia-expirada": {
    texto: "Passaram mais de 24 horas desde que entrou na fila: já não se envia, para não poder sair repetido.",
    avisarDevPlus: false,
  },
  "pedido-inexistente": { texto: "O pedido deste email já não existe.", avisarDevPlus: true },
  "dados-do-modelo": { texto: "Faltava informação para escrever o email.", avisarDevPlus: true },
  "endereco-invalido": { texto: "O endereço de email não é válido.", avisarDevPlus: false },
  "reserva-expirada": { texto: "A tentativa demorou demasiado e foi interrompida.", avisarDevPlus: false },
  "falha-interna": { texto: "Erro do site ao preparar o envio.", avisarDevPlus: true },
};

const SALTADOS: Record<string, string> = {
  "anterior-ao-emissor": "Entrou na fila antes de o envio automático estar ligado (26/11).",
  "proposta-substituida": "A loja reviu a proposta depois: saiu a mais nova em vez desta.",
  "proposta-fechada": "Quando ia sair, a proposta já estava respondida, cancelada ou fora de prazo.",
  "reagendamento-substituido": "A data voltou a mudar depois: saiu o aviso da mais nova.",
  "reagendamento-fechado": "Quando ia sair, o pedido já estava cancelado ou entregue.",
  "lembrete-sem-espera": "Quando ia sair, o pedido já tinha resposta da loja.",
};

/** O que a gerente faz a um email de que o site desistiu. */
export function oQueFazer(linha: EmailFalhado): string {
  const devPlus = razaoDaFalha(linha.ultimoErro).avisarDevPlus ? " E avise a DevPlus: isto não se resolve na loja." : "";
  if (eAvisoALoja(linha.modelo)) return `Era um aviso à loja: veja o pedido no painel.${devPlus}`;
  return `O cliente não recebeu este email: ligue-lhe e diga-lhe o que ele dizia.${devPlus}`;
}
