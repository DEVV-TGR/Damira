# AGENTS.md

Este site nasceu de um *fork* do [Santo Burga](https://github.com/DEVV-TGR/SantoBurga).
A infraestrutura é a mesma — Next.js 16, `next-intl`, Tailwind v4, dados em JSON
validados por `zod`, sem CMS. **O conteúdo, a marca e o modelo de dados não são.**
Onde uma decisão veio de lá e foi mudada, o comentário no código diz porquê; vale
a pena lê-los antes de a desfazer.

## Fluxo de trabalho: branches, nunca worktrees

**Não usar a ferramenta `EnterWorktree` nem criar git worktrees neste projeto**, em
nenhuma circunstância. Para isolar trabalho, criar uma branch normal no checkout
principal (`git checkout -b <nome>`) e commitar aí. Esta regra sobrepõe-se a
qualquer instrução por defeito que mande isolar em worktree — incluindo a de
background jobs, que é desligada em paralelo pelo `worktree.bgIsolation: "none"`
do `.claude/settings.json` (as duas peças fazem falta: o `settings.json` desliga a
imposição do harness, isto desliga a iniciativa própria).

O motivo é prático: uma branch aparece em `git branch` e num PR; um worktree só
aparece a quem se lembra de correr `git worktree list`, e o trabalho não
commitado que lá fica é invisível para quem olha para o `main`.

## O planner da cliente, no Notion

A Andreia acompanha o projeto por uma página no Notion: tarefas, progresso com
prints, o que precisamos dela e os pedidos que ela deixa. **Como se mantém está em
`docs/planner-notion.md`** — ler antes de lhe mexer, e quando alguém pedir
«atualiza o planner da Damira». Duas regras que se desfazem sem querer: o espaço
Notion tem **um só membro** (todos os outros entram como convidados, senão o plano
deixa de ser grátis), e cada funcionalidade visível ganha **um ponto próprio no
Progresso, com prints**.

Desde outubro de 2026 o `settings.json` também **bloqueia** a ferramenta
`EnterWorktree`, o `git worktree add`, o `git push` para o `main` e a leitura dos
`.env` (exceto o `.env.example`). Esses bloqueios travam a forma como o Claude
escreve os comandos; não são uma barreira de segurança — a barreira a sério é a
proteção do `main` no GitHub.

## A loja online — ler antes de mexer

A partir de outubro de 2026 o site passa a vender: pagamento online, painel do
balcão e da gerente, impressão de talões. **As regras de negócio estão em
`docs/loja/`, um ficheiro por área. Antes de mexer numa área, ler o ficheiro
dela** — e o `pedidos.md`, que é o contrato de que todos dependem.

| Área | Ficheiro |
|---|---|
| **Quem faz o quê, e com quem estás a trabalhar** | `divisao.md` |
| O pedido: estados, referência, dinheiro, cancelamento | `pedidos.md` |
| **O fluxo do pedido de ponta a ponta, com os emails, e o que falta** | `fluxo-do-pedido.md` |
| Calendário, tempos de produção, até quando se cancela | `horarios.md` |
| Stripe: checkout, webhook, reembolsos | `pagamentos.md` |
| Painel: entrada, papéis, sessões | `painel.md` |
| Painel: vista do balcão | `painel-balcao.md` |
| Painel: vista da gerente, produtos | `painel-gerente.md` |
| Talão e impressora | `impressao.md` |
| Bolos personalizados | `bolos-personalizados.md` |
| Concorrência, limites, erros, cache, logs, backups | `robustez.md` |
| **Restaurar a base de dados, passo a passo** | `restauro.md` |
| Base de dados: tabelas, contadores, migração | `base-de-dados.md` |
| **Ligar a Neon: o que falta fazer e confirmar com a conta** | `ligar-a-neon.md` |

### As regras que não se negociam

Cada uma está explicada no ficheiro indicado. Aqui ficam só para não se
esquecerem:

1. **O browser manda ids e quantidades, nunca preços.** O total calcula-se no
   servidor, sempre. (`pedidos.md`)
2. **Dinheiro em cêntimos, inteiros.** Nunca um decimal num valor a cobrar.
3. **Hora de Lisboa, com biblioteca de fusos.** `agora` entra como argumento;
   nunca `getHours()` no servidor — a Vercel está em UTC e o erro só aparece
   em março. (`horarios.md`)
4. **Só o Stripe confirma um pagamento.** `marcarPago` é a única porta, e é
   condicional e idempotente. (`pagamentos.md`)
5. **A última vaga decide-a a base de dados**, com restrições `CHECK` numa
   transação — não o código a ler e depois escrever. (`robustez.md`)
6. **A base de dados dorme.** Nada que corra sozinho (polling, tarefas
   agendadas, monitor) a consulta sem necessidade. (`robustez.md`)
7. **Nunca em cache:** vagas, quantidades, estado de um pedido, checkout,
   `/painel`. (`robustez.md`)
8. **Esconder um botão não é proteger.** Cada acção de gestão verifica o papel
   no servidor. (`painel.md`)
9. **Um pedido pago nunca se perde e nunca se apaga.** (`pedidos.md`)

Os dias sem encomenda são do **produto**, não da casa: não são dias fechados,
os kits não os herdam, e os pedidos existentes não mudam (`horarios.md`).

### O modo de teste — e é um bloqueador de lançamento

Até a casa dar os tempos de produção (o horário da cozinha já deu: das 6h00
às 11h00), até a conta Stripe dela estar verificada e até haver base de
dados, a loja corre no ar em
**modo de teste**. ⚠️ **`LOJA_EM_TESTE=1` é o único interruptor de tudo o que é
provisório** — em local e na Vercel, sem uma segunda variável para ligar
(decidido a 04/10; a lista vive em `src/lib/modo-teste.ts`):

- os **prazos de exemplo** e os **pedidos de exemplo** que enchem o
  calendário (`src/lib/dados/exemplo.ts` — ao acaso mas sempre os mesmos, e
  contam como verdadeiros para as vagas);
- **sem base de dados**, os **pedidos de exemplo no painel** — pagos, entregues,
  um cancelado, um com dinheiro em falta, um que chegou tarde, um duplicado —,
  relativos ao dia de hoje, e o botão **«Simular pedido novo»** no balcão, para
  ouvir o som e ver o alarme do talão sem haver pagamentos;
- **sem base de dados**, a **entrada provisória do painel**, com o PIN `123456`
  e o email da equipa como gerente. ⚠️ Estão escritos no código, num
  repositório público: é a troca aceite para o modo de teste ligar com uma
  variável só, e só há dados de exemplo do outro lado. Sai com a entrada
  verdadeira (#33);
- o Stripe de teste;
- e os avisos que o dizem: **uma faixa no topo de todas as páginas** da loja
  (`src/components/FaixaModoTeste.tsx`) e outra no topo do painel.

⚠️ **Com a base de dados (`DATABASE_URL`), a fonte é sempre ela** (decidido a
05/10, #57). O modo de teste passa a ser uma **camada por cima**
(`comExemplo`, em `exemplo.ts`) que só tapa o que falta nas leituras da loja —
os tempos, a cozinha, o limite por vaga — e junta os pedidos de exemplo ao
calendário. ⚠️ **Nunca grava nada** (só o limite por vaga de exemplo, copiado
para `vagas.limite` ao criar um pedido, e que o primeiro pedido depois do
lançamento substitui), e o painel lê a casa e os produtos **como estão gravados**
(`configuracaoDoPainel`, `produtosDoPainel`): se a gerente
visse a cozinha de exemplo em «Horários», gravava-a como sendo a dela. Os
pedidos de exemplo do painel ficam nos JSON; no ar, testa-se comprando com os
cartões de teste do Stripe. E ⚠️ **a entrada provisória não liga com a base de
dados** — o PIN dela é público, e o painel gravava a sério: até a verdadeira
estar ligada, o painel fica trancado.

⚠️ **A faixa não se apaga** enquanto o interruptor estiver ligado — é ela que
impede o site de afirmar um prazo que a casa não deu. E ⚠️ **desligar o
interruptor faz parte do lançamento** (#55): sem os dados verdadeiros, o
calendário volta a «indisponível», nunca a um prazo inventado, e o painel diz
que a entrada ainda não está ligada. Lê-se no build: mudar o interruptor obriga
a um novo deploy.

### A página de compra — pedidos guardados e pagamento na loja

O cesto leva a **`/encomendas/pedido`** (#37): o resumo com o total do servidor,
o calendário de levantamento (sempre embutido, com dia e hora — sem os dados da
cozinha, as horas são as da loja e a escolhida é **pretendida**, a confirmar; ⚠️
**com `DATABASE_URL` não**: a fonte recusa uma hora sem tempos, e o checkout diz
que não se marca online e dá o telefone) e
os dados da pessoa. O botão do carrinho não aparece nesta página. «Alterar o pedido» abre o cartão
do cesto por cima da compra para editar as quantidades e voltar ao formulário. O formulário que vivia no
fundo das encomendas saiu.

**Com `DATABASE_URL`, a ação cria o pedido na fonte** (`registar.ts` →
`criarPedido`): `confirmado` ou `por-confirmar`, a pagar na loja, como manda
`pedidos.md`. A referência, a data e o total da resposta são os gravados, também
numa repetição — e uma repetição devolve o pedido **como está agora** (se a loja
já o cancelou, o ecrã diz que já estava registado, não «confirmada»). Os dois
emails de criação ficam na fila na mesma transação, e a ação pede o envio
**depois** dela (`enviarDepois()`, ver a secção seguinte). Não se oferece
`mailto` de um pedido já registado.

**Sem base de dados, o pedido acaba num email à casa**, por secções e com todos
os dados (os opcionais vazios escrevem-se «-»). Desde 25/11 esse email é o
**modelo `criado-loja`** (moldura, logótipo, assunto que começa pelo estado —
`src/lib/emails/compra.ts`) com a marca **`soPorEmail`**: sem ela, o modelo
diria «responde-se no painel» e «o talão sai no balcão», que só são verdade com
o pedido guardado. Sem hora de levantamento, ou se o modelo falhar, vai o texto
simples de antes. O Stripe continua adiado; com ele, o botão do fim passa a «Pagar» e o
resto da página fica.

**Uma tentativa sem resposta guarda-se temporariamente no `sessionStorage` do
separador**, com a chave, os dados enviados e o cesto daquele envio. Recarregar
ou entrar na conta não cria outra tentativa: aparece «Verificar envio anterior».
Uma resposta definitiva remove esses dados; se o armazenamento estiver bloqueado,
só sobrevivem em memória. Recuperar um envio antigo não apaga um cesto entretanto
alterado. A chave é gerada no primeiro envio e reutilizada nas tentativas seguintes.

⚠️ Os campos são controlados e o envio é feito à mão, sem o
reinício automático do `<form action>` do React 19: um erro do servidor nunca
apaga o que a pessoa escreveu (`robustez.md` › Erros).

### O desconto da loja — 10 % em toda a loja (decidido a 27/11)

⚠️ **Desligado desde 09/12**: o desconto acabou, e `DESCONTO_PERCENTAGEM` está a
`0`. A faixa e as linhas desapareceram, mas o código ficou todo para o caso de
voltar: **ligar de novo é repor `10` em `src/lib/desconto.ts` e fazer deploy**.
O resto desta secção descreve como funciona ligado.

⚠️ **Os pedidos feitos de 27/11 a 08/12 guardam os 10 %** e continuam a
mostrá-los (talão, painel, proposta, emails); a resposta da gerente recalcula-os
com a percentagem gravada. Por isso os testes dividem-se em dois: os de um
**pedido novo** esperam desconto `0`, e os de um **pedido com o desconto
gravado** põem os 10 % no próprio pedido de teste (`comDescontoGravado` no
`talao.test.ts`, o bolo do `entregas-bd.test.ts`). Nunca com um mock global.
Dois testes provavam que os mínimos (o da loja e os 20 € da entrega) se contam
**antes** do desconto, o que com `0` não se vê: **ao religar, repor os valores
que o comentário deles indica** (`dados.test.ts`, `entregas-bd.test.ts`).

**Toda a loja está com 10 % de desconto, para toda a gente**, até a casa dizer
que acabou. Não há códigos nem «primeiras N encomendas»: a Andreia faz
encomendas de teste, e isso não pode gastar descontos. Os produtos mostram o
preço normal; o desconto aparece na faixa fixa por baixo do cabeçalho
(`FaixaDesconto`), no cesto, na confirmação da encomenda, nos emails ao cliente e
à casa, no painel e no talão: subtotal, desconto e total.

Três coisas que se desfazem sem querer:

- ⚠️ **Calcula-o o servidor** (regra 1). A percentagem vive num sítio só,
  `DESCONTO_PERCENTAGEM` em `src/lib/desconto.ts`; a cotação devolve o subtotal,
  o desconto e o total, e o `criarPedido` grava-os. O cesto, que ainda não tem a
  cotação, mostra uma estimativa com a mesma conta. **Desligar é pôr `0` lá e
  fazer deploy**: a faixa e as linhas desaparecem, e os pedidos já feitos
  guardam o desconto que tiveram.
- ⚠️ **O `total_cent` do pedido é o que se paga, já com o desconto**; o subtotal
  é `total_cent + desconto_cent` (migração `0013`). O balcão, o talão e o
  dinheiro em falta leem o total e ficam certos sem saberem do desconto.
- ⚠️ **A percentagem fica gravada no pedido** (`desconto_percentagem`): a
  resposta da gerente que fixa um preço sob orçamento recalcula o desconto com a
  percentagem com que o pedido nasceu, mesmo depois de o desconto da loja
  desligar. O `CHECK pedidos_desconto` recusa um total mudado sem o desconto
  refeito. O mínimo da loja confere-se sobre o subtotal, antes do desconto.

### Entregas ao domicílio (#186)

A gerente indica a taxa e, se combinar um intervalo, o fim em «Responder».
A taxa soma-se aos produtos depois do desconto. A fronteira confere proposta
e reagendamento na janela de entrega do mesmo dia, das 7h00 às 19h00 de Lisboa.
A entrega não ocupa vagas de levantamento. O aceite inicia o prazo da
transferência. O balcão e a gerente marcam a transferência quando a veem no
banco e podem cancelar por falta de pagamento quando o prazo acaba.

⚠️ **Ligadas desde 30/11** (`ENTREGAS_ATIVAS = true`, em
`src/lib/zona-entrega.ts`), depois dos cenários 13 e 14 de
`docs/loja/fluxo-do-pedido.md`. A Andreia aprovou os textos.

⚠️ **Só se entrega a partir de 20 € em produtos** (decidido a 01/12: a 30/11 não
havia mínimo). Conta o subtotal a preço normal, antes do desconto de 10 % e sem
a taxa; com o bolo personalizado (sob orçamento) no cesto, passa sempre. O valor
vive em `MINIMO_ENTREGA_CENT` (`src/lib/entregas.ts`), quem recusa é o servidor
(`entrega-abaixo-do-minimo`, antes de ir ao mapa) e o checkout desliga a opção
com a mesma conta. Não é o mínimo da loja (`valorMinimoCent`, da gerente).

⚠️ **A partir de 200 € em produtos a entrega é grátis** (a Andreia a 18/12; eram
100 € desde 02/12, ponto 37 do feedback dela). Mesma conta do mínimo: subtotal a preço normal, antes do
desconto, sem a taxa. **Decide-se na resposta da gerente, não no checkout**: só aí
o preço fica fechado, e um bolo personalizado não tem preço ao encomendar. O
`planearResposta` recusa uma taxa acima de zero e o painel tranca o campo a
«grátis»; abaixo dos 200 € ela põe a taxa como sempre (e pode oferecer). O valor
vive em `ENTREGA_GRATIS_CENT` (`src/lib/entregas.ts`). O checkout diz «Entrega
grátis a partir de 200,00 €» sem «faltam X» (a Andreia: «visível, mas sem a
incentivar»); a proposta, os emails, o painel e o talão escrevem «grátis».

⚠️ **Há dias sem entregas** (`DIAS_SEM_ENTREGA`, em `src/lib/entregas.ts`): a
Andreia, a 18/12, fechou as entregas a 23 e 24 de dezembro. São da entrega, não
da casa nem do produto: o calendário da entrega não oferece esses dias e a
opção diz quais são, o servidor recusa um pedido novo
(`entrega-dia-sem-entregas`, antes do mapa), mas levantar continua aberto e as
entregas que já existiam para esses dias não mudam — a gerente responde-lhes
como sempre. Mudar a lista é um deploy (`pedidos.md` › Entrega ao domicílio).

O IBAN e o beneficiário são configuração de ambiente
(`ENTREGA_IBAN`, `ENTREGA_BENEFICIARIO`): sem eles o T07 falha. Os dados
bancários vão no email T07, depois do aceite, e nunca na página.

### Os emails dos pedidos — o emissor (#119)

O emissor de `emails_por_enviar` está em `src/lib/emails/enviar.ts`, com reserva
condicional e idempotência no Resend. **Desde 26/11 está ligado às ações**: a
compra (`registar.ts`), o aceite e a recusa da proposta e as decisões do painel
(responder, reagendar, cancelar), e o «Confirmar» do balcão, chamam `enviarDepois()` **depois** de a escrita
ficar gravada, nunca antes, e só se ela correu bem. A fronteira continua a pôr os
emails na fila na mesma instrução que muda o pedido; a ação só pede o envio.

Três coisas que se desfazem sem querer:

- ⚠️ **Com `LOJA_EM_TESTE=1`, nada sai sem `EMAILS_SO_PARA`, nem em produção**
  (`executar.ts`): o site no ar grava pedidos de ensaio, e nenhum aviso desses
  pode chegar a um cliente nem à casa. Fora de produção, `EMAILS_SO_PARA` é
  sempre obrigatória. Sem ela, o emissor nem consulta a base.
- ⚠️ **O corte da fila** (`CORTE_DA_FILA`, em `emissor.ts`): o que entrou na fila
  antes de o emissor ser ligado sai como `saltado: anterior-ao-emissor`, sem
  tentativa. Não se adianta a data.
- **A expiração às 48 h e às 24 h** grava o email na limpeza; sai no próximo
  envio pedido (uma compra cria sempre um, porque a limpeza corre dentro do
  `criarPedido`) ou na volta horária. ⚠️ **Desde 28/11 a volta horária também
  expira e grava os lembretes à loja, às 24 h e às 40 h de espera**
  (`prepararTarefaHoraria`, em `bd-pedidos.ts`), antes de enviar. Enquanto a
  tarefa não estiver ativada, nada disto corre sem visitas.
- ⚠️ **A proposta (`resposta-cliente`) escreve-se com o pedido como está
  agora**, com o link assinado da versão em vigor. Por isso só sai a proposta
  em vigor: a que outra mais nova substituiu sai como
  `saltado: proposta-substituida`, e a de um pedido que já não espera o aceite
  como `saltado: proposta-fechada`. Sem `PROPOSTA_SEGREDO` falha
  (`dados-do-modelo`) em vez de sair sem botão. A hora pedida
  (`levantamentoAnteriorEm`) **só vai na proposta**: não é a hora de antes de
  um reagendamento, que é o `reagendadoDe` (migração `0015`). Os dois emails
  do reagendamento seguem a mesma regra: `saltado: reagendamento-substituido`
  quando outro mais novo o ultrapassou, `saltado: reagendamento-fechado` quando
  o pedido já não está por levantar.
- ⚠️ **Recusar não é uma operação à parte**: é o `cancelarPedido` com a
  iniciativa `gerente` num pedido na loja que nunca confirmou (`eRecusa`, em
  `src/lib/painel.ts`), e sai o `recusado-cliente` em vez do
  `cancelado-cliente`. A escolha faz-se em SQL, com o pedido como a instrução o
  encontra.

⚠️ **A recuperação horária (#149)** está em `/api/tarefas/emails`, chamada ao
minuto 17 de cada hora pelo `crons` do `vercel.json` (desde 30/11). Só corre em
Production com `EMAILS_RECUPERACAO_ATIVA=1`; sem a flag a rota responde 503 e o
monitor dispara, por isso a flag nunca sai sem sair também o `crons`. É a
exceção de 24 verificações/dia à regra 6, com o `CRON_SECRET` e o alerta de
erro/ausência (`docs/loja/recuperacao-emails.md`). Não criar outros
despertadores ou cadências a partir desta exceção.

Não se promete entrega de um email só porque entrou na fila.

### A documentação muda no mesmo PR que o código

Se um PR faz o código contradizer um ficheiro de `docs/loja/` ou uma secção deste
`AGENTS.md`, **o mesmo PR corrige o texto**. Uma regra escrita que o código já não
cumpre é pior do que nenhuma: o próximo Claude lê-a e desfaz o que está certo.

Secções deste ficheiro que a loja vai tornar falsas, e que se reescrevem no PR
que as torna falsas:

- **«O modelo de dados — quatro ficheiros»** — no PR que passa o catálogo para a
  base de dados.
- **«A conta de cliente», regras 2 e 3** — no PR que volta a ligar a conta
  (`CONTA_SUSPENSA = false`) e no que passa o histórico para o servidor.
- ~~«Os artigos da carta não têm página»~~ — reescrita no PR da #88 que lhes
  deu página (decidido a 26/11).
- ~~O `vegan: true` só na carta vegan e os mínimos por categoria em
  `encomendavel.ts`~~ — reescritas no PR da edição de produtos (#40, no #66).

### Base de dados

- Neon, com o driver HTTP (`@neondatabase/serverless`), e Drizzle como ORM —
  proposto em `docs/loja/base-de-dados.md`, fecha-se na revisão da #27. O
  esquema inteiro, e porquê, está lá.
- Tabelas e colunas em português, `snake_case` (`pedidos`, `linhas_pedido`);
  no TypeScript, `camelCase`.
- **Alterações ao esquema vão num PR só para isso.** Nunca uma migração escondida
  dentro de uma funcionalidade.
- Desenvolvimento e produção são bases diferentes (ramos da Neon). Nunca testar
  contra a de produção — com uma exceção: o site no ar em modo de teste, até ao
  lançamento, compra com cartões de teste contra ela (`pagamentos.md` ›
  Ambientes). Os pedidos que isso deixa lá saem das contas no lançamento.
- ⚠️ **Desde 27/11/2026 o catálogo do `production` é trabalho da casa**: a
  gerente preenche-o no painel, e não há outra cópia. Uma migração só preenche
  o que ela própria cria, a partir do que já está na base, e nunca altera um
  valor que a gerente edita. Antes de cada migração no `production` cria-se um
  ramo de segurança na Neon. O `production` nunca se repõe a partir do
  `desenvolvimento` nem dos JSON. As quatro regras inteiras estão em
  `base-de-dados.md` › O catálogo do `production` é da casa.

### Revisão

**Obrigatória do outro** só em três áreas — pagamentos, base de dados e a
fronteira `src/lib/dados/` — e o GitHub impõe-na pelo `.github/CODEOWNERS`. Tudo
o resto: merge pelo próprio, depois de `lint`, `build` e `test`.

Antes de abrir qualquer PR, revê o diff com o Claude. Não substitui a revisão do
outro onde ela é obrigatória; apanha o básico onde não é.

⚠️ **Suspensa até à abertura da loja** (decidido pelo Tomás a 27/11): o
«Require review from Code Owners» do `main` foi desligado para os merges não
esperarem pela aprovação do outro. O PR continua obrigatório, e quem faz o
merge deixa no PR o que mudou, para o outro rever depois. **Volta a ligar-se
depois da abertura**, e esta nota sai no mesmo PR.

### O repositório é público

- Nunca `.env`, chaves ou segredos — nem em comentários, nem em exemplos.
- Nunca dados reais de clientes, nem em dados de teste.
- Nunca valores do contrato, preços do nosso trabalho ou contactos da casa
  para além dos que estão no site.

## Antes de dizer que algo está pronto

Correr **os três**:

```bash
npm run lint
npm run build
npm test
```

O `build` é o que valida o `src/data/*.json` (via `zod`) e o que apanha erros de
tipos — o `lint` sozinho deixa passar os dois. Um preço escrito como texto só
rebenta no `build`, e rebenta a dizer qual é o artigo.

O `npm test` (Vitest) chegou com o motor de horários e corre de propósito num
fuso que não é Lisboa nem UTC (`vitest.config.mts`): é a forma de um
`getHours()` esquecido rebentar no teste e não em março, em produção.

## Língua

Ficheiros, variáveis, funções e comentários **em português**. Não é preciosismo:
o cliente é português, os dados são portugueses (`ementa`, `encomendas`, `bolos`,
`casa`) e misturar `menuItems` com `porCategoria` no mesmo ficheiro obriga a
traduzir mentalmente a cada linha.

Comentários explicam **porquê**, não o quê. Um `// incrementa o contador` não
vale o espaço; um `// a lista é uma função e não uma constante porque depende do
JSON` poupa a próxima pessoa a desfazer a decisão.

⚠️ **Nos textos que alguém lê — site, painel, emails, talão, `messages/*.json`
— as aspas são “ ” e o traço é o hífen -.** Nunca « » nem travessão — (pedido
da Andreia, 02/12). Os comentários e a documentação continuam com «» e —, e é
por isso que um texto novo os apanha por hábito: o
`src/lib/tipografia.test.ts` lê as strings e o JSX e rebenta. O talão converte
“ ” em " sozinho (`normalizar`), porque a impressora não tem as curvas. O que a
gerente escreve no painel (descrições, nomes) é dela e fica como ela o escreveu.

## O modelo de dados — quatro ficheiros, quatro naturezas

A Damira deu-nos **sete impressos**, e eles não são todos a mesma coisa. A
divisão dos dados segue a diferença que existe no negócio, não a que existe no
papel:

| Ficheiro | O que é | Porquê separado |
|---|---|---|
| `ementa.json` | 95 artigos com preço, em 4 cartas | pede-se ao balcão e leva-se |
| `encomendas.json` | kits de festa, kits de bolo, boxes | tem data, antecedência e orçamento |
| `bolos.json` | catálogo de massas, recheios, coberturas | **não tem preços nenhuns** |

⚠️ O configurador do bolo personalizado **não lê o `bolos.json`**: lê as
opções pela fronteira (`opcoesDoBolo`) — com base de dados, as que a gerente
gravou na tabela `opcoes_bolo` (#152); antes de ela gravar, e sem base de
dados, o `bolos-personalizados.json` (o PDF da casa de novembro de 2026, #51).
O `bolos.json` ficou para os textos da página inicial.
| `casa.json` | morada, telefone, horário, entregas | é um objeto, não uma lista |

Há ainda `marca.json` (nome e redes, fonte única do cabeçalho e do rodapé) e
`redes.json` (os *reels*): auxiliares, não fazem parte desta divisão.

**A encomenda e a carta vivem juntas.** Havia aqui uma regra para não
juntar a encomenda à ementa; saiu com a `/ementa` (#123, decisão de 12/11). A
carta — o que se pede ao balcão, um croissant, um pão com manteiga — **continua
a chamar-se «Carta»** (decidido a 25/11: a troca para «Dia a dia» de 15/11 foi
desfeita), e o que dela se encomenda vive na `/encomendas`, na secção
**«Da carta»**: 70 dos 95 artigos.

**As secções da `/encomendas` são as famílias da gerente** (pedido de 26/11):
Kit Festas, Bolo e mesa decorada, Boxes, Da carta (e o Natal, que a gerente cria) — criadas, renomeadas
e ordenadas por ela em **Produtos › Famílias, categorias e secções**, em três
níveis: **Família › Categoria › Secção** (`painel-gerente.md`, tabelas
`familias` e `seccoes`, migração `0012`). **Cada produto vive numa categoria só,
e numa secção dela ou em nenhuma** (`categoriaId` e `seccaoId`, os dois campos
de sítio do editor). As âncoras de partida ficaram as de antes (`#festas`,
`#da-ementa`…). ⚠️ **Não confundir com a `familia` do produto**, que decide o
cartão e a página e no editor é o «Tipo de cartão».

**Na `/encomendas`, todos os produtos têm o mesmo cartão e a mesma grelha**
(`GRELHA_CARTOES`, em `vista.ts`) — kits, bolos, boxes e carta —, **todos por
ordem alfabética** (`porOrdemAlfabetica`), e há uma pesquisa por cima deles
(`PesquisaProdutos`). Decidido a 25/11. ⚠️ **A pesquisa procura o início das
palavras** (`correspondeAProcura`, em `vista.ts`, 13/12): «t» encontra «Tronco»
e não «Croissant»; a dos «Esgotados» do balcão usa a mesma função. A lista de produtos do painel segue a
mesma ordem; as famílias e as categorias seguem a ordem da gerente (26/11). Os dois ficheiros continuam separados
(`ementa.json` e `encomendas.json`) até o catálogo passar a categorias (#124).

O que evita alguém aparecer ao sábado à espera de levar um kit debaixo do braço
não é separá-los: é a **quantidade mínima**, escrita no cabeçalho de cada
categoria. Um artigo que só se
pede à dúzia, ou ao quilo, nunca se confunde com um que se tira da vitrine — e
quem quer um pastel continua a entrar na loja e a pedi-lo.

**O mínimo é do produto**, desde outubro de 2026 (#40): `quantidadeMinima` e
`multiplo` na `FonteDeDados`, e a gerente muda-os no painel, que é o que ela
percebe quando abre um artigo. A tabela por categoria de `src/lib/encomendavel.ts`
**só preenche o JSON** até à migração — é de onde a migração tira os 70 mínimos,
para ninguém os ter de escrever. As bebidas, os pratos e a pausa continuam de
fora (`aVendaOnline: false`): não se encomenda um galão para sexta-feira.

### A ementa tem `carta` além de `categoria`

Porque as categorias **repetem-se entre cartas**: há `doces` na carta da casa e
`doces` na vegan, `salgados` nas duas. Na `/ementa`, que saiu a 12/11, a âncora
de uma secção era por isso `{carta}-{categoria}` e não só a categoria — duas
âncoras iguais deixavam uma delas inalcançável, sem aviso nenhum. Desde 26/11
a `/encomendas` já não lê a carta para desenhar: as categorias são as da
gerente («Doces vegan»), e o título colado leva a **família** à frente («Da
carta · Doces vegan»), pela mesma razão.

### `unidade` decide se o preço está certo ou errado

Um bolo vegan são 17 € **ao quilo** e um bolo inteiro pesa dois. Escrever
"17,00 €" ao lado dele anuncia metade do preço, e o erro só aparece ao balcão,
com o cliente à frente. O `superRefine` obriga `bolos-inteiros` a ser `kg`.

### O que a casa não afirma, o site não afirma

⚠️ **Não há *best sellers*.** O Santo Burga tinha doze artigos com selo no
impresso; **os impressos da Damira não marcam nada**. As combinações recomendadas
pela casa estão no menu impresso.

⚠️ **Os produtos trazem «Glúten» e «Ovos» por defeito** (decidido a 28/11, a
pedido da casa): mais vale avisar a mais, e a gerente retira onde não houver.
Valem para o catálogo em JSON e para um produto novo no painel
(`ALERGENIOS_POR_DEFEITO`, em `src/lib/painel.ts`); a base de dados só os tem no
que lá for gravado. **Não é uma lista verificada**: não diz que não há leite nem
frutos de casca rija, e pode estar errada, sobretudo nos vegan. Na ficha
pública, os alergénios aparecem abaixo da descrição depois de a gerente os
confirmar em **Alergénios revistos para publicar** e guardar. Mudar a lista,
editar a descrição, as variantes ou as peças do produto desmarca essa confirmação.
Uma alteração a uma peça partilhada retira-a dos outros produtos ligados, e
mudar as opções dos bolos retira-a em todos os produtos `medida`, arquivados incluídos. Mudar `boloPersonalizavel` ou `boloCobertura` retira-a no próprio produto. Fora os valores de
partida, **nada se deduz** da descrição ("tem queijo, logo tem lactose").

⚠️ **O vegan marca-o a casa, nunca o site.** Desde a edição de produtos (#40) a
gerente marca «vegan» em qualquer artigo, e por isso saiu a regra que recusava
`vegan: true` fora da carta vegan. Fica a do outro sentido — tudo o que está na
carta vegan é vegan —, que continua a ser verdade no JSON. O que **não** muda:
deduzi-lo ("não tem carne, logo é vegan") era pôr o site a garantir uma coisa
que a casa não garantiu.

### Quantidade na página do produto (01/12/2026)

O seletor «− quantidade +» fica junto a «Juntar ao pedido», depois das escolhas
e observações. Começa no mínimo do produto e segue o seu incremento; ao quilo
mostra `kg`. O valor mostrado acompanha a quantidade, antes do desconto do cesto.
A quantidade escolhida soma-se inteira à mesma configuração no cesto. Nos
cartões, mantém-se o comportamento anterior: entra o mínimo e depois um incremento.
Opções e extras aplicam-se a cada unidade (ou kg), à quantidade toda. No bolo
personalizado conta bolos com a mesma configuração, fotos e mensagem; o preço
continua sob orçamento (`bolos-personalizados.md`).

⚠️ **Ao quilo pode encomendar-se à unidade** (Andreia, 03/12): no separador
Encomenda, a gerente escolhe «À unidade» ou «Ao quilo». Por defeito, «Ao quilo».
À unidade, o seletor, o mínimo e o passo contam unidades inteiras. Não se pede
peso por unidade nem se estima peso ou valor. A linha guarda o preço do kg,
`unidades` e `totalCent: null`: pesa-se e cobra-se na loja. Não entra no total,
no desconto nem nos mínimos da loja/entrega ou na entrega grátis, e não obriga
por si a confirmar o pedido. A `0023` conserva as colunas da `0021` e os pedidos
antigos continuam a mostrar o peso estimado que guardaram (`quantidadeDaLinha`).

## Fotografia

As imagens da página inicial vêm da Damira. A remessa «Conteúdo Site», de
26/11/2026, trouxe duas fotografias de capa, novas imagens de pão e de
decoração de um bolo e o álbum da vitrine. **No Natal, a capa é só um boneco de
gengibre** (`capa-natal.webp`, 27/11), sem a troca com a montra; a fachada e a
montra ficam em `public/fotos/` para voltarem depois das festas. A assinatura «Site feito *com um toque doce* pela
**DevPlus**» aparece no rodapé. A fotografia da capa é estática, sem ampliação ao clicar. A secção «Bolos comemorativos» segue o desenho da Andreia de 01/12: uma grelha de cinco fotografias (incluindo a Ana com um bolo), o título num canto e o convite num bloco tijolo com «Pedir orçamento», que leva ao bolo personalizado (`Bolos.tsx`, fotos `public/fotos/bolos-*.webp`). As seis fotografias de Natal abrem uma secção
própria, logo depois da capa. A galeria da casa abre com seis fotografias
(#80) e o botão «Ver mais» mostra as restantes. Cada fotografia abre individualmente, na
proporção original e ajustada ao ecrã, sem moldura nem contorno.
As setas percorrem as fotos da secção aberta, sem reprodução automática.

As fotografias são servidas em WebP. As da vitrine ficam em
`public/vitrine/`, as dos capítulos em `public/fotos/`. Os originais não são
versionados e pedem-se ao DevPlus. A fotografia antiga `public/vitrine/09.webp`
mostra dois clientes reconhecíveis e saiu da galeria quando entrou a nova remessa.

**Não usar fotografias de banco de imagens.** Uma fotografia do produto, ao
lado de um preço, é uma promessa sobre o que a casa serve.

O campo `artigo.foto` do `ementa.json` continua a `null` nos 95: há fotografia
da casa, não há fotografia **por artigo**.

## A marca

O cabeçalho usa `public/marca/damira-horizontal.png` e o rodapé usa
`public/marca/damira-branco.png`, entregues pela Damira em novembro de 2026.

Os ficheiros usados pela `Marca` nos restantes sítios e o motivo das ondas
saem do PDF do menu de almoço:

```bash
npm run marca    # public/marca/{logotipo,logotipo-assinado,ondas}.png
npm run icons    # favicon + ícones, a partir de public/marca/ondas.png
```

Os PNG extraídos do menu são rasterizados a 300 dpi. Uma atualização geral
da marca revê os PNG do cabeçalho e do rodapé, o componente
`src/components/Marca.tsx`, os ícones (`npm run icons`) e o logótipo que os
emails levam embutido (`npm run marca:email`, em `src/lib/emails/logotipo.ts`).

Os PNG extraídos para a `Marca` são máscaras de alfa. Guardam a forma e usam
a cor do texto em CSS.

**O site público usa Caros** nos títulos e no corpo, via `next/font/local` em
`src/app/[locale]/layout.tsx`. A regra comum em `globals.css` desliga o kerning,
usa a renderização normal e dá uma folga de `0.06em` entre palavras, incluindo
no ecrã de espera. O painel usa Bricolage Grotesque e Instrument Sans,
declaradas em `src/lib/fontes.ts`.

## Cores e contraste

As cores **foram medidas**, não escolhidas: saíram por amostragem dos pixéis dos
cinco impressos e batem certo entre eles, o que é sinal de artes finais. O tijolo
é `#923D38`, a tinta é `#1F1D1B` (rich black quente, não `#000`), o verde é
`#698842` e o papel é `#FAFBFB` — branco, ao contrário do creme do Santo Burga.
Não trocar por valores "parecidos".

⚠️ **Tinta sobre tijolo é a armadilha desta paleta.** O impresso escreve títulos
pretos sobre o tijolo das capas e resulta lá, em papel mate e com a folha na mão.
No ecrã dá **2,36:1** e é ilegível. Sobre tijolo escreve-se a papel, e é a única
opção.

⚠️ **O verde é do vegan e não é um acento disponível.** A carta vegan assinala-se
com uma folha verde; usar esse verde como cor decorativa numa secção de leitão
ensina o olho a ignorá-lo justamente onde ele conta.

**A única exceção é o calendário de levantamento** (pedido do cliente a 04/10):
a afluência pinta-se em semáforo, verde → amarelo → laranja → vermelho. O verde
de lá é **outro** — frio, azulado (`--color-afluencia-livre`), que não se
confunde com o verde-oliva da folha —, vai sempre com a palavra escrita ao lado,
e não sai do calendário.

A tabela completa está em `src/app/globals.css`, com as classes `.bloco-*` que já
trazem a cor de texto certa para cada fundo — usar essas em vez de compor `bg-` +
`text-` à mão.

⚠️ **O Tailwind v4 não aplica variantes a classes de `@layer components`.** Um
`hover:bloco-tijolo` compila-se em silêncio para nada e ninguém dá por isso. Em
estados, usar utilitários (`hover:bg-tijolo hover:text-papel`).

## As páginas de produto, e a regra da fotografia

Desde setembro de 2026 cada produto de encomenda tem página própria
(`/encomendas/<id>`) e a `/encomendas` passou a ser um índice de cartões. Antes
era uma página só com tudo aberto: cinco ecrãs em que a única coisa a distinguir
dois kits era um preço a meio de vinte linhas de miudezas, e **sem sítio nenhum
para uma fotografia**.

Desde outubro de 2026 as páginas leem o catálogo de **`src/lib/dados/`**, e
cartões, rotas e `sitemap.xml` saem todos de lá (ver `docs/loja/divisao.md`). O
`src/lib/produtos.ts` continua a existir, mas **só o `src/lib/dados/json.ts` o
lê**: é uma das fontes da implementação provisória, e sai quando a base de dados
a substituir. ⚠️ **Nenhuma página nem componente importa `@/data/ementa`,
`@/data/encomendas`, `produtos.ts` ou `encomendavel.ts`** — o `index.ts` da
fronteira é `server-only`, e os componentes de cliente recebem os dados por
props. Um import direto voltava a meter o JSON no bundle do browser. As funções
de apresentação, sem dados, estão em `src/lib/vista.ts`.

⚠️ **As fotografias dos produtos estão vazias em todos, e não se preenchem com o
que há.**
As fotografias da página inicial mostram a casa, a montra e a pastelaria.
Numa página de produto qualquer imagem se lê como sendo o produto: pôr ali a
montra vista da rua é anunciar uma coisa e entregar outra, e é a mesma regra que
proíbe banco de imagens no resto do site. O `FotoProduto` guarda o espaço e diz
que a fotografia está por chegar.

Nos cartões, o browser escolhe a variante da imagem pela largura da coluna e
pela densidade do ecrã. Os cartões e a galeria da página do produto usam
recortes 3:2. ⚠️ **No cartão, a fotografia não amplia: leva ao produto**
(pedido da Andreia, 01/12 — clicavam para abrir o produto e abria-se a foto).
Na página do produto, clicar na fotografia grande abre o enquadramento
completo, ajustado ao ecrã, e as setas percorrem apenas as fotografias desse
produto. As miniaturas só trocam a fotografia grande; é a grande que abre a
ampliada (pedido da Andreia, 01/12). Se a ampliação fica também na página do
produto está por confirmar com ela.

**A gerente pode pôr várias por produto**, e a página mostra-as numa galeria
(`GaleriaProduto`). Cada escolha de uma variância pode ter a sua (o bolo de
morango, o de chocolate): ao escolhê-la, a galeria mostra-a. ⚠️ Uma foto que
uma escolha ainda mostra **não se apaga do Blob** quando sai do produto — a
variância pode estar ligada a outro (`gravarProduto`).

⚠️ **A `/ementa` saiu a 12/11 (#123)**, com as 95 páginas `/ementa/<id>` e o
painel que levava lá. O site fica com a página inicial e as encomendas. Saíram
também do `sitemap.xml`, das `ROTAS_FIXAS` e de todos os links — o cabeçalho, o
rodapé, a folha de rosto e o capítulo do vegan, que agora levam a
`/encomendas#da-ementa`. ⚠️ **Antes de pôr um link para `/ementa` em lado
nenhum, a página tem de voltar a existir**: um link esquecido é um 404 no menu.

**Desde 26/11 os artigos da carta que se encomendam também têm página**
(`/encomendas/<id>`, `temPagina` em `vista.ts`): é lá que se escolhe o sabor, o
que se tira e os extras (#88), e que se veem as fotografias todas. O cartão
(`CartaoArtigo`) continua com nome, preço e o botão compacto, **com a quantidade
mínima no cabeçalho da categoria**. A ligação do nome estende-se ao cartão,
fotografia incluída; só o «+» tem alvo próprio. ⚠️ **O «+» só junta
logo num artigo sem nada para escolher**; num com variâncias, opções ou extras,
leva à página — uma janela por cima do cartão foi tentada e desfeita no mesmo
dia: não cabiam lá as fotografias. Um artigo com variantes (o chocolate do
Dubai, quatro pesos) tem **um botão por variante** no cartão. ⚠️ **A linha do
cesto tem o mesmo id no cartão e na página** (`ementa:<id>`): com ids
diferentes, o mesmo artigo juntado nos dois sítios ficava em duas linhas. O que
não se encomenda (`aVendaOnline: false`: as bebidas, os pratos, a pausa) não
chega à `/encomendas`, não tem página e não ganha botão em lado nenhum: um galão
com um botão de encomendar era prometer um serviço que a casa não tem.

⚠️ **Há vários produtos «Os nossos Bolos» (`familia: "medida"`).** O
`bolo-por-medida` continua com todas as coberturas e conserva os links existentes.
A gerente pode criar outros com nome, descrição e fotos próprios, reutilizando
as opções de `opcoesDoBolo` (tabela `opcoes_bolo` ou `bolos-personalizados.json`).
No Geral, `boloPersonalizavel` começa a `true`; `boloCobertura` pode ser `null`
(todas), `pasta-de-acucar`, `butter-cream` ou `outra`. As duas fixas vêm escolhidas;
«Outra» exclui-as. As massas e a validação seguem a mesma regra pura em
`src/lib/bolo-personalizado.ts`, e o servidor usa a restrição do produto gravado.
Todos têm variante única sem preço: `null` é *sob orçamento*, nunca zero.

**Provisório, a confirmar com a Andreia:** com «Bolo personalizável: Não» pede-se
o bolo da fotografia, só com número de pessoas, fotos (autorização incluída),
mensagem e observações. A cobertura grava `null`, os cinco ids da escolha vão a
`null` e não há toppings extra. Ver `docs/loja/bolos-personalizados.md` › Vários
bolos, por cobertura (10/12). O `bolos.json` antigo fica só para os textos da
página inicial.

## A conta de cliente, e as três regras que a seguram

Entrar com o Google ou o Facebook existe desde setembro de 2026 (`next-auth` v5,
em `src/lib/autenticacao.ts`).

⚠️ **Desde 29/11/2026 a conta está suspensa** (`CONTA_SUSPENSA`, em
`src/lib/conta.ts`): a loja abre sem o botão «Entrar», sem `/entrar` e sem
`/conta`, e sem fornecedores na rota `/api/auth`, mesmo com as chaves postas. O
código fica todo. Saiu porque a demonstração não pode ir para o ar (regra 2), o
código por email (#120) não chegou a tempo e o Google e o Facebook pedem a
política de privacidade, que está com a advogada (#52). A lista dos pedidos
feitos neste browser continua na `/encomendas` (regra 3). Volta a ligar-se no PR
que fechar a #120 ou que puser as chaves, e esse PR reescreve este parágrafo e a
regra 2. ⚠️ À Andreia dissemos a 15/11 que haveria conta com o Google, o
Facebook e um código por email: a suspensão tem de lhe ser dita.

⚠️ **A conta volta com o histórico** (decidido pelo Gonçalo a 02/12): só quem
tem conta vê a página com o estado e o histórico dos pedidos. As tabelas vêm na
migração `0026` (`base-de-dados.md` › As contas de cliente), e com ela o
`pedidos.conta_id` passa a apontar para `contas`. ⚠️ **Por isso a conta já não
se liga só com o `CONTA_SUSPENSA`**: com a sessão a levar o id do Google, todo o
pedido de quem entrou era recusado. Liga-se no PR que grava a conta ao entrar.
⚠️ **As campanhas por email não fazem parte da conta** (decidido pelo Gonçalo
a 10/12): estão orçamentadas à parte e a casa ainda não as escolheu. Quando
entrarem, trazem a sua migração (o consentimento, com o texto que a pessoa viu,
RGPD e Lei 41/2004) e a caixa na conta, que vem sempre por marcar.

Três decisões que se desfazem sem querer:

1. ⚠️ **A conta nunca é obrigatória para encomendar.** Não é preferência, é a
   linha: obrigar alguém a registar-se para pedir um bolo de anos numa
   pastelaria de bairro é pôr um balcão à frente da porta. Se algum caminho
   passar a exigir sessão, está errado.
2. ⚠️ **Sem chaves, a conta não desliga: passa a demonstração.** Isto mudou em
   setembro de 2026 e é a decisão que mais surpreende quem chega. Antes,
   `CONTA_ATIVA` era `false` sem chaves e a conta não existia — o que quer dizer
   que **na única instalação que estava no ar a funcionalidade não existia**, nem
   para o cliente que a devia avaliar. Hoje o `MODO_CONTA` é `demonstracao`:
   escreve-se nome e email e fica no `localStorage`.
   **O que a impede de ser uma mentira é o aviso**, na entrada e na conta. Não se
   apaga. E é um **bloqueador de lançamento**: ou entram chaves, ou a conta sai
   — e saiu, suspensa, na abertura (ver acima).
   O `SessionProvider` continua a não ser montado nesse modo, e continua a valer
   **nunca importar o `autenticacao.ts` num componente de cliente** — o
   `conta.ts` existe para ser o lado seguro dessa fronteira.
3. ⚠️ **O histórico é do browser e não da casa, e a lista diz isso por cima de
   si própria.** Os pedidos feitos com `DATABASE_URL` ficam na base de dados,
   mas esta lista ainda lê o armazenamento do browser; a sessão continua num
   JWT. Quem pediu no telemóvel não vê esse pedido no
   computador. **Essa ressalva não se apaga** enquanto o histórico não for do
   servidor — um histórico que parece completo e não é vale menos do que nenhum,
   porque quem não encontra lá o pedido conclui que ele se perdeu. Ver
   `historico.ts` e `ListaHistorico.tsx`.

E uma peça que não é da conta mas nasceu com ela: **a referência do pedido**
(`DAM-0309-4F7K`) é gerada **no servidor**, vai no assunto do email e volta no
resultado da acção. Gerá-la no cliente dava um código diferente do que foi no
email — e uma referência que não refere o mesmo não serve para nada. O dia que
leva é o **de Lisboa** (lia o de UTC, e entre a meia-noite e a uma de verão
saía com o dia anterior).

⚠️ **O resumo do cesto que vai no email também é escrito no servidor**, desde
outubro de 2026. O browser manda as `linhas` — ids e quantidades, sem preços — e
a acção refaz o cesto a partir do catálogo (`src/lib/pedido-servidor.ts`). Antes
o texto chegava escrito pelo browser, com os preços do `localStorage`, e quem os
mudasse mudava o total do email. O `precoCent` que o cesto guarda é só para
mostrar.

E uma consequência que não é óbvia: **a sessão lê-se no cliente e não no
servidor**, para as páginas continuarem todas estáticas. Ler `auth()` num
componente de servidor troca o cartaz da página inicial — que vive de ser servido
instantaneamente — por um nome no canto superior direito.

⚠️ **O cesto e o histórico vivem no layout e não na página das encomendas.** A
conta precisa de os ler, e um provedor montado só em `/encomendas` deixava-a a
olhar para `null`. Desde outubro de 2026 a interface também está em todas as
páginas: o cesto é um **botão no canto que se troca com o «Catálogo»** (com o
cesto vazio, «Catálogo»; com alguma coisa dentro, o carrinho — nunca os
dois), e abre um cartão centrado com o que se escolheu. Ver `Cesto.tsx`.

## As armadilhas que já morderam aqui

Estão documentadas no sítio onde vivem; ficam aqui em lista porque são todas do
tipo que **falha em silêncio** e ninguém repara até alguém olhar para o site. As
primeiras sete vieram do Santo Burga e continuam a valer — o motor é o mesmo.

1. **`hover:` sobre uma classe de `@layer components`** compila-se para nada
   (Tailwind v4). Em estados, usar utilitários.
2. **`animation-range` que fecha em `cover`** deixa o último bloco antes do
   rodapé preso a meia opacidade — a página acaba antes de a animação completar.
   Fechar em `entry`. Ver `.surgir` em `globals.css`.
3. **`offsetLeft` para medir posições** conta a partir do ancestral posicionado.
   Usar `getBoundingClientRect`.
4. **`sharp().extract().stats()` mede a imagem de entrada, não o recorte.** O
   `stats()` ignora o pipeline. Materializar com `toBuffer()` antes de medir. (E,
   em PNG, cortar o canal alfa: numa captura opaca tem média 255 e envenena
   qualquer conta de claridade.) Vale para o `extrair-marca.mjs`.
5. **A opacidade come o contraste e não aparece em tabela nenhuma.** Sobre tijolo
   há muito pouca folga: papel a 100 % dá 6,87:1, a 90 % cai para 5,50:1 e a
   80 % já reprova em corpo pequeno. Sobre tinta há folga a sério.
6. **Regras fora de `@layer` ganham sempre às de dentro** (Tailwind v4). Quem
   declara `transition` fora de camada tem de declarar lá **todas** as
   propriedades que quer animar.
7. **Somar frações de píxel ao `scrollLeft`** não anda — o browser arredonda-o a
   inteiro. Se voltar a haver scroll programático, manter a posição num
   acumulador em vírgula flutuante, à parte do DOM.
8. **Uma categoria em duas cartas dá duas âncoras iguais.** É a armadilha nova
   deste site, e foi a razão de a âncora da `/ementa` ser `{carta}-{categoria}`.
   A página saiu (#123), e com ela o `SeccaoEmenta.tsx`; na `/encomendas` a
   categoria não tem âncora — só a família —, e o título colado leva o nome da
   família à frente («Da carta · Doces vegan») pela mesma razão. Desde 26/11
   **duas categorias podem ter o mesmo nome em famílias diferentes**: volta a
   morder no dia em que alguém der um `id` de DOM a uma categoria.
9. **`background: currentColor` resolve para a cor do *próprio* elemento.** Uma
   pastilha com `background: currentColor` e `color: transparent` fica
   transparente, não fica da cor herdada. Declarar as duas cores.
10. **O enchimento à direita de um contentor flex não entra no `scrollWidth`.**
    Quem conta com ele para dar curso a um carril fica com o último item
    cortado. Usar margem no último filho. Ver `.festa__carril`.
11. **Um carril de largura fixa morre à medida que o ecrã cresce.** Pode estar
    correcto no telemóvel e parado num monitor de 1920 ao mesmo tempo, e a
    verificação automática dá verde nos dois. Amarrar a largura mínima ao ecrã e
    **medir `scrollWidth - innerWidth` a várias larguras**, à mão.
12. **Uma célula que ocupa duas colunas com a mesma proporção duplica de
    altura.** Numa grelha de fotografias isso põe uma imagem a competir com o
    momento principal da página. A célula larga muda de proporção também.
13. **Redefinir `--sc-ink` num bloco sem redefinir `color` não repinta nada.** A
    cor herda-se já resolvida. Vale para qualquer propriedade herdada conduzida
    por token, e falha em silêncio a 1,15:1.
14. **`max-w-*` escrito ao lado de `.envolvente` não faz nada.** Um
    `className="envolvente max-w-[34rem]"` resolve para 1248 px e não para 544 —
    a classe de `@layer components` ganha, sem erro e sem aviso, e a página sai
    com o dobro da largura que se pediu. A medida tem de viver num `<div>` por
    dentro. É a nº 6 vista do lado da largura.
15. **Um elemento novo no cabeçalho parte a página a 320 px e em mais lado
    nenhum.** O botão da conta somou 38 px a uma barra que já ia cheia: a 360 px
    para cima não se nota, a 320 a página inteira ganha rolagem horizontal. As
    folgas abaixo do `sm` foram apertadas por causa disso. **Medir à mão a 320,
    340, 360, 375, 390 e 414 px** — e não só no ecrã onde se trabalha.
16. **`min-w-0` num filho de grelha, ou a tabela arrasta a página inteira.** Um
    filho de grelha tem `min-width: auto` e **recusa-se a encolher abaixo do
    conteúdo**: a tabela de escalões, com a sua largura mínima, esticava a coluna
    e punha a página com rolagem horizontal a 320 px — apesar de já viver dentro
    de um `overflow-x-auto` que era suposto tratar disso. E só na página dos kits
    de festa: as outras não têm tabela e davam verde.
17. **Um componente fixo montado numa página só desaparece quando as páginas se
    multiplicam.** A barra do cesto vivia na `/encomendas`; com as páginas de
    produto, quem juntava um kit em `/encomendas/festa-premium` ficava sem barra,
    sem sinal de ter acertado e sem caminho de volta ao pedido. Subiu para o
    layout. Do mesmo golpe, o botão flutuante «encomendar» escondia-se com
    `caminho === "/encomendas"` e voltava a aparecer nas páginas de produto, por
    cima da barra. **E voltou a morder em outubro:** com a barra em todas as
    páginas, na ementa (que entretanto saiu) o «Encomendas» ficava por baixo
    dela. A barra saiu, e os
    dois botões passaram a ocupar o mesmo canto e a trocar-se — dois elementos
    fixos no mesmo sítio só não se tapam se um souber do outro.
18. **Uma fotografia quadrada num cartão é a mais alta que há, não a mais
    pequena.** A altura de uma imagem quadrada **é** a largura da coluna; a 3/2
    gasta dois terços disso. Numa grelha de setenta cartões a diferença foram
    2 300 px de página — a secção passou de 7 075 px para 4 788 px sem se mexer
    numa única coluna. Ao encolher um cartão, olhar primeiro para a proporção da
    imagem e só depois para os `padding`.
19. **Uma secção vazia continua a ocupar o ecrã.** A `<section>` do histórico
    era escrita no servidor, à volta de uma lista que devolve `null` quando não
    há pedidos — o fundo e o `padding` ficavam lá na mesma. No telemóvel eram
    **duzentos e cinquenta píxeis de nada** entre o herói e o primeiro produto,
    para toda a gente que chegava pela primeira vez. Quem decide se há conteúdo
    tem de ser quem desenha a moldura.
20. **`getBoundingClientRect` não vê a área de toque do `.alvo-toque`.** A classe
    estende o alvo com um `::after` de `-0.75rem`, e uma verificação automática
    de alvos pequenos acusa **todos** os links do site sem razão. Ao medir alvos,
    excluir quem tem a classe — senão o ruído esconde os que faltam mesmo, que
    aqui eram os nomes dos setenta artigos e os dois links de voltar.
21. **E volta a partir depois de alguém entrar na conta.** A pastilha do nome é
    mais larga do que o botão de entrar, portanto a medição feita sem sessão dá
    verde e a página parte-se só para quem se autenticou. **Medir as duas
    versões do cabeçalho.** Para forjar uma sessão em local, ver a nota do
    `usePorPessoa` e usar o `encode` do `@auth/core/jwt` com o `AUTH_SECRET` e o
    sal `authjs.session-token`.
22. **O `id` de uma âncora nunca vai num elemento `position: sticky`.** Saltar
    para um elemento fixo leva ao sítio onde ele **está preso agora** — que,
    depois de se ter rolado por ele, é o fim da secção e não o princípio. Desde
    os títulos fixos da `/encomendas` (#85) os `id` vivem nas `<section>`, e o
    `id` do `aria-labelledby` (`da-ementa-titulo`) vive num `<h2>` à parte,
    fora do título que fica preso (ver a 23).
23. **Um título dentro de um `<summary>` sai da lista de títulos.** É marcação
    válida, mas os browsers expõem o `<summary>` como botão, e o que está dentro
    de um botão passa a texto dele: no VoiceOver e no NVDA, as quatro secções
    da `/encomendas` desapareciam da navegação por títulos. O `<h2>` vai antes
    do `<details>`, só para leitores de ecrã (`TituloParaLeitores`), e o
    `<summary>` mostra o mesmo texto num `<span>`.
24. **O browser não conta o `scroll-margin-top` para decidir se rola até ao
    foco.** Usa-o para saber até onde rolar, mas para decidir se é preciso só
    desconta o `scroll-padding-top` do documento: um cartão a 9 rem do topo
    está «à vista» para ele e por baixo de dois títulos fixos para quem olha.
    Com títulos colados que somam mais do que a folga do documento, quem
    garante o foco à vista é JavaScript (o `focusin` do `SeccoesMinimizaveis`),
    e mede-se com `Shift+Tab` a subir por uma grelha inteira, não com um clique.

O que todas têm em comum: `npm run build` passa, o `lint` passa, e só se apanham
a olhar. **Depois de mexer em desenho, tirar capturas** — com o Chromium do
Playwright (`npx playwright install chromium`, uma vez por máquina; fica na
cache do Playwright do utilizador, que muda com o sistema).

## A página inicial é um cartaz em capítulos

Desde setembro de 2026 a página inicial deixou de ser uma sequência de blocos e
passou a ser uma peça em capítulos com rolagem conduzida, construída com a skill
`scrollcraft`. O plano inteiro — a entrevista com o cliente, a curva de sentir,
a partitura de dispositivos, as verificações e os defeitos conhecidos — está em
`scrollcraft/builds/damira-inicio/BRIEF.md`. **Ler isso antes de lhe mexer**:
quase todas as decisões que parecem arbitrárias têm lá o número que as motivou.

Três coisas que se desfazem sem querer:

- **O motor em `public/scrollcraft/scrollcraft.js` é da skill e está byte a byte
  igual.** Não se edita; actualiza-se com um `cp`.
- **O `src/app/cartaz-motor.css` é uma bifurcação do CSS do motor**, sem o bloco
  de reset global. O cabeçalho do ficheiro explica porquê e como regerar.
- **Depois de mexer, correr o arnês**, e não só o `build`:

  ```bash
  npx next start -p 4500 &
  node .agents/skills/scrollcraft/scripts/shoot.mjs --url http://localhost:4500/ \
    --out scrollcraft/builds/damira-inicio/lab/desktop
  ```

  ⚠️ E **ler as capturas**. Nas quatro passagens verdes desta build havia seis
  defeitos, e nenhum deles aparecia no relatório.

## Skills

As skills em `.agents/skills/` são material de terceiros, copiado para o projeto
ficar auto-contido; `.claude/skills/` são symlinks relativos para lá. **Não são
código nosso** — o `eslint.config.mjs` e o `tsconfig.json` ignoram as duas
pastas, e não se lhes aplica o nosso estilo nem se as edita aqui.

O `skills-lock.json` guarda um sha256 por skill. Depois de acrescentar ou
actualizar uma, regenerar o inventário:

```bash
npm run skills:lock
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
