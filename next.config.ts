import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { ipDaRedeLocal } from "./src/lib/talao-epos";

const withNextIntl = createNextIntlPlugin();

/**
 * **A CSP consegue ser tão apertada porque o site não carrega nada de fora.**
 * As fontes são servidas pelo próprio domínio (`next/font`), as fotografias das
 * duas casas vivem em `public/` (por isso não há `images.remotePatterns`, mais
 * abaixo) e o Vercel Analytics serve o script a partir de `/_vercel/insights/`,
 * que é a mesma origem.
 *
 * **Não há `frame-src`, e por isso nenhum `<iframe>` de fora carrega.** Houve
 * um, o mapa do Google no fecho da página inicial, criado só depois de um
 * clique. O fecho saiu a pedido da casa (#81, 12/10/2026) e o mapa com ele; a
 * morada e o «ver no mapa» do rodapé são um link, que não precisa de CSP. Se
 * um mapa voltar a entrar, a condição continua a ser a mesma: o iframe só se
 * cria quando a pessoa o pede, senão o Google vê todas as visitas e arrasta
 * consentimento de cookies atrás.
 *
 * ⚠️ **O `'unsafe-inline'` no `script-src` tira à CSP quase toda a proteção
 * contra XSS**, e é preciso porque o Next injeta os scripts de arranque e o
 * payload de hidratação inline. Não vale a pena fingir o contrário: apertá-lo a
 * sério exigia gerar um nonce por pedido no `src/proxy.ts`, que é a peça que faz
 * o encaminhamento PT/EN, e o risco de partir o routing não compensa num site
 * que não renderiza conteúdo de terceiros — o único `dangerouslySetInnerHTML` é
 * o JSON-LD, alimentado pelos JSON de `src/data/` e já escapado.
 *
 * O que estes cabeçalhos dão a sério:
 *
 * - `frame-ancestors 'none'` — ninguém põe o site dentro de um iframe para lhe
 *   roubar cliques.
 * - `form-action 'self'` — nenhum formulário pode ser reapontado para outro
 *   servidor por conteúdo injetado.
 * - `connect-src 'self'` — nada sai deste site para terceiros.
 * - `object-src 'none'` e `base-uri 'self'` — fecham dois vetores clássicos
 *   (plugins e sequestro de URLs relativos).
 *
 * `img-src` precisa de `data:` e `blob:` por causa do otimizador de imagens do
 * Next, e `style-src` de `'unsafe-inline'` por causa dos estilos que o React
 * injeta em atributos `style`.
 *
 * ## `'unsafe-eval'` só em desenvolvimento
 *
 * Estes cabeçalhos aplicam-se **também ao `npm run dev`**, e aí o cliente RSC do
 * React usa `eval()` para reconstruir as pilhas de chamadas que vêm do servidor
 * — é o que faz um erro num componente de servidor aparecer no overlay com a
 * linha certa. Sem a diretiva, escreve `eval() is not supported in this
 * environment` na consola a cada carregamento. Em produção o React **nunca** usa
 * `eval`, e por isso a diretiva não vai lá parar.
 *
 * ⚠️ **Não tirar isto de dentro do `NODE_ENV`.** Um `'unsafe-eval'` constante
 * era uma perda de segurança a sério — é o que transforma uma string injetada em
 * código executável — para calar um aviso que em produção nem existe.
 */
const DESENVOLVIMENTO = process.env.NODE_ENV !== "production";

const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${DESENVOLVIMENTO ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

/**
 * A mesma CSP, com a porta aberta ao Vercel Blob **só no painel**: é de lá que a
 * gerente envia as fotos, diretamente do browser (`src/lib/fotos.ts`), e é lá que
 * vê as miniaturas. O resto do site continua sem falar com ninguém de fora: as
 * fotos dos produtos chegam-lhe pelo otimizador de imagens, que é a mesma origem.
 * ⚠️ É por isso que o `FotoProduto` usa `next/image`: com um `<img>` direto ao
 * Blob, a CSP da loja recusava a imagem.
 *
 * ⚠️ O `*` aceita qualquer loja do Blob, e não só a da casa. Quando a dela existir,
 * troca-se pelo endereço exato, aqui e no `remotePatterns`.
 */
const BLOB = "https://*.public.blob.vercel-storage.com";

/**
 * **O IP da impressora da loja**, para o balcão lhe mandar o talão
 * (`impressao.md`). Quem imprime é o aparelho do balcão, que está na rede dela:
 * por isso o painel inteiro pode falar com este endereço, e só com este. O CSP
 * não aceita intervalos de IPs, e abrir o painel a qualquer `https:` dava a um
 * script injetado um sítio para onde mandar os pedidos.
 *
 * Lê-se no build, como o `LOJA_EM_TESTE`: mudar o IP obriga a um novo deploy.
 * Sem ele, o balcão não imprime e diz que a impressora não está ligada. Um valor
 * que não seja um IP da rede local rebenta o build — senão o painel ficava a
 * falar com um endereço de fora sem ninguém dar por isso.
 */
const IMPRESSORA_IP = process.env.IMPRESSORA_IP?.trim() || null;
if (IMPRESSORA_IP && !ipDaRedeLocal(IMPRESSORA_IP)) {
  throw new Error(`IMPRESSORA_IP tem de ser um IP da rede da loja (192.168.…, 10.… ou 172.16–31.…), e é «${IMPRESSORA_IP}».`);
}
/* As duas formas: https no site no ar, http no portátil na rede da loja. */
const IMPRESSORA = IMPRESSORA_IP ? ` https://${IMPRESSORA_IP} http://${IMPRESSORA_IP}` : "";

const CSP_DO_PAINEL = CSP.replace("img-src 'self' data: blob:", `img-src 'self' data: blob: ${BLOB}`).replace(
  "connect-src 'self'",
  `connect-src 'self' https://vercel.com ${BLOB}${IMPRESSORA}`,
);

/**
 * A página de teste da impressora (`/painel/talao`) é a única que fala com
 * outro endereço: o browser manda o talão direto ao IP da impressora, que é
 * como o tablet imprime com a TM-m30II base (`impressao.md`). Com o
 * `connect-src` do painel o pedido nem sai. Os IPs da loja não se conhecem
 * aqui, e o CSP não aceita intervalos de IPs, por isso abre-se a qualquer
 * `http:`/`https:` — só nesta página, que está atrás da entrada do painel e não
 * mostra conteúdo de ninguém. O `http:` só serve no portátil: numa página em
 * https o browser recusa-o de qualquer forma.
 *
 * ⚠️ **Parte da CSP do painel, e não da geral**, senão a página perdia o Blob.
 * Fica aberta mesmo depois de o talão sair do balcão (com o `IMPRESSORA_IP`,
 * acima): é nesta página que se experimenta uma impressora nova antes de o IP
 * ir para a Vercel.
 */
const CSP_TESTE_IMPRESSORA = CSP_DO_PAINEL.replace("connect-src 'self'", "connect-src 'self' http: https:");

const CABECALHOS = [
  { key: "Content-Security-Policy", value: CSP },
  /* Impede o browser de adivinhar o tipo de um ficheiro em vez de acreditar no
     `Content-Type` — é o que transforma um upload inócuo em script executável. */
  { key: "X-Content-Type-Options", value: "nosniff" },
  /* Um link para fora (Uber Eats, Glovo, Instagram) leva o domínio, nunca o
     caminho nem a query. */
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  /* O site não usa nenhuma destas APIs; negá-las à cabeça evita que um script
     futuro (ou injetado) as peça em nome dele. */
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  /* Dois anos de HTTPS obrigatório. A Vercel já serve o site só em HTTPS, mas
     sem este cabeçalho o primeiro pedido de um visitante novo ainda pode sair
     em claro e ser desviado. */
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

/**
 * Um `images.remotePatterns` só, e é de propósito: **as fotografias vivem em
 * `public/` ou no Vercel Blob da casa** (as dos produtos, #32), e em mais lado
 * nenhum. A tentação é apontar às imagens do Instagram ou das lojas do Uber Eats e
 * poupar o trabalho de as descarregar — mas essas mudam de URL sem aviso e
 * desaparecem quando um post é apagado, e o site ficava com buracos que ninguém dá
 * por eles.
 */
const nextConfig: NextConfig = {
  images: {
    /* Os tamanhos intermédios evitam saltar de 384 para 640 px nos cartões
       que precisam de cerca de 450 px num telemóvel de densidade 3x. */
    imageSizes: [32, 48, 64, 96, 128, 160, 256, 320, 384, 480, 560],
    /* Só o Blob, e nenhum outro sítio. Ainda aceita qualquer loja do Blob: ver o comentário de cima. */
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  async headers() {
    return [
      { source: "/:caminho*", headers: CABECALHOS },
      /* Depois da geral: entre regras iguais, ganha a última. */
      { source: "/painel/:caminho*", headers: [{ key: "Content-Security-Policy", value: CSP_DO_PAINEL }] },
      /* E esta depois da do painel, pela mesma razão. */
      { source: "/painel/talao", headers: [{ key: "Content-Security-Policy", value: CSP_TESTE_IMPRESSORA }] },
    ];
  },
};

export default withNextIntl(nextConfig);
