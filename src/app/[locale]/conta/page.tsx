import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { PainelConta } from "@/components/conta/PainelConta";
import { BOTAO_PRINCIPAL } from "@/components/conta/botoes";
import { MODO_CONTA } from "@/lib/conta";
import { contasCliente } from "@/lib/contas";
import { listarProdutos } from "@/lib/dados";
import type { Pedido } from "@/lib/dados/tipos";
import { caminhoDaProposta } from "@/lib/proposta";
import { fotoDe } from "@/lib/vista";

/**
 * # A conta: o estado e o histórico das encomendas
 *
 * ⚠️ **Nunca em cache, e lida no servidor** (regra 7 do AGENTS.md): é o estado
 * de pedidos, e de uma pessoa só. A sessão verifica-se aqui, e os pedidos lêem-se
 * com o id da conta que ela traz — nunca com um id vindo do browser.
 *
 * ⚠️ **Só com conta.** Quem encomenda sem conta acompanha o pedido pelos emails,
 * como sempre (decidido a 02/12). Quem chega aqui sem ter entrado recebe o
 * convite, e não um 404.
 */
export const dynamic = "force-dynamic";

/** Os pedidos que a página mostra, dos mais recentes; a lista diz quando chega aqui. */
const LIMITE_PEDIDOS = 50;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  /* Suspensa, o título é o do 404 e não «A minha conta» (ver o corpo da página). */
  if (MODO_CONTA === "suspensa" || !contasCliente) notFound();
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "conta" });
  /* Fora dos motores de busca, e fora do `sitemap.ts`: é a página de uma pessoa. */
  return { title: t("aMinhaConta"), robots: { index: false, follow: false } };
}

/** O link assinado da proposta; sem `PROPOSTA_SEGREDO` não há link, e a página não rebenta. */
function linkDaProposta(pedido: Pedido): string | null {
  try {
    return caminhoDaProposta(pedido.referencia, pedido.propostaVersao);
  } catch {
    return null;
  }
}

export default async function PaginaConta({ params }: { params: Promise<{ locale: string }> }) {
  /* ⚠️ Com a conta suspensa, a página não existe (ver `conta.ts`). */
  if (MODO_CONTA === "suspensa" || !contasCliente) notFound();

  const { locale } = await params;
  setRequestLocale(locale);

  const { auth } = await import("@/lib/autenticacao");
  const sessao = await auth();
  const conta = sessao?.user?.id ? await contasCliente.conta(sessao.user.id) : null;
  if (!conta) return <ConviteEntrar locale={locale} />;

  const pedidos = await contasCliente.pedidos(conta, LIMITE_PEDIDOS);
  return (
    <PainelConta
      conta={conta}
      pedidos={pedidos}
      fotoDoProduto={await fotosDosProdutos(pedidos)}
      linkDaProposta={linkDaProposta}
      limite={LIMITE_PEDIDOS}
      locale={locale as Locale}
    />
  );
}

/**
 * A primeira fotografia de cada produto das encomendas, para as miniaturas. É a
 * fotografia de **hoje** do produto, e não a do dia do pedido: o pedido guarda o
 * nome e o preço desse dia, mas não guarda fotografias. Um produto que saiu do
 * catálogo fica sem miniatura, com a inicial no lugar.
 *
 * ⚠️ **Uma leitura do catálogo, e não um `produtoPorId` por produto.** A página é
 * dinâmica: com cinquenta pedidos de produtos diferentes eram dezenas de idas à
 * Neon por visita. Os arquivados entram, como entravam pelo id.
 */
async function fotosDosProdutos(pedidos: Pedido[]): Promise<Record<string, string | null>> {
  const ids = new Set(pedidos.flatMap((pedido) => pedido.linhas.map((linha) => linha.produtoId)));
  if (ids.size === 0) return {};
  const catalogo = await listarProdutos({ incluirArquivados: true }).catch(() => []);
  const porId = new Map(catalogo.filter((p) => ids.has(p.id)).map((p) => [p.id, p]));
  return Object.fromEntries([...ids].map((id) => {
    const produto = porId.get(id);
    return [id, produto ? fotoDe(produto) : null];
  }));
}

/**
 * ⚠️ **Sem sessão, isto não é um erro: é um convite.** Quem chega a `/conta` sem
 * ter entrado escreveu o endereço ou guardou o link; um 404 aqui era castigar
 * alguém por ter feito exactamente o que devia.
 */
async function ConviteEntrar({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "conta" });
  return (
    <div className="seccao">
      <div className="envolvente">
        <div className="max-w-[34rem]">
          <h1 className="titulo-display titulo-beta">{t("entrarTitulo")}</h1>
          <p className="mt-4 text-tinta-suave">{t("naoEntrou")}</p>
          <Link
            href={{ pathname: "/entrar", query: { voltar: "/conta" } }}
            className={`${BOTAO_PRINCIPAL} mt-8`}
          >
            {t("entrar")}
          </Link>
        </div>
      </div>
    </div>
  );
}
