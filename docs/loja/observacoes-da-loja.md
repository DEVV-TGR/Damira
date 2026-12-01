# Observações da gerente ao responder a encomendas

Pedido de 30/11/2026: a gerente pode escrever observações opcionais ao confirmar
uma encomenda ou enviar uma proposta, para qualquer produto. O texto fica na
base de dados e segue no email ao cliente. Não se pediu que aparecesse na página
pública da proposta.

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

## Implementado neste PR — Gonçalo

- `Responder`: campo «Observações para o cliente (opcional)», indicação de que
  vai no email, contagem, limite e bloqueio durante o envio. Campo controlado;
  uma recusa do servidor mantém o texto. Reabrir lê a nota recebida do servidor.
- `PedidoCartao`: consulta da mensagem sob «Observações da loja para o cliente»,
  com parágrafos e quebra de palavras longas.
- Contrato em `tipos.ts`, plano comum em `regras.ts` e implementação provisória
  em `json-painel.ts`, sem migração nem alterações às tabelas.
- Testes da validação, permissões, confirmação, revisão e remoção da nota.
- Proteção transitória em `bd-painel-pedidos.ts`: se vier o campo, a BD devolve
  `indisponivel` (ou `sem-permissao` para o balcão), sem mudar o pedido nem criar
  emails. **Não retirar antes de a gravação e o emissor estarem ligados.**

**Estado: preparação de frontend e contrato. Não está funcional com a BD nem
com emails reais. O PR fica em rascunho até a integração do Sobral.** Os prints
usam dados fictícios e a fonte JSON em memória; não provam persistência em BD
nem envio de emails. Sem o campo, os fluxos anteriores continuam a funcionar.

## Por implementar — Sobral

### 1. Migração própria e leitura

Criar um PR só de esquema, como exige `base-de-dados.md`:

- `pedidos.observacoes_da_loja`, `text` nullable, sem preencher dados existentes;
- limite de 1000 caracteres também na BD (compatível com a validação do servidor);
- campo correspondente em `src/db/esquema.ts`;
- ler em `lerPedidos` (`bd-pedidos.ts`) e devolver `observacoesDaLoja`, incluindo
  na confirmação e na releitura; atualizar o montador dos testes da BD;
- não alterar o catálogo nem dados da gerente; antes de migrar `production`,
  criar o ramo de segurança previsto nas regras do projeto.

A propriedade do pedido é opcional neste PR para aceitar leituras antigas.
Depois de todas as fontes e fixtures terem o campo, pode passar a nullable
obrigatória. Ausência continua a ser tratada como `null` no frontend.

### 2. Escrita atómica e concorrência

- Retirar a recusa transitória só com a migração aplicada e o emissor preparado.
- Passar `observacoesDaLoja` de `EsquemaResposta` para `planearResposta`:
  `planearResposta(pedido, { ...lido.data, levantamentoEm: datas.levantamentoEm, entrega: datas.entrega }, papel, agora)`.
- Gravar `plano.observacoesDaLoja` no mesmo `UPDATE` condicional da confirmação
  **e** da proposta/revisão; a fila do email continua na mesma transação.
- Manter as condições de estado, versão, hora e prazo e a invalidação do link
  nas revisões só de texto. Não criar uma escrita separada para a mensagem.
- Campo omitido mantém a mensagem; limpeza explícita grava `null`. A permissão
  específica já está no plano comum: uma nota não pode vir do balcão.

### 3. Emails

- Transportar `pedido.observacoesDaLoja` em `dadosDoEmail` (`emissor.ts`) para
  `DadosEmailPedido` e os modelos de texto simples e HTML.
- Incluir a mensagem em `resposta-cliente` e `confirmado-cliente`. Conservar
  também em `aceite-cliente` (confirmação depois do aceite), para o cliente não
  perder as instruções. Omitir o bloco quando não há texto.
- Título «Observações da loja» em PT e equivalente EN; a mensagem da gerente
  mantém a língua em que foi escrita, sem tradução automática.
- Escapar HTML e preservar parágrafos. Não interpretar HTML nem marcadores de
  template escritos pela gerente. Não misturar com as observações do cliente.
- A proposta continua a sair só na versão em vigor: rever apenas texto também
  substitui o email anterior e o respetivo link. Reutilizar os critérios existentes
  de `proposta-substituida`/`proposta-fechada`, sem novos despertadores ou cadências.
- Manter `enviarDepois()` depois da escrita, sem envios diretos do formulário.

### 4. Provas antes de dar como concluído

- Converter os cinco testes JSON desta funcionalidade em testes contra ambas
  as fontes, retirando o `describe.skipIf(NA_BASE_DE_DADOS)`.
- Substituir o teste da recusa transitória por testes BD de gravação e releitura
  na confirmação, orçamento e revisão só da nota, incluindo remover a nota.
- Confirmar que duas respostas concorrentes só gravam uma versão/mensagem/email;
  que uma resposta expirada não grava mensagem; e que o balcão não escreve.
- Testar emails PT/EN, com/sem nota, várias linhas, texto com HTML e marcadores
  de template, repetição do envio e proposta substituída só por alteração do texto.
- Executar `npm run lint`, `npm run build`, `npm test`.

## Capturas

Capturas do componente implementado, com dados fictícios. O exemplo de
confirmação usa um bolo de chocolate com preço conhecido; o de proposta usa o
bolo personalizado com o preço a fixar. A fixture de confirmação usada só no
servidor local de capturas não faz parte do PR.

| Situação | Captura |
| --- | --- |
| Confirmar, desktop de 1440 px | [Ver](observacoes-da-loja/01-confirmar-desktop.png) |
| Enviar proposta, desktop de 1440 px | [Ver](observacoes-da-loja/02-proposta-desktop.png) |
| Confirmar, telemóvel de 390 px | [Ver](observacoes-da-loja/03-confirmar-telemovel.png) |
| Enviar proposta, telemóvel de 390 px | [Ver](observacoes-da-loja/04-proposta-telemovel.png) |
| Confirmar, tablet de 768 px | [Ver](observacoes-da-loja/05-confirmar-tablet.png) |

## Validação desta preparação

- Lint passou na cópia do PR sobre o `main` de 30/11.
- `npm run build` passou (Turbopack, tipos e validação dos JSON); o build com
  webpack também passou. As dependências da cópia de verificação foram colocadas
  localmente porque o Turbopack recusa ligações simbólicas para fora da raiz.
- Suite completa: **82 ficheiros, 1914 testes passaram; 46 ignorados**, incluindo
  os cinco cenários reservados à fonte JSON nesta funcionalidade. Houve avisos
  `TimeoutOverflowWarning` durante a suite, sem testes falhados.
- Inspeção visual a 1440, 768 e 390 px; sem transbordo horizontal no tablet e
  no telemóvel. Prints dos dois botões ativos e do campo preenchido.
- Os testes da fonte verificam guardar/reler, rever/remover, limites e permissão;
  os prints não afirmam persistência em BD ou entrega de email.
- A revisão com o Claude pedida pelo `AGENTS.md` foi tentada, mas ficou
  indisponível por limite semanal da conta. **Pendente antes de tirar o PR de
  rascunho**, além da revisão/integração do Sobral.
