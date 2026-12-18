# Pedidos — o contrato

Este ficheiro é o **dono do pedido**. Os pagamentos, o balcão, a gerente e a
impressão leem daqui e remetem para aqui; nenhum deles redefine estados, campos
ou regras. Se alguma coisa daqui tiver de mudar, muda **aqui primeiro, num PR
só para isso** — um estado novo que aparece no painel antes de aparecer aqui é
um estado que os pagamentos não sabem que existe.

> ⚠️ **Contrato com implementação parcial, e não descrição integral do site**
> (25/11/2026, #132 e #133). A entrada verdadeira do painel está ligada à base de dados.
> A fonte já cria levantamentos `confirmado` ou `por-confirmar`, a pagar na loja,
> e expira os pedidos sem resposta às 48 horas, nas leituras da ocupação e na
> criação de pedidos. Os dois emails de criação ficam na fila, no mesmo lote
> que o pedido, as linhas e a vaga, e o emissor (#141) envia-os depois de a
> escrita ficar gravada: a compra, o aceite e a recusa da proposta e as decisões
> do painel e do balcão chamam o `enviarDepois()` (#119).
> **Com `DATABASE_URL`, a compra já chama essa fonte** e devolve a referência e
> o total gravados. Sem base de dados, mantém o percurso provisório por email.
> A fonte do painel já entrega, desfaz, cancela e muda a hora
> dos confirmados, e mostra os avisos de dia fechado e possível duplicado. Desde
> 28/11 (ponto 5) o cancelamento recebe a iniciativa (`cliente` ou `gerente`) e
> grava na mesma instrução o email ao cliente — o T11, o T12, ou o T16 quando a
> casa recusa um pedido que nunca confirmou —, e o reagendamento guarda a hora de
> antes (`reagendadoDe`, migração `0015`) e grava o T09 e o aviso à loja. O
> painel pergunta a iniciativa e mostra «Recusar» (#192). Falta o talão de
> alteração (#47). O aceite da proposta por link existe desde o #139. O
> balcão já mostra os `confirmado` e confirma os `por-confirmar` tal como estão
> (#125). O detalhe e o balcão permitem registar a transferência e cancelar
> por falta de pagamento (#186). As entregas estão ligadas desde 30/11
> (`ENTREGAS_ATIVAS`). Os lembretes à loja, a expiração e as
> tentativas sem visitas correm na tarefa horária (#149, passo 4 de 28/11), que
> continua desligada até ao PR de ativação. Os pontos marcados «(em aberto:
> ver n.º X)» continuam por decidir — estão no fim, com a proposta e quem decide.
> **A edição de pedidos e o cancelamento normal pelo balcão estão neste contrato
> desde 13/12 e ainda não estão no código.**

## A política da casa manda

A 10/11/2026 a Andreia publicou a política de encomendas da Damira. **Onde este
ficheiro, o PR anterior ou um comentário antigo disserem outra coisa, ganha a
política** (decidido pelo Gonçalo a 11/11). As referências «§1» a «§7» abaixo
são as secções dela.

A política é texto para o cliente, e parte dela é conduta da casa ao telefone
(o que se avalia caso a caso, o que se guarda até ao fecho, que alternativa se
propõe). Nesses sítios este contrato diz só **o que o site tem de deixar a
equipa registar** — não decide pela casa.

⚠️ **Nada aqui limita os direitos legais do consumidor** (§7). As regras de
cancelamento são o que o site deixa registar e mostra à equipa, nunca um
bloqueio: faltar menos de 24 h não impede a equipa de cancelar sem custos.

## Paga-se na loja, ou por transferência — e o pagamento online fica a dormir

⚠️ **Registar um pedido no site não obriga a pagar nada** (§2), e o site não
cobra nada a ninguém:

- **Levantamento:** paga-se na loja, no momento do levantamento, **sem sinal nem
  pagamento antecipado** (§2). (Decidido pela casa a 04/11 e confirmado na
  política.)
- **Entrega ao domicílio:** paga-se **por transferência bancária**, depois de o
  cliente aceitar o orçamento da casa e no prazo que o orçamento indica (§3).
- **Não há Stripe**, nem para o cliente nem nos testes.

**Há duas portas de entrada** (§1): um pedido para levantar em que nenhum produto
precisa de confirmação entra `confirmado`; tudo o resto — um produto que
«Necessita de confirmação da loja», ou uma entrega — entra `por-confirmar`, à
espera da resposta da casa (ver «Confirmar»).

⚠️ **O pagamento online não se apaga — adormece.** A casa disse «para já». Os
estados `pendente` e `pago`, a causa de expiração do Stripe, as colunas do
Stripe, os reembolsos e o sinal continuam no esquema e no contrato, e nenhum
pedido lá entra enquanto o pagamento online estiver desligado. O que está
escrito sobre eles nas secções marcadas **(pagamento online)** continua a ser o
desenho para o dia em que voltar, e não descreve o que acontece hoje.

## Porquê «pedido» e não «encomenda»

`encomendas` já tem dono neste código: é o catálogo dos kits, das boxes e dos
bolos (`encomendas.json`, página `/encomendas`). O **pedido** também já existia
— é o que `pedidos.ts` valida e manda por email, com referência. A loja não cria
um conceito novo: dá ao pedido que já havia um sítio onde ficar guardado.

## A referência

`DAM-DDMM-XXXX`, gerada **no servidor**, como já acontece em `pedidos.ts`. Nasce
quando o pedido é criado, vai no email, no talão e no painel. Única na base de
dados.

## Os estados

| Estado | O que quer dizer | Quem o escreve | No painel | Imprime |
|---|---|---|---|---|
| `por-confirmar` | entrou e espera a resposta da casa: tem um produto que necessita de confirmação, ou é para entregar | servidor, ao criar. A equipa pode editar sem mudar o estado nem o prazo | sim, em «Por confirmar», com o tempo que falta até `expiraEm` | não |
| `a-aguardar-aceite` | a casa respondeu com preço ou hora que o cliente ainda não viu, e espera que ele aceite | a gerente, ao responder | sim, como «à espera do cliente» | não |
| `confirmado` | a casa vai fazê-lo | servidor, ao criar (sem nada a confirmar); a equipa, ao confirmar um «sim» sem nada novo; o aceite do cliente. A equipa pode editar sem mudar o estado | sim | um talão normal, e talão de alteração se a edição for posterior à impressão |
| `entregue` | o cliente levantou e pagou na loja; ou a entrega foi feita | balcão, com um toque | sim, no arquivo | não |
| `expirado` | a casa não respondeu até `expiraEm` (48 h); ou o cliente não aceitou a proposta nas 24 h (decidido a 25/11, n.º 2) | servidor (ver «Expirar às 48 horas» e «O aceite do cliente») | sim, à parte dos cancelados | não |
| `cancelado` | a casa recusou ou cancelou, ou o cliente desistiu ou cancelou por contacto | o balcão ou a gerente, também por falta de pagamento numa entrega. Só a gerente cancela um pedido já pago (online, ou uma entrega com a transferência marcada) | sim, riscado | talão de cancelamento, se o pedido já tinha talão |

Transições permitidas — **e mais nenhuma**, salvo a proposta explicitamente
marcada como ainda não ativa:

- **ao criar:** `confirmado` se for para levantar na loja e **nenhuma** linha
  necessitar de confirmação; senão, `por-confirmar`, com `expiraEm`
- `por-confirmar → por-confirmar` e `confirmado → confirmado` — a equipa edita
  o pedido. O primeiro conserva o mesmo `expiraEm` (ver «Editar um pedido»)
- `por-confirmar → confirmado` — a resposta da casa é um «sim» **sem preço nem
  hora que o cliente ainda não viu**: um levantamento em que todas as linhas
  têm preço e a hora fica a que ele escolheu. Pode dá-lo o balcão (ver
  «Confirmar»)
- `por-confirmar → a-aguardar-aceite` — a resposta da casa traz preço ou hora
  novos: o orçamento de uma entrega, o valor de uma linha sem preço, ou uma
  hora mudada. Dá-a a gerente (ver «O aceite do cliente»)
- `a-aguardar-aceite → confirmado` — o cliente aceita; grava `aceiteEm`
- `por-confirmar → expirado` — o servidor, a partir de `expiraEm`
- `a-aguardar-aceite → expirado`, com causa `sem-aceite-do-cliente` — o
  servidor, passadas as 24 h da proposta (decidido pela Andreia a 25/11, n.º 2).
- `por-confirmar → cancelado` e `a-aguardar-aceite → cancelado` — a casa recusa
  ou retira a resposta, ou o cliente desiste por contacto. O balcão ou a gerente
  regista a iniciativa
- `confirmado → entregue`
- `entregue → confirmado` — pelo balcão nos primeiros 5 minutos (desfazer um
  toque por engano); pela gerente a qualquer momento
- `confirmado → cancelado` — a pedido do cliente, por contacto, ou por iniciativa
  da casa. O balcão ou a gerente regista o cancelamento. Numa entrega, a equipa
  também pode cancelar por falta de pagamento nas condições de «O orçamento e
  o aceite»

⚠️ **`expirado` e `cancelado` não se confundem** (pedido da Andreia). Um pedido
que expirou ficou sem resposta **da casa**, ou sem aceite do cliente depois da
resposta; um cancelado pelo cliente foi decisão **dele**. São causas
diferentes, e o painel mostra-as separadas. O pedido guarda a causa da
expiração (`causaExpiracao`): `sem-resposta-da-casa`; a causa
`sem-aceite-do-cliente`, a da proposta que passou as 24 h;
`sem-pagamento` é a do pagamento online, e dorme.

⚠️ **`entregue` quer dizer «levantou e pagou»** num levantamento. Sem pagamento
online, o dinheiro entra no mesmo toque em que o pedido sai do balcão. Não há um
estado «pago na loja» à parte: seria um segundo toque que ninguém dá numa fila
de sábado — a mesma razão que tirou o «aceite» e o «pronta» (abaixo). Numa
entrega, `entregue` é só «entregue»: a transferência é outra coisa, uma marca
à parte que não muda o estado (ver «O orçamento e o aceite»).

⚠️ **A criação ou a transição efetiva dispara os efeitos, uma vez só.**
Quando já nasce `confirmado`, os efeitos saem da criação. Nas confirmações
posteriores, a passagem a `confirmado` é uma
atualização condicional (só acontece se o estado ainda for o de partida —
`por-confirmar` ou `a-aguardar-aceite`), e o talão, o som e o email ao cliente
saem **dessa transição**. Dois toques em «Confirmar», em dois aparelhos, ou dois
cliques em «Aceitar», dão um talão e um email. O mesmo vale para responder,
expirar e cancelar. Desfazer `entregue` não volta a emitir os efeitos da
primeira confirmação.

### (pagamento online) Os estados que dormem

Com o pagamento online desligado, nenhum pedido nasce `pendente`, e por isso
nenhum chega a `pago` nem expira por falta de pagamento. Ficam no contrato, com
o desenho de quando havia Stripe, para não se perderem:

| Estado | O que quer dizer |
|---|---|
| `pendente` | checkout aberto, à espera de pagamento; expira em `criadoEm + 31 min`, o prazo da sessão do Stripe |
| `pago` | o Stripe confirmou o pagamento — **só ele o escreve**, pelo webhook ou pela verificação periódica (`pagamentos.md`) |
| `expirado`, com `causaExpiracao = sem-pagamento` | o prazo passou sem pagamento, ou o cliente voltou atrás no checkout |

As regras desse desenho, que voltam com ele: o browser nunca marca um pedido
como pago; **pago ganha sempre a expirado** (fica `chegouTarde`, e um pedido
pago nunca se perde); e o pedido só expira quando o Stripe já não aceita o
pagamento. O porquê de cada uma está no histórico deste ficheiro e no
`pagamentos.md`.

## Confirmar

**O que necessita de confirmação é o produto, e a gerente decide qual.** Todos
os produtos têm a caixa **«Necessita de confirmação da loja»**
(`pedeConfirmacao`, na ficha do produto), e **só a gerente a muda**. Desligada,
o produto entra no pedido com o preço dele, e o pedido pode nascer `confirmado`.
Ligada, o pedido nasce `por-confirmar`, e é a casa que diz se o faz (e, se não
tiver preço, por quanto). Decidido a 11/11.

**No catálogo existente, a caixa começa ligada só nos produtos sem nenhuma
variante com preço**, e desligada nos outros; a gerente muda as exceções — não
os 107 um a um. Decidido a 11/11. O valor inicial nos produtos novos está
em aberto (n.º 10).

⚠️ **Um produto sem preço pede sempre confirmação.** O bolo por medida não tem
preço (`preco: null` é *sob orçamento*, nunca zero); não há maneira de o
confirmar sem alguém dizer quanto custa. O servidor trata uma linha sem preço unitário
como «necessita de confirmação», diga a caixa o que disser.

⚠️ **Basta um produto para o pedido inteiro esperar** (§1). Um cesto com um
bolo que necessita de confirmação e doze pastéis que não necessitam é **um
pedido só**, todo `por-confirmar`, e confirma-se de uma vez. O mesmo para uma
entrega: é o pedido inteiro que espera, seja qual for o produto. Não se parte o
cesto em dois pedidos.

**Quem confirma.** O papel verifica-se **no servidor**, em cada confirmação
(`painel.md` › Esconder um botão não é proteger):

- **o balcão** confirma um pedido **tal como está** — o preço não muda, e a hora
  também não. É o «sim» que não precisa do aceite do cliente;
- **a gerente** responde a tudo, e é a única que **fixa os valores ainda desconhecidos**: o
  valor de uma linha sem preço, o custo de uma entrega. Propor uma hora nova
  em «Responder» é da gerente. A equipa pode registar uma hora já combinada
  em «Editar um pedido».

**Observações da gerente (30/11, ligadas a 09/12, #213):** a resposta aceita
`observacoesDaLoja`, opcional, até 1000 caracteres, separado das notas do
cliente (`pedidos.observacoes_da_loja`, migração `0024`). Só a gerente escreve;
grava-se no mesmo `UPDATE` da resposta, segue nos emails da proposta, da
confirmação e do aceite, e aparece na página da proposta, por baixo do total.
Uma nota informativa, sem preço nem hora novos, confirma um `por-confirmar` sem
aceite. ⚠️ **Trocar produtos faz-se em «Editar um pedido».** Escrever a troca
na nota não altera as linhas. Rever só o texto de uma proposta
pendente cria nova versão e invalida o link anterior. Não vai no talão. Contrato
em [`observacoes-da-loja.md`](observacoes-da-loja.md).

Na confirmação, a gerente escreve, quando há:

- **o valor de cada linha sem preço** (as que têm preço ficam com o preço do
  momento do pedido, como sempre);
- **a hora**, se tiver combinado outra com o cliente (com as regras de «Mudar o
  levantamento»).

**Se a resposta não traz nada de novo** — um levantamento com todas as linhas
com preço, na hora que o cliente escolheu —, o pedido guarda `confirmadoEm` e
passa a `confirmado` **numa instrução só**, e o cliente recebe o email de
confirmação (ver «Os emails»). **Se a gerente fixa o valor de uma linha sem
preço ou muda a hora**, o pedido passa a `a-aguardar-aceite`, com o que ela
fixou, e só fica confirmado quando o cliente aceitar (ver «O aceite do
cliente»). Decidido pelo Gonçalo a 11/11. Uma entrega nunca fica confirmada
pela casa sozinha: o orçamento traz sempre preço novo.

⚠️ **Responder depois de `expiraEm` é recusado** — confirmar ou passar a
`a-aguardar-aceite` —, mesmo que a limpeza ainda não tenha gravado o
`expirado`: a condição da transição inclui `agora < expiraEm`, com o `agora` do
servidor. Responder e expirar ao mesmo tempo dão um resultado só.

⚠️ **Um `por-confirmar` ocupa a vaga e as quantidades**, como um pedido
confirmado — e um `a-aguardar-aceite` também. Se não ocupasse, dois pedidos à espera para a mesma hora entravam os
dois, e a casa só dava pelo conflito ao confirmar o segundo — com o cliente já à
espera de um sim. Liberta-as ao ser cancelado ou ao expirar.

**O som é uma vez por acontecimento:** entrada e confirmação posterior são
avisos diferentes, cada um sem duplicação. **O balcão ouve-o chegar**: um `por-confirmar` toca o som e mostra o aviso, como
um pedido novo, mas **não imprime** — o talão é a ordem para a cozinha, e um
pedido que a casa ainda não aceitou não pode ser essa ordem. O talão sai quando
é confirmado.

**Por confirmar não é esquecido.** Um `por-confirmar` aparece em «Precisa de
atenção» desde que entra, com o tempo que falta até `expiraEm`, e **com
urgência** quando falta pouco para a hora em que a produção teria de começar
(ver `horarios.md`).

## Expirar às 48 horas

A política (§1): a casa responde habitualmente **nas primeiras 24 horas** depois
do registo; **sem resposta em 48 horas, o pedido expira**; os dois prazos contam
em **horas corridas**. Decidido a 11/11 como se faz:

- **O pedido guarda `expiraEm`** ao nascer `por-confirmar`: `criadoEm + 48 h`.
  (Se há um teto mais cedo para pedidos com levantamento próximo: em aberto: ver
  n.º 1.) Um pedido que nasce `confirmado` não tem `expiraEm`.
- **Um `por-confirmar` com `agora >= expiraEm` está expirado.** Quem o lê
  trata-o como tal, mesmo antes de a mudança estar gravada.
- **A vaga liberta-se na primeira leitura depois do prazo** — o padrão do
  `limparExpirados` (`base-de-dados.md` › Expirar sem tarefa agendada): uma
  limpeza antes de ler a ocupação e dentro do `criarPedido`, numa instrução só
  que muda o estado, desconta os contadores e grava o email ao cliente.
- **Há lembretes à casa e aviso de expiração ao cliente sem depender de uma
  visita ao site.** Cada lembrete sai uma vez por pedido; o email de expiração
  sai uma vez por transição, mesmo que a limpeza encontre o mesmo pedido.
  **Lembretes às 24 h e às 40 h de espera** (horas corridas desde `criadoEm`,
  decidido pelo Tomás a 28/11, n.º 11), gravados pela tarefa horária
  (`prepararTarefaHoraria`, em `bd-pedidos.ts`), que também corre a limpeza.
  Uma tarefa atrasada não manda dois de seguida: passadas as 40 h sem nenhum,
  sai só o das 40 h. Nunca depois de `expiraEm` — aí o aviso certo é o T10.

⚠️ **As 48 h e os lembretes só se aplicam à espera da resposta da casa.** Um
`a-aguardar-aceite` já teve resposta. Estes avisos não cobram pagamentos, nem
cancelam automaticamente entregas por falta de transferência.

⚠️ **Horas corridas contam-se em instantes, não em hora de parede.** É o
contrário do `horarios.md`, de propósito: lá a cozinha abre às 6h00 de Lisboa,
seja verão ou inverno; aqui são 48 horas que passam. Soma-se ao instante, e a
hora de Lisboa que o cliente lê pode mudar uma hora. Exemplo: um pedido de
24/10/2026 às 10h00 (Lisboa, verão) expira a **26/10 às 09h00** de Lisboa — a
hora mudou a 25/10. Os testes atravessam as duas mudanças (25/10/2026 e
28/03/2027) e provam o caso de exatamente 48 h.

A página do pedido e o email de «recebemos» dizem ao cliente que a casa costuma
responder em 24 horas e **até quando** o pedido espera (`expiraEm`, em hora de
Lisboa).

## O orçamento e o aceite (entrega)

A política (§3): se a entrega for possível, a casa envia um **orçamento** com o
custo da entrega, a data e a hora ou o intervalo horário proposto, o montante a
pagar, o IBAN e o prazo para pagar por transferência. **A encomenda fica
confirmada quando o cliente aceitar o orçamento.**

Decidido a 11/11:

- **O orçamento vai por email**, e o cliente **aceita por um link**. Não exige
  conta.
- **A aceitação fica registada** no pedido (`aceiteEm`).
- O orçamento fixa dinheiro, por isso **é da gerente**.
- Responder com um orçamento **é a resposta da casa**: as 48 h do §1 deixam de
  correr, e o pedido passa a `a-aguardar-aceite`. **O cliente tem 24 horas para
  aceitar** (decidido pela Andreia a 25/11): a proposta grava-as no `expiraEm`,
  e uma proposta revista começa outra vez as 24 horas.

⚠️ **Abrir o link não aceita nada.** Os filtros de correio abrem os links dos
emails sozinhos. O link mostra o orçamento; aceitar é um botão na página. O acesso usa uma
credencial imprevisível própria do pedido e do orçamento, validada no servidor;
a referência pública do pedido não autoriza o aceite. A forma de guardar ou
validar essa credencial fecha-se na revisão técnica. Um
link de um pedido que já não espera aceite (cancelado, expirado, já aceite)
mostra o estado e não muda nada.

⚠️ **O IBAN da casa nunca vai para este repositório** — nem em exemplos nem em
testes. Vem de duas variáveis de ambiente, `ENTREGA_IBAN` e `ENTREGA_BENEFICIARIO`
(só os nomes no `.env.example`; os valores na Vercel), lidas pelo emissor e
escritas só no T07 (`src/lib/emails/transferencia.ts`). O IBAN confere-se pelos
dígitos de controlo antes de sair: sem as duas, ou com um IBAN que não confere, o
T07 fica nos falhados (`dados-do-modelo`) em vez de sair sem conta ou com uma
conta errada. A página do orçamento nunca o mostra: diz que os dados da conta
seguem por email, com o montante (`totalAPagarCent`, em `src/lib/entregas.ts`) e o
prazo, e mais nada — o link pode ser reencaminhado.

Se houver produtos ao quilo numa entrega, a casa combina diretamente com o
cliente, **antes do aceite**, como se apura e paga o valor final (§3). O site
não o calcula (em aberto: ver n.º 3). Por isso os emails de uma entrega com
orçamento não dizem «valor indicativo»: o total é o da transferência.

**Depois do aceite, o dinheiro de uma entrega** (respostas da Andreia a 12/11,
ao ponto 3 da política):

- **Qualquer pessoa da equipa marca «transferência recebida»**, e não só a
  gerente: o site não vê a conta da casa, e quem foi ao banco é quem o regista.
  O pedido guarda **quando e quem** a marcou. **Não muda o estado**: uma entrega
  paga continua `confirmado` até ser `entregue`.
- **A cozinha prepara sem esperar pela transferência.** Uma entrega
  `confirmado` entra nas listas e imprime o talão como qualquer outro pedido
  confirmado, com a transferência ainda por receber. O painel e o talão dizem
  **«transferência por receber»** enquanto não estiver marcada, para a casa ver
  o risco que aceitou.
- **Se a transferência não chegar no prazo, a casa pode** cancelar e informar o
  cliente (§3). «Pode» não é automático: **qualquer pessoa da equipa** cancela
  por falta de pagamento (`cancelarSemPagamento`) — mas só uma entrega
  `confirmado` **sem a transferência marcada** e **com o prazo dela acabado**, e
  o servidor verifica as três coisas na mesma instrução. Antes do prazo responde
  `ainda-no-prazo`: o cliente ainda pode transferir. Se desistiu, a equipa
  regista a iniciativa `cliente` em `cancelarPedido`. Por falta de pagamento, a iniciativa é sempre
  `loja`, sem se perguntar. A mesma instrução grava `canceladoPor = loja`, o
  registo `cancelado-sem-pagamento` e o T15 (`cancelado-sem-pagamento-cliente`).
  Nada no site cancela uma entrega sozinho por falta de pagamento.
- **Marcar a transferência** (`marcarTransferenciaRecebida`) é condicional: o
  segundo toque encontra-a marcada e a primeira marca fica. Marca-se numa entrega
  aceite ou já entregue — a cozinha não espera pelo dinheiro, e ele pode chegar
  depois. Num `confirmado` sai o T08 (`transferencia-recebida-cliente`, «será
  entregue na data e hora combinadas»); numa já entregue não sai nada. Depois de
  cancelada já não se marca: um dinheiro que chegue tarde devolve-o a gerente.
- **Fazer e enviar o orçamento continua a ser só da gerente**: fixa dinheiro.

⚠️ **Ninguém cancela um pedido pago com este botão.** Com a transferência
marcada, cancelar volta a ser só da gerente, com a devolução por escrito (§4):
há dinheiro a devolver, pela mesma razão que deixa à gerente os pagos online
(ver «Desistir, cancelar e alterar»).

## O aceite do cliente — `a-aguardar-aceite`

**Há aceite sempre que a resposta da casa traz preço ou hora que o cliente
ainda não viu**: o orçamento de uma entrega, o valor de uma linha sem preço, ou
uma hora mudada. **Um produto com preço que só precisava do «sim» da casa fica
`confirmado` sem aceite**, e esse «sim» pode dá-lo o balcão. Decidido pelo
Gonçalo a 11/11.

Porquê: a política só exige o aceite nas entregas (§3), mas um bolo por medida
para levantar a que a gerente fixa 45 € tem o mesmo problema — o cliente pediu
sem saber quanto custava. Confirmá-lo logo era pô-lo a dever 45 € que nunca
aceitou, e a casa a fazer um bolo que ele pode não vir buscar. Um produto com
preço não tem nada disso: o cliente viu o preço e a hora quando pediu.

⚠️ **A Andreia ainda não foi ouvida sobre o texto para o cliente.** A política
publicada fala do aceite só nas entregas; o que a página e os emails dizem a
quem pede um bolo por medida para levantar tem de passar por ela antes de ir
para o ar.

O estado fica entre `por-confirmar` e `confirmado`:

- **Entra** quando a gerente responde com preço ou hora novos. Grava o que
  fixou, o estado e o email ao cliente **numa instrução só**.
- **O cliente aceita como no orçamento de uma entrega:** por um link no email,
  com um botão na página, sem conta. Abrir o link não aceita nada (ver acima).
  O aceite grava `aceiteEm` e `confirmadoEm`, passa a `confirmado`, e **imprime aqui** — é a
  primeira vez que a cozinha tem uma ordem.
- **Ocupa a vaga e as quantidades**, não imprime, e aparece em «Precisa de
  atenção» como **«à espera do cliente»**, que não é o mesmo que «à espera da
  casa».
- **A tarefa das 48 h não lhe toca:** a casa já respondeu, e os lembretes são
  para a casa.
- **Desistir é sem custos** (§4): o cliente **recusa na própria página do link**
  (decidido a 24/11, o T13 da Andreia), ou liga, e a equipa regista
  `a-aguardar-aceite → cancelado`, com `canceladoPor = cliente`. A recusa pela
  página pede uma segunda confirmação e liberta a vaga.
- **A gerente responde no painel** (#126, passo 2): no detalhe de um pedido que
  espera pela casa, confirma, ou fixa o preço das linhas sem preço e propõe outra
  hora. Pode rever a proposta; a versão sobe e o link antigo deixa de aceitar. O
  link (`/pedido/proposta/<referência>/<versão>-<assinatura>`) aparece no painel,
  para o mandar à mão enquanto os emails não saem sozinhos.

**Passadas as 24 horas sem resposta, a proposta expira** (decidido a 25/11):
o pedido passa a `expirado` com `sem-aceite-do-cliente`, a vaga liberta-se, e o
cliente recebe o email `proposta-expirada-cliente`. A página e o painel dizem
até quando se pode aceitar. Depois disso o link já não aceita nem recusa.

## Entrega ao domicílio

A casa pediu-a a 04/11. **Uma entrega precisa sempre de confirmação** (§1),
seja qual for o produto, e está **sujeita à disponibilidade da casa e a
orçamento** (§3): é a casa que sabe se chega lá, a que horas, e por quanto.

O pedido guarda:

| Campo | O que é |
|---|---|
| `entrega` | `null` é levantar na loja. Se não, a morada: rua e número, código postal, localidade, e notas («3.º esq., tocar duas vezes») |
| `entregaCent` | o custo da entrega. **Num levantamento é `0`.** Numa entrega, é `null` enquanto a casa não responde, e a gerente fixa-o no orçamento: a partir daí é **um inteiro ≥ 0, mesmo que a entrega seja grátis**. Uma entrega `confirmado` nunca tem `entregaCent` `null` |

`null` quer dizer «ainda não se sabe» e `0` quer dizer «não custa nada». Um
`null` que se lesse como zero anunciava uma entrega grátis que a casa não deu.

A hora do pedido (`levantamentoEm`) é, numa entrega, **a hora combinada para
entregar, ou o início do intervalo**, se o orçamento propuser um intervalo; o
fim do intervalo guarda-se ao lado. A que o cliente escolhe na página é
pretendida: quem a fixa é o orçamento (§3).

**O que a casa decidiu** (a Andreia, 29/11):

- **A zona:** os 6 km da porta da loja (ver «A zona», abaixo), com a Maia no
  limite como está — o raio decide.
- **O custo:** a gerente põe a taxa em cada orçamento (é o
  `entrega.custoCent` da resposta); o site não a calcula. ⚠️ Desde 08/12 a
  página de perguntas frequentes diz a base que a casa usa, **1,10 € por km**
  (texto da Andreia, `src/lib/perguntas-frequentes.ts`). Se a base mudar, muda
  lá.
- **Quando:** **todos os dias, das 7h00 às 19h00** (`HORARIO_ENTREGA`, em
  `src/lib/entregas.ts`). As 19h00 contam.
- **Quantas:** não há máximo por dia. A casa aceita os pedidos de entrega e gere-os
  consoante a disponibilidade, ao orçamentar.
- **Quem entrega:** alguém da equipa — mesmo que seja subcontratado, conta como a
  equipa da Damira.
- **O prazo da transferência:** 24 horas depois do aceite (ver «O aceite»).

**No checkout** (#186, parte 6, 29/11), com as entregas ligadas e a base de dados,
a página começa por «Como quer receber a encomenda?»: «Levanto na loja» ou
«Entrega ao domicílio». A entrega abre a morada (rua, número e andar — opcional —,
código postal, localidade), e o calendário passa a oferecer **as horas dele que
cabem no horário das entregas**, todas livres e sem as cores da procura (uma
entrega não ocupa vaga de levantamento), e diz que a hora é a pretendida e se
confirma no orçamento. ⚠️ **O servidor confere o mesmo horário** ao criar o
pedido (`entrega-fora-de-horas`, antes de ir ao mapa): uma vaga das 19h30 serve
para levantar e não para entregar. Os veredictos da zona aparecem ao pé da
morada, e o resto do formulário fica como estava: escolher «Levanto na loja» e
voltar a enviar não perde o cesto nem os dados. O campo `entrega` só vai no envio
com a entrega escolhida.

**Como nasce** (#186, etapa 3, 29/11). O browser manda a morada e a hora
pretendida; **a distância mede-a o servidor** (`medirEntrega`, em `regras.ts`),
com o mapa que a ação lhe passa pelo contexto, e nunca se lê do formulário. A
fronteira confere primeiro tudo o que não precisa de rede (pausa, artigos,
mínimo, cozinha e antecedência) e só depois vai ao mapa; uma repetição da mesma
chave devolve o pedido gravado sem lá voltar. Numa entrega dentro da zona, o
pedido nasce **`por-confirmar` mesmo que nenhum produto precise de confirmação**,
com `modoPagamento = transferencia`, o custo `null` e a distância arredondada ao
metro (a comparação com o raio faz-se antes, sem arredondar). Os emails de
criação são os de sempre (`criado-por-confirmar-cliente` e `criado-loja`), e o
texto de entrega escolhe-o o modelo pela morada do pedido (#185).

⚠️ **Uma entrega não ocupa uma vaga de levantamento** (proposta nossa, e a
Andreia confirmou a 29/11 que não há máximo de entregas): não a reserva ao nascer, não é recusada por uma vaga cheia, e expirar,
recusar ou cancelar não lhe desconta nada — descontar tirava a vaga de outro
pedido à mesma hora. A cozinha e a antecedência conferem-se como num
levantamento. Uma loja cheia às 10h00 não diz nada sobre levar um bolo a casa às
10h00; quantas entregas cabem num dia gere-o a casa, ao orçamentar.

**Está ligada desde 30/11** (`ENTREGAS_ATIVAS`, em `src/lib/zona-entrega.ts`),
depois dos cenários 13 e 14 do `fluxo-do-pedido.md`. Desligada, a ação recusa
qualquer pedido com o campo `entrega` (`entrega-indisponivel`). Sem base de
dados recusa sempre — o pedido acabava num email, sem sítio para o orçamento.
**Só se entrega a partir de 20 € em produtos** (decidido a 01/12, a pedido da
casa; a 30/11 a Andreia tinha dito que não havia mínimo). As regras da conta:

- conta o **subtotal a preço normal, antes do desconto** e sem a taxa de entrega,
  como o mínimo da loja — 21,60 € de produtos entregam-se, mesmo pagando 19,44 €;
- com uma linha **por orçar** (só o bolo personalizado, que nunca fica abaixo dos
  20 €), passa sempre: a parte conhecida não diz quanto o pedido vai custar;
- quem recusa é a fronteira (`entrega-abaixo-do-minimo`, em `conferirPedido`),
  **antes de ir ao mapa**, e não grava nada; o mesmo cesto pode levantar-se;
- o checkout faz a mesma conta (`faltaParaEntregarCent`) com a cotação do
  servidor e desliga a opção da entrega, a dizer o mínimo (sem «faltam X»: o
  Tomás, 01/12);
- o valor é `MINIMO_ENTREGA_CENT`, em `src/lib/entregas.ts`: mudá-lo é um
  deploy, sem migração. Não é o mínimo da loja (`valorMinimoCent`), que a
  gerente define e vale para todos os pedidos.

Na edição de um pedido, este mínimo dá apenas aviso (ver «Editar um pedido»).
A resposta da gerente não o volta a conferir: quem fixa o preço de um bolo
personalizado decide também se a entrega se faz.

**A entrega grátis a partir de 200 € em produtos** (a Andreia a 18/12; de 02/12
até aí eram 100 €, ponto 37 do feedback dela). As regras:

- conta como o mínimo: o **subtotal a preço normal, antes do desconto**, sem a
  taxa — um pedido de 200,00 € em produtos tem a entrega grátis, mesmo pagando
  180,00 € com o desconto;
- **decide-se na resposta da gerente**, com os preços que ela fixa nesse
  momento, e não no checkout: o bolo personalizado não tem preço ao encomendar,
  e dois bolos podem passar os 200 € só no orçamento. Uma revisão da proposta
  volta a contar. Um pedido já orçado guarda a taxa que teve: a mudança de 18/12
  só conta nas respostas daí em diante;
- o `planearResposta` recusa uma taxa acima de zero (`dados-invalidos`, campo
  `entrega`, sem gravar nada); o painel tranca o campo a «grátis» com a mesma
  conta;
- abaixo dos 200 € nada muda: a gerente põe a taxa, e pode pôr zero para
  oferecer;
- a entrega continua a passar pelo orçamento e pelo aceite, e os produtos
  pagam-se por transferência como antes;
- o checkout diz «Entrega grátis a partir de 200,00 €», sem «faltam X» (a
  Andreia: «visível, mas sem a incentivar»); com 200 € já à vista no cesto, a nota
  do pagamento diz que a entrega é grátis;
- a proposta, os emails (T05, T07), o painel e o talão escrevem «grátis» em vez
  de «0,00 €», e «(pedido a partir de 200,00 €)» quando foi esta regra;
- o valor é `ENTREGA_GRATIS_CENT`, em `src/lib/entregas.ts`: mudá-lo é um deploy,
  sem migração.

**Os dias sem entregas** (a Andreia, 18/12: «pausar as entregas para dia 23 e
24», sem fechar as encomendas). As regras:

- a lista é `DIAS_SEM_ENTREGA`, em `src/lib/entregas.ts`, em datas de Lisboa:
  mudá-la é um deploy, sem migração;
- **são da entrega, não da casa nem do produto**: o dia não fecha, as vagas de
  levantamento não mudam, e quem escolhe «Levanto na loja» vê o dia como sempre;
- no checkout, com «Entrega ao domicílio», esses dias saem do calendário — também
  quando um produto pede mais quantidade nesse dia (o Bolo-Rei a 23 e 24): não
  se oferece «Passar para 2 kg» para um dia sem entregas —, e a opção diz «Não
  há entregas a 23 e 24 de dezembro» enquanto o calendário os alcançar (a frase
  some sozinha quando os dias passam);
- o servidor recusa um pedido de entrega novo para esses dias
  (`entrega-dia-sem-entregas`, no calendário, depois do horário e **antes do
  mapa**), sem gravar nada; o cesto e os dados ficam;
- **as entregas que já existiam para esses dias não mudam**: a gerente
  responde-lhes, reagenda ou cancela como sempre — o `planearResposta` não
  confere a lista.

**O orçamento** (#186, etapa 4, a fronteira, 29/11). A gerente responde a uma
entrega com o `responderPedido` de sempre e mais `entrega: { custoCent, ate }`:
o custo (um inteiro de 0 a 100 €; `0` é grátis) e, se propuser um intervalo, o
fim dele (`ate`, depois da hora). O campo é **obrigatório numa entrega e recusado
num levantamento** (`planearResposta`), e vem inteiro em cada proposta. Numa
entrega a resposta é **sempre uma proposta**, nunca o «sim» da casa: o custo era
`null`, e fixá-lo é novo — por isso o balcão não responde a uma entrega
(`sem-permissao`), e uma entrega só chega a `confirmado` pelo aceite. Mudar a
hora não mexe em vagas, nem encontra cheia a dos levantamentos. A fronteira
confere o início e o fim na janela das 7h00 às 19h00, no mesmo dia de Lisboa.
Ao reagendar uma entrega aceite, o intervalo conserva a duração e tem de caber
todo nessa janela. A taxa fica
**fora do desconto** (o desconto é dos produtos): o `totalCent` não muda, e o
cliente paga `totalCent + entregaCent`.

**O aceite** grava, na mesma instrução, o prazo da transferência:
**24 horas depois de aceitar, e nunca depois da hora da entrega**
(`prazoDaTransferencia`, em `regras.ts`). Conta-se do aceite e não da proposta —
um prazo fixado ao propor podia já ter passado quando o cliente aceitasse. Os
emails são os do aceite de sempre (`aceite-cliente` e `aceite-loja`), com o texto
de entrega: o do cliente é o T07, com o beneficiário, o IBAN, o montante (produtos
e taxa), a referência e o prazo. O emissor escreve-os com o pedido como está: não
manda o T07 se a transferência já foi marcada (`transferencia-ja-recebida`) ou se o
pedido já não está aceite (`transferencia-fechada`), nem o T08 a uma entrega que já
não está por entregar. A recusa e a expiração às 24 h são as de
sempre, sem descontar vaga. As 24 h eram uma proposta nossa (o cenário 14), e a
Andreia confirmou-as a 29/11.

**A zona: até 6 km da porta da loja, em linha reta, inclusivo** (a Andreia, 26/11
e 29/11). Decide-a o servidor antes de criar o pedido (`src/lib/zona-entrega.ts`),
a partir da morada no mapa (`src/lib/geocodificador.ts`, o Nominatim do
OpenStreetMap). É um **primeiro filtro**: quem decide se entrega é a gerente, no
orçamento. O veredicto tem cinco saídas, e cada uma a sua mensagem:

| Veredicto | Quando | O que o cliente vê |
|---|---|---|
| `dentro` | a porta encontrada, ou a área inteira, dentro do raio | segue; a distância fica no pedido para a gerente |
| `fora` | a porta, ou a área inteira, fora do raio | «Esta morada está fora do limite de entrega disponível no momento.» (texto aprovado) |
| `inconclusiva` | nada encontrado; zona postal diferente da escrita; candidatos que não concordam; ou, sem a porta, uma rua ou área a cavalo da linha | pede para rever a morada, ou telefonar |
| `falha-servico` | o mapa não respondeu em 4 s, ou respondeu com erro | tentar daqui a pouco, ou telefonar |
| `morada-invalida` | um campo vazio, comprido demais, ou o código postal fora de `0000-000` | o campo errado |

Nos três últimos **não se cria uma entrega**, e o levantamento continua
disponível sem perder o cesto. ⚠️ **Sem a porta, conta a área inteira, e não o
meio dela**: o mapa nem sempre conhece o número (não conhece o 155 da loja), e
uma rua comprida pode começar a 5 km e acabar a 7. A praça da Câmara da Maia é
exatamente isso — 5 971 a 6 044 m, consoante o troço — e dá `inconclusiva`.
⚠️ **A morada vai para um serviço de fora**: não se guarda em cache nem se
escreve nos registos, e a política de privacidade tem de o dizer (#136).

## Não há «aceite» nem «pronta», e é de propósito

Decisão da reunião de 23/09/2026: a equipa não usa colunas de estado. No fluxo de confirmação imediata, o pedido
entra, o som toca uma vez, aparece um aviso no canto do painel e o talão sai. O
único toque que a equipa dá é **entregue**. Não voltar a acrescentar estados
intermédios sem a casa os pedir — foi exactamente isso que ela recusou.

O `por-confirmar` não desfaz esta regra: não é um passo da cozinha, é a casa a
decidir se aceita um pedido, coisa que a própria política pede (§1). O
`a-aguardar-aceite` também não: é o cliente a aceitar o que a casa respondeu. Um
pedido sem nada a confirmar continua a ter um toque só. ⚠️ O «aceite» recusado a 23/09
era **da equipa** («aceitei, vou fazer»); o aceite do orçamento é **do
cliente**, e é outra coisa.

Os relatórios de vendas ainda não existem, mas os dados guardam-se desde o
primeiro pedido: `criadoEm`, `confirmadoEm`, `impressoEm`, `entregueEm`. O tempo
de serviço mede-se de `confirmadoEm` a `entregueEm`.

## Dinheiro

Tudo em **cêntimos, inteiros**. Nunca `number` decimal num valor a cobrar.

| Campo | O que é |
|---|---|
| `totalCent` | o valor dos produtos, calculado no servidor, **já com o desconto da loja**. Num `por-confirmar` com linhas sem preço, é só a parte conhecida, e fica completo quando a gerente as fixa |
| `descontoPercentagem` | o desconto da loja com que o pedido nasceu (`10` desde 27/11; `0` sem desconto). Fica no pedido: a resposta da gerente reaplica-o |
| `descontoCent` | o desconto em cêntimos, sobre o subtotal (`totalCent + descontoCent`), com o meio cêntimo para cima |
| `entregaCent` | o custo da entrega: `0` num levantamento, `null` numa entrega por responder (ver acima) |
| `modoPagamento` | `na-loja` num levantamento, `transferencia` numa entrega. (`total` e `sinal` são do pagamento online — `pagamentos.md`) |
| `pagoOnlineCent` | o que o Stripe cobrou. Sem pagamento online, é sempre 0 |
| `reembolsadoCent` | soma dos reembolsos **concluídos** do Stripe. Sem pagamento online, é sempre 0 |

O que o cliente paga é `totalCent + entregaCent − pagoOnlineCent` — na loja,
num levantamento; por transferência, numa entrega. **Calcula-se, não se guarda**
— um campo derivado guardado é um campo que um dia não bate certo. O talão de um
levantamento diz `A PAGAR NA LOJA · 23,50 €`, e com o desconto da loja
`A PAGAR NA LOJA · 23,50 € · DESCONTO DE 10% INCLUÍDO` — o total já o traz, e o
balcão não o desconta outra vez.

⚠️ **O desconto da loja** (decidido pelo Tomás a 27/11): **10 % em toda a loja,
para toda a gente**, sem códigos nem «primeiras encomendas», até a casa dizer que
acabou. A percentagem vive num sítio só (`DESCONTO_PERCENTAGEM`, em
`src/lib/desconto.ts`); desligar é pô-la a `0`. **Calcula-o o servidor**, na
cotação e ao criar o pedido, sobre a parte com preço; o mínimo da loja confere-se
sobre o subtotal, antes dele. O `descontoCent` guarda-se, apesar de ser uma conta,
porque a percentagem tem de ficar no pedido (um preço sob orçamento fixado depois
de o desconto da loja desligar mantém o desconto com que o pedido nasceu) — e o
`CHECK pedidos_desconto` (migração `0013`) obriga os dois a baterem sempre com o
total. O checkout, os emails ao cliente e à casa, o painel, a página da proposta e
o talão mostram subtotal, desconto e total; com preços por fixar, dizem que o
desconto se aplica ao total final.

⚠️ **O cliente vê o total proposto antes de aceitar.** Com os preços das linhas
e o custo de entrega fixados, o orçamento mostra o total ainda em
`a-aguardar-aceite`. Se faltar algum valor, mostra-se só a parte conhecida e
identifica-se o que falta; não se aceita um orçamento incompleto. Nunca um
`null` somado como zero. Ao quilo, mantém-se o valor indicativo e o acerto
combinado antes do aceite.

⚠️ **Ao quilo, o valor é indicativo** (§2). O preço final calcula-se na loja,
com o peso efetivo e o preço por quilo indicado no site. O site apresenta como
**indicativo** o valor de um pedido com produtos ao quilo, no fim do pedido —
mesmo depois de confirmado. ⚠️ **O balcão nunca cobra a estimativa** (03/12): o
talão e o cartão do balcão mostram o preço do quilo e o valor só do que não se
pesa, com «pesar e cobrar pelo peso real» (`impressao.md`, `painel-balcao.md`).
Não se regista o peso: o `totalCent` gravado continua a ser o estimado.

⚠️ **O browser manda ids e quantidades, nunca preços.** O total recalcula-se no
servidor a partir da base de dados, sempre, mesmo que o cesto já mostre um.

⚠️ **Um produto ao kg pode pedir-se em unidades**, por escolha da gerente
(`encomendaEm`, por defeito `kg`). À unidade, o browser manda unidades inteiras,
sem preços; mínimo e múltiplo contam unidades. Não se calcula peso nem estimativa
de valor. A linha guarda `unidade: kg`, `quantidade` e `unidades` com a contagem,
`precoUnitarioCent` com o preço do kg e `totalCent: null` — pesa-se na loja,
nunca é grátis. Os pedidos antigos conservam os kg estimados que guardaram.

O `totalCent` do pedido é só a soma conhecida, com desconto; estas linhas não
entram no desconto, no mínimo da loja nem nos 20 € para entregar ou 200 € para
entrega grátis. **Não são linhas sob orçamento e não obrigam a `por-confirmar`**:
a confirmação da gerente só é exigida por um preço sob orçamento, pela caixa do
produto ou pela entrega, como antes. Uma resposta ou um reagendamento também
conserva este total por saber, sem inventar um orçamento para o peso.

O cliente lê: «O preço final será calculado em loja, de acordo com o peso real
do produto.» O talão mantém «Venda ao kg - pesar e cobrar pelo peso real».

⚠️ **Sem pagamento adiantado, quem não aparece não paga nada.** É o risco que a
casa aceitou ao escrever «sem sinal nem pagamento antecipado» (§2). O que o
segura: o telefone é obrigatório, os limites de criar pedidos (`robustez.md` ›
Limites) contam os `por-confirmar`, `a-aguardar-aceite` e `confirmado` por levantar, e a gerente
vê quem não levantou (em aberto: ver n.º 5).

## O que o pedido guarda: uma fotografia do momento

Cada linha do pedido guarda o id do produto e da variante **e também** o nome, a
variante e as escolhas em texto, a unidade e o preço unitário **tal como estavam
no momento do pedido**, mais a quantidade e as notas do cliente. Uma linha sem
preço guarda o preço `null` até a gerente o fixar, e a partir daí guarda esse.

**As escolhas** guardam-se em texto, uma por linha («Sabor: Alheira», «SEM
fiambre», «+ 1 × Molho», «10 × Cão quente — Americana»): é o que o painel, o
email e o talão escrevem. Confirmam-se no servidor (› Personalização, abaixo).
Para misturar sabores, uma linha por sabor, e cada uma conta o seu mínimo — 12
de alheira e 12 de legumes (decidido a 05/10).

### Personalização (#88)

Decidido a 25/11 (`painel-gerente.md` › Simples e compostos), feito a 26/11
(`personalizar` e `cotarLinhas`, em `regras.ts`). O browser manda só ids e
quantidades (regra 1) — as `variancias`, `opcoes` e `extras` da linha do cesto
—, e o servidor calcula o **preço da unidade**:

- **simples** = preço do tamanho escolhido (ou o preço do produto, se não tiver
  tamanhos) + variâncias escolhidas + Σ (extra × quantidade). Tirar não
  desconta;
- **composto** = preço do grupo escolhido. O que vem dentro não soma.

⚠️ **O bolo personalizado fica de fora** (26/11): manda o `bolo` e nenhuma
peça da #88; a linha que as traga é recusada (`bolo-invalido`), e o preço dele é
sempre por saber (ver «O bolo personalizado», em › O que o pedido guarda).

Tudo × quantidade da linha (unidades ou quilos), em cêntimos. E recusa:

- o que não existe no produto ou está desligado;
- num simples, uma variância sem escolha ou com mais de uma, ou um extra acima
  do máximo que a gerente definiu;
- num composto, um grupo que não seja dele, ou uma variância em falta num
  simples lá dentro.

**Não valida mais nada**: o conteúdo é da gerente. Um preço sob orçamento
(tamanho ou grupo) põe a linha sob orçamento, com o resto escrito ao lado. A
linha guarda **uma cópia** do que foi escolhido — variâncias, opções, extras,
e no composto o nome do grupo e os produtos que levava, com as quantidades —, e
a regra de baixo vale para ela. A cópia vai em dois sítios da linha: em texto nas
`escolhas` (o que se lê) e inteira na `personalizacao` (`EsquemaPersonalizacao`,
coluna `jsonb`), com os preços de cada peça; `null` nas linhas de antes.

⚠️ **Em aberto — o mínimo por linha.** A regra de cima (05/10) faz cada linha
contar o seu mínimo. Com opções e extras, «6 com queijo e 6 sem» são duas linhas
de 6, e as duas são recusadas por um mínimo de 12. Ou continua por linha (cada
lote de 12 sai igual da cozinha), ou passa a contar pela soma do produto no
pedido. *Decide:* Gonçalo, com a casa.

**O bolo personalizado** (#51) vai na linha como **`bolo`**: os ids do tamanho,
massa, cobertura, recheio, «à volta», topping e toppings extra, as fotos e a
autorização — nunca nomes nem preços, e nenhuma peça da #88. O servidor confere-o contra as opções da casa
(`validarBolo`, em `src/lib/bolo-personalizado.ts`), incluindo a restrição de
cobertura do produto gravado (10/12). Num bolo não personalizável os cinco ids
são `null` e não há toppings extra; continuam pessoas, fotos e autorização
(`bolos-personalizados.md` › Vários bolos). Recusa a linha com
`bolo-invalido` se a combinação não existir, se uma opção estiver desligada, se
faltar a foto para imprimir (ou vier sem o topping que a pede) ou a autorização,
ou se os toppings extra passarem do máximo. Nenhum outro produto traz `bolo`. A
linha guardada leva as escolhas em texto («Massa: Red Velvet», uma por escolha,
em `escolhas`) e as fotos na **`personalizacao`** (`bolo.fotos`), com a de
imprimir à parte das de referência — o mesmo `jsonb` da #88, sem migração.

⚠️ **Nunca se recalcula um pedido antigo a partir do produto atual.** A gerente
muda preços e nomes quando quer; um pedido de ontem tem de continuar a dizer o
que se combinou ontem — no painel e no talão reimpresso.

## O cliente

Nome, email, telefone, NIF (opcional) e o id da conta (opcional).

**O telefone é obrigatório** — é por ele que o balcão liga a quem não aparece,
por onde a casa combina um orçamento, e **por onde o cliente pede uma alteração
ou um cancelamento** (§4). A página escolhe o país (🇵🇹 +351 por defeito), valida o número para esse
país e guarda-o em **E.164** (`+351911222333`); mostra-se arrumado como o país
manda (`+351 911 222 333`). Decidido a 05/10.

⚠️ **A conta nunca é obrigatória** — nem para pedir, nem para aceitar um
orçamento, nem para nada do que está neste ficheiro. É a primeira regra do
`AGENTS.md` para a conta de cliente.

O email é obrigatório: é para lá que vão a confirmação, o orçamento e a
referência.

## Os emails

| Quando | A quem | O que diz |
|---|---|---|
| ao criar, `confirmado` | cliente | está confirmado; a data e a hora de levantamento; quanto se paga na loja (indicativo, se houver ao quilo); a fila única |
| ao criar, `por-confirmar` | cliente | recebemos; nada a pagar agora; a casa costuma responder em 24 h, e sem resposta até `expiraEm` o pedido expira |
| ao criar, qualquer um | loja | o pedido novo, com tudo |
| ao confirmar (levantamento) | cliente | está confirmado; a data e a hora; o valor (indicativo, se houver ao quilo); a fila única |
| orçamento (entrega) | cliente | o custo da entrega, a data e a hora ou o intervalo, o montante e o link para aceitar. O IBAN e o prazo da transferência **só vão depois do aceite**, no `aceite-cliente` (#186, #185): o prazo conta-se do aceite |
| resposta com preço ou hora novos (levantamento) | cliente | o valor das linhas sem preço, ou a hora nova; o total (indicativo, se houver ao quilo); e o link para aceitar. O texto passa pela Andreia (ver «O aceite do cliente») |
| ao aceitar | cliente e loja | está confirmado |
| ao editar um `confirmado`, incluindo mudar só a hora | cliente | o T17 (`alterado-cliente`), com o pedido como ficou e o que mudou |
| ao editar um `por-confirmar` | ninguém | a confirmação ou a proposta seguinte já leva o pedido atualizado |
| lembretes à casa, às 24 h e às 40 h de espera (n.º 11) | loja | lembrete: este pedido ainda não teve resposta, e expira a … |
| ao expirar sem resposta da casa | cliente | a casa não respondeu a tempo; o pedido não segue e não há nada a pagar |
| ao expirar sem aceite (24 h depois da proposta) | cliente | terminou o prazo de aceitação; o pedido não segue — não atribuir a falta de resposta à casa |
| ao cancelar ou recusar | cliente | que não vai ser feito. Numa entrega com a transferência recebida, que a equipa entra em contacto para a devolução (sem prometer o valor: n.º 3) |
| transferência recebida (entrega por entregar) | cliente | o T08: está confirmado e será entregue na data e hora combinadas; a morada, os produtos, a taxa e o valor pago |
| prazo da transferência passou (entrega) | cliente | o T15: o pedido foi cancelado por falta de pagamento |

⚠️ **A fila única vai escrita** (§2). Quem chega para levantar entra na fila de
atendimento, por ordem de chegada, com ou sem encomenda confirmada. A hora do
email é a hora em que o pedido está pronto, não uma vez à frente na fila — e o
email não promete o contrário.

Os emails gravam-se na mesma instrução que muda o pedido, e só depois se enviam
(`base-de-dados.md` › Os emails por enviar): um email nunca sai de uma mudança
que não ficou gravada. Os lembretes à loja, que não mudam estado, gravam-se na
instrução da tarefa que os decide.

### O emissor da fila (#119, etapa 1)

`enviarEmailsPendentes({ agora, limite })` entrega um email de cada vez ao Resend,
com o logótipo embutido, até 10 por volta. `enviarDepois()` usa `after()` do Next:
chama-se **depois da transação bem-sucedida**, na ação que acabou de pôr emails na
fila. **Ligado desde 26/11** na compra, no aceite e na recusa da proposta e nas
decisões do painel e do balcão (responder, confirmar, reagendar, cancelar). O
ecrã dos falhados é do painel (Loja › Emails que não saíram, `painel-gerente.md`).

**A recuperação horária independente de visitas** está em `/api/tarefas/emails`
(#149), **desligada por defeito**. Reutiliza o emissor e recupera também o caso
de morte depois do commit e antes do `after()`. A cadência pode acrescentar
cerca de uma hora entre tentativas; preserva os mínimos, as cinco tentativas e
as 24 h. A exceção à regra da base dormir e a ativação com alerta operacional
exigem revisão (`recuperacao-emails.md`). **Antes de enviar, a mesma volta
expira e lembra** (`prepararTarefaHoraria`, num lote só): a limpeza do
`limparExpirados` e os `lembrete-loja` devidos, para o que isso põe na fila
sair logo nessa volta. Se essa preparação falhar, a fila sai na mesma, mas a
volta responde 503 (`preparacao-falhou`).

⚠️ **Bloqueador do lançamento, já não de ligar:** até a recuperação estar
ativada, com um 503 e sem mais ações a linha pode chegar a
`idempotencia-expirada` sem ter sido repetida. Enquanto o site está em modo de
teste, todos os emails vão para a caixa de ensaio, e o risco é só de ensaio;
**a loja não abre sem a recuperação do #149 ativada e confirmada** — testes da
rota não provam agendamento real. Antes do lançamento, confirmar na Vercel
`RESEND_API_KEY`, `EMAIL_REMETENTE` e `EMAILS_SO_PARA` (vazia em Production,
para os emails chegarem aos destinatários gravados). A existência da integração
ou do domínio verificado não confirma estas variáveis.

**O modo de teste prende os envios** (`executar.ts`): com `LOJA_EM_TESTE=1`, sem
`EMAILS_SO_PARA` válida o emissor não consulta nem envia, também em produção.

**O corte da fila** (`CORTE_DA_FILA`, `emissor.ts`): o #139 gravou emails na fila
antes de haver quem os enviasse. As linhas criadas antes do corte ficam
`saltado: anterior-ao-emissor`, com as tentativas no máximo e sem chegar ao Resend.

Uma reserva condicional incrementa `tentativas` e grava `ultima_tentativa_em`;
só quem a recebe envia. A conclusão confere a tentativa, para um processo antigo
não concluir uma reserva nova. O cabeçalho `Idempotency-Key` leva o UUID da fila;
o Resend guarda-o **24 horas**. Depois de uma tentativa, se passaram 24 horas desde
a criação da linha, o emissor bloqueia novas tentativas com `idempotencia-expirada`:
é conservador porque o esquema não guarda o instante do primeiro envio. Exige
reconciliação manual antes de qualquer reenvio. Uma repetição com conteúdo alterado
pode receber 409 do Resend; fica falhada definitivamente, sem trocar a chave.

O destinatário é sempre o gravado na fila (salvo o redirecionamento de ensaio).
O pedido é lido como está agora, com nomes, detalhes, preços e totais gravados;
não se consulta o catálogo para refazer dinheiro. **A língua é sempre PT**, porque
o pedido ainda não guarda a língua. Nome, morada e contactos da casa vêm da mesma
fonte do site (`casa.json`): esses campos ainda não existem na tabela `casa`, que
só guarda configuração. O remetente é «Confeitaria Damira» com `REMETENTE_PEDIDOS` (`EMAIL_REMETENTE`,
ou o remetente de teste já existente);
responder a um email da loja abre uma resposta ao cliente; responder a um do
cliente abre uma resposta ao email público da casa, em vez do endereço técnico.

Um `lembrete-loja` cujo pedido já não está `por-confirmar` é saltado:
`ultimo_erro = 'saltado: lembrete-sem-espera'`, tentativas no máximo, enviado nulo.
Para o mesmo pedido e destinatário, o recibo inicial tem prioridade; as
restantes linhas seguem `criado_em, id`. Uma só se reserva quando as anteriores
saíram ou ficaram definitivamente falhadas. A seleção ignora as bloqueadas por
antecessores reservados ou à espera de nova tentativa, sem ocultar outros pedidos. Assim duas
voltas ou uma espera de nova tentativa não invertem os envios.
O recibo `criado-por-confirmar-cliente` segue mesmo que o pedido tenha mudado:
documenta o envio inicial; o novo estado tem o seu próprio email na fila.
**Até o emissor passar a escrever a proposta, `resposta-cliente` fica pendente sem
gastar tentativas** e não ocupa o limite da volta. O #139 já grava as propostas; ao
ligá-las, juntar a credencial de proposta (`caminhoDaProposta` e `PROPOSTA_SEGREDO`),
`precoDaProposta` e os critérios de saltar (estado, proposta mais recente, prazo).
Os restantes modelos usam os dados disponíveis; se faltar um dado obrigatório,
ficam falhados com `dados-do-modelo`, nunca saem incompletos. Os de reagendamento
levam a hora de antes do reagendamento (`reagendadoDe`, `0015`), e não a hora pedida
antes de uma proposta (`levantamentoAnteriorEm`, que só vai no T04); um pedido
reagendado antes da `0015` não a tem, e o email falha em vez de a inventar. Como a
proposta, escrevem-se com o pedido como está agora: o de um reagendamento que outro
mais novo ultrapassou sai como `saltado: reagendamento-substituido`, e o de um pedido
que já não está por levantar como `saltado: reagendamento-fechado`. O texto de
cancelamento depende de `canceladoPor`: a recusa pelo link grava `cliente` (#139), e
o cancelar do painel grava a iniciativa indicada pela equipa (ver «Desistir,
cancelar e alterar»).

A integração: o helper chama-se depois de criar com sucesso e depois de cada
decisão que pode gravar emails. Uma repetição idempotente chama-o para escoar a
fila, sem inserir emails outra vez. A limpeza dos expirados corre à boleia das
leituras da fronteira e não o chama: o email dela sai no envio seguinte (o próprio
`criarPedido` limpa antes de criar) ou na volta horária do #149.

## O levantamento

`levantamentoEm`: o dia e a hora escolhidos no calendário. Guarda-se em UTC,
mostra-se em hora de Lisboa, e **valida-se no servidor** contra as regras de
`horarios.md` no momento em que o pedido é criado — o calendário no browser é
uma ajuda, não uma garantia. O levantamento é na loja, na data e hora do email
de confirmação (§2).

Um pedido `por-confirmar`, `a-aguardar-aceite` ou `confirmado` **ocupa** a vaga
e as quantidades; se for cancelado ou expirar, liberta-as, na mesma transação que muda o estado (ver
`robustez.md`).

⚠️ **Um pedido `entregue` continua a ocupar a vaga** (decidido a 05/10): gastou a
capacidade daquela hora, e o «desfazer» — que o devolve a `confirmado` — nunca
pode esbarrar no limite. Só `cancelado` e `expirado` libertam.

«Levantam hoje», no balcão, é o dia de levantamento em hora de Lisboa — **não** o
dia em que o pedido entrou. O que tem de **começar a ser feito** hoje é outra
lista (ver `painel-balcao.md`). Os `por-confirmar` e os `a-aguardar-aceite`
não entram nas listas da cozinha: não se começa um bolo que ainda não está
confirmado.

**Quem não levanta à hora:** a casa guarda a encomenda até ao fecho desse dia,
se a puder conservar (§5). É conduta da casa; o site não muda o pedido sozinho
por isso — nem a `entregue`, nem a `cancelado`. Como aparece no painel: (em
aberto: ver n.º 5).

## Desistir, cancelar e alterar — por contacto com a casa

⚠️ **O cliente não cancela nem altera nada pelo site** (§4; decidido a 11/11).
Contacta a casa pelo telefone, e **a equipa regista no painel** o que se
combinou. O cancelamento pelo cliente com sessão e o interruptor «Aceitar
cancelamentos pelo site», do desenho anterior, saem do contrato; ficam como
ideia adiada.

O que a política diz, e o que o site faz com isso:

- **Desistir de um pedido à espera** (§4): sem custos, enquanto aguarda a
  resposta da casa ou o aceite do cliente. O cliente liga e a equipa regista
  `por-confirmar → cancelado` ou `a-aguardar-aceite → cancelado`, com
  `canceladoPor = cliente`. Nunca tem talão, e não imprime nada.
- **Cancelar um pedido confirmado, com pelo menos 24 horas** até à hora de
  levantamento ou de entrega acordada (§4): **sem custos**. Numa entrega com
  intervalo, conta o **início** do intervalo. Exatamente 24 h ainda é «pelo
  menos 24 h». Se a entrega já estava paga, a casa devolve tudo (em aberto: ver
  n.º 3).
- **Com menos de 24 horas** (§4): o cliente liga na mesma, e a casa avalia caso
  a caso. O site não decide nem bloqueia: mostra à equipa quanto faltava, e
  deixa a equipa cancelar. Numa entrega já paga, a devolução pode ser parcial,
  e a casa explica por escrito o que retém (em aberto: ver n.º 3).
- **Alterar** (§4): sujeito à disponibilidade e ao estado de preparação. A equipa
  regista o que combinou com o cliente em «Editar um pedido».
- **A casa não pode cumprir** (§6): propõe uma alternativa, e qualquer alteração
  depende do aceite do cliente. A equipa regista na edição o que o cliente aceitou
  por contacto. Sem alternativa, ou se o cliente a recusar, cancela-se sem custos (`canceladoPor = loja`) e devolve-se tudo o que foi pago.

⚠️ **As 24 horas contam-se em instantes**, como as 48 (ver «Expirar às 48
horas»). Exemplo: um levantamento a 25/10/2026 às 18h00 de Lisboa (inverno)
cancela-se sem custos até **24/10 às 19h00** de Lisboa (verão), e não às 18h00.
A hora que conta para as 24 h — a do telefonema ou a do registo: (em aberto:
ver n.º 7).

⚠️ **O limite de cancelar já não é o início da produção.** Era o do desenho
anterior (`horarios.md`). A política escolheu 24 horas, mesmo para um bolo que
começa a ser feito três dias antes (em aberto: ver n.º 4). O início da produção
continua a servir para «Produzir hoje» e para a urgência do «Por confirmar».

**Quem regista.** O balcão e a gerente cancelam e recusam com a mesma ação
(`cancelarPedido`). A equipa revê o resumo e indica a iniciativa: `cliente` quando foi o
cliente a pedir, `loja` quando a casa decidiu. O pedido guarda-a em
`canceladoPor`, com o instante em `canceladoEm`. ⚠️ Com o balcão a cancelar,
o antigo valor `gerente` atribuiria a decisão à pessoa errada. **Os pedidos
antigos gravados com `gerente` leem-se como `loja`** até a migração `0027`
os reescrever, depois do deploy da `0026` (`base-de-dados.md`). O papel de quem regista vem da sessão e verifica-se no servidor
(`src/lib/dados/papeis.ts`).

Nos pedidos a pagar na loja ou por transferência, a mesma instrução muda o
estado, liberta a vaga (num levantamento) e as quantidades reservadas,
acrescenta o registo e põe o email ao cliente na fila.
**Recusar é a loja cancelar um pedido que nunca confirmou.** É a regra de
`eRecusa`: iniciativa `loja`, pagamento na loja ou por transferência, sem
`confirmadoEm` (`por-confirmar` ou `a-aguardar-aceite`). Fica `cancelado`,
com `canceladoPor = loja`, e sai o T16. A instrução decide com o pedido como o
encontra: se entretanto foi confirmado, sai o T12. Com iniciativa `cliente`,
sai o T11, mesmo que o pedido ainda esperasse confirmação.

**Por falta de pagamento**, qualquer pessoa da equipa usa `cancelarSemPagamento`
nas condições de «O orçamento e o aceite». A iniciativa é `loja` e o cliente
recebe o T15. ⚠️ **Cancelar um pedido já pago continua a ser só da
gerente**: pago online (há dinheiro do Stripe a devolver) ou uma entrega com a
transferência marcada (há uma transferência a devolver, por escrito, §4). O pagamento online dorme e os
textos T11, T12 e T16 são dos pedidos a pagar na loja ou por transferência.

⚠️ **Cancelar não é só mudar um estado.** Se o pedido já tinha talão, a
cozinha ainda tem a ordem para o preparar. Seja quem for a pedir, o balcão é
avisado como num pedido novo — som, aviso «CANCELADO DAM-…» e talão de cancelamento (ver
`impressao.md`). Um cancelamento que só existe na base de dados é um bolo feito
para ninguém.

## Reembolsos (pagamento online)

Sem pagamento online não há dinheiro do Stripe a devolver, e o painel não mostra
o botão de reembolsar. (Devolver uma transferência é outra coisa: em aberto, ver
n.º 3.) O desenho fica para quando voltar: o pedido guarda **cada reembolso**
(`reembolsos`) com o valor, o estado (`pendente`, `concluido`, `falhado`),
quando foi pedido, e o estado e o motivo como o Stripe os deu; o
`reembolsadoCent` é a soma dos `concluido`; um `falhado` aparece em «Precisa de
atenção». Os cinco estados do Stripe e as transições estão no `pagamentos.md` e
no histórico deste ficheiro.

## Mudar o levantamento

O balcão ou a gerente muda o dia e a hora **dentro da edição**, depois de os
combinar com o cliente. Fechar um dia não autoriza a casa a impor outra hora
(§6). Num levantamento, a loja tem de estar aberta à nova hora de Lisboa e
tem de haver vaga. A hora valida-se com o motor do calendário (`horarios.md`).
Ao mudar, a mesma instrução liberta a vaga antiga e ocupa a nova. Numa entrega
não há vaga de levantamento a mover. Se houver intervalo, o fim (`entrega_ate`)
acompanha o início, com a mesma duração. O intervalo
inteiro tem de caber entre as 7h00 e as 19h00 do mesmo dia de Lisboa.
O pedido guarda o instante da mudança (`reagendadoEm`) e a hora anterior
(`reagendadoDe`). Manter a hora e mudar só as linhas não conta como
reagendamento. Sem qualquer mudança, não há escrita, registo nem aviso.

**Editar e responder têm efeitos diferentes.** Editar a hora combinada de um
`por-confirmar` conserva o estado e o prazo. Se a gerente **propõe** uma hora
em «Responder», o pedido passa a `a-aguardar-aceite` e o cliente aceita pelo
link (ver «O aceite do cliente»). Num `confirmado`, a edição regista o acordo
por contacto. Propor ao cliente uma alteração que ele ainda não aceitou
continua em aberto (n.º 9).

Mesmo que só mude a hora, vale a regra de email da edição abaixo. As novas
ações deixam de pôr na fila o T09 (`reagendado-cliente`) e o
`reagendado-loja`. **Os dois modelos continuam válidos para os emails já na
fila**, com a hora anterior e as regras do emissor.

## Editar um pedido

A equipa toda, balcão e gerente, pode editar um `por-confirmar` ou um
`confirmado`. O cliente contacta a casa e nunca edita pelo site. Pode mudar-se
a quantidade de uma linha, tirar produtos, juntar produtos do catálogo com as
suas variantes, opções e extras, e mudar o dia e a hora do levantamento ou o
dia e o intervalo da entrega. A morada determina a distância e a taxa, por
isso fica fora da edição, tal como os dados e as notas do cliente e os preços.

**Editar conserva o estado.** Um `por-confirmar` mantém o mesmo `expiraEm`,
mesmo que se retire a última linha por orçar. A partir de `expiraEm` já conta
como expirado, mesmo que a limpeza ainda não tenha corrido. Um `a-aguardar-aceite` tem uma
proposta em circulação e só se revê em «Responder» (n.º 15). Também não se
editam pedidos `pago` do Stripe, `entregue`, `cancelado` ou `expirado`.

**Linhas e dinheiro.** O browser manda os ids e as quantidades. O servidor
calcula os valores em cêntimos inteiros:

- Uma linha que já estava no pedido conserva o preço unitário gravado, mesmo
  que mude a quantidade. Uma linha nova leva o preço de hoje, com as escolhas
  validadas no catálogo. O servidor refaz o desconto sobre o subtotal conhecido
  com a percentagem gravada no pedido (ver n.º 13 para as linhas novas).
- Um produto sob orçamento pode ser retirado, mas não acrescentado: fixar um
  preço cabe à gerente em «Responder». Um produto ao quilo encomendado à
  unidade tem preço por kg, mas o total da linha fica `null`. Pesa-se na loja.
- A taxa de entrega fica a gravada. Se os produtos atingirem os 200 € com taxa
  ou descerem abaixo desse valor com taxa zero, o painel avisa a equipa. Só a
  gerente pode rever a taxa. Numa entrega já paga por transferência, o acerto
  da diferença está em aberto (n.º 12).

**O que avisa e o que impede guardar.** O mínimo e o múltiplo de cada produto
são obrigatórios. Já o mínimo da loja e os 20 € em produtos para entregar dão
aviso: a equipa pode guardar o que combinou com o cliente. Também avisam o
tempo de produção insuficiente, os dias sem encomenda do produto e o produto
esgotado. A loja está a assumir que consegue preparar o pedido.

⚠️ **Loja fechada bloqueia o levantamento.** A hora nova segue «Mudar o
levantamento». As vagas e os limites gravados de quantidades bloqueiam **na
base de dados**: os contadores recebem a diferença entre as linhas e os dias
de antes e de depois. Os mesmos `CHECK` impedem ultrapassar a capacidade,
mesmo quando dois pedidos disputam a última vaga (n.º 14).

**A versão do pedido.** `versao` é um inteiro que a base de dados incrementa
por gatilho em **cada escrita no pedido**, mesmo que venha de outra ação do
painel. É independente da versão do link da proposta. A equipa revê o resumo
e indica a iniciativa. O ecrã manda numa só chamada a alteração, a iniciativa
(`cliente` ou `loja`) e a `versao` que leu. O servidor verifica o papel da
sessão e condiciona a escrita a essa versão. Se o pedido já mudou, devolve
`pedido-mudou` com a mensagem
«Este pedido mudou enquanto o editava. Abra-o outra vez.»
Duas edições da mesma versão dão uma só alteração, sem efeitos da outra.

**O registo.** Em `registo_pedidos` só se acrescentam linhas. Nunca se alteram
nem se apagam. O pedido não ganha colunas de «quem»: `canceladoPor` continua
a dizer de quem partiu a decisão. O histórico guarda onde foi registada. Cada edição aparece no cartão, no histórico da gerente, no arquivo e no talão como «Editado no balcão» ou «Editado pela gerente», seguido da iniciativa. Os cancelamentos e recusas usam o mesmo papel e a respetiva iniciativa. Desde a 0027 (18/12) o registo guarda também quem confirmou e quem mandou a proposta («Confirmado no balcão», «Confirmado pela gerente», «Proposta enviada pela gerente»), sem iniciativa: aparece no cartão, no histórico e no arquivo, e **não vai no talão** (pedido de 18/12). Os pedidos confirmados antes disso não têm autor. Mudar a data de uma entrega respeita os dias em que há entregas. O registo da sessão identifica o papel, sem identificar individualmente a pessoa.

| Coluna | O que guarda |
|---|---|
| `pedido_id` | o pedido a que pertence a ação |
| `acao` | `editado`, `cancelado`, `recusado` ou `cancelado-sem-pagamento` |
| `iniciativa` | `cliente` ou `loja`. Por falta de pagamento grava-se sempre `loja` |
| `papel` | obrigatório, `funcionario` (balcão) ou `gerente`, da sessão |
| `sessao_id` | obrigatório, o id da sessão em que se registou a ação |
| `dispositivo` | uma cópia do nome do aparelho nessa sessão, por exemplo «iPad · Safari» |
| `em` | o instante da ação, dado pelo `agora` do contexto do painel (numa edição, sobe pelo menos um milissegundo em relação à edição anterior) |
| `antes`, `depois` | numa edição, as linhas, a data e hora (com o fim do intervalo numa entrega) e o total antes e depois |

⚠️ O servidor tira da sessão o papel, o id e o nome do aparelho. As sessões
apagam-se quando expiram ou se terminam. A linha de registo sobrevive com a
cópia do nome para se poder ler no histórico onde se fez a alteração.

**O que sai de uma edição.** Uma única instrução SQL muda o pedido e as linhas,
acerta os contadores, acrescenta o registo e grava os efeitos devidos. Se a
versão ou um limite impedir a escrita, nada disso fica gravado.

- Num `confirmado`, entra na fila **um T17 ao cliente** (`alterado-cliente`),
  com o pedido inteiro como ficou e o que mudou, mesmo que só tenha mudado a
  hora. O envio é pedido depois de a escrita ficar gravada.
- Num `por-confirmar`, **nenhum email nem talão**. A confirmação ou a proposta
  seguinte já leva o pedido atualizado. «Conforme combinado» seria falso nesta
  fase, e o `modelos.ts` também recusa o T17 com preços por fixar.
- Se o `confirmado` **já tinha talão**, o balcão recebe som, aviso
  «ALTERADO DAM-…» e um talão marcado «ALTERADO», com o pedido inteiro, o que
  mudou, a iniciativa e o aparelho do registo. A equipa substitui o anterior
  no quadro. Se ainda não tinha talão, imprime o talão normal já com a versão
  nova: é a primeira ordem à cozinha.

## Avisos tratados

«Precisa de atenção» mostra factos — está por confirmar, parece duplicado, o
dia fechou —, e os factos não se apagam. O que a gerente decide guarda-se em
`avisosTratados` (`possivel-duplicado`, `dia-fechado`; e, no pagamento online,
`chegou-tarde` e `reembolso-falhado`), e um aviso tratado sai da lista. Num
duplicado, basta um dos dois estar tratado.

O `por-confirmar` e o `a-aguardar-aceite` não são avisos que se deem por
tratados: saem da lista quando o pedido muda de estado — é confirmado, aceite,
cancelado ou expira —, e só assim.

## O que nunca se guarda, e o que nunca se apaga

- **Dados de cartão: nunca.**
- **Pedidos: nunca se apagam.** Um cancelado, recusado ou expirado é um dado dos
  relatórios que vêm a seguir.

## Em aberto

Nada daqui é regra. Cada ponto tem a pergunta, um exemplo, **a nossa proposta**
(dos programadores, não uma decisão) e quem decide. No corpo do contrato, a
regra que depende de um destes pontos remete para ele.

1. **Um pedido para antes das 48 h.** *Exemplo:* pedido hoje às 10h00 para
   amanhã às 11h00; com 48 h, expirava depois da hora de levantamento — e a
   casa podia confirmá-lo quando já não havia tempo de o fazer. *Proposta
   nossa:* `expiraEm` é o mais cedo entre `criadoEm + 48 h` e a hora em que a
   produção teria de começar; a página diz ao cliente até quando tem resposta.
   *Decide:* Andreia.
2. ✅ **Decidido pela Andreia a 25/11: 24 horas**, a contar da proposta; passado
   isso, expira com `sem-aceite-do-cliente`. O texto abaixo fica como registo.
   **Quanto tempo vale uma resposta à espera do aceite?** As 48 h são da
   resposta da casa; a política não diz quanto tempo o cliente tem para aceitar
   um orçamento — nem, fora das entregas, um preço ou uma hora nova. *Exemplo:*
   a casa envia o orçamento às 47 h e o cliente não responde — a vaga fica
   ocupada até quando? *Proposta nossa:* 48 h desde o envio, com o mesmo teto do
   n.º 1, escrito no email; passado isso o pedido expira com
   `sem-aceite-do-cliente` (a transição, a causa e o prazo são propostas). *Decide:*
   Andreia.
3. **O que o site regista do dinheiro.** *Exemplo:* uma entrega aceite; a
   transferência chega três dias depois — onde fica isso? *Proposta nossa,
   mínima:* levantamento — nada: paga-se na caixa da loja, e há um toque em
   `entregue`; ao quilo — só a nota «valor indicativo» na página, no email, no
   talão e no painel, sem registar peso (o aviso no email acima já é obrigatório; falta fechar
   os restantes registos); devolução de
   uma transferência — uma nota com o valor e o motivo ao cancelar (a política
   pede a decisão por escrito, §4). Nada de livro de pagamentos nem de registo
   de pesos. *Decide:* Gonçalo. **Já decidido e retirado** (Andreia, 12/11):
   numa entrega, qualquer pessoa da equipa marca «transferência recebida» e
   cancela por falta de pagamento (ver «O orçamento e o aceite»).

   ⚠️ **Por confirmar com a Andreia:** ela escreveu que queria «uniformizar as
   encomendas sob orçamento e os pedidos com entrega». Lemos: as duas esperam
   juntas em «Por confirmar» e seguem as mesmas regras de quem marca e de quem
   cancela; um levantamento sob orçamento **continua a pagar-se na loja**, como
   diz o §2. Se ela queria dizer que também se paga antes, por transferência,
   muda o `modoPagamento` desse pedido e o «cancelar por falta de pagamento»
   passa a valer para ele.
4. **Cancelar sem custos a 24 h um bolo que começou a ser feito 3 dias antes.**
   É um risco que o texto da política aceita. *Exemplo:* um bolo de três dias
   para sábado, cancelado na sexta de manhã. *Proposta nossa:* o site não o
   impede, e mostra à equipa quanto faltava. *Decide:* Andreia (confirmar que
   aceita). **Já decidido e retirado** (Andreia, 12/11): a cozinha prepara uma
   entrega sem esperar pela transferência.
5. **Não levantado.** *Exemplo:* um pedido para as 11h00 que ninguém levantou
   até ao fecho. *Proposta nossa:* não ganha estado; continua `confirmado` e
   aparece em «Precisa de atenção» no dia seguinte, para a casa decidir.
   *Decide:* Gonçalo.
6. ✅ **Decidido a 9/12 com a Andreia: há edição.** A equipa altera o próprio
   pedido (ver [«Editar um pedido»](#editar-um-pedido)).
7. **A hora do contacto no cancelamento.** *Exemplo:* o cliente liga a 25 h do
   levantamento e a equipa só o regista no painel a 23 h. *Proposta nossa:* a
   equipa regista a hora em que o cliente contactou, e é essa que conta para as
   24 h. *Decide:* Gonçalo.
8. ~~**A entrega: um valor mínimo de encomenda para entregar?**~~ **Respondida
   a 30/11: não há.** A gerente vê o cesto antes de orçamentar, e pode recusar.

   Já respondidas e retiradas: como se paga uma entrega (por transferência,
   depois do orçamento, §3), quem confirma (decidido a 11/11), quando é preciso
   o aceite do cliente (decidido a 11/11; ver «O aceite do cliente») e se há
   sinal para quem não aparece (não há, §2). E, a 29/11, a zona, o custo, os
   dias e as horas, quantas por dia, quem entrega e o prazo da transferência
   (ver «Entrega ao domicílio» › O que a casa decidiu).

9. **Propor uma alteração a um pedido já confirmado.** O cliente tem de aceitar
   qualquer preço ou hora que ainda não viu. A edição só regista alterações
   já aceites por contacto; não impõe alternativas. *Proposta nossa:* definir,
   antes de implementar propostas pelo site, o estado durante a espera, a
   reserva de capacidade, o prazo e os avisos à cozinha, que já recebeu talão.
   *Decide:* Gonçalo, com revisão do Sobral no contrato.
10. **Valor inicial da caixa em produtos novos.** O #117 cria-os com a caixa
    desligada; a inicialização dos existentes não decide esse caso. *Proposta
    nossa:* ao criar, aplicar a regra de «nenhuma variante com preço», sem
    alterar escolhas posteriores da gerente. *Decide:* Gonçalo. Uma linha sem
    preço exige sempre confirmação, mesmo que a caixa esteja desligada ou
    existam outras variantes com preço.
11. ~~**Lembretes e execução sem visitas.**~~ **Decidido a 28/11 (Tomás):**
    lembretes às 24 h e às 40 h, gravados pela tarefa horária que também
    materializa as expirações, dentro da exceção à regra de a base dormir já
    aceite para ela (`recuperacao-emails.md`). O prazo efetivo continua
    exatamente em `expiraEm`; a tarefa não o prolonga.

12. **Diferença numa entrega já paga por transferência.** *Proposta:* o cartão
    e o talão mostram a diferença a acertar (por exemplo, +12,00 €). A casa
    acerta-a com o cliente, sem registar movimentos de dinheiro no site
    (ver n.º 3). *Decide:* Gonçalo.
13. **Desconto nas linhas novas.** *Proposta:* num pedido feito com 10 %, a
    percentagem gravada aplica-se também aos produtos acrescentados, mesmo
    depois de acabar a campanha. *Decide:* Andreia.
14. **Passar o limite do dia ao editar.** *Proposta:* recusar a edição. Se a
    cozinha tiver capacidade, a gerente sobe o limite em Horários e a equipa
    volta a tentar. *Decide:* Gonçalo.
15. **Editar um `a-aguardar-aceite`.** *Proposta:* por agora, a equipa deixa o
    pedido fora da edição. A gerente pode rever a proposta em «Responder»,
    invalidando o link anterior. *Decide:* Gonçalo.

## Impactos na base de dados — revisão e migração próprias

Este contrato não contém uma migração. A implementação da base de dados é da
área do Sobral e exige a revisão dele quando preparada pelo Gonçalo. Depois de
aprovado o contrato, o PR próprio do esquema deve explicitar:

- Os novos estados e modos de pagamento, conservando os do Stripe; os campos
  `confirmadoEm`, `expiraEm`, `aceiteEm` e a causa da expiração; preços de linhas
  ainda por orçar, morada, custo e fim do intervalo da entrega; o registo
  da alteração acordada e a credencial do aceite.
- `confirmadoEm` grava-se também quando o pedido nasce confirmado e quando o
  cliente aceita. O aceite refere os preços e a hora que o cliente viu: uma
  resposta alterada não pode ser aceite através de uma versão anterior.
- O `CHECK pedidos_pago_em` atual equipara ter `pagoEm` a estar `pago`,
  `entregue` ou `cancelado`. Deixa de servir: cancelar antes de pagar e entregar
  fora do Stripe têm de ser possíveis. A nova restrição preserva a garantia
  dos pedidos pagos pelo Stripe e os seus dados históricos; não se resolve
  apagando a validação. O significado de `pagoEm` fora do Stripe e o registo
  das devoluções dependem do n.º 3 e fecham-se antes da migração.
- A transferência recebida de uma entrega: **quando e quem** a marcou (decidido
  a 12/11). Os dois juntos ou nenhum, e só num pedido com `modoPagamento =
  transferencia`. O registo distingue o cancelamento por falta de pagamento
  do cancelamento normal, também disponível no balcão.
- A `versao` do pedido e o respetivo gatilho, a tabela `registo_pedidos` e a
  iniciativa `loja`, com a leitura compatível dos pedidos antigos até à limpeza.
- As transições, a reserva/libertação dos contadores e a gravação dos emails
  são atómicas. A criação já em `confirmado` produz igualmente um único aviso,
  email e pedido de impressão; não depende de uma transição posterior.
- Os campos das propostas em aberto só entram na migração depois de a regra
  ser decidida. Um nome neste documento não autoriza implementar uma proposta
  como se estivesse aprovada.
