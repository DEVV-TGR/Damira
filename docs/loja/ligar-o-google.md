# Ligar a entrada com o Google

O que falta fazer, fora do código, para a conta de cliente (#234) entrar com o
Google. O código já está pronto: lê `AUTH_GOOGLE_ID` e `AUTH_GOOGLE_SECRET`
(`src/lib/autenticacao.ts`) e só liga com as quatro variáveis de
`src/lib/conta.ts`.

⚠️ **As chaves nunca entram no repositório**, nem num comentário ou num exemplo
(o repositório é público). Vivem só na Vercel e no `.env.local` de cada um.

## 1. O projeto no Google Cloud, na conta da casa

O cliente OAuth fica numa conta Google **da Damira**, e não numa nossa. O ecrã
que o cliente vê ao entrar diz de quem é a aplicação, e a casa não pode ficar
dependente de uma conta nossa para os clientes entrarem.

1. Em <https://console.cloud.google.com>, com a conta da casa, criar um projeto
   (por exemplo, «Damira site»).
2. Abrir **Google Auth Platform** e carregar em **Começar** (*Get started*).

## 2. O ecrã de consentimento (Branding)

- **Nome da aplicação:** Damira
- **Email de apoio:** o email da casa
- **Público** (*Audience*): **Externo**
- **Contacto do programador:** o nosso email de trabalho
- **Página inicial:** `https://www.damira.pt`
- **Política de privacidade:** `https://www.damira.pt/privacidade`
- **Termos:** `https://www.damira.pt/condicoes`
- **Domínios autorizados:** `damira.pt`

⚠️ **Sem logótipo, para já.** Com logótipo, o Google pede a verificação da
marca, que demora dias. Sem ele, o ecrã mostra o nome e o domínio, e a entrada
funciona na mesma. O logótipo pode entrar depois.

**Âmbitos** (*Data access*): só `openid`, `email` e `profile`, que são os que o
`next-auth` pede por omissão. São âmbitos «não sensíveis» e não pedem
verificação. Não se acrescenta mais nenhum (`autenticacao.ts`).

## 3. O cliente OAuth (Clients)

**Criar cliente** → tipo **Aplicação Web**, nome «Site www.damira.pt».

**URIs de redirecionamento autorizados:**

| Para quê | URI |
|---|---|
| O site no ar | `https://www.damira.pt/api/auth/callback/google` |
| O Preview do PR da conta, para testar | `https://damira-git-feat-conta-historico-dev-plus1.vercel.app/api/auth/callback/google` |
| Desenvolvimento | `http://localhost:3000/api/auth/callback/google` |

O `damira.pt` e o `damira-three.vercel.app` reencaminham para o `www`, por isso
não precisam de linha própria. **O Google não aceita asteriscos**: cada Preview
noutro endereço precisa da sua linha. O do PR tira-se depois do lançamento.

Guardar o **ID do cliente** e o **segredo** num sítio seguro. O segredo só se
vê por inteiro uma vez.

## 4. Testar antes de publicar

Enquanto a aplicação está **Em teste** (*Testing*), só entram os utilizadores
de teste (até 100). Em **Público** (*Audience*) → **Utilizadores de teste**,
juntar os nossos emails e os da casa que vão experimentar.

Na Vercel, **só no ambiente Preview**:

| Variável | Valor |
|---|---|
| `AUTH_GOOGLE_ID` | o ID do cliente |
| `AUTH_GOOGLE_SECRET` | o segredo |
| `AUTH_SECRET` | `openssl rand -base64 32` (um valor só para o Preview) |
| `CONTA_CLIENTE` | `1` |
| `DATABASE_URL` | o ramo `desenvolvimento` da Neon, **nunca o `production`** |
| `PROPOSTA_SEGREDO` | o do Preview, para o botão da proposta aparecer |

⚠️ **Antes do deploy, o `desenvolvimento` precisa da `0026`** (#232). Lá ficaram
as tabelas de um ensaio de 06/12 (`contas`, `contas_identidades` e
`consentimentos_marketing`, com a ligação `pedidos.conta_id`), de quando a conta
ainda trazia as campanhas: apagam-se primeiro, e só depois se aplica a `0026`.
Sem ela, entrar com o Google rebenta ao gravar a conta.

Depois, um novo deploy do PR. O que se confere no Preview, antes de ligar no ar,
está na descrição do #234: a conta com pedidos em cada estado, uma proposta por
responder, e o cabeçalho de 320 a 414 px, com e sem sessão (armadilhas 15 e 21).

## 5. Ligar no site

Só depois de três coisas: o #232 aplicado no `production` (com o ramo de
segurança `antes-0026`), a política de privacidade a falar da conta e revista
pela advogada (#52), e o teste do passo 4 feito.

1. Na Vercel, ambiente **Production**: `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`
   e um `AUTH_SECRET` **diferente** do do Preview.
2. No Google, **Público** → **Publicar a aplicação** (*Publish app*): sai de
   «Em teste» e passa a deixar entrar qualquer pessoa.
3. Na Vercel, `CONTA_CLIENTE=1` em Production, e um novo deploy (a variável
   lê-se no build).
4. Entrar uma vez em `www.damira.pt/entrar` com uma conta que não seja de teste.

Para desligar outra vez: apagar o `CONTA_CLIENTE` e fazer um novo deploy. As
chaves podem ficar.
