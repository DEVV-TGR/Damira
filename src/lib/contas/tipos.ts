import type { FORNECEDORES_CONTA, ORIGENS_CONSENTIMENTO, Pedido } from "@/lib/dados/tipos";

/**
 * # As contas de cliente: o contrato
 *
 * Só tipos, sem dados: importa-se dos dois lados. Quem fala com a base de dados
 * é o `bd.ts`, e só o servidor chega lá, pelo `index.ts` (`server-only`).
 * O porquê das tabelas está em `docs/loja/base-de-dados.md` › As contas de cliente.
 */

export type FornecedorConta = (typeof FORNECEDORES_CONTA)[number];
export type OrigemConsentimento = (typeof ORIGENS_CONSENTIMENTO)[number];

/** O que o fornecedor (o Google) diz de quem acabou de entrar. */
export type IdentidadeAoEntrar = {
  fornecedor: FornecedorConta;
  /** O `sub` do fornecedor: o id da pessoa lá, que não muda se ela mudar de email. */
  sujeito: string;
  email: string | null;
  /** Se o fornecedor garante que o email é desta pessoa. */
  emailVerificado: boolean;
  nome: string | null;
};

export type Conta = {
  id: string;
  email: string;
  nome: string | null;
  criadaEm: Date;
  /** Desde quando aceita receber campanhas; `null` é «não aceita». */
  marketingAceiteEm: Date | null;
  /**
   * Se a pessoa já respondeu à pergunta das campanhas, para um sim ou para um
   * não. Enquanto não respondeu, a página da conta faz a pergunta logo em cima.
   */
  respondeuCampanhas: boolean;
};

/**
 * ⚠️ **Só se entra com um email confirmado pelo fornecedor.** A conta mostra os
 * pedidos feitos com o mesmo email, e um email que ninguém confirmou deixava
 * qualquer pessoa ver os pedidos de outra (`base-de-dados.md` › As contas de
 * cliente).
 */
export type ResultadoEntrar =
  | { ok: true; conta: Conta; nova: boolean }
  | { ok: false; erro: "email-por-confirmar" };

export type FonteContas = {
  /** Grava a entrada: encontra a conta pela identidade, ou pelo email, ou cria-a. */
  entrar(identidade: IdentidadeAoEntrar, agora: Date): Promise<ResultadoEntrar>;
  conta(id: string): Promise<Conta | null>;
  /**
   * Os pedidos da conta, os mais recentes primeiro: os que levam o `conta_id`
   * dela, e os feitos sem sessão com o mesmo email.
   */
  pedidos(conta: Pick<Conta, "id" | "email">, limite: number): Promise<Pedido[]>;
  /**
   * Aceita ou retira as campanhas. Grava sempre uma linha no registo, com o
   * texto que a pessoa viu, mesmo que o estado já fosse esse.
   */
  mudarCampanhas(
    contaId: string,
    mudanca: { aceitar: boolean; texto: string; origem: OrigemConsentimento },
    agora: Date,
  ): Promise<Conta | null>;
};
