# Editar pedidos, cancelar no balcão e o PIN por funcionário — plano

> **Contrato de 13/12/2026.** A parte sem PIN passou neste PR para o
> [contrato dos pedidos](pedidos.md#editar-um-pedido): editar pedidos, cancelar
> e recusar no balcão, a iniciativa e o registo. O contrato rege essas ações.
> As partes marcadas ⏸ continuam só no plano. O desenho original dos ecrãs
> está na [mockup](editar-pedidos-e-pin/mockup.html).

## De onde vem

- **Reunião de 9/12 com a Andreia e o Sobral** (notas do Gemini, no Drive:
  «Damira - Reunião com Andreia e Sobral – 2026/12/09»). Em quatro das dez
  primeiras encomendas, o cliente pediu uma alteração por telefone ou na loja,
  e o painel não deixava fazê-la. Ficou alinhado que:
  - **só a loja edita encomendas**: quantidades, juntar e tirar produtos e a
    hora. O cliente nunca altera nada;
  - **um email só ao cliente**, «alteração da encomenda», seja o que for que
    mudou (e não um email por cada tipo de alteração);
  - quando a loja edita, **é a loja a dizer que consegue**: a conta do tempo de
    produção não deve impedir a alteração;
  - **PIN individual por funcionário**, como registo de quem fez cada coisa, e
    **só no momento de guardar**, nunca para entrar (a Andreia tem a equipa
    cansada do PIN que a Grabtec volta a pedir sempre que a ligação cai);
  - a edição era para **antes do pico do Natal**; o PIN, «não é urgente para
    esta alteração», podia chegar com as encomendas de balcão, em janeiro.
- ⚠️ **Decidido pelo Gonçalo a 13/12:**
  - **agora sai sem PIN**: editar e cancelar no balcão, com a iniciativa e o
    registo do papel e do aparelho;
  - **o PIN fica guardado** — o desenho está todo aqui, marcado ⏸ — **até o
    Gonçalo dizer que entra**. Nesse dia fecham-se as perguntas 1, 2, 3 e 8 de
    › Em aberto;
  - **fazemos tudo nós**, incluindo o que o `divisao.md` dá ao Sobral (esquema,
    sessões, talão).
- **Pedido do Gonçalo a 10/12:** o balcão passa também a cancelar; cancelar e
  editar acabam sempre com a iniciativa (cliente ou loja) e o PIN de quem o faz,
  **também a gerente**; o pedido mostra quem cancelou.

## O que se pede, numa lista

1. **Editar um pedido**: quantidades, juntar e tirar produtos, o dia e a hora do
   levantamento, o dia e o intervalo da entrega. Pode a equipa toda, balcão e
   gerente.
2. **O balcão confirma** (já confirma) **e passa a cancelar**, recusar incluído.
3. **Cancelar e editar acabam sempre na mesma janela:** «De quem foi a
   iniciativa?» (do cliente ou da loja). ⏸ Depois, quando o PIN entrar, «Quem
   está a fazer isto?» com o PIN, a gerente também.
4. **Fica registado** quando, por iniciativa de quem, com que papel e em que
   aparelho, e o que mudou. ⏸ Com o PIN, também o nome («Cancelado por Beatriz
   · a pedido do cliente»), no pedido e no talão.

### O que as notas acrescentam à lista

- **O email de alteração ao cliente.** O texto já existe: é o T17,
  `alterado-cliente` (`src/lib/emails/textos.ts`), à espera de uma operação que
  o ponha na fila (`fluxo-do-pedido.md` › 9).
- **O talão de alteração** (#47, por fazer). Sem ele a cozinha produz a versão
  antiga. A Andreia: a equipa garante que o talão novo vai para o quadro.
- **Duas pessoas a editar o mesmo pedido.** A Andreia acha que não vai
  acontecer; protegê-lo custa uma coluna.
- **O tempo de produção avisa, não bloqueia** quando é a loja a editar.

## O que já está escrito e isto muda

| Onde | Hoje | Passa a |
|---|---|---|
| `pedidos.md` › Desistir, cancelar e alterar › Quem regista | «a permissão do balcão para confirmar não lhe dá permissão para cancelar» | o balcão cancela e recusa |
| `pedidos.md` › Em aberto n.º 6 | proposta: «não há edição de linhas» | há edição (9/12) |
| `pedidos.md` › Mudar o levantamento | só a gerente, com o T09 | a equipa, dentro da edição, com o T17 |
| `painel.md` › Os dois papéis | «Não há PIN individual (ficou para depois)» | ⏸ só quando o PIN entrar |
| `painel-balcao.md`, primeira linha | «O balcão não mexe em preços, produtos, horários…» | continua verdade para o catálogo e os horários da casa; o balcão passa a mexer nos produtos e na hora **de um pedido** |
| `divisao.md` › Fica de fora | «PIN individual por funcionário» | ⏸ entra quando o Gonçalo disser |
| `src/lib/dados/papeis.ts` | `cancelarPedido` e `reagendarPedido` em `SO_GERENTE` | `EQUIPA`, mais `editarPedido` |

## Como funciona — a proposta

### ⏸ O PIN não é uma entrada: é uma assinatura (guardado)

> Não se faz agora (13/12). Fica escrito para o dia em que entrar.

- **A entrada no painel não muda.** O tablet continua com a sessão da equipa
  (30 dias) e a gerente com o código por email. Ninguém escreve o PIN para
  entrar.
- O PIN individual **só aparece no fim de uma ação que mexe num pedido já
  feito**: cancelar, recusar, editar. É a última coisa antes de guardar.
- ⚠️ **O PIN diz quem; a sessão continua a dizer o que se pode.** O papel vem
  da sessão do aparelho, como hoje (regra 8). Uma funcionária no telemóvel da
  gerente cancela como gerente, e o registo diz o nome dela. Foi a Andreia que o
  pediu: numa casa pequena, a equipa também usa o perfil da Ana.
- **É rastreabilidade, não uma barreira de segurança.** «O login é só para
  ficar mesmo com registo de quem é que gravou aquilo» (a Andreia, 9/12). O que
  impede um funcionário de mexer em preços continua a ser o papel verificado no
  servidor.

### ⏸ Pessoas e PIN (guardado)

- **Loja › Equipa** ganha a lista de pessoas: nome e se está ativa. Só a
  gerente cria pessoas, desativa e gera um PIN novo.
- **Desativar, nunca apagar.** O registo aponta para a pessoa; quem sai da casa
  deixa de conseguir assinar, e o histórico continua a dizer o nome dela.
- **4 dígitos, gerados pelo site e mostrados uma vez.** Se fosse a pessoa a
  escolher, recusar um PIN repetido dizia-lhe que esse PIN é de outra pessoa.
  Único entre as pessoas ativas.
- **Só o PIN, sem escolher o nome** — é o mais rápido. A alternativa é tocar no
  nome e depois escrever o PIN: mais um toque, e o PIN podia repetir-se (em
  aberto, n.º 1).
- **Guardado sem estar em claro**, e de forma que a base de dados possa garantir
  que é único (um HMAC com um segredo do servidor, por exemplo).
- **Tentativas limitadas por aparelho**, contadas na base de dados, como as da
  entrada (`painel.md`): cinco erros seguidos fecham a assinatura nesse aparelho
  durante 15 minutos.
- **O nome é o que aparece no talão.** Basta o primeiro nome; não se guarda
  mais nada da pessoa.

### A janela, sempre no fim

Numa janela por cima do pedido, depois de escolher o que muda. **Agora tem dois
passos**; o terceiro entra com o PIN:

1. **O que vai mudar**, em resumo — «Cancelar o DAM-1012-4F7K», ou «+100 Pão de
   água · 7h00 → 8h00 · total 75,00 € → 225,00 €».
2. **De quem foi a iniciativa?** — «O cliente pediu» ou «A loja decidiu».
3. ⏸ **Quem está a fazer isto?** — o PIN. «Confirmar» só acende com o PIN
   completo.

Regras que não se podem perder:

- ⚠️ **Vai tudo numa chamada só**: a alteração, a iniciativa e a versão do
  pedido que o ecrã leu. O papel e o aparelho saem da sessão, no servidor.
- ⏸ Com o PIN, ele vai na mesma chamada; o servidor confere-o, e a pessoa que
  ele encontra entra na mesma transação que muda o pedido. **Nunca um id de
  pessoa vindo do browser.** Um PIN errado não grava nada, e não apaga o que se
  escreveu (`robustez.md` › Erros).
- **Os ecrãs já nascem com o lugar do passo 3**, para o PIN entrar sem mudar a
  forma da janela.

### Cancelar

- **A equipa toda cancela**, com a mesma ação de hoje (`cancelarPedido`, com a
  iniciativa): o T11, o T12 ou o T16 na fila, a vaga liberta, o talão de
  cancelamento. **Recusar** é o mesmo botão num pedido que nunca confirmou, como
  hoje (`eRecusa`).
- **O botão passa a estar no cartão do balcão**, e não só em Pedidos › Todos os
  pedidos. Na reunião, a Andreia não o encontrou.
- **Cancelar por falta de pagamento** (entregas) já é da equipa: passa a pedir
  o PIN, e a iniciativa é sempre da loja — não se pergunta.
- ⚠️ **Cancelar um pedido pago online continua só da gerente**, quando o Stripe
  voltar: há dinheiro a devolver.
- **O que se vê depois:** no arquivo e no detalhe, «Cancelado a 10/12 às 15h32
  por Beatriz (balcão) · a pedido do cliente». É o que faltava na reunião: «não
  diz é por quem é que foi cancelado».
- **A iniciativa grava-se hoje como `cliente` ou `gerente`**
  (`INICIATIVAS_CANCELAMENTO`). Com o balcão a cancelar, `gerente` passa a ser
  enganador. Decidido: a iniciativa da casa passa a `loja` (n.º 9).

### Editar o pedido

**O que se edita:** as quantidades, juntar e tirar produtos (escolhidos do
catálogo, com variantes, opções e extras, como na loja), o dia e a hora do
levantamento, o dia e o intervalo de uma entrega. **Não se edita:** a morada
(muda a taxa e a distância), os dados e as notas do cliente, os preços.

**Quem:** a equipa toda. O cliente, nunca.

**Em que estados:** `por-confirmar` e `confirmado`. **Não** num
`a-aguardar-aceite` (o cliente tem um link para aceitar uma versão; mexer-lhe
por baixo é a mesma questão do n.º 9 do `pedidos.md`), num `pago` do Stripe, nem
num pedido entregue, cancelado ou expirado.

As regras:

- ⚠️ **O browser manda ids e quantidades; o total faz-se no servidor** (regra
  1). As linhas que já estavam **guardam o preço com que nasceram** (o pedido é
  uma fotografia do momento); as novas levam o preço de hoje. O desconto é a
  percentagem gravada no pedido, como na resposta da gerente.
- **Produtos sem preço** (o bolo personalizado, sob orçamento) **não se juntam
  pela edição**: ficam para um pedido novo ou para a resposta da gerente.
  Tirá-los pode-se.
- **Ao quilo, à unidade:** como na loja, a linha fica sem valor
  (`totalCent: null`) e pesa-se na loja.
- **O mínimo e o múltiplo de cada produto continuam a valer.** O mínimo da loja
  e os 20 € da entrega não: avisam, porque a loja já combinou com o cliente.
- **O tempo de produção avisa e não bloqueia:** «Pelas contas da cozinha, 150
  pães para as 7h00 deviam ter começado às 4h00». A loja decide.
- ⚠️ **As vagas e os limites decide-os a base de dados** (regra 5): a edição
  move as quantidades e a vaga na mesma transação, com os mesmos `CHECK`. Se
  passar o limite do dia, é recusada com a razão, e a gerente pode subir o
  limite em Horários (n.º 6).
- **A hora nova** segue «Mudar o levantamento»: a loja aberta e com vaga; numa
  entrega, a janela das 7h00 às 19h00 e o intervalo anda inteiro.
- **Entregas:** a taxa fica a que está gravada. Se o subtotal passar os 100 € com taxa,
  ou baixar com ela a zero, o ecrã avisa, e só a gerente a muda. Com a
  transferência já recebida, o cartão mostra a diferença a acertar (n.º 4).
- ⚠️ **Duas edições ao mesmo tempo:** a alteração leva a versão do pedido que o
  ecrã leu, e grava-se só se o pedido ainda estiver nessa versão. Senão:
  «Este pedido mudou enquanto o editava. Abra-o outra vez.»
- **Um `por-confirmar` editado continua por confirmar**, com o mesmo prazo.

**Juntar um produto: a pesquisa.** Uma caixa «Procurar no catálogo» por baixo
das linhas do pedido. Escreve-se e aparecem os produtos, cada um numa linha:
nome, tamanho ou unidade, preço, mínimo e o botão «Juntar». Um produto com
variantes, opções ou extras abre as escolhas antes de entrar, como na página
do produto.

- ⚠️ **Procura o início das palavras, não letras soltas.** «t» encontra
  «Tarte», «Torta», «Tronco de Natal»; não encontra «Croissant» nem «Pastel de
  nata», só porque têm um t no meio. Cada palavra escrita tem de começar uma
  palavra do nome, por qualquer ordem: «choc bolo» encontra «Bolo de
  chocolate». Sem acentos nem maiúsculas («pao» encontra «Pão»).
- **A ordem:** primeiro os nomes que começam pelo que se escreveu, depois os
  que o têm noutra palavra; dentro de cada grupo, por ordem alfabética.
- **Procura no nome em português.** O nome em inglês só trazia resultados que
  a equipa não reconhece.
- **O início que corresponde aparece sublinhado**, para se ver porque é que o
  produto apareceu.
- **Os botões têm todos a mesma largura.** Um nome comprido parte linha do lado
  esquerdo; o botão não encolhe. Diz sempre «Juntar»; o mínimo está no texto.
- **Os arquivados não aparecem**; os sob orçamento aparecem, sem botão.
- ⚠️ **A pesquisa da loja (`PesquisaProdutos`) e a dos «Esgotados» procuram
  hoje letras soltas** (`includes`): «t» também lá encontra «Croissant». A
  regra devia viver numa função só, em `src/lib/vista.ts`, para as três
  procurarem da mesma maneira.

**O que sai, na mesma transação:**

- **Ao cliente, o T17** (`alterado-cliente`), com o pedido inteiro como ficou e
  o que mudou. Substitui o T09 (`reagendado-cliente`): a hora passa a ser uma
  das coisas que a edição muda. O texto já diz «conforme combinado»; falta
  acrescentar a hora e o que mudou.
- **Ao balcão:** som e aviso «ALTERADO DAM-…», como num cancelamento, e o
  **talão de alteração** (#47): o pedido inteiro outra vez, marcado
  «ALTERADO», com o que mudou e «Alterado por Beatriz · a pedido do cliente».
  Só num `confirmado`: um `por-confirmar` ainda não tem talão.
- **Ao registo:** uma linha nova (abaixo).

### O registo

Uma tabela nova, **`registo_pedidos`**: só se acrescenta, nunca se altera nem
apaga, como os pedidos.

| Coluna | O que guarda |
|---|---|
| `pedido_id` | o pedido |
| `acao` | `editado`, `cancelado`, `recusado`, `cancelado-sem-pagamento` (e, em janeiro, `criado-no-balcao`) |
| `iniciativa` | `cliente` ou `loja`; vazia onde não se pergunta |
| `funcionario_id` | ⏸ quem assinou com o PIN; vazio até o PIN entrar |
| `papel` | `funcionario` ou `gerente`, da sessão; obrigatório |
| `sessao_id` | o aparelho; obrigatório — até haver PIN, é o que diz onde se fez |
| `em` | o instante |
| `antes`, `depois` | numa edição: as linhas, a hora e o total |

- **Grava-se na mesma instrução que muda o pedido.** Sem registo não há
  alteração, e o contrário.
- **O pedido não ganha colunas de «quem»**: o registo é a única fonte. O
  `canceladoPor` (a iniciativa) e o `canceladoEm` ficam como estão.
- **Onde se vê:** no quadro «Histórico» do detalhe (já existe), no arquivo e no
  talão: «Cancelado no tablet do balcão · a pedido do cliente». ⏸ Com o PIN,
  «por Beatriz».
- Os relatórios ficam de fora (`divisao.md`), mas os dados ficam desde o
  primeiro dia.

### O que fica igual

- **Confirmar**, responder, entregar, esgotar e pausar não mudam.
- **O cliente não altera nada pelo site** (`pedidos.md` § 4).

## As encomendas de balcão (etapa 2, janeiro)

⏸ Quando o PIN entrar, o mesmo PIN serve para «quem fez a encomenda», e a Andreia quer o nome **no
talão** («temos uma dúvida naquele pedido, falamos com a pessoa que registou
aquela encomenda»). Por isso:

- o registo ganha `criado-no-balcao` sem mudar de forma;
- **o seletor de produtos da edição é o mesmo da encomenda de balcão.** Vale a
  pena fazê-lo bem agora: em janeiro só se lhe junta a ficha do cliente.
  Desde 18/12 procura-se pelo nome, com a lupa, como na loja e nos Esgotados
  (`correspondeAProcura`: o início das palavras), em vez de uma lista para rolar.
- A disponibilidade «só na loja / só online / as duas» (pedida a 9/12) é das
  encomendas de balcão, não desta parte.

## O que isto toca

### Documentos

| Ficheiro | O que muda | PR |
|---|---|---|
| `pedidos.md` | editar (o n.º 6 fecha), quem cancela, a iniciativa `loja`, o T17 em vez do T09 | só do contrato |
| `painel.md` | ⏸ o PIN individual, as tentativas, «Os dois papéis» | com o PIN |
| `painel-balcao.md` | cancelar e editar no cartão, a janela | com a interface |
| `painel-gerente.md` | «Mudar a data» passa a «Editar»; ⏸ Equipa com pessoas | com a interface |
| `impressao.md` | o talão de alteração; ⏸ o nome nos talões | com o talão |
| `fluxo-do-pedido.md` | o T17 deixa de ser ❌; cenários novos de editar e de cancelar no balcão | com a edição |
| `base-de-dados.md` | `registo_pedidos`, a versão do pedido, `loja`; ⏸ `funcionarios` | com o esquema |
| `robustez.md` | duas edições ao mesmo tempo; os contadores na edição | com a edição |
| `divisao.md` | ⏸ o PIN sai de «Fica de fora» | com o PIN |
| `AGENTS.md` | uma secção curta, como as outras da loja | com a edição |

### Código

| Peça | O que muda | De quem |
|---|---|---|
| Esquema (migração) | `registo_pedidos`, `pedidos.versao`; `cancelado_por`: `gerente` → `loja`. Com o PIN: `funcionarios` e as tentativas | Gonçalo (PR só do esquema) |
| `src/lib/dados/tipos.ts` | `editarPedido(id, entrada, ctx)`; o `ContextoPainel` ganha a sessão (e, com o PIN, a pessoa que assinou); o `Pedido` ganha o registo | Gonçalo |
| `src/lib/dados/papeis.ts` | cancelar, recusar e editar em `EQUIPA` | Gonçalo |
| `src/lib/dados/bd-painel-pedidos.ts` | a transação da edição: linhas, contadores, vaga, total, desconto, emails, registo, versão | Gonçalo |
| `src/lib/dados/json-painel.ts` | o mesmo em memória, para o modo de teste | Gonçalo |
| `src/lib/sessao-painel/` | pessoas, conferir o PIN, tentativas; sem base de dados, no modo de teste, pessoas de exemplo com o PIN no código, como a entrada provisória | Gonçalo (com o PIN) |
| `src/lib/pedido-servidor.ts` | refazer as linhas e o total a partir do catálogo, como na compra | Gonçalo |
| Emails | o T17 com a hora e o que mudou; sai o T09 da edição | Gonçalo |
| Talão | alteração e o nome | Gonçalo |
| `Decisoes.tsx`, `PedidoCartao.tsx` | cancelar no cartão do balcão, com a janela | Gonçalo |
| `EditarPedido.tsx` (novo) | o editor e o seletor de produtos | Gonçalo |
| `Assinatura.tsx` (novo) | a janela: o que muda e a iniciativa (e o PIN, quando entrar) | Gonçalo |
| `DetalhePedido.tsx`, `Arquivo.tsx` | o histórico e «cancelado por» | Gonçalo |
| `Equipa.tsx` | as pessoas e os PIN | Gonçalo (com o PIN) |

### Testes que provam o que importa

- o balcão cancela e edita; uma sessão sem papel é recusada;
- sem iniciativa, nada se grava; o registo guarda o papel e o aparelho da sessão;
- ⏸ com o PIN: um PIN errado não grava nada, e o sexto erro seguido é recusado sem conferir;
- o total é o do servidor, mesmo que o browser mande outro;
- as linhas antigas guardam o preço com que nasceram;
- duas edições ao mesmo tempo dão uma, e a outra recebe «o pedido mudou»;
- passar o limite do dia é recusado pela base de dados;
- o email, o aviso e o registo entram juntos, ou nenhum;
- os textos passam o `tipografia.test.ts` (aspas “ ” e hífen).

## Ordem — agora sem PIN (decidido a 13/12)

Tudo feito por nós, incluindo o esquema e o talão, que o `divisao.md` dá ao
Sobral.

1. **PR do contrato:** `pedidos.md` e os documentos acima, sem as partes ⏸.
2. **PR do esquema:** `registo_pedidos`, `pedidos.versao` e o valor `loja`.
   Antes de migrar o `production`, um ramo de segurança na Neon
   (`base-de-dados.md`).
3. **A fronteira:** `editarPedido`, e cancelar na equipa.
4. **A interface:** o editor, cancelar no cartão do balcão, a janela com os
   passos 1 e 2, o histórico e «cancelado no…».
5. **O T17 e o talão de alteração.**

⚠️ A reunião pediu a edição «durante a próxima semana» (14 a 18/12), antes do
pico do Natal.

**⏸ O PIN, quando o Gonçalo disser:** fecham-se as perguntas 1, 2, 3 e 8;
migração com `funcionarios` e as tentativas; pessoas e PIN em Loja › Equipa; o
passo 3 na janela; o nome no registo, no arquivo e nos talões. As encomendas de
balcão (janeiro) usam o mesmo PIN.

## Em aberto

Os pontos 4 a 7 seguem em aberto no contrato (n.os 12 a 15). Os marcados ⏸
são do PIN e ficam para quando ele entrar.

1. ⏸ **Só o PIN, ou o nome e depois o PIN?** *Proposta:* só o PIN, único e gerado
   pelo site. *Decide:* Andreia.
2. ⏸ **4 ou 6 dígitos?** *Proposta:* 4, como a equipa já conhece da Grabtec.
   *Decide:* Andreia.
3. ⏸ **Confirmar também pede PIN?** *Proposta:* não — é o toque de todos os dias,
   e a Andreia pediu para não cansar a equipa. O registo guarda o papel.
   *Decide:* Andreia.
4. **Editar uma entrega já paga por transferência.** A diferença acerta-se
   como? *Proposta:* o cartão e o talão mostram «diferença a acertar: +12,00 €»,
   e o site não regista dinheiro (o n.º 3 do `pedidos.md`). *Decide:* Gonçalo.
5. **Juntar produtos a um pedido feito com o desconto de 10 %.** *Proposta:*
   levam os 10 %, como na resposta da gerente. *Decide:* Andreia.
6. **Passar o limite do dia ao editar.** *Proposta:* recusar, e a gerente sobe
   o limite se a cozinha aguentar. Deixar forçar era passar por cima da regra 5.
   *Decide:* Gonçalo.
7. **Editar um `a-aguardar-aceite`.** *Proposta:* não, por agora; quem quiser
   mudar uma proposta revê-a em «Responder». *Decide:* Gonçalo.
8. ⏸ **Quem gere as pessoas e os PIN.** *Proposta:* só uma sessão de gerente.
   *Decide:* Andreia.
9. ✅ **Decidido: a iniciativa da casa é `loja`.** Os pedidos antigos gravados
   com `gerente` leem-se como `loja` até à migração `0027`.
