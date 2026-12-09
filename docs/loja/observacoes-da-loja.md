# Observações da gerente ao responder a encomendas

Pedido de 30/11/2026: a gerente pode escrever observações opcionais ao confirmar
uma encomenda ou enviar uma proposta, para qualquer produto. O texto fica na
base de dados, segue no email ao cliente e aparece na página da proposta, por
baixo do total (decidido a 06/12: o cliente aceita na página, e uma nota como «o
preço inclui a decoração» é uma condição da proposta).

## Contrato decidido

- Campo `observacoesDaLoja`, separado de `observacoes` (que pertence ao cliente).
- Texto simples, até 1000 caracteres depois de retirar espaços nas pontas;
  preservam-se parágrafos. Vazio equivale a `null`.
- Na entrada `EsquemaResposta`, campo ausente mantém o texto existente; `null`
  ou texto vazio retira-o. Só a gerente o pode fornecer, mesmo ao confirmar
  sem alterar preços. O balcão continua a confirmar sem escrever mensagens.
- Num `por-confirmar`, só escrever uma nota informativa confirma normalmente,
  desde que o pedido tenha todos os preços e a hora não mude. Condições que
  alterem dinheiro ou levantamento usam os respetivos campos, nunca só o texto.
- Num `a-aguardar-aceite`, alterar ou apagar a nota revê a proposta: sobe
  `propostaVersao`, muda `propostaEm`, renova o prazo segundo as regras existentes
  e invalida o link anterior. Reenviar a mesma nota sem outra alteração é recusado.
- A última mensagem acompanha o pedido depois da confirmação e é consultável
  no painel, sem substituir as notas do cliente. Esta funcionalidade não é um
  histórico de mensagens nem permite editar notas de pedidos já confirmados.

## Decisões de 06/12 (revisão do Sobral, respostas do Gonçalo)

- A nota aparece **na página da proposta**, por baixo do total.
- Num `por-confirmar`, a nota confirma sem aceite. Para não servir de atalho a
  uma troca que o cliente não aceitou, o painel diz por baixo do campo: «Para
  mudar o que o cliente pediu, envie uma proposta». Não há botão «enviar como
  proposta» só com a nota.
- O botão inativo de uma proposta à espera diz o que se pode mudar: «Altere o
  preço, a hora, a taxa ou as observações para rever» (sem a taxa num
  levantamento).
- **A nota não vai no talão**: é para o cliente, não para a cozinha.

## Como está ligado (09/12)

- **Esquema** num PR só (#258): `pedidos.observacoes_da_loja`, `text` nulo, com
  `CHECK pedidos_observacoes_da_loja` (não em branco, até 1000 caracteres).
- **Gravar:** `observacoesDaLoja` passa de `EsquemaResposta` a `planearResposta`
  e grava-se no mesmo `UPDATE` condicional da confirmação e da proposta, com o
  email na fila na mesma instrução. Saiu a recusa transitória da fonte BD.
- **Ler:** `lerPedidos` devolve-a; um pedido novo nasce com `null` nas duas
  fontes.
- **Emails:** `resposta-cliente`, `confirmado-cliente` e `aceite-cliente` (também
  os de entrega) levam o bloco «Observações da loja» / «Notes from the shop»,
  depois do total. Sem nota, o parágrafo inteiro sai e o email fica igual ao de
  antes. A nota entra como valor, numa só passagem: HTML e chavetas que a
  gerente escreva ficam texto. Os emails da loja não a levam.
- **Página da proposta:** a nota por baixo do total, com os parágrafos.

## Provas

- Os testes do contrato correm nas duas fontes (JSON e PGlite).
- Na BD: a nota grava-se com a confirmação e põe um só email na fila; rever só
  a nota sobe a versão e põe outra proposta na fila (a antiga sai como
  `proposta-substituida`); apagá-la grava `null`; duas respostas ao mesmo tempo
  gravam uma nota, uma versão e um email; uma resposta fora do prazo não grava
  nada.
- Nos emails: PT e EN, com e sem nota, parágrafos, HTML e marcadores escritos
  pela gerente, entrega, e o emissor a levar a nota como o pedido a tem agora.

## Capturas

Capturas do componente implementado, com dados fictícios. O exemplo de
confirmação usa um bolo de chocolate com preço conhecido; o de proposta usa o
bolo personalizado com o preço a fixar. A fixture de confirmação usada só no
servidor local de capturas não faz parte do PR. ⚠️ São de 30/11: ainda não
têm a linha «Para mudar o que o cliente pediu, envie uma proposta».

| Situação | Captura |
| --- | --- |
| Confirmar, desktop de 1440 px | [Ver](observacoes-da-loja/01-confirmar-desktop.png) |
| Enviar proposta, desktop de 1440 px | [Ver](observacoes-da-loja/02-proposta-desktop.png) |
| Confirmar, telemóvel de 390 px | [Ver](observacoes-da-loja/03-confirmar-telemovel.png) |
| Enviar proposta, telemóvel de 390 px | [Ver](observacoes-da-loja/04-proposta-telemovel.png) |
| Confirmar, tablet de 768 px | [Ver](observacoes-da-loja/05-confirmar-tablet.png) |
