# O fluxo do pedido, de ponta a ponta — e o que falta

O percurso completo de um pedido, do lado do cliente e do lado da loja, com os
emails de cada passo. Parte do diagrama da Andreia («Diagrama e template
Damira», 24/11, textos T01–T17) e põe ao lado de cada passo **onde se faz** e
**se o código já o faz**.

É para o Sobral e o Gonçalo verem o fluxo inteiro, saberem o que falta e
testarem os cenários juntos (secção 7). Escrito a 26/11, contra o `main` em
`ce0de4b`.

**A simulação, passo a passo, está em `docs/loja/simulacao/`.** São duas
páginas para abrir no browser, com as capturas do site e do painel e os emails
tal como o código os escreve:
- `equipa.html` diz, em cada passo, o que falta e quem o faz;
- `andreia.html` mostra só o percurso, para validar com a casa.

Geram-se com `python3 docs/loja/simulacao/gerar.py equipa` (e `andreia`), a
partir da raiz.

⚠️ **Não substitui o `pedidos.md`.** O contrato continua a ser ele: os estados,
o dinheiro e as regras. Este ficheiro mostra o fluxo e as falhas. Onde propõe
alguma coisa que o `pedidos.md` ainda tem em aberto (n.º 6, 8 e 9), diz isso e
remete para lá.

## 1. Como ler

| Marca | Quer dizer |
|---|---|
| ✅ | existe no `main` e funciona |
| 🟡 | existe em parte (a fonte faz, a interface não; ou grava, mas não envia) |
| ❌ | falta |
| 💡 | proposta: não está no diagrama da Andreia e está por decidir |

Nos diagramas, as cores dizem o mesmo: verde ✅, amarelo 🟡, vermelho ❌ e azul
a tracejado 💡.

**Três coisas valem para todos os cenários**, e por isso não se repetem em cada um:

1. **A compra ainda não grava o pedido.** `enviarCompra`
   (`src/app/[locale]/encomendas/pedido/acoes.ts:56`) só manda um email à casa,
   o `criado-loja`, direto e fora da fila (`:167`). O `criarPedido`
   (`src/lib/dados/bd-pedidos.ts:288`) existe, mas ninguém o chama, e também
   não põe nenhum email na fila. **Sem isto, nada deste fluxo acontece no site.**
2. **Os emails da fila saem desde o ponto 2 (26/11)**: o `enviarDepois()`
   (`src/lib/emails/depois.ts`) é chamado depois da compra, do aceite e da recusa
   da proposta e das decisões do painel, incluindo o «Confirmar» do balcão. As novas tentativas sem visitas (#149),
   com a expiração e os lembretes, estão escritas mas a tarefa horária ainda não foi ativada, e em modo de teste tudo vai para a caixa de `EMAILS_SO_PARA`.
3. **A referência.** O diagrama usa `#00001`; o código usa `DAM-2611-HYUS`. Fica
   para a Andreia dizer se aceita a do código.

## 2. Os estados

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}, "state": {"useMaxWidth": false}}}%%
stateDiagram-v2
    direction TB
    [*] --> confirmado: compra sem análise (T01) ❌ não grava
    [*] --> por_confirmar: compra com análise (T02) ❌ não grava
    por_confirmar --> confirmado: loja confirma (T03) ✅
    por_confirmar --> a_aguardar_aceite: loja propõe (T04/T05) ✅
    por_confirmar --> cancelado: loja recusa (T16) ✅
    por_confirmar --> expirado: 48 h sem resposta (T10) 🟡
    a_aguardar_aceite --> a_aguardar_aceite: loja revê a proposta ✅
    a_aguardar_aceite --> confirmado: cliente aceita, levantamento (T06) ✅
    a_aguardar_aceite --> aguarda_transferencia: cliente aceita, entrega (T07)
    a_aguardar_aceite --> cancelado: cliente recusa (T13) ✅
    a_aguardar_aceite --> expirado: 24 h sem aceite (T14) 🟡
    aguarda_transferencia --> confirmado: transferência recebida (T08)
    aguarda_transferencia --> cancelado: sem pagamento, passado o prazo (T15)
    confirmado --> confirmado: reagendar (T09) ✅ / editar na fronteira (T17 na fila) ✅
    confirmado --> cancelado: cliente, por contacto (T11) / loja (T12) ✅
    confirmado --> entregue: balcão entrega 🟡
    entregue --> [*]
    cancelado --> [*]
    expirado --> [*]
```

Os estados do código estão em `ESTADOS_PEDIDO` (`src/lib/dados/tipos.ts:286`):
`por-confirmar`, `a-aguardar-aceite`, `confirmado`, `pendente`, `pago`,
`entregue`, `expirado`, `cancelado`. O `pendente` e o `pago` são do Stripe, que
dorme, e ficam fora deste diagrama.

«Aguarda transferência» representa no diagrama uma entrega `confirmado` sem
`transferencia_recebida_em`. Marcar a transferência mantém o estado do pedido.

## 3. Onde se trabalha (C0)

Cada ação dos cenários acontece num destes sítios. As setas dizem que
transições se fazem a partir de cada sítio.

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}, "state": {"useMaxWidth": false}}}%%
flowchart TB
    subgraph CLIENTE["Cliente — site e email"]
        direction TB
        C1["/encomendas/pedido<br/>a compra ✅<br/>(não grava ❌)"]
        C2["«Pedido enviado.»<br/>referência ✅"]
        C3["Email com botão<br/>«Consultar e aceitar proposta» ✅"]
        C4["/pedido/proposta/‹ref›/‹credencial›<br/>Aceitar ✅ · Recusar ✅"]
        C5["💡 «Pedir alteração»<br/>na página da proposta"]
        C6["Telefone da casa<br/>alterar · cancelar"]
        C1 --> C2
        C3 --> C4
        C4 -.-> C5
    end
    subgraph LOJA["Loja — email e /painel"]
        direction TB
        L0["Email à loja<br/>link «Abrir o pedido» ❌"]
        L1["Entrada /painel ✅<br/>PIN da equipa · código da gerente por email"]
        L2["«Precisa de atenção» 🟡<br/>não mostra por-confirmar nem a-aguardar-aceite"]
        L3["Pedidos › Todos ✅<br/>filtro «Por confirmar» / «À espera do cliente»"]
        L4["Detalhe do pedido ✅"]
        L5["Bloco «Responder» ✅<br/>Confirmar · Propor preço/hora<br/>Recusar ❌"]
        L6["«Decisões» 🟡<br/>Mudar a data · Cancelar · Reembolsar<br/>só em «pago»"]
        L7["Balcão 🟡<br/>Levantam hoje · ✓ Entregue<br/>só em «pago»"]
        L8["«Transferência recebida» ❌"]
        L0 --> L1
        L1 --> L2 & L3 & L7
        L2 --> L4
        L3 --> L4
        L4 --> L5 & L6 & L8
    end
    C6 -. a loja regista .-> L6

    classDef ok fill:#e6f4ea,stroke:#2e7d32,color:#1b3d1f
    classDef parcial fill:#fff6db,stroke:#b58900,color:#4a3a00
    classDef falta fill:#fde8e8,stroke:#c62828,color:#5a1414
    classDef proposta fill:#e8f0fe,stroke:#1a5fb4,color:#0d2e5c,stroke-dasharray: 5 4
    class C2,C4,L1,L3,L4,L5 ok
    class C1,C3,L2,L6,L7 parcial
    class L0,L8 falta
    class C5 proposta
```

**Como a loja chega a um pedido hoje:** entra no `/painel`, vai a «Pedidos»,
escolhe o filtro «Por confirmar» ou «À espera do cliente» e abre o detalhe. O
email da loja diz «Responde-se no painel, em "Por confirmar"»
(`src/lib/emails/textos.ts:230,423`), mas **não traz link nenhum**, e o painel
**não tem endereço por pedido** (`src/app/painel/page.tsx:33` só lê `?entrar`).

## 4. Os cenários

### C1. Levantamento sem análise

Todos os artigos têm preço e nenhum pede confirmação.

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}, "state": {"useMaxWidth": false}}}%%
flowchart TB
    subgraph CLI["Cliente"]
        A1["Compra em /encomendas/pedido ✅"] --> A2["Pedido gravado como confirmado ❌"]
        A2 --> A3["Recebe T01 «está confirmado»<br/>criado-confirmado-cliente ❌ não entra na fila"]
        A3 --> A4["Levanta na loja com a referência"]
    end
    subgraph LOJ["Loja"]
        B1["Recebe criado-loja ✅ hoje direto<br/>(da fila ❌)"]
        B2["Balcão: «Levantam hoje» 🟡<br/>só lista «pago»"]
        B3["Talão ao confirmar ❌ #47"]
        B4["✓ Entregue 🟡<br/>botão só em «pago»"]
        B1 --> B2 --> B4
        B2 --- B3
    end
    A2 --> B1
    A4 --> B4

    classDef ok fill:#e6f4ea,stroke:#2e7d32,color:#1b3d1f
    classDef parcial fill:#fff6db,stroke:#b58900,color:#4a3a00
    classDef falta fill:#fde8e8,stroke:#c62828,color:#5a1414
    class A1,A4 ok
    class B1,B2,B4 parcial
    class A2,A3,B3 falta
```

### C2. Levantamento com análise

Há um artigo sem preço (o bolo por medida) ou com «Necessita de confirmação».

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}, "state": {"useMaxWidth": false}}}%%
flowchart TB
    subgraph CLI["Cliente"]
        A1["Compra ✅"] --> A2["Pedido gravado como por-confirmar<br/>prazo de 48 h ❌"]
        A2 --> A3["Recebe T02 «está em análise»<br/>criado-por-confirmar-cliente ❌"]
    end
    subgraph RES["Respostas ao cliente"]
        R3["Recebe T03 «está confirmado»"]
        R4["Recebe T04 «temos uma proposta»<br/>→ cenário C3"]
        R16["Recebe T16 «não conseguimos»"]
        R10["Recebe T10 «expirou sem resposta»"]
    end
    subgraph LOJ["Loja"]
        B1["Email criado-loja<br/>link «Abrir o pedido» ❌"]
        B2["/painel → Pedidos › Por confirmar 🟡<br/>(não aparece em «Precisa de atenção»)"]
        B3["Detalhe → «Responder» ✅"]
        B4["Confirmar ✅<br/>balcão ou gerente"]
        B5["Propor preço e/ou hora ✅<br/>só a gerente"]
        B6["Recusar ❌<br/>sem botão; a fonte grava «gerente»"]
        B7["Sem resposta:<br/>lembrete-loja às 24 h e 40 h 🟡<br/>tarefa horária por ativar"]
        B8["Expira às 48 h 🟡<br/>sem visitas quando a tarefa horária for ativada"]
        B1 --> B2 --> B3
        B3 --> B4 & B5 & B6
        B2 --> B7 --> B8
    end
    A2 --> B1
    B4 -- "confirmado-cliente na fila ✅ · envio ❌" --> R3
    B5 -- "resposta-cliente na fila ✅ · sai com o link ✅" --> R4
    B6 -- "recusado-cliente ❌" --> R16
    B8 -- "expirado-cliente na fila ✅ · envio ❌" --> R10

    classDef ok fill:#e6f4ea,stroke:#2e7d32,color:#1b3d1f
    classDef parcial fill:#fff6db,stroke:#b58900,color:#4a3a00
    classDef falta fill:#fde8e8,stroke:#c62828,color:#5a1414
    class A1,B3,B4,B5 ok
    class B2,B8 parcial
    class A2,A3,B1,B6,B7 falta
```

**Onde está no código:**
- Responder: `responderPedido`, em `src/lib/dados/bd-painel-pedidos.ts:375`. Confirma em `:412` e propõe em `:436`.
- A interface é `src/components/painel/gestao/Responder.tsx`, que só aparece dentro de `DetalhePedido.tsx:116`.
- Só a gerente propõe; é a fonte que o verifica (`planearResposta`, em `regras.ts`).
- Expirar: `expirar`, em `bd-pedidos.ts:92`, que corre à boleia de `ocupacao` e de `criarPedido`.

### C3. Proposta de levantamento (T04)

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}, "state": {"useMaxWidth": false}}}%%
flowchart TB
    subgraph LOJ["Loja"]
        B1["Gerente propõe preço/hora ✅<br/>pedido fica a-aguardar-aceite<br/>prazo: o mais cedo entre 24 h e o levantamento"]
        B2["Gerente revê a proposta ✅<br/>a versão sobe; o link antigo deixa de servir"]
        B3["Link copiável no painel ✅<br/>para mandar à mão enquanto o email não sai"]
        B4["Recebe aceite-loja<br/>«ACEITE pelo cliente» · talão no aparelho da impressora (#47)"]
        B1 --> B2
        B1 --- B3
    end
    subgraph CLI["Cliente"]
        A1["Email T04 com botão<br/>«Consultar e aceitar proposta» ❌ emissor sem link"]
        A2["/pedido/proposta/‹ref›/‹versão-assinatura› ✅<br/>mostra o que mudou e o resumo"]
        A3["Aceitar ✅"]
        A4["Recusar ✅<br/>pede segunda confirmação"]
        A5["💡 Pedir alteração<br/>→ C6"]
        A6["Não responde em 24 h"]
        A7["Recebe T06 «está confirmado»<br/>aceite-cliente na fila ✅"]
        A8["Recebe T13 «encerrámos o pedido»<br/>proposta-recusada-cliente na fila ✅"]
        A9["Recebe T14 «a proposta expirou»<br/>proposta-expirada-cliente na fila ✅ (à boleia de visitas 🟡)"]
        A1 --> A2
        A2 --> A3 & A4 & A5
        A2 ~~~ A6
        A3 --> A7
        A4 --> A8
        A6 --> A9
    end
    B1 -- "resposta-cliente na fila ✅" --> A1
    B2 -- "resposta-cliente (nova versão)" --> A1
    A3 -- "aceite-loja na fila ✅" --> B4

    classDef ok fill:#e6f4ea,stroke:#2e7d32,color:#1b3d1f
    classDef parcial fill:#fff6db,stroke:#b58900,color:#4a3a00
    classDef falta fill:#fde8e8,stroke:#c62828,color:#5a1414
    classDef proposta fill:#e8f0fe,stroke:#1a5fb4,color:#0d2e5c,stroke-dasharray: 5 4
    class B1,B2,B3,A2,A3,A4,A7,A8 ok
    class A9,B4 parcial
    class A1 falta
    class A5 proposta
```

**Onde está no código:**
- A página: `src/app/[locale]/pedido/proposta/[referencia]/[credencial]/page.tsx`, com `src/components/pedido/DecisaoProposta.tsx`.
- Aceitar e recusar: `aceitarProposta` e `recusarProposta`, em `bd-pedidos.ts:373` e `:386`. Os dois gravam os emails na mesma instrução.
- A credencial é `src/lib/proposta.ts` (`caminhoDaProposta`), assinada com o `PROPOSTA_SEGREDO`.
- O T04 sai com o link da versão em vigor (`dadosDoEmail`, em `src/lib/emails/emissor.ts`, com o link montado em `enviar.ts`). Uma proposta substituída ou que já não espera o aceite é saltada. O link do painel continua, para mandar à mão.

### C4. Entrega ao domicílio (T05, T07, T08, T15) — desligada

Está no diagrama da Andreia e foi pedida para 29/11. **29/11 (#186):** o esquema
(`0017`: morada, custo, prazo e marca da transferência, modo `transferencia`), a
zona dos 6 km (`zona-entrega.ts`, `geocodificador.ts`) e a fronteira que cria a
entrega `por-confirmar`, sem ocupar vaga (etapa 3), e o orçamento com a taxa e o
aceite que conta o prazo da transferência (etapa 4, a fronteira) estão no código,
atrás de `ENTREGAS_ATIVAS`, **ligado a 30/11**. A transferência recebida, o cancelamento
por falta de pagamento e o «entregue» de uma entrega também (etapa 4b), e os
emails (parte 5): o T05, o T07 com o IBAN e o T08 com os textos do PDF, e os
nossos para o resto (`src/lib/emails/textos-entrega.ts`). E o checkout (parte 6):
«Levanto na loja» ou «Entrega ao domicílio», a morada, e o calendário com as
horas das entregas. E a página do orçamento (parte 7): a proposta mostra a morada,
a taxa por cima do total, a data com o intervalo e o pagamento por transferência; depois
do aceite, o montante e o prazo da transferência, e que os dados da conta seguem por
email. O painel mostra a morada, a distância, a taxa e os prazos. A gerente
orçamenta e a equipa regista a transferência ou cancela por falta de pagamento.
O `pedidos.md` tem as
regras (› Entrega ao domicílio), com o que a Andreia decidiu a 29/11 (a zona, o
custo em cada orçamento, todos os dias das 7h00 às 19h00, sem máximo por dia,
quem entrega, as 24 h). O percurso fica desligado até à ativação num PR próprio.

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}, "state": {"useMaxWidth": false}}}%%
flowchart TB
    subgraph CLI["Cliente"]
        A1["Compra com «entrega ao domicílio» + morada<br/>🟡 checkout ✅, desligado"]
        A2["Recebe T05 «proposta — entrega»<br/>produtos + taxa de entrega + data/hora + morada ✅ modelo"]
        A3["Página da proposta: Aceitar / Recusar<br/>(a de C3, com a entrega) ✅<br/>morada · taxa · total · intervalo; sem IBAN"]
        A4["Recebe T07 «aguarda pagamento»<br/>Beneficiário · IBAN · Montante · Referência · prazo de 24 h ✅ modelo"]
        A5["Faz a transferência no banco"]
        A6["Recebe T08 «pagamento recebido»<br/>«será entregue na data e hora combinadas» ✅ modelo"]
        A7["Recebe T15 «cancelado por falta de pagamento» ✅ modelo"]
        A1 --> A2 --> A3 --> A4 --> A5
    end
    subgraph LOJ["Loja"]
        B1["Pedido de entrega sempre em análise<br/>(a casa tem de dar a taxa e a hora) 🟡 fonte ✅"]
        B2["Gerente propõe: preço, taxa, data/hora ✅"]
        B3["Pedido «aguarda transferência» ✅<br/>prazo de 24 h após o aceite"]
        B4["Confere o banco → «Transferência recebida»<br/>quem e quando ✅"]
        B5["Prazo passou → cancelar por falta de pagamento<br/>à mão, qualquer pessoa da equipa ✅"]
        B6["Entrega na morada → Entregue<br/>(não espera pela transferência) 🟡 fonte ✅"]
        B1 --> B2 --> B3
        B3 --> B4 & B5
        B4 --> B6
    end
    A1 --> B1
    B2 --> A2
    A3 --> B3
    B3 --> A4
    B4 --> A6
    B5 --> A7

    classDef falta fill:#fde8e8,stroke:#c62828,color:#5a1414
    classDef ok fill:#e6f4ea,stroke:#2e7d32,color:#1b3d1f
    class A1,A2,A4,A6,A7,B1,B2,B3,B4,B5,B6 falta
    class A3,A5 ok
```

### C5. Depois de confirmado

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}, "state": {"useMaxWidth": false}}}%%
flowchart TB
    subgraph CLI["Cliente"]
        A0["Liga para a casa<br/>(alterar ou cancelar é sempre por contacto)"]
        R9["Recebe T09 «nova data de levantamento»"]
        R17["Recebe T17 «foi atualizado»"]
        R11["Recebe T11 «cancelado a pedido»"]
        R12["Recebe T12 «não nos será possível»"]
    end
    subgraph LOJ["Loja — Detalhe do pedido › «Decisões»"]
        B1["Mudar a data 🟡<br/>a fonte aceita «confirmado» e grava os emails; o botão só aparece em «pago»"]
        B2["Editar o pedido 🟡<br/>a fronteira grava a edição; o editor no painel ainda não existe"]
        B3["Cancelar a pedido do cliente 🟡<br/>a fonte recebe a iniciativa; a interface ainda não a pergunta"]
        B4["Cancelar pela loja 🟡<br/>a fonte aceita e grava o email; o botão só aparece em «pago»"]
        B5["Talão de alteração / cancelamento ❌ #47"]
    end
    A0 --> B1 & B2 & B3
    B1 -- "reagendado-cliente + reagendado-loja ✅ com a hora de antes (0015)" --> R9
    B2 -- "alterado-cliente na fila ✅" --> R17
    B3 -- "cancelado-cliente, canceladoPor=cliente ✅" --> R11
    B4 -- "cancelado-cliente, canceladoPor=loja ✅" --> R12
    B1 & B2 & B4 --- B5

    classDef parcial fill:#fff6db,stroke:#b58900,color:#4a3a00
    classDef falta fill:#fde8e8,stroke:#c62828,color:#5a1414
    classDef ok fill:#e6f4ea,stroke:#2e7d32,color:#1b3d1f
    class A0 ok
    class B1,B2,B3,B4 parcial
    class B5 falta
```

**Onde está no código:**
- `reagendarPedido` em `bd-painel-pedidos.ts`, com `REAGENDAVEIS = ["pago", "confirmado"]` em `regras.ts`. Grava a hora de antes (`reagendado_de`, `0015`) e, na loja, o `reagendado-cliente` e o `reagendado-loja` na mesma instrução. A mesma hora não grava nada.
- `cancelarPedido(id, reembolsoCent, iniciativa, ctx)`, com `CANCELAVEIS_NA_LOJA = ["por-confirmar", "a-aguardar-aceite", "confirmado"]` em `regras.ts`. Grava `cancelado_por` com a iniciativa e, na loja, o email ao cliente: `recusado-cliente` (T16) quando a casa cancela o que nunca confirmou (`eRecusa`), senão `cancelado-cliente` (T11/T12).
- Os botões estão em `src/components/painel/gestao/Decisoes.tsx` (Mudar a data e Cancelar), os dois presos a `pedido.estado === "pago"`. O cancelar passa a iniciativa escolhida, `"cliente"` ou `"loja"`; o «ficar com este» dos duplicados (`Comparar.tsx`) passa `"cliente"`.

### C6. 💡 Propostas: o cliente pede alterações, e o pedido relacionado

**Não estão no diagrama da Andreia** e o `pedidos.md` tem-nas em aberto: o n.º
6 (alterar as linhas de um confirmado) e o n.º 9 (propor uma alteração a um
confirmado). Ficam aqui desenhadas para se decidir com o fluxo à frente.

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}, "state": {"useMaxWidth": false}}}%%
flowchart TB
    subgraph CLI["Cliente"]
        A1["Página da proposta (C3)"]
        A2["💡 «Pedir alteração»<br/>caixa de texto: o que quer mudar"]
        A3["Recebe confirmação<br/>💡 modelo novo «pedido de alteração recebido»"]
    end
    subgraph LOJ["Loja"]
        B1["💡 Pedido volta a «por-confirmar»<br/>com a nota do cliente à vista no detalhe"]
        B2["Gerente revê a proposta ✅ (já existe)<br/>→ novo T04, nova versão do link"]
        B3["💡 Pedido relacionado<br/>«Criar pedido a partir deste»: copia cliente e linhas,<br/>guarda pedido_relacionado_id e cancela o original"]
    end
    A1 --> A2 --> B1
    A2 --> A3
    B1 --> B2
    B1 -.-> B3

    classDef proposta fill:#e8f0fe,stroke:#1a5fb4,color:#0d2e5c,stroke-dasharray: 5 4
    classDef ok fill:#e6f4ea,stroke:#2e7d32,color:#1b3d1f
    class A2,A3,B1,B3 proposta
    class A1,B2 ok
```

**Perguntas antes de decidir:**
1. **Para o Gonçalo e a Andreia.** O «Pedir alteração» substitui o «ligue-nos» ou soma-se a ele? Se se soma, o rodapé dos emails continua a mandar ligar.
2. **Decidido a 13/12.** A equipa edita o pedido confirmado. A edição grava o T17 na fila.
3. **Para o Sobral (esquema).** O `pedido_relacionado_id` e a nota de alteração do cliente são colunas novas: vão num PR só de esquema.

## 5. Os emails: T01–T17 contra o código

«Na fila» é quem grava a linha em `emails_por_enviar`. «O emissor escreve»
quer dizer que o `dadosDoEmail` (`src/lib/emails/emissor.ts:22`) tem os dados
que o modelo exige. Os textos estão em `src/lib/emails/textos.ts`, e a lista em
`MODELOS_EMAIL` (`src/lib/emails/tipos.ts:2`).

| T | Modelo | Para | O que o dispara | Na fila | O emissor escreve | Estado |
|---|---|---|---|---|---|---|
| T01 | `criado-confirmado-cliente` | cliente | compra sem análise | ❌ ninguém | ✅ | ❌ |
| T02 | `criado-por-confirmar-cliente` | cliente | compra com análise | ❌ ninguém | ✅ | ❌ |
| — | `criado-loja` | loja | qualquer compra | ❌ (hoje vai direto, `soPorEmail`) | ✅ | 🟡 |
| T03 | `confirmado-cliente` | cliente | loja confirma | ✅ `bd-painel-pedidos.ts:412` | ✅ | ✅ |
| T04 | `resposta-cliente` | cliente | loja propõe / revê | ✅ `:436` | ✅ com o `linkAceitar` da versão em vigor | ✅ |
| T05 | `resposta-cliente` numa entrega | cliente | proposta com entrega | ✅ a do T04 | ✅ texto de entrega, com a taxa | 🟡 desligada |
| T06 | `aceite-cliente` | cliente | cliente aceita | ✅ `bd-pedidos.ts:373` | ✅ | ✅ |
| — | `aceite-loja` | loja | cliente aceita | ✅ `bd-pedidos.ts:373` | ✅ | ✅ |
| T07 | `aceite-cliente` numa entrega | cliente | aceite com entrega: IBAN | ✅ a do T06 | ✅ com `ENTREGA_IBAN`/`ENTREGA_BENEFICIARIO`; sem elas, `dados-do-modelo` | 🟡 desligada |
| T08 | `transferencia-recebida-cliente` | cliente | transferência recebida | ✅ `marcarTransferenciaRecebida` | ✅ texto do PDF | 🟡 desligada |
| T09 | `reagendado-cliente` | cliente | loja muda a data | ✅ `reagendarPedido` | ✅ com o `reagendadoDe` | ✅ |
| — | `reagendado-loja` | loja | loja muda a data | ✅ `reagendarPedido` | ✅ com o `reagendadoDe` | ✅ |
| — | `lembrete-loja` | loja | por-confirmar às 24 h e às 40 h de espera | ✅ `prepararTarefaHoraria` | ✅ (salta se já respondido) | 🟡 tarefa horária por ativar |
| T10 | `expirado-cliente` | cliente | 48 h sem resposta | ✅ `limparExpirados` (visitas e tarefa horária) | ✅ | 🟡 sem visitas só com a tarefa ativada |
| T11 | `cancelado-cliente` (`canceladoPor=cliente`) | cliente | loja regista o cancelamento pedido pelo cliente | ✅ `cancelarPedido` com `cliente` | ✅ | ✅ |
| T12 | `cancelado-cliente` (`canceladoPor=loja`) | cliente | loja cancela | ✅ `cancelarPedido` com `loja` | ✅ | ✅ |
| T13 | `proposta-recusada-cliente` | cliente | cliente recusa | ✅ `bd-pedidos.ts:386` | ✅ | ✅ |
| T14 | `proposta-expirada-cliente` | cliente | 24 h sem aceite | ✅ `limparExpirados` (visitas e tarefa horária) | ✅ | 🟡 sem visitas só com a tarefa ativada |
| T15 | `cancelado-sem-pagamento-cliente` | cliente | prazo da transferência passou | ✅ `cancelarSemPagamento` | ✅ | 🟡 desligada |
| T16 | `recusado-cliente` | cliente | loja recusa antes de confirmar | ✅ `cancelarPedido` com `loja`, sem `confirmadoEm` | ✅ | ✅ |
| T17 | `alterado-cliente` | cliente | equipa edita um confirmado | ✅ (`editarPedido`) | ✅ | ❌ |

**Os textos.** Os 17 modelos do código seguem o PDF, com duas diferenças
pequenas: o T13 diz «o pedido» onde o PDF diz «o seu pedido», e a assinatura
leva 😊. O T05, o T07 e o T08 são os do PDF, escritos em
`textos-entrega.ts` (T05, T07) e `textos.ts` (T08). Numa entrega, os modelos que
falam de levantamento têm texto próprio, nosso e aprovado pela Andreia a 30/11: a
entrada (cliente e loja), o aceite à loja, o lembrete, o reagendamento e o
cancelamento de uma entrega já paga; os outros falham (`dados-do-modelo`) em vez de
mandar o cliente à loja.
Falta a aprovação final da Andreia (#119).

**Os emails à loja não levam link para o pedido** (`textos.ts:230,423`). É o
ponto 7 da secção 6.

## 6. O que falta, por ordem e com dono

A ordem é a do caminho crítico: sem o 1, o 2 e o 4, nenhum email chega a
ninguém.

### 1. A compra grava o pedido — Sobral (#126, passo 1)

**Para o Sobral:**
- **Onde:** `enviarCompra` (`src/app/[locale]/encomendas/pedido/acoes.ts:56`) passa a chamar `criarPedido` (`src/lib/dados/bd-pedidos.ts:288`). O lote de `criarPedido` grava também, **na mesma instrução**, o email ao cliente (`criado-confirmado-cliente` ou `criado-por-confirmar-cliente`) e o `criado-loja` à casa.
- **No mesmo PR saem** o envio direto (`enviarEmailDePedido`, `:167`) e a marca `soPorEmail`. Senão a casa recebe dois emails por pedido.
- **Pronto quando:** comprar no site deixa um pedido na base com o estado certo, e duas linhas em `emails_por_enviar`. O ecrã de «Pedido enviado» diz «confirmada» ou «em análise» (o `estadoPedido` do resultado, `acoes.ts:33`).
- **Teste:** os da fronteira, nas duas fontes, com as linhas da fila conferidas, como no #139.

### 2. Os emails saem — Sobral ✅ (PR do emissor, 26/11)

Feito como se descreve abaixo, com uma diferença: a expiração não chama o
`enviarDepois()` (corre à boleia das leituras, dentro da fronteira); o email dela
sai no envio seguinte — uma compra limpa sempre antes de criar — ou na volta
horária do ponto 3. O cancelar e o reagendar já pedem o envio, mas só gravam
emails com o ponto 5.

**Para o Sobral:**
- `enviarDepois()` (`src/lib/emails/depois.ts:6`) chamado **depois** de cada escrita que grava emails: compra, responder, aceitar, recusar, cancelar, reagendar e expirar.
- A guarda do modo de teste desce para o emissor (`executar.ts`): com `LOJA_EM_TESTE=1`, só envia com `EMAILS_SO_PARA`. Hoje só a rota do #149 a tem.
- **Uma data de corte para a fila acumulada:** o #139 já escreve na fila desde 26/11, e o primeiro envio não pode despejar emails antigos. As linhas anteriores ao corte ficam `saltado: anterior-ao-emissor`.
- **Pronto quando:** responder a um pedido no painel faz chegar o T03 à caixa de ensaio, em segundos.

### 3. Tentativas, expiração e lembretes sem visitas — Sobral (#149, Em aberto 11) 🟡 (código, 28/11)

**Feito (28/11):** a tarefa horária expira e lembra antes de enviar
(`prepararTarefaHoraria`, em `bd-pedidos.ts`), com lembretes às 24 h e às 40 h.
**Ativação (30/11):** o `CRON_SECRET` e o monitor com heartbeat estão feitos
(#189); o `crons` no `vercel.json` vai num PR próprio, que entra depois de
`EMAILS_RECUPERACAO_ATIVA=1` estar em Production (`recuperacao-emails.md` ›
Ativar).

**Para o Sobral:**
- Fechar o #149, com o ponto 1 da revisão de 26/11: o alerta de falhas definitivas avisa uma vez, e não para sempre.
- A expiração às 48 h e às 24 h (T10, T14) e o `lembrete-loja` (que hoje ninguém grava) correm na mesma tarefa horária, e não só quando alguém visita o site.
- **Pronto quando:** um pedido por confirmar sem visitas expira à hora certa, com o T10 enviado, e a loja recebe o lembrete antes.

### 4. O emissor escreve propostas e reagendamentos — Sobral, com o Gonçalo a rever ✅ (propostas, 26/11)

Feito para a proposta, como se descreve abaixo. Uma proposta substituída é
reconhecida pelo instante: a linha da fila entra na mesma instrução que grava o
`proposta_em`, por isso uma linha mais antiga do que o `proposta_em` do pedido é
de uma versão anterior. **O reagendamento ficou feito com o ponto 5 (28/11):** o
`levantamentoAnteriorEm` é a hora pedida antes da proposta, não a de antes de um
reagendamento, e por isso não vai nos `reagendado-*`. O `reagendarPedido` grava a
dele em `reagendado_de` (migração `0015`), e o emissor reconhece um reagendamento
ultrapassado da mesma forma, pelo `reagendado_em`.

**Para o Sobral:**
- **Em `dadosDoEmail`** (`src/lib/emails/emissor.ts:22`), passar:
  - o `linkAceitar`, com `caminhoDaProposta` (`src/lib/proposta.ts`) e o `PROPOSTA_SEGREDO`, que já estão na Vercel;
  - o `levantamentoAnteriorEm`, que o #139 já grava;
  - o `fixadoAgora`, a partir do `precoDaProposta` de cada linha.
- **Tirar a exclusão do `resposta-cliente`** nos quatro sítios: `modeloSuportado`, as duas condições SQL do `bd-emails.ts` e o `json-emails.ts`.
- **Saltar as propostas substituídas** (versão antiga) e as de pedidos que já não esperam o aceite.
- **Pronto quando:** propor no painel faz chegar um T04 com o botão, e o botão abre a página certa.

### 5. O painel faz tudo o que a fonte já deixa — fonte: Sobral ✅ (28/11); interface: Gonçalo

**Feito na fonte (28/11, migração `0015` e o PR seguinte):**
- `cancelarPedido(id, reembolsoCent, iniciativa, ctx)` recebe a iniciativa (`INICIATIVAS_CANCELAMENTO`: `cliente` ou `loja`), grava-a no `cancelado_por` e põe na fila, na mesma instrução, o `cancelado-cliente` (T11, T12). Outra iniciativa é `dados-invalidos` com `campos: ["iniciativa"]`.
- **Recusar (T16) é a mesma ação:** a iniciativa `loja` num pedido na loja que nunca confirmou grava o `recusado-cliente`. A escolha é feita em SQL, com o pedido como a instrução o encontra. Para a interface: `eRecusa(pedido, "loja")` diz se o botão é «Recusar»; `foiRecusado(pedido)` diz se um cancelado foi recusa (`src/lib/painel.ts`).
- `reagendarPedido` grava a hora de antes (`reagendado_de`) e o `reagendado-cliente` e o `reagendado-loja`; o emissor passa-lhes essa hora e salta os de um reagendamento ultrapassado. A mesma hora não grava nada.
- Com o Stripe, que dorme, nenhum destes grava email.

**No painel:**
- A gerente pode mudar a data de um pedido confirmado ou pago. O cancelamento segue o estado, o modo de pagamento e o prazo do pedido.
- «Cancelar» pergunta se a iniciativa foi do cliente ou da loja e regista essa escolha.
- «Recusar», no bloco «Responder», pede confirmação e regista a decisão da loja antes da primeira confirmação. A fonte põe o T16 na fila.

### 6. O balcão com os pedidos pagos na loja — Gonçalo (#125)

✅ **Feito no PR da #125.** «Levantam hoje», «Produzir hoje», «Próximos», o som e
o «✓ Entregue» aceitam `confirmado` (`aFazer`, em `src/lib/painel.ts`). Há um
separador «Por confirmar», com o prazo e a urgência de cada pedido, onde o
balcão confirma tal como está. O «transferência recebida» fica com as entregas
(ponto 8). Ver `painel-balcao.md`.

### 7. A loja chega ao pedido a partir do email

- «Abrir o pedido» nos quatro emails da loja leva ao detalhe em `/painel?pedido=<id>`. A entrada mantém o pedido no endereço. A equipa vê o cartão do balcão e a gerente também vê o histórico e as decisões.
- Em «Precisa de atenção», os pedidos que esperam pela loja ou pelo cliente aparecem por ordem de prazo, com acesso ao detalhe.
- Em Preview, os links do painel e da proposta usam o endereço do ambiente de ensaio. Em Production, usam o domínio público configurado.

### 8. Entregas ao domicílio — Sobral (esquema) e Gonçalo; bloqueado pela Andreia

Pedido para 29/11. ⚠️ Ver «Riscos», no fim.

**Para a Andreia, antes de tudo** (respondido a 29/11):
- as zonas e o custo da entrega — os 6 km, com a Maia no limite como está; o
  custo vai em cada orçamento;
- as horas de entrega — todos os dias, das 7h00 às 19h00;
- quantas entregas por dia — sem máximo: a casa gere ao orçamentar;
- quem entrega — alguém da equipa (mesmo subcontratado);
- o IBAN e o beneficiário — «Confeitaria Damira»; o IBAN vai só para a Vercel.

**29/11:** o raio é de 6 km (a Andreia: «inclui Maia, Valongo e Rio Tinto»), a frase
do checkout é a do #185. O esquema é a migração `0017`
(`base-de-dados.md` › A entrega ao domicílio vive no pedido): a «aguarda
transferência» é um `confirmado` sem `transferencia_recebida_em`, e não um estado.
A validação da morada (a zona dos 6 km) está em `src/lib/zona-entrega.ts` e
`src/lib/geocodificador.ts` (`pedidos.md` › Entrega ao domicílio). A fronteira já
cria a entrega `por-confirmar`, paga por transferência e sem ocupar vaga (etapa 3,
atrás de `ENTREGAS_ATIVAS`, ligado a 30/11). A gerente já orçamenta (o `responderPedido`
leva `entrega: { custoCent, ate }`) e o aceite conta o prazo da transferência
(etapa 4, a fronteira). A transferência recebida, o cancelamento por falta de
pagamento (só passado o prazo) e o «entregue» de uma entrega também (etapa 4b).

O painel (#193, parte 8) já permite à gerente indicar a taxa e o fim do
intervalo e mostra a morada, a distância e o prazo da transferência. Os botões
«Transferência recebida» e «Cancelar por falta de pagamento» usam as ações do
balcão. A janela das 7h00 às 19h00 é conferida no servidor ao orçamentar e ao
reagendar. O T07 lê IBAN e beneficiário de `ENTREGA_IBAN` e
`ENTREGA_BENEFICIARIO`.

**Ligadas a 30/11**, depois dos cenários 13 e 14 em local contra a base de
desenvolvimento. A Andreia aprovou os textos de entrega preparados pela equipa.
Respondeu também que não havia mínimo para entregar; **a 01/12 passou a haver**:
20 € em produtos (`pedidos.md` › Entrega ao domicílio). E **a partir de 03/12 a
entrega é grátis a partir de 100 € em produtos**, contado na resposta da gerente
(o mesmo sítio) — **200 € desde 18/12**. No mesmo dia, a Andreia fechou as
entregas a 23 e 24 de dezembro (`DIAS_SEM_ENTREGA`).

### 9. Editar um confirmado (T17)

A fronteira grava a edição e o T17 ao cliente na mesma instrução. A ação pede o envio depois de a escrita ter sucesso. O editor do painel revê a alteração antes de gravar. O T17 leva as diferenças registadas e o resumo atualizado. Se já tinha talão, a fila de impressão leva o pedido inteiro com indicação de alteração. O cartão, histórico, arquivo e talão identificam o papel e iniciativa da edição.

### 10. 💡 Pedir alterações e pedido relacionado — decide o Gonçalo com a Andreia (Em aberto 9)

Ver C6.

### 11. O resto

- ~~O ecrã dos emails falhados no painel (Sobral, #119)~~ — feito a 28/11: Loja › Emails que
  não saíram (`painel-gerente.md`).
- A língua do pedido. O pedido não a guarda, e os emails saem sempre em português.
- A aprovação final dos textos pela Andreia, mais a referência `#00001` contra a `DAM-…`.
- **Links da proposta.** Na Preview usam o domínio do ambiente. Em produção
  usam o domínio público, `https://www.damira.pt` (03/12): o predefinido do
  `src/lib/site.ts`, ou a `NEXT_PUBLIC_SITE_URL`, que lhe ganha.

## 7. Os cenários de teste, para os dois

Para correr na Preview, com uma base de desenvolvimento, quando os pontos 1, 2
e 4 estiverem feitos.

⚠️ **O `EMAILS_SO_PARA` manda tudo para uma caixa só**, a do cliente e a da
loja juntas, e acrescenta o destino original ao assunto. Para ver cada email na
caixa certa é preciso outro mecanismo. Por exemplo, um `EMAILS_SO_PARA_LOJA`
para os modelos `*-loja`. É uma decisão do Sobral.

| # | Cenário | Passos | Emails esperados (modelo → para) | Estado final | Depende de |
|---|---|---|---|---|---|
| 1 | Levantamento com preços | comprar 12 pastéis de nata | `criado-confirmado-cliente` → cliente, `criado-loja` → loja | confirmado | 1, 2 |
| 2 | Entregar no balcão | cenário 1 → balcão «✓ Entregue» | nenhum | entregue | 1, 6 |
| 3 | Com análise, a loja confirma | comprar o bolo por medida → painel › Responder › Confirmar | `criado-por-confirmar-cliente`, `criado-loja`, `confirmado-cliente` | confirmado | 1, 2, 7 |
| 4 | A loja propõe e o cliente aceita | bolo por medida → Propor 45 € e 12h00 → abrir o link do email → Aceitar | …, `resposta-cliente`, `aceite-cliente`, `aceite-loja` | confirmado | 1, 2, 4 |
| 5 | A loja revê a proposta | cenário 4 até à proposta → rever → o link antigo mostra «estado mudou» → aceitar com o novo | 2 × `resposta-cliente`, só o último aceita | confirmado | 4 |
| 6 | O cliente recusa | cenário 4 → Recusar | `proposta-recusada-cliente` | cancelado (cliente) | 1, 2, 4 |
| 7 | A proposta expira | cenário 4 sem resposta durante 24 h | `proposta-expirada-cliente` | expirado | 3 |
| 8 | A loja não responde | bolo por medida sem resposta durante 48 h | `lembrete-loja`, depois `expirado-cliente` | expirado | 3 |
| 9 | A loja recusa (T16) | bolo por medida → Recusar | `recusado-cliente` | cancelado (loja) | 5, 7 |
| 10 | Reagendar (T09) | cenário 1 → Mudar a data | `reagendado-cliente`, `reagendado-loja` | confirmado | 4, 5 |
| 11 | O cliente cancela (T11) | cenário 1 → Cancelar, iniciativa «cliente» | `cancelado-cliente` (cliente) | cancelado | 5 |
| 12 | A loja cancela (T12) | cenário 1 → Cancelar, iniciativa «loja» | `cancelado-cliente` (loja) | cancelado | 5 |
| 13 | Entrega paga | entrega → proposta com taxa → Aceitar → «Transferência recebida» | T05, T07, T08 | confirmado | 8 |
| 14 | Entrega sem pagamento | cenário 13 até ao T07 → deixar passar o prazo → «Cancelar por falta de pagamento» | T05, T07, T15 | cancelado | 8, 3 |

Os cenários 13 e 14 foram ensaiados em Chromium com PGlite e correio
capturado localmente. No cenário 14, adiantou-se o fim do prazo apenas na
base de ensaio. As capturas do checkout, da proposta e do painel, de 320 a
414 px, estão em `simulacao/capturas/`. Falta repetir os dois cenários
na Neon de desenvolvimento, com uma caixa de teste.

Em cada cenário, conferir:
- cada email chega uma vez só, à caixa certa, com o modelo do PDF;
- os botões dos emails abrem a página certa;
- o painel mostra o pedido no estado da última coluna.

## Riscos

**As entregas para 29/11.** Pedem uma migração, três modelos novos, a interface
do pagamento, uma opção na compra e decisões da Andreia que ainda não existem,
e isto em cima dos pontos 1 a 4, que já são o caminho crítico. A alternativa é
lançar só com levantamento e deixar as entregas «por telefone» na primeira
semana. É uma decisão do Gonçalo com a Andreia.
