import { track } from "@vercel/analytics/server";
import { after } from "next/server";

export const dynamic = "force-dynamic";

const DESTINO = "/?utm_source=nfc&utm_medium=offline&utm_campaign=natal";

export function GET(pedido: Request) {
  // Envia o evento depois da resposta para não atrasar a visita.
  after(async () => {
    try {
      await track("link-nfc", {}, { request: pedido });
    } catch {
      // O Analytics pode estar indisponível sem afetar a visita à loja.
    }
  });

  // Um redirecionamento em cache deixaria as aberturas seguintes fora da contagem.
  return new Response(null, {
    status: 307,
    headers: {
      Location: new URL(DESTINO, pedido.url).toString(),
      "Cache-Control": "no-store",
    },
  });
}
