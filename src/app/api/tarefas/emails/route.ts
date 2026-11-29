import { atenderRecuperacaoEmails } from "@/lib/emails/recuperacao-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function sinalizarHeartbeat(endereco: string | undefined, estado: number): Promise<void> {
  if (!endereco || (estado !== 200 && estado !== 503)) return;

  // O URL contém a credencial do monitor. Só se envia ao Healthchecks.io, sem seguir redirecionamentos.
  const base = endereco.trim().replace(/\/$/, "");
  if (!/^https:\/\/hc-ping\.com\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(base)) {
    console.warn("[emails-recuperacao] heartbeat-endereco-invalido");
    return;
  }

  try {
    const resposta = await fetch(estado === 503 ? `${base}/fail` : base, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(3_000),
    });
    if (!resposta.ok) console.warn("[emails-recuperacao] heartbeat-recusado", resposta.status);
  } catch {
    // O resultado da tarefa continua a ser o original mesmo se o monitor estiver indisponível.
    console.warn("[emails-recuperacao] heartbeat-indisponivel");
  }
}

export async function GET(pedido: Request): Promise<Response> {
  const resposta = await atenderRecuperacaoEmails(pedido, process.env, async agora => {
    // Autorização e configuração conferidas antes de importar a fronteira dos dados.
    const { recuperarEmailsDoAmbiente } = await import("@/lib/emails/recuperacao-servidor");
    return recuperarEmailsDoAmbiente(agora);
  });
  await sinalizarHeartbeat(process.env.EMAILS_HEARTBEAT_URL, resposta.status);
  return resposta;
}
