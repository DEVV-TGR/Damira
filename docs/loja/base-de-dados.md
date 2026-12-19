# Base de dados — o esquema

Este ficheiro traduz o contrato de `src/lib/dados/tipos.ts` em tabelas. **Não
redefine regras**: o pedido é do `pedidos.md`, a concorrência e os índices são do
`robustez.md`, a entrada no painel é do `painel.md`. Aqui está só **como** a base
de dados as guarda e as faz cumprir.

Proposta de 05/10/2026 (Sobral), para rever na #27. A implementação troca o que
está por trás de `src/lib/dados/index.ts` e `src/lib/sessao-painel/index.ts` —
**as assinaturas não mudam**. Se uma tabela daqui pedir uma assinatura diferente,
muda primeiro o contrato, num PR revisto pelo outro (`divisao.md`).

O que falta fazer e confirmar quando houver conta Neon — a região, os ramos, as
variáveis, a ordem dos passos — está em `ligar-a-neon.md`.

## As ferramentas

- **Neon**, com o driver HTTP (`@neondatabase/serverless`). Dois ramos:
  desenvolvimento e produção. Nunca se testa contra o de produção, com a
  exceção do site no ar em modo de teste até ao lançamento (`pagamentos.md` ›
  Ambientes).
- **Drizzle** como ORM. O esquema escreve-se em TypeScript em `src/db/` (que o
  `CODEOWNERS` já protege) e o `drizzle-kit` gera as migrações em SQL, que vão no
  PR e se leem como SQL. Funciona com o driver HTTP da Neon e com o PGlite.
- **PGlite** nos testes: um Postgres verdadeiro a correr dentro do Node, sem
  conta, sem Docker e sem rede. É o que deixa construir e testar tudo isto antes
  de a conta Neon existir (a #26 abre-a na visita à loja).

⚠️ **O driver HTTP da Neon só faz transações não interativas.** Manda-se um lote
de instruções e ele corre-o inteiro ou nada — mas não se pode ler um resultado a
meio e decidir o resto. Por isso, **toda a escrita que tem de ser tudo-ou-nada é
uma instrução SQL só** (com `WITH … RETURNING`) **ou um lote em que nenhuma
instrução depende de ler a anterior**. Nunca «ler, decidir no código, escrever».
É a mesma regra de `robustez.md` › Concorrência vista do lado do código — e é
também o que faz o PGlite e a Neon comportarem-se igual nos testes.

**O lote escreve-se uma vez, e cada driver corre-o à sua maneira**
(`src/db/lote.ts`). A Neon por HTTP faz lotes e não faz transações; o PGlite faz
transações e não faz lotes. Uma escrita com várias partes — um produto e as
variantes dele — é por isso um `Lote`: uma função que devolve a lista de
instruções. O `loteNeon` manda-a como lote; o `loteEmTransacao` corre-a numa
transação. A fonte (`src/lib/dados/bd.ts`) recebe o executor e não sabe qual é —
o código que os testes provam é o mesmo que corre no site.

## Convenções

- Tabelas e colunas em português, `snake_case`; no TypeScript, `camelCase`.
- **Instantes em `timestamptz`** (guardam UTC). **Dias de Lisboa em `date`**
  (`esgotado_no_dia`, os contadores por dia): um dia de calendário não é um
  instante, e guardá-lo como meia-noite UTC dava o dia anterior no verão.
- **Dinheiro em `integer`, em cêntimos, com `CHECK (… >= 0)`**. Colunas com o
  sufixo `_cent`.
- **Quantidades em `numeric`**: ao quilo pede-se 1,5 kg. O dinheiro continua
  inteiro — o total de uma linha arredonda-se uma vez, como já faz o `json.ts`.
- **Texto em duas línguas**: `_pt` obrigatório, `_en` opcional — como o `Texto`
  do contrato.
- **Pares que vivem juntos** (o tempo de produção, o limite) levam um `CHECK`
  que os obriga a estar os dois ou nenhum. Meio par é um dado que o código não
  sabe ler.
- **Listas simples em `text[]`**. **Estruturas que só se mostram em `jsonb`**,
  validadas pelo esquema `zod` do contrato ao gravar e ao ler.
- **Quase nada se apaga.** Pedidos nunca saem (`pedidos.md`). Produtos
  arquivam-se; um arquivado que a gerente **elimina** (ponto 44, `0020`) só se
  apaga de verdade se nada aponta para ele — nenhum pedido, nenhum kit —, e
  senão fica com `eliminado_em`, escondido de todas as leituras.
  As chaves estrangeiras não levam `ON DELETE CASCADE`.

## O catálogo

### `familias` — o nível de cima (pedido de 26/11, migração `0012`)

A 26/11 a casa pediu as famílias de volta, **dela**: a gerente ordena as
famílias da `/encomendas` e, dentro de cada uma, as categorias, num sítio só do
painel, e cria famílias novas — a primeira é o **Natal**. Desfaz a parte
«acabam as famílias» da decisão de 15/11; o resto (as categorias são dela,
todas) fica. **Cada produto vive numa categoria só, e cada categoria numa
família só** (decidido a 26/11): para pôr um produto no Natal, muda-se de
categoria.

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | `text` chave primária, `[a-z0-9-]` | a âncora da secção na `/encomendas`; nunca muda |
| `nome_pt`, `nome_en` | `text`, `text` nulo | as mesmas regras das categorias |
| `posicao` | `integer >= 0` | a ordem da loja; sem `UNIQUE`, como nas categorias |
| `arquivada` | `boolean`, `false` por defeito | |
| `oculta` | `boolean`, `false` por defeito | o «olhinho» (ponto 45, migração `0022`): a família e os produtos dela saem do site e não se encomendam, sem nenhum produto mudar; no painel continua à vista |

- ⚠️ **Não é a `produtos.familia`**, que decide o cartão e a página (pessoas
  num kit de festa, o configurador no bolo por medida). Essa fica.
- **O nome é único entre as que estão em uso** (`familias_nome_unico`).
- **Uma família com categorias não se apaga** (a chave estrangeira de
  `categorias.familia_id`).
- ⚠️ **`categorias.familia_id` tem `DEFAULT 'da-ementa'`, só por causa do
  deploy.** Entre aplicar a `0012` e o deploy do código novo, o código antigo
  continua a criar categorias da carta sem família a cada produto gravado
  (`categoriaNova`); sem o `DEFAULT`, o `NOT NULL` recusava-as e o painel dava
  erro nesses minutos. O código novo escreve sempre a família. Sai numa
  limpeza, quando já não correr código de antes da `0012`.
- **A ordem no production:** ramo `antes-0012`, aplicar a `0012`, merge do
  esquema e só depois o da funcionalidade (#162), que lê a tabela no build — ao
  contrário, o build falha (`relation "familias" does not exist`). O mesmo no
  `desenvolvimento` antes da Preview do #162.
- As de partida são as secções da `/encomendas` de hoje, **com as âncoras de
  hoje**: `festas`, `kits-bolo`, `boxes`, `da-ementa` (o cabeçalho e o rodapé
  levam lá). ⚠️ **O Natal não vem da migração** (decidido a 27/11): cria-o a
  gerente em «Famílias e categorias», para a `0012` não escrever nada que não
  saia da base (a regra 1 de cima). A `0012` dá a cada categoria a sua: as três das
  encomendas a do mesmo nome, as da carta a `da-ementa`. Não muda o nome nem a
  posição de nenhuma categoria (as regras do catálogo do `production`).

### `seccoes` — o nível de baixo (pedido de 27/11, migração `0012`)

A `/encomendas` tem três níveis: **Família › Categoria › Secção** («Da carta ›
Doces › Vegan»). **Cada secção é de uma categoria só**, pela ordem da gerente,
e uma categoria sem secções mostra os produtos diretamente.

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | `text` chave primária, `[a-z0-9-]` | não vai em âncora nenhuma |
| `categoria_id` | `text` → `categorias` | as secções andam com a categoria quando ela muda de família |
| `nome_pt`, `nome_en` | `text`, `text` nulo | as mesmas regras das categorias; único dentro da categoria |
| `posicao` | `integer >= 0` | a ordem dentro da categoria |
| `arquivada` | `boolean` | |

- **`produtos.seccao_id`**, nulo = sem secção. ⚠️ **A secção de um produto é
  sempre da categoria dele**, e quem o garante é a chave estrangeira composta
  `produtos_seccao_da_categoria` (`(categoria_id, seccao_id)` →
  `seccoes(categoria_id, id)`, sobre o `UNIQUE` `seccoes_categoria_id_unico`).
  Com `seccao_id` nulo não se confere. Mudar um produto de categoria obriga a
  largar ou mudar a secção na mesma instrução.
- **Nascem vazias** (decidido a 27/11): nenhuma migração as tira da carta. É a
  gerente quem as cria e arruma os produtos.

### `categorias` — as da gerente (#124, migração `0008`)

Decidido a 15/11: acabam as famílias e a gerente cria, renomeia e ordena as
categorias — **todas**, kits e boxes incluídos (`painel-gerente.md` › Produtos).
Desde 26/11 cada uma vive numa família (`familia_id`, migração `0012`), e a
`posicao` conta dentro da família.

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | `text` chave primária, `[a-z0-9-]` | vai nas âncoras e nunca muda, mesmo quando o nome muda |
| `nome_pt`, `nome_en` | `text`, `text` nulo | sem nome em branco, até 60 carateres (o limite do `EsquemaOrdemCategorias`) |
| `posicao` | `integer >= 0` | a ordem da loja |
| `arquivada` | `boolean`, `false` por defeito | uma que já teve produtos não se apaga, arquiva-se |

- **O nome é único entre as que estão em uso na mesma família, sem distinguir
  maiúsculas** (`categorias_nome_unico`, um índice parcial sobre `familia_id` e
  `lower(nome_pt)`; até à `0012` era sobre o catálogo todo). Uns «Doces» no
  Natal e outros na carta lêem-se cada um debaixo da sua família. Dois na mesma
  família eram a armadilha 8 de volta: duas secções iguais na loja, e a gerente
  sem saber em qual pôs o produto. Uma arquivada não ocupa o nome — a do Natal
  deste ano não impede a do próximo.
- **A `posicao` não é única, de propósito.** Reordenar troca posições, e uma
  regra de unicidade recusava a troca a meio da instrução. Quem lê desempata
  pelo `id`.
- **Uma categoria com produtos não se apaga**: a chave estrangeira recusa-o,
  arquivados incluídos (`produtos_categoria_id_categorias_id_fk`). Uma que nunca
  teve produtos apaga-se.

As 12 de partida saem do que cada produto é hoje (`src/db/categorias.ts`):

| Categoria (`id`) | Nome | De onde vem |
|---|---|---|
| `festas` | Kit Festas | os 3 kits de festa |
| `kits-bolo` | Bolo e mesa decorada | os 3 kits de bolo **e o bolo por medida**, que já vive nessa grelha |
| `boxes` | Boxes para dias especiais | as 5 boxes |
| `casa-pausa` | Para uma pausa | carta da casa |
| `casa-salgados` | Salgados | carta da casa |
| `casa-doces` | Doces | carta da casa |
| `casa-bebidas` | Bebidas | carta da casa (os títulos das bebidas ficam na `subcategoria`) |
| `fim-de-semana-pratos` | Pratos de fim de semana | almoço de fim de semana |
| `vegan-salgados` | Salgados vegan | carta vegan |
| `vegan-doces` | Doces vegan | carta vegan |
| `vegan-bolos-inteiros` | Bolos inteiros vegan | carta vegan |
| `chocolate-formatos` | Chocolate do Dubai | chocolate |

Os `id` da carta são o `{carta}-{categoria}` de hoje, que já é a âncora das
secções (`SeccaoEmenta`), e os das encomendas são as âncoras da `/encomendas`.
A ordem de partida é a da `/encomendas`: as encomendas primeiro, depois a carta
pela ordem das cartas e, dentro de cada uma, pela ordem que a gerente gravou
(#87). Os nomes são os das páginas; a gerente muda-os.

**Simples e composto** é a coluna `produtos.tipo`. Composto é o que se descreve
pelo que leva: os 11 kits e boxes. O bolo por medida é simples — as massas e os
recheios dele são escolhas, que a #88 passa a variâncias. Hoje, **o que um
composto leva vive na `composicao` das variantes**, em texto.

Com a #88 (decidido a 25/11, `painel-gerente.md` › Simples e compostos), **a
variante passa a ser o grupo do composto** — já tem nome e preço, e os pedidos
gravados já guardam o `variante_id` e o nome —, e o que leva deixa de ser
texto: passa à tabela `variantes_leva`, de **produtos simples** com quantidade
(opcional). No simples, as variantes são os tamanhos (opcionais); sem tamanhos,
fica com uma só, a `"unica"`, como hoje. As tabelas estão em › A personalização,
abaixo (migração `0011`).

#### A passagem, em três tempos

⚠️ **Hoje quem manda continua a ser a `familia`, a `carta` e a `categoria`.**
O esquema muda antes do código, e o site não pode parar a meio:

1. **Este PR (`0008`).** As colunas novas nascem e enchem-se a partir das
   antigas — na migração para os 107 produtos da Neon, e no
   `src/db/categorias.ts` para a importação e para o painel (criar e editar um
   produto escrevem as duas). Pôr um artigo numa carta e categoria que ninguém
   usava cria a categoria no fim (`categoriaNova`). **As duas contas, SQL e
   TypeScript, provam-se iguais** sobre o catálogo inteiro em
   `src/db/migracao-categorias.test.ts`.
2. **A fronteira (Gonçalo, #124).** Os tipos e as funções passam a ler
   `categoria_id`, `tipo` e `categorias.posicao`; o painel ganha o «+», o
   renomear e o ordenar. ⚠️ Até lá, ordenar no separador **Categorias** continua
   a gravar a `casa.ordem_ementa` e **não** a `categorias.posicao`: se a
   gerente reordenar antes, o PR da fronteira recalcula a posição com a mesma
   conta da `0008`.
3. **A limpeza.** Uma migração tira a `familia`, a `carta`, a `categoria`, o
   `aparece_na_ementa` e a `ordem_ementa.categorias`, e sai o
   `src/db/categorias.ts`. Só depois de nada as ler.

#### A ordem do deploy — a base de dados antes do código

Este ponto é a fonte única da ordem de migração e deploy; a checklist de
`ligar-a-neon.md` remete para aqui. **Migrar primeiro não é sempre compatível
com o código antigo:** é preciso verificar também as escritas, não só as
leituras. Na `0008`, as colunas obrigatórias criam a janela descrita abaixo.

⚠️ **O `next build` lê os produtos da base de dados** (as páginas estáticas), e
desde a `0008` pede o `categoria_id` e o `tipo`. Um build contra uma base sem a
`0008` falha com `column "categoria_id" does not exist`. Foi o que aconteceu ao
preview do #134: a Preview aponta para o `desenvolvimento` (`ligar-a-neon.md`),
que não estava migrado.

- **Preview:** migrar o `desenvolvimento` (`npm run bd:migrar`) e refazer o
  deploy. Os previews de outros PRs, feitos a partir do `main`, passam a correr
  sobre um esquema mais novo do que o código deles: ler continua a funcionar,
  criar um produto ou um pedido pode falhar. É o ramo de desenvolvimento.
- **Produção:** integrar → `npm run bd:migrar` no `production` → refazer o
  deploy. Se o deploy correr antes da migração, o build falha e o site no ar
  fica como estava: não parte nada, refaz-se depois.
- **Entre migrar e o deploy novo ficar no ar** (uns minutos), o código antigo
  corre sobre o esquema novo: ler e editar produtos funcionam, mas **criar um
  produto no painel falha**, porque a coluna é obrigatória e o código antigo
  não a escreve. Não se cria nenhum produto durante a passagem — não vale a
  pena um `DEFAULT` inventado para tapar esses minutos.

A `0008` mantém o preenchimento e o `NOT NULL` na mesma migração, como revisto
no #134. Dividir em expansão e contração exigiria uma segunda migração e um
novo preenchimento dos produtos criados pelo código antigo entre as duas.
**Esta passagem faz-se antes de a casa recriar o catálogo por categorias e
nunca no dia do lançamento.**

**Passagem da 0026 para a 0027 (pedidos)**

1. Aplicar a `0026` no `desenvolvimento` e verificar a Preview. A migração amplia o
   `CHECK` de `cancelado_por`. Os pedidos que a versão antiga gravou com `gerente` conservam esse valor.
2. Antes de migrar o `production`, criar na Neon o ramo de segurança **`antes-0026`** a partir de `production`.
3. Aplicar a `0026` em `production`. Durante estes minutos o código antigo pode continuar a ler e gravar pedidos.
4. Fazer o deploy do código que lê `gerente` como `loja` e grava as novas iniciativas da casa como `loja`.
   Confirmar a leitura de um cancelamento antigo no balcão.
5. **Pendente, em migração própria depois do deploy:** quando todos os processos já usarem o código novo,
   a `0027` reescreve `gerente` para `loja` e restringe o `CHECK` a `cliente` e `loja`.
   Antecipar a reescrita faria a validação do código antigo falhar ao abrir o balcão.

#### O catálogo do `production` é da casa (desde 27/11/2026)

A 27/11 a gerente começa a preencher o catálogo no painel do `production`:
preços, descrições, alergénios, tempos de produção, fotografias, variâncias.
**Daí para a frente, o que lá está é trabalho dela e não tem outra cópia.** Os
JSON foram só o ponto de partida da importação, e o `desenvolvimento` já tem
dados diferentes (na `0011`, sete produtos com sabores contra seis). Quatro
regras seguram isso:

1. **Uma migração só preenche o que ela própria cria, e só a partir do que já
   está na base.** Uma coluna ou tabela nova pode nascer cheia a partir das
   colunas que já existem, como na `0005` (o `pede_confirmacao` sai dos preços),
   na `0008` (a categoria sai da família, da carta e da categoria) e na `0011`
   (as variâncias saem das `escolhas`). **Nunca altera um valor que a gerente
   edita**, e nunca escreve um preço, um tempo, um alergénio ou uma
   classificação escritos à mão no SQL. Uma coluna nova sem origem nasce com o
   valor que quer dizer «por preencher» (`NULL`), e não com um inventado.
2. **Antes de cada migração no `production`, um ramo de segurança.** Neon →
   **Branches** → **New branch**, com o `production` como pai e os dados de
   agora. Leva o nome da migração (`antes-0012`). Ao contrário da janela de
   restauro, não caduca. Só se apaga depois de o deploy novo estar no ar e o
   catálogo conferido.
3. **O `production` nunca se repõe a partir do `desenvolvimento` nem dos
   JSON.** O `npm run bd:importar` já recusa uma base com produtos. Essa recusa
   não se contorna, nem esvaziando a tabela antes. Voltar a um ponto do passado
   segue o `restauro.md`, que começa por olhar num ramo: restaurar o
   `production` desfaz também tudo o que a gerente gravou depois desse ponto.
4. **Uma limpeza que tira colunas** (a da #124, a das `escolhas`) só corre
   depois de duas confirmações. Primeiro, que nenhum código lê essas colunas.
   Depois, com uma consulta só de leitura **no próprio `production`**, que o
   que elas guardavam já está nas colunas novas, produto a produto.

E duas coisas que a gerente deve saber, porque o painel ainda não a protege
delas: **gravar por cima é definitivo**, porque o histórico de alterações é a
#121, depois do lançamento. E **ganha a última gravação**: o mesmo produto aberto
em dois separadores, ou por duas pessoas, fica com o que se gravou por último.

⚠️ A janela de restauro tem de estar nos **7 dias** (`restauro.md`) antes de ela
começar. Com as 6 horas do plano gratuito, um erro descoberto no dia seguinte
já não tem volta.

### `produtos`

| Coluna | Tipo | Do contrato |
|---|---|---|
| `id` | `text` chave primária | `id` (`nata`, `festa-premium`) |
| `posicao` | `integer` | a ordem do catálogo; um produto novo vai para o fim |
| `origem` | `text` `CHECK` (`ementa`, `encomendas`) | `origem` |
| `familia` | `text` `CHECK` (`ementa`, `festa`, `bolo`, `box`, `medida`) | `familia` — sai na limpeza da #124 |
| `categoria_id` | `text` → `categorias` | a categoria da gerente (#124); até a fronteira a ler, sai da família, da carta e da categoria |
| `tipo` | `text` `CHECK` (`simples`, `composto`) | #124; idem |
| `nome_pt`, `nome_en` | `text`, `text` nulo | `nome` |
| `descricao_pt`, `descricao_en` | `text` nulo | `descricao` |
| `carta`, `categoria`, `subcategoria` | `text` nulo | iguais |
| `unidade` | `text` `CHECK` (`un`, `kg`) | `unidade` |
| `encomenda_em` | `text NOT NULL`, default `kg`, `CHECK produtos_encomenda_em` | `encomendaEm`: `kg` ou `un`, este só com preço ao kg (`0023`) |
| `peso_unidade_g` | `integer` nulo, `CHECK produtos_peso_unidade` (só ao kg, 1–100 000) | legado da `0021`, fora do contrato do produto e sem uso em pedidos novos desde a `0023` |
| `escolhas` | `text[]` | ⚠️ a `0011` passa-as a variâncias, e a fronteira da #88 deixa de a ler; sai numa migração à parte |
| `opcoes` | `jsonb`, `[]` por defeito | `opcoes` (#88): tirar, «sem queijo» |
| `tempo_producao_unidade`, `tempo_producao_valor` | `text`, `numeric`, nulos | `tempoProducao` — `NULL` é «por preencher» |
| `quantidade_minima`, `multiplo` | `numeric` `> 0` | iguais |
| `a_venda_online`, `aparece_na_ementa` | `boolean` | iguais |
| `alergenios` | `text[]` nulo | ⚠️ `NULL` é «por responder», `{}` é «sem alergénios» |
| `alergenios_revistos` | `boolean` | Migração 0019. Nasce falso, inclusive nos produtos existentes. Só pode ser verdadeiro quando a lista foi respondida. A migração preserva as listas existentes. |
| `vegan`, `sem_gluten` | `boolean` | iguais |
| `pede_confirmacao` | `boolean`, `false` por defeito | `pedeConfirmacao` — «Necessita de confirmação da loja», da gerente (`painel-gerente.md`) |
| `fotos` | `text[]` | os URLs do Vercel Blob (#32) |
| `sinal_percent` | `integer` nulo, `CHECK` 1–100 | `sinalPercent` |
| `limite_quantidade`, `limite_modo` | `integer`, `text` (`porDia`, `total`), nulos | `limite` |
| `arquivado`, `fora_de_venda` | `boolean` | iguais |
| `eliminado_em` | `timestamptz` nulo, `CHECK produtos_eliminado_arquivado` (só com `arquivado`) | «Eliminar» no painel (ponto 44, migração `0020`); `NULL` é «não eliminado» |
| `dias_sem_encomenda` | `jsonb NOT NULL`, `[]` por defeito, `CHECK produtos_dias_sem_encomenda` (lista) | intervalos inclusivos `{de, ate, minimo?}` de dias de Lisboa em que este produto não se encomenda (migração `0014`); com `minimo`, encomenda-se a partir dele, por linha (01/12/2026, sem migração: o `CHECK` só exige a lista) |
| `esgotado_no_dia` | `date` nulo | o dia de Lisboa; amanhã já não vale |

**O `id` é o próprio código, e não um número.** O contrato diz que ele nunca
muda e usa-o em todo o lado — no URL, no cesto guardado no browser, nas linhas
dos pedidos. Um número por baixo obrigava a traduzir número ↔ código em cada
leitura e escrita, sem ninguém de fora o ver. O código gera-se no servidor a
partir do nome, como já faz o `json-painel.ts` (`croissant`, `croissant-2`…). O
`produtos(slug)` único do `robustez.md` é esta chave primária.

**O `pede_confirmacao` nasce calculado, e não do `DEFAULT`** (migração `0005`).
O `false` por defeito é o de um produto novo. Os que já existem ficam ligados só
se não tiverem preço nenhum — nenhuma variante com `preco_cent` —, a mesma conta
do `pedeConfirmacaoInicial` (`regras.ts`); é um `UPDATE` escrito à mão a seguir
à coluna que o `drizzle-kit` gera, e numa base vazia não muda nada. Daí para a
frente é da gerente. A prova sobre uma base que já tem produtos está em
`src/db/migracao-pede-confirmacao.test.ts`.

A **0014 — dias sem encomenda** só acrescenta a coluna e o CHECK de lista.
Nasce vazia: nenhuma data é deduzida nem altera o trabalho da gerente. O código
anterior não a usa. Ordem: PR de esquema → ramo de segurança `antes-0014` na
Neon → aplicar no `desenvolvimento`, depois no `production` → PR da função.
Conferir as contagens antes e depois. **Aplicar antes de publicar o PR de esquema**:
o ORM seleciona as colunas declaradas, e o build desse PR com base de dados já
precisa da coluna. O código anterior em produção continua compatível. Não se
aplicam migrações neste PR.

A **0020 — produtos eliminados** (ponto 44 do feedback da Andreia, 03/12/2026)
acrescenta `eliminado_em` e o `CHECK produtos_eliminado_arquivado`. A gerente
quer tirar um produto de vez — no fim do Natal, o bolo-rei — e não só
arquivá-lo. Mas um produto que já esteve num pedido **não se pode apagar**: as
`linhas_pedido` apontam para ele, e um pedido nunca se perde. Por isso o
«Eliminar» do painel faz uma de duas coisas:

- **nunca foi encomendado** → apaga-se de verdade, com as variantes e as fotos;
- **já foi encomendado** → fica na base com `eliminado_em` preenchido e some de
  todo o lado: site, painel (arquivados incluídos), pesquisa, `sitemap.xml`. A
  linha do pedido já guarda uma cópia do nome e do preço, e não precisa dele.

O `CHECK` obriga um eliminado a estar também arquivado: a loja já esconde os
arquivados, e uma leitura que se esqueça do `eliminado_em` não o põe à venda.
Um instante e não um `boolean`, para se saber quando e o trazer de volta à mão
(`eliminado_em = NULL`); o painel não tem «desfazer», porque o pedido é «de
vez». Nasce `NULL` em todos os produtos: a migração não escreve nada.

Ordem, a mesma da `0014`: PR de esquema → ramo de segurança `antes-0020` na
Neon → aplicar no `desenvolvimento`, depois no `production` → merge do PR de
esquema → PR da função.

**A função** (`eliminarProduto`, em `src/lib/dados/bd.ts`):

- **Quem esconde é o `lerProdutos`** (`src/db/catalogo.ts`), e não cada
  chamada: junta `eliminado_em IS NULL` a qualquer condição. Loja, painel,
  cesto, peças de um kit e `sitemap.xml` passam todos por ele.
- **Recusa** (`dados-invalidos`) um que não esteja arquivado, e um que um kit
  ainda leve, kits arquivados incluídos (`campos: ["kits"]`): é no kit que se
  tira. Um kit **eliminado** que o leve não impede: o simples fica marcado.
- **Apagar de verdade é um lote** que prende a linha (`SELECT … FOR UPDATE`) e
  repete em cada `delete` a condição «arquivado e por eliminar»: se o produto
  voltou ao site a meio, nada sai, nem as variantes. Apaga as ligações às
  variâncias e aos extras (as peças ficam), os contadores de quantidades que
  sobraram de pedidos de teste apagados, as variantes (o que levam vai em
  cascata) e o produto. Se um pedido ou um kit passou a apontar para ele a
  meio, a chave estrangeira recusa e o lote volta atrás (`estado-mudou`).
- **As fotos** saem do Blob só quando o produto saiu da base, e só as que
  nenhum outro produto mostra (`eliminar`, em `acoes-gestao.ts`). As de um
  marcado ficam, para o poder trazer de volta à mão.
- **O id de um marcado continua ocupado**: um produto novo com o mesmo nome
  fica `bolo-rei-2`. O de um apagado fica livre.

A **0021 — peso por unidade** guardou `produtos.peso_unidade_g` e
`linhas_pedido.unidades`. A **0023 — encomenda à unidade**, pedida pela Andreia
em 03/12, substitui a necessidade de pesar cada produto no editor:

- `produtos.encomenda_em`: `kg` por defeito, ou `un` só quando `unidade = kg`.
  A migração preenche **apenas esta coluna nova** com `un` onde já existe
  `peso_unidade_g`. Não muda mínimos, passos, preços nem outros valores da casa.
- As linhas já têm o necessário: `unidades`, `total_cent` nulo e o preço do kg.
  O `CHECK linhas_pedido_precos` passa a permitir preço unitário conhecido e
  total nulo **só ao kg com unidades**; recusa negativos, total sem preço e
  preço sem total nos outros casos. Não se acrescenta coluna às linhas.
- Nas novas linhas à unidade, `quantidade` e `unidades` são a contagem, sem peso
  estimado. Os pedidos antigos mantêm os kg estimados e os totais de antes; a
  apresentação distingue-os pelo total nulo (`quantidadeDaLinha`).
- `pedidos_desconto` não muda: total e desconto são só da parte conhecida.
  Estas linhas não são sob orçamento e podem integrar pedidos confirmados.
- `peso_unidade_g` fica por compatibilidade, sem edição nem cálculos novos.
  Apagá-la é outra migração e outro PR.

**Aplicação pelo Gonçalo na consola Neon**, com ramo de segurança antes de cada
base: aplicar a `0023` → merge do PR de esquema → merge do PR da função. Não
fazer merge do esquema antes de aplicar: o ORM passa a ler a coluna nova.
Nenhuma migração é aplicada à Neon durante a implementação ou os testes locais.

### 0025 — vários bolos, por cobertura (10/12)

Acrescenta apenas `produtos.bolo_personalizavel` (`boolean NOT NULL DEFAULT true`)
e `produtos.bolo_cobertura` (`text` nulo). O `CHECK produtos_bolo_cobertura`
aceita `NULL`, `pasta-de-acucar`, `butter-cream` e `outra`. Cada bolo pode assim
reutilizar as mesmas tabelas de compatibilidade com uma restrição própria.
`true` e `NULL` conservam o configurador de hoje nos produtos existentes.
Não altera nenhum valor que a gerente editou, nem copia conteúdo dos JSON.

Ordem: **PR de esquema → ramo de segurança `antes-0025` na Neon → aplicar no
`desenvolvimento`, depois no `production` (pelo Gonçalo, na consola) → merge do
PR de esquema → merge do PR da função**. O ORM passa a selecionar as colunas
novas: a migração tem de estar aplicada antes do deploy do esquema. Durante a
implementação só se aplica em PGlite local, nunca numa base Neon.

### `variantes`

| Coluna | Tipo | Do contrato |
|---|---|---|
| `produto_id` | `text` → `produtos` | — |
| `id` | `text` | `id` (`unica`, `20`) |
| `posicao` | `integer` | a ordem dos escalões (20, 30, 50…) |
| `rotulo_pt`, `rotulo_en` | `text` nulo | `rotulo` |
| `pessoas` | `integer` nulo | `pessoas` |
| `preco_cent` | `integer` nulo, `>= 0` | ⚠️ `NULL` é **sob orçamento**, nunca zero |
| `composicao` | `jsonb` | `composicao`, validada pelo `EsquemaGrupoComposicao` |
| `ativa` | `boolean`, `true` por defeito | `ativa` (#88): desligada sem se apagar |

Chave primária `(produto_id, id)`: a `unica` repete-se em todos os produtos.

**A composição vai em `jsonb` e não em tabelas** porque só se mostra — ninguém
pergunta «que kits levam rissóis?» — e o pedido guarda a sua própria cópia em
texto. Duas tabelas a mais para um dado que se lê inteiro e se escreve inteiro
eram duas tabelas para manter sem ganho nenhum.

### A personalização (#88, migração `0011`)

As peças de `painel-gerente.md` › Simples e compostos. **O conteúdo é da
gerente**: o esquema só recusa o que não é conteúdo — um preço negativo, um
máximo de zero, uma variância sem escolhas, um kit dentro de si próprio.

| Tabela | O que guarda | Chave |
|---|---|---|
| `variancias` | `id`, `nome_pt`, `nome_en`, `escolhas` (`jsonb`: `id`, `nome`, `acrescimoCent`, `ativa`) | `id` |
| `produtos_variancias` | que variâncias tem cada produto, e por que ordem | `(produto_id, variancia_id)` |
| `extras` | `id`, `nome_pt`, `nome_en`, `preco_cent` `>= 0`, `maximo` `>= 1`, `ativo` | `id` |
| `produtos_extras` | que extras tem cada produto, e por que ordem | `(produto_id, extra_id)` |
| `variantes_leva` | o que leva cada grupo de um composto: `simples_id` → `produtos`, `quantidade` nula | `(produto_id, variante_id, posicao)` |

E três colunas: `produtos.opcoes`, `variantes.ativa` e
`linhas_pedido.personalizacao`.

**As variâncias e os extras não são do produto: ligam-se a ele.** É o «Usar de
outro produto › ligar»: a mesma variância em dez produtos, e mudar o preço de
uma escolha muda-o nos dez — e desligar o extra do queijo desliga-o em todos.
Copiar é criar outra linha. **As opções não se ligam** (são de cada produto), e
nada aponta para elas: vão em `jsonb` no produto. Pela mesma razão as escolhas
de uma variância vão em `jsonb` dentro dela.

**O que um grupo leva é tabela, com chave estrangeira para `produtos`**, e não
`jsonb` como a `composicao`: é por ela que o painel diz «está em 3 kits» antes
de se arquivar um simples. A chave para `variantes` é **em cascata**, porque as
variantes de um produto trocam-se inteiras ao gravar (`editarProduto`). Um
produto entra uma vez por grupo (`variantes_leva_unico`): é por ele que o
cliente escolhe as variâncias de dentro. ⚠️ Que o `simples_id` seja mesmo
`simples` (não há kits dentro de kits) **confere-o a fonte ao gravar** — um
`CHECK` não vê outras tabelas, e um gatilho por isto era pesado demais.

**As `escolhas` de hoje passam a uma variância a 0 €** na própria `0011`: os
seis artigos da carta com sabores ganham a variância `<produto>-sabor`, com as
escolhas `s1`, `s2`… pela ordem de lá — os mesmos ids que a fonte dos JSON dá.
A coluna `escolhas` fica para o código de antes continuar a correr até ao
deploy da fronteira, e sai depois. A prova está em
`src/db/migracao-personalizacao.test.ts`.

**A `0011` só acrescenta**: tabelas novas, colunas com valor por defeito ou
nulas. O código antigo corre sobre ela sem falhar em nada — nem a criar um
produto, ao contrário da `0008` —, por isso a ordem do deploy é a de sempre
(› A ordem do deploy) sem janela nenhuma.

## A casa — uma linha só

`casa`, com `id smallint` chave primária e `CHECK (id = 1)`: há uma casa, e a
restrição impede que um erro crie a segunda.

| Coluna | Tipo | Do contrato |
|---|---|---|
| `horario_loja`, `horario_cozinha` | `jsonb`, a cozinha nula | `loja`, `cozinha` (`HorarioSemanal`) |
| `dias_fechados` | `jsonb` | `diasFechados` |
| `duracao_vaga_minutos`, `dias_a_frente` | `integer` | iguais |
| `limite_por_vaga` | `integer` nulo | `limitePorVaga` |
| `limiar_livre`, `limiar_media` | `integer` | `limiaresAfluencia` |
| `aceitar_cancelamentos_site`, `devolver_sinal_ao_cancelar` | `boolean`, `false` por defeito | `DefinicoesLoja` |
| `valor_minimo_cent` | `integer` nulo | `valorMinimoCent` |
| `pausa_ate` | `timestamptz` nulo | `pausaAte` |
| `ordem_ementa` | `jsonb` | `OrdemEmenta` |
| `versao_pedidos` | `bigint` | `versaoPedidos` |
| `pin_equipa_hash` | `text` nulo | a entrada no painel (#33) |

**Os horários vão em `jsonb`** porque a gerente grava-os sempre inteiros
(`guardarHorarios` recebe o `EsquemaHorarios` todo), o motor lê-os inteiros, e
nenhuma consulta SQL pergunta por um dia da semana. O `EsquemaHorarios` valida-os
ao gravar; um `jsonb` que não passe no esquema ao ler é um erro, não um dado.

**A cozinha entra com a importação**: 06:00–11:00 todos os dias, como a casa
respondeu a 11/10 (`CONFIGURACAO_JSON`). A coluna continua a aceitar `NULL`, e
sem cozinha o calendário diz «indisponível» em vez de inventar. A cozinha de
exemplo do modo de teste só tapa esse `NULL` na loja, e nunca é gravada.

**A ordem das categorias vive no `ordem_ementa`**, e não numa tabela à parte
(#87). A gerente só muda a ordem, nunca o conjunto: o
`guardarOrdemCategorias` aceita uma permutação das categorias gravadas, e é a
própria instrução que o confere (as mesmas nos dois sentidos, com `@>`, e o
mesmo tamanho), sem ler primeiro e escrever depois. Mexe só nas `categorias`:
as `cartas` e as `subcategorias` ficam como vieram do impresso. O
`criarProduto` e o `editarProduto` recusam uma categoria que não esteja na
ordem — ficava órfã, fora da «Da carta» (e, até 12/11, da `/ementa`).

### `opcoes_bolo` — as opções do bolo personalizado (#152, migração `0016`)

Também **uma linha só** (`id smallint`, `CHECK opcoes_bolo_uma_so`), com o
objeto inteiro do `EsquemaOpcoesBolo` (`tipos.ts`): tamanhos, massas,
coberturas, recheios, «à volta», toppings, toppings extra e fotos.

| Coluna | Tipo | Do contrato |
|---|---|---|
| `opcoes` | `jsonb NOT NULL`, `CHECK opcoes_bolo_objeto` (um objeto) | `OpcoesBolo` |
| `gravadas_em` | `timestamptz NOT NULL` | quando a gerente gravou por último (o `agora` de quem grava) |

- **Em `jsonb` pela mesma razão dos horários**: a gerente grava-as inteiras
  (`guardarOpcoesDoBolo`), o configurador e o servidor leem-nas inteiras, e
  nenhuma consulta pergunta por uma massa. O `EsquemaOpcoesBolo` valida ao
  gravar e outra vez ao ler; um `jsonb` que não passe é um erro, não um dado.
  Os pedidos não apontam para aqui: guardam o texto das escolhas, e mudar uma
  opção nunca muda um pedido feito.
- **Tabela à parte, e não uma coluna da `casa`**: a `casa` lê-se inteira no
  calendário, no checkout e em cada cotação, e as opções (~150 KB: 21 massas × 48
  coberturas…) iam em todas essas leituras sem ninguém as usar.
- ⚠️ **Nasce vazia, e vazia quer dizer «as de partida»** — as do PDF da casa,
  em `src/data/bolos-personalizados.json`. A migração não as copia (regra 1 do
  catálogo do `production`: nada escrito à mão no SQL num valor que a gerente
  edita). A fonte lê a linha e, sem ela, o JSON; a **primeira gravação** da
  gerente cria a linha, e daí para a frente o JSON deixa de contar — um deploy
  que mude o JSON já não mexe no que ela gravou.
- **Ganha a última gravação**, como nos horários e nos produtos: o painel não
  avisa se outra pessoa gravou entretanto.

A **0016** só cria a tabela, vazia: não lê nem muda nenhuma das outras, e o
código anterior não a usa. Ordem: PR de esquema → ramo de segurança
`antes-0016` na Neon → aplicar no `desenvolvimento`, depois no `production` →
PR da fonte, que só se publica com a tabela já nas duas bases (o `opcoesDoBolo`
passa a lê-la).

## Os pedidos

### `pedidos`

| Coluna | Tipo | Do contrato |
|---|---|---|
| `id` | `uuid` chave primária | `id` (o `json.ts` já gera um UUID) |
| `referencia` | `text` único | `DAM-DDMM-XXXX` |
| `estado` | `text` `CHECK` dos 8 estados (`ESTADOS_PEDIDO`) | `estado` |
| `criado_em`, `levantamento_em` | `timestamptz` | iguais |
| `pago_em`, `impresso_em`, `entregue_em`, `cancelado_em`, `reagendado_em` | `timestamptz` nulo | iguais |
| `versao` | `integer NOT NULL DEFAULT 1`, `CHECK (versao >= 1)` | Versão deste pedido, incrementada pelo gatilho em cada `UPDATE` (0026) |
| `alterado_em`, `talao_alteracao_em` | `timestamptz` nulos, `CHECK pedidos_talao_alteracao` | Última edição e edição cujo talão já saiu (0026) |
| `talao_cancelamento_em` | `timestamptz` nulo, `CHECK pedidos_talao_cancelamento` | `talaoCancelamentoEm` — quando a impressora confirmou o talão de cancelamento; só num `cancelado` com `impresso_em`. É a fila dele: o aparelho do balcão imprime-o quando abrir, mesmo que o cancelamento tenha sido feito com ele fechado (`0018`, 29/11, `impressao.md`) |
| `confirmado_em` | `timestamptz` nulo | `confirmadoEm` — quando ficou `confirmado`; fica depois de entregue ou cancelado (migração `0006`) |
| `expira_em` | `timestamptz` nulo | `expiraEm` — o prazo da casa num `por-confirmar`, 48 h corridas; num `a-aguardar-aceite`, as 24 h do cliente para aceitar, que a proposta grava por cima (`0010`); fica depois |
| `aceite_em` | `timestamptz` nulo | `aceiteEm` — quando o cliente aceitou a resposta da casa |
| `proposta_versao` | `integer` `>= 0`, por defeito `0` | `propostaVersao` — sobe a cada resposta com preço ou hora novos; `0` é nunca houve proposta (migração `0009`) |
| `proposta_em` | `timestamptz` nulo | `propostaEm` — quando a casa fez a última proposta |
| `levantamento_anterior_em` | `timestamptz` nulo | `levantamentoAnteriorEm` — a hora que o cliente pediu, quando a proposta a mudou |
| `reagendado_de` | `timestamptz` nulo, `CHECK pedidos_reagendado_de` | `reagendadoDe` — a hora de levantamento antes do último reagendamento (migração `0015`, 28/11); só com `reagendado_em` — ver abaixo |
| `causa_expiracao` | `text` nulo `CHECK` (`sem-resposta-da-casa`, `sem-pagamento`, `sem-aceite-do-cliente`) | `causaExpiracao` — só num `expirado`, e sempre nele; a terceira desde a `0010` |
| `cliente_nome`, `cliente_email`, `cliente_telefone` | `text` | `cliente` — o telefone é obrigatório, em E.164 (`CHECK ^\+[1-9][0-9]{6,14}$`), como no `EsquemaCliente` |
| `cliente_nif`, `conta_id` | `text` nulo | `cliente` |
| `observacoes` | `text` nulo | `observacoes` |
| `observacoes_da_loja` | `text` nulo, `CHECK pedidos_observacoes_da_loja` (não vazio, até 1000 caracteres) | `observacoesDaLoja`: a mensagem da gerente ao confirmar ou propor (migração `0024`, #213). Separada das `observacoes`, que são do cliente |
| `total_cent`, `pago_online_cent` | `integer` `>= 0` | iguais — o `total_cent` é o que o cliente paga, **já com o desconto** |
| `desconto_percentagem`, `desconto_cent` | `integer`, `0` por defeito, `CHECK pedidos_desconto` | o desconto da loja que o pedido teve (migração `0013`, 27/11) — ver abaixo |
| `modo_pagamento` | `text` `CHECK` (`na-loja`, `total`, `sinal`, `transferencia`) | `modoPagamento` — o `total` e o `sinal` são do Stripe, e dormem; a `transferencia` é a das entregas (migração `0017`, 29/11) |
| `entrega_rua`, `entrega_porta`, `entrega_codigo_postal`, `entrega_localidade` | `text` nulo, `CHECK pedidos_entrega_morada` | `entrega` — a morada de uma entrega ao domicílio; sem ela é um levantamento (`0017`) — ver abaixo |
| `entrega_distancia_m` | `integer` nulo `>= 0` | a distância em linha reta da porta da loja, medida pelo servidor ao criar; vem sempre com a morada (`0017`) |
| `entrega_cent` | `integer` nulo, `0` por defeito, `CHECK pedidos_entrega_cent` | `entregaCent` — `0` num levantamento; numa entrega, `NULL` até ao orçamento (`0017`) |
| `entrega_ate` | `timestamptz` nulo, `CHECK pedidos_entrega_ate` | o fim do intervalo de entrega, quando o orçamento propõe um; o início é o `levantamento_em` (`0017`) |
| `transferencia_prazo` | `timestamptz` nulo | até quando o cliente tem para transferir; fixa-o o orçamento (`0017`) |
| `transferencia_recebida_em`, `transferencia_recebida_por` | `timestamptz` nulo, `text` nulo `CHECK` (`funcionario`, `gerente`) | quando alguém da equipa marcou a transferência recebida, e com que papel (`0017`) |
| `chegou_tarde` | `boolean` | `chegouTarde` |
| `cancelado_por` | `text` nulo `CHECK` (`cliente`, `gerente`, `loja`) | `canceladoPor`, lido como `cliente` ou `loja` desde a 0026 |
| `avisos_tratados` | `text[]`, `CHECK` contra os 4 do contrato | `avisosTratados` |
| `chave_idempotencia` | `uuid` único | **só da base de dados** |
| `ip` | `text` nulo | **só da base de dados** |
| `stripe_session_id` | `text` único, nulo | **só da base de dados** (#38) |
| `stripe_payment_intent_id` | `text` único, nulo | **só da base de dados** (#42): liga ao pedido o que se fez no painel do Stripe |
| `procura` | `text` | **só da base de dados** |
| `reembolso_reservado_cent` | `integer` `>= 0`, `CHECK (… <= pago_online_cent)` | **só da base de dados** (ver «Reembolsos ao mesmo tempo») |
| `de_teste` | `boolean`, **sem valor por defeito**, imutável | **só da base de dados** (ver «Os pedidos de teste») |

**O `reembolsadoCent` não tem coluna.** O contrato define-o como a soma dos
reembolsos `concluido`, e o `pedidos.md` avisa que um campo derivado guardado é um
campo que um dia não bate certo. A fonte soma-o ao ler; o `Pedido` que o painel
recebe traz-o na mesma.

**O desconto fica no pedido, com a percentagem** (`0013`, decidido a 27/11: 10 %
em toda a loja até a casa dizer que acabou). O `total_cent` é o que se paga, e o
subtotal é `total_cent + desconto_cent`. Guarda-se a percentagem, e não só o valor,
porque o preço de uma linha sob orçamento só se fixa na resposta da casa: a
proposta reaplica a percentagem com que o pedido nasceu, mesmo que a loja já
tenha desligado o desconto. O `pedidos_desconto` obriga o desconto a ser sempre a
conta da percentagem sobre o subtotal, arredondada ao cêntimo com o meio cêntimo
para cima — `(subtotal × percentagem + 50) / 100`, em inteiros e em `bigint`, a
mesma conta de `src/lib/desconto.ts`. Quem muda o total sem refazer o desconto é
recusado pela base, em vez de gravar um email e um talão com contas que não
batem. Os pedidos de antes ficam com `0` e `0`.

**Duas horas «de antes», e não são a mesma** (`0015`, 28/11). O
`levantamento_anterior_em` é a hora que o cliente **pediu**, quando a proposta da
casa a mudou, e só vai no email da proposta. O `reagendado_de` é a hora **antes do
último reagendamento** — o «inicialmente previsto» do `reagendado-cliente` e o
«Antes» do `reagendado-loja` —, e grava-se na mesma instrução que muda o
`levantamento_em` e o `reagendado_em`, com as linhas da fila. Um pedido pode ter as
duas. O `pedidos_reagendado_de` só obriga num sentido (quem tem a hora de antes
foi reagendado): os pedidos reagendados antes da `0015` não a sabem, e ficam
válidos. ⚠️ **Recusar não tem coluna**: uma recusa é um `cancelado` com
iniciativa da loja e sem `confirmado_em` — a casa desistiu de um pedido
que nunca confirmou —, e o `confirmado_em` fica depois de cancelado.

**A entrega ao domicílio vive no pedido, em colunas** (`0017`, 29/11, #186). Uma
entrega é um pedido com morada; sem morada é um levantamento. A morada vai em
colunas, e não num JSON, para a base a conferir (`pedidos_entrega_morada`): vem
inteira — rua, código postal no formato `4445-397`, localidade e a distância que o
servidor mediu —, ou não vem; a porta pode faltar (há moradas «s/n»), mas só numa
entrega. **Uma entrega paga-se por transferência**, e a regra é num sentido só: a
Andreia já falou em aceitar transferência nos bolos (16/11), e isso não pode obrigar
a uma morada. ⚠️ **O limite dos 6 km não vive na base**: é uma regra da casa, decide-o
o servidor ao criar o pedido, e muda sem migração; a base só guarda a distância
medida, para a gerente a ver.

O **`entrega_cent` distingue «não se sabe» de «não custa nada»** (`pedidos_entrega_cent`):
num levantamento é sempre `0`, e nunca `NULL` — o `is not distinct from 0` é porque
um `CHECK` deixa passar o que dá `NULL`, e `NULL = 0` dá `NULL`. Numa entrega é
`NULL` até ao orçamento, e quem espera o aceite (`a-aguardar-aceite`), o deu
(`confirmado`) ou já recebeu (`entregue`) tem-no fixado, mesmo que seja `0`. Os
pedidos de antes da `0017` são levantamentos, e ficam com `0`.

**A transferência não é um estado** (`pedidos.md` › O orçamento e o aceite): uma
entrega paga continua `confirmado` até `entregue`, e «transferência por receber» é
um `confirmado` sem `transferencia_recebida_em`. O `pedidos_transferencia` obriga o
prazo a vir de um orçamento (só com `proposta_versao > 0`, numa transferência) e a
marca de recebida a dizer quando e com que papel, as duas coisas ou nenhuma, e só
depois do aceite (`confirmado_em`) — antes disso o cliente ainda não tinha a quem
transferir. O papel e não a pessoa porque o painel não sabe *que* funcionário foi
(`painel.md` › Os dois papéis). Uma entrega cancelada já paga guarda a marca: a
devolução é da gerente. O IBAN e o beneficiário **não têm coluna**: vêm da
configuração do servidor e nunca deste repositório (`pedidos.md` › O orçamento e o
aceite).

**O cliente vive no pedido** e não numa tabela `clientes`. É a fotografia do
momento: quem muda de telefone não muda o pedido de ontem. E a conta de cliente
nem é nossa — vem do Google; o `conta_id` é só o identificador dela.

**As colunas «só da base de dados»** servem regras que já estão escritas, e o
frontend nunca as vê: a idempotência (`robustez.md` › Envios duplicados), o
limite por IP (`robustez.md` › Limites), a sessão do Stripe (`pagamentos.md`).
A `procura` é o nome do cliente e a referência **sem acentos e em minúsculas**,
escrita uma vez ao criar o pedido — é o que deixa encontrar «a encomenda da
Márcia» escrevendo `marcia`, sem depender de uma extensão do Postgres que o
PGlite e a Neon podiam ter de forma diferente.

**O que tem de ser verdade em qualquer estado vive em `CHECK`**, e as transições
não (essas são os `UPDATE … WHERE estado = …`, abaixo). **Com o Stripe**, ter
`pago_em` é o mesmo que estar `pago`, `entregue` ou `cancelado` — só se cancela
um pedido pago, e nada volta de pago para trás. **Na loja** nunca há `pago_em`
nem `pago_online_cent`: paga-se no toque do `entregue`, e o instante desse toque
é o `entregue_em` (`pedidos.md` › Impactos na base de dados). Cada estado é do
seu modo — `pendente` e `pago` só com o Stripe; `por-confirmar`,
`a-aguardar-aceite` e `confirmado` só fora dele — e um `confirmado` tem
`confirmado_em`, tal como um `entregue` na loja, que só lá chega vindo de
confirmado. Um `por-confirmar` tem `expira_em`, depois do `criado_em`; quem tem
`aceite_em` tem `confirmado_em`; um `a-aguardar-aceite` tem uma proposta, com
versão e data, e só uma proposta guarda a hora anterior (`pedidos_proposta`); e um `expirado` diz porquê, com a causa do seu
modo — `sem-pagamento` com o Stripe, `sem-resposta-da-casa` só a quem tinha
prazo. Um `entregue` tem `entregue_em`; um `cancelado`
tem quando e por quem, e só ele; o `chegou_tarde` só existe com pagamento; os
`avisos_tratados` são os quatro do contrato. ⚠️ **Fica de fora
`pago_online_cent <= total_cent`**: um montante que não bate ainda não tem regra
(`pagamentos.md` › Em aberto, 8), e um `CHECK` que recusasse um pagamento
recebido perdia um pedido pago.

### 0026 — versão do pedido, talão de alteração e registo

Os pedidos existentes e os novos começam na versão 1. O gatilho `BEFORE UPDATE` atribui
`OLD.versao + 1` em cada escrita, incluindo imprimir ou entregar. Assim uma ação que
se esqueça da versão também invalida a cópia aberta no painel. A versão da proposta
continua a identificar o link do aceite e `casa.versao_pedidos` continua a servir o polling.

Os dois instantes da fila do talão começam nulos. Num pedido `confirmado` com
`impresso_em`, há talão de alteração por sair quando
`alterado_em > coalesce(talao_alteracao_em, '-infinity')`.
A impressora identifica a edição impressa pelo seu `alterado_em`. O `CHECK` só admite
essa marca quando existe edição e até ao instante da última. Uma impressão atrasada
da edição anterior deixa assim a mais recente por imprimir.

`registo_pedidos` tem chave UUID, chave estrangeira para o pedido sem eliminação
em cascata e índice em `(pedido_id, em)` para consultar o histórico. Cada linha
guarda a ação, a iniciativa, o papel, o id da sessão, uma cópia do nome do aparelho
e o instante. As sessões expiram e apagam-se, por isso `sessao_id` não tem chave
estrangeira e o aparelho continua identificável. O gatilho recusa `UPDATE` e `DELETE`.

As ações admitidas são `editado`, `cancelado`, `recusado`, `cancelado-sem-pagamento` e,
desde a 0027 (18/12), `confirmado` e `respondido` (a proposta da gerente): o painel diz
quem confirmou, o balcão ou a gerente. O papel é `funcionario` ou `gerente`. A iniciativa
é `cliente` ou `loja`, obrigatória nas três primeiras ações e vazia nas outras. Só a edição guarda `antes` e `depois` em JSONB, ambos
obrigatórios nesse caso. A edição e os cancelamentos do painel acrescentam o histórico na mesma instrução SQL. A fila de impressão usa a marca da edição impressa para distinguir edições sucessivas.

### A credencial do aceite — uma assinatura, e não um segredo guardado

O link do email de proposta leva a referência, a versão e uma assinatura das
duas (HMAC-SHA256 com uma chave do servidor, `PROPOSTA_SEGREDO`). A página do
aceite refaz a assinatura e compara-a em tempo constante; só então lê o pedido,
e aceita com `UPDATE … WHERE estado = 'a-aguardar-aceite' AND proposta_versao = $versão`.

- **Sem segredo na base de dados:** quem tiver uma cópia dela não consegue
  aceitar nada, porque não tem a chave.
- **Uma resposta revista invalida o link anterior** (`pedidos.md` › Impactos): a
  versão sobe, e a assinatura antiga já não corresponde a nenhum pedido à
  espera.
- **A referência pública não autoriza** o aceite: sem a assinatura, não há aceite.
- **Mudar a chave invalida todos os links por aceitar.** É o que se faz se ela
  vazar; os clientes que ainda não aceitaram recebem a proposta outra vez.

### Os pedidos de teste

O site no ar corre em modo de teste até ao lançamento, contra a base de dados de
produção, e os pedidos que lá ficam têm de sair das contas no lançamento
(`pagamentos.md` › Ambientes). Por isso cada pedido diz **desde que nasce** se é
de teste — o `LOJA_EM_TESTE` desse momento.

- **Sem valor por defeito.** Um `default false` deixava passar em silêncio um
  `criarPedido` que se esquecesse de o dizer, e os pedidos de teste do mês antes
  do lançamento passavam por vendas. Assim, esquecê-lo é um erro.
- **Não muda depois de nascer**: um gatilho recusa-o (migração `0003`, escrita à
  mão — o `drizzle-kit` não gera gatilhos). Um `CHECK` só vê a linha nova, e o
  que importa aqui é a diferença entre a velha e a nova.
- **No lançamento** (#55), um comando desconta numa transação as vagas e as
  quantidades dos pedidos de teste, e arquiva-os: ficam guardados, e fora das
  vagas, das quantidades e das vendas. ⚠️ **Na mesma transação, tira os pendentes
  de teste do `pendente`.** Senão, a limpeza seguinte desconta-os outra vez, a
  vaga fica abaixo de zero e o `CHECK` recusa a limpeza a partir daí. Repor o ramo `production` a um ponto
  anterior não serve — apagava o que a gerente fez no catálogo e nos horários.

### `linhas_pedido`

| Coluna | Tipo | Do contrato |
|---|---|---|
| `pedido_id` | `uuid` → `pedidos` | — |
| `posicao` | `integer` | a ordem do cesto |
| `produto_id`, `variante_id` | `text` | iguais; `produto_id` → `produtos` |
| `nome`, `variante` | `text`, `text` nulo | **cópia** do texto desse dia |
| `escolhas` | `text[]` | **cópia** |
| `unidade` | `text` | **cópia** |
| `quantidade` | `numeric` `> 0` | `quantidade` |
| `unidades` | `integer` nulo, `CHECK linhas_pedido_unidades` (só ao kg, `> 0`) | `unidades`: quantas unidades se pediram de um produto ao kg; a `quantidade` é a contagem nas linhas novas sem total (`0023`), e os kg estimados nas antigas (`0021`) |
| `preco_unitario_cent`, `total_cent` | `integer` nulo, `>= 0` | o preço **desse dia**; `null` os dois sob orçamento (`0007`); só o total nulo ao kg à unidade (`0023`) |
| `notas` | `text` nulo | `notas` |
| `personalizacao` | `jsonb` nulo | **cópia** do que se escolheu (#88): variâncias, opções, extras, e num composto o grupo e o que levava; `NULL` nas linhas de antes |
| `preco_da_proposta` | `boolean`, por defeito `false` | o preço foi fixado pela casa numa proposta, e não visto ao pedir; só com preço (migração `0009`) |

**Uma linha sem preço** — o bolo por medida — guarda o preço unitário e o total
a `null` até a gerente os fixar ao responder (`pedidos.md` › O que o pedido
guarda). O `CHECK` `linhas_pedido_precos` obriga a saberem-se os dois juntos ou
nenhum, exceto ao kg com unidades (`0023`): guarda o preço do kg, sem total. ⚠️ **Que um pedido `confirmado` não tenha linhas sem preço não o garante
a base de dados**: é uma regra entre duas tabelas, e um `CHECK` só vê a linha.
Garante-o o código para os preços sob orçamento; as linhas ao kg com unidades
e total por saber não são sob orçamento e não exigem essa confirmação.

A edição identifica cada linha pela sua posição estável. Uma linha retirada
pode sair desta tabela porque a fotografia `antes` do registo conserva o que
estava combinado. As linhas novas recebem posições depois das já usadas,
incluindo as posições entretanto retiradas.

Chave primária `(pedido_id, posicao)`. A ligação a `produtos` é segura porque
um produto que já esteve num pedido nunca se apaga — o «Eliminar» marca-o
(`eliminado_em`) em vez de o apagar, e a chave estrangeira recusa o resto; e ⚠️ **nunca se lê o nome nem o preço através dela** —
um pedido antigo diz o que se pagou nesse dia (`pedidos.md`).

### `reembolsos`

| Coluna | Tipo | Do contrato |
|---|---|---|
| `id` | `text` chave primária | `id` |
| `pedido_id` | `uuid` → `pedidos` | — |
| `valor_cent` | `integer` `> 0` | `valorCent` |
| `estado` | `text` `CHECK` (`pendente`, `concluido`, `falhado`) | `estado` |
| `pedido_em` | `timestamptz` | `pedidoEm` |
| `stripe_refund_id` | `text` único, nulo | **só da base de dados** (#49) |
| `estado_stripe` | `text` nulo, `CHECK` dos 5 do Stripe | `estadoStripe`, quando a #49 o puser no contrato |
| `motivo` | `text` nulo | `motivo` — o `failure_reason` do Stripe, ou um motivo nosso |
| `falha_tratada_em` | `timestamptz` nulo, só num `falhado` | o aviso `reembolso-falhado` dado por tratado |

**O mapeamento do `pedidos.md` está na base de dados.** Um `CHECK` só aceita
`pending` e `requires_action` num `pendente`, `succeeded` num `concluido`, e
`failed` e `canceled` num `falhado`: um `succeeded` gravado como falhado é
recusado, venha de onde vier. O `estado_stripe` nulo é um reembolso a que o Stripe
ainda não respondeu, ou um que demos nós por falhado.

**A falha trata-se por reembolso, e não no `avisos_tratados` do pedido.** Para o
contrato, `reembolso-falhado` aparece nos `avisosTratados` quando houve falhas e
nenhuma ficou por tratar. Um
segundo reembolso falhado no mesmo pedido ficava escondido pelo primeiro, já
tratado. O aviso existe enquanto houver um `falhado` sem `falha_tratada_em`.

⚠️ **Um reembolso `pendente` sem `stripe_refund_id` é trabalho por fazer.**
Grava-se antes de se chamar o Stripe, no mesmo lote que soma ao
`reembolso_reservado_cent`, e repete-se com a mesma chave (o `id`). Não há outra
tabela de trabalho pendente para os reembolsos: seria guardar o mesmo facto em
dois sítios.

**Um reembolso feito no painel do Stripe** que não caiba ao lado de um pendente
nosso — proposta, em resposta à pergunta do #100, por fechar com o Gonçalo: o
nosso cede. Na mesma instrução que insere o do Stripe, os nossos
`pendente` **ainda sem `stripe_refund_id`** passam a `falhado` com o motivo
`cedeu-a-reembolso-externo`, e o reservado desconta-os. O Stripe não deixa
reembolsar mais do que falta, contando com os pendentes, por isso o nosso ia ser
recusado — a confirmar na sandbox, com o `…7726`. Se mesmo assim não couber, é
uma inconsistência a sério: 5xx com alerta, e nunca um 200 a escondê-la. Não muda
o esquema: é a instrução da #49.

### `emails_por_enviar`

Os emails — a confirmação ao cliente, o aviso à loja — gravam-se **na mesma
transação** que os origina (a passagem a `pago`, o cancelamento) e só depois se
enviam (`pagamentos.md` › Em aberto, 3). Se o envio falhar, ou o processo morrer
a meio, a linha fica, e repete-se quando a base de dados já está acordada por
outra razão; o que ficar parado aparece no painel.

| Coluna | Tipo |
|---|---|
| `id` | `uuid` chave primária — é a chave de idempotência que vai ao Resend |
| `pedido_id` | `uuid` → `pedidos` |
| `modelo` | `text` — qual é o email; os nomes são da #42 |
| `destinatario` | `text` |
| `criado_em`, `ultima_tentativa_em`, `enviado_em` | `timestamptz` (os dois últimos nulos) |
| `tentativas` | `integer` `>= 0` |
| `ultimo_erro` | `text` nulo — código controlado da falha, nunca o corpo do Resend |

**Não há chave única «natural»** (pedido, modelo, destinatário): o mesmo email
pode ter de sair duas vezes — um pedido reagendado duas vezes. O que impede o
duplicado é a transição só acontecer uma vez (`pedidos.md`). E, como na proposta,
o emissor escreve o email com o pedido como está agora: dos dois reagendamentos só
saem os emails do último (o do primeiro é mais antigo do que o `reagendado_em`, e
sai como `saltado: reagendamento-substituido`).

O emissor (#119, etapa 1) usa as colunas existentes, **sem migração**. Lê
pendentes por `criado_em, id`, exclui `resposta-cliente` enquanto não entrar o
#139, e reserva com `UPDATE … WHERE enviado_em IS NULL AND tentativas < 5`
e a espera crescente em `ultima_tentativa_em`. A reserva incrementa tentativas;
marcar enviado ou registar falha confere também o número e instante da reserva.
Uma reserva abandonada pode ser retomada após a espera. Um saltado fica com
`tentativas = 5`, `ultimo_erro = 'saltado: <motivo>'`, `enviado_em NULL`;
uma falha definitiva aplica-se o mesmo máximo, com código sem esse prefixo.
A consulta dos falhados inclui erros recuperáveis e tentativas esgotadas,
identifica `saltado` pelo prefixo e devolve **os mais recentes primeiro**: os
saltados nunca saem da fila, e com os mais antigos primeiro o limite escondia a
falha de hoje. É a leitura de Loja › Emails que não saíram (`painel-gerente.md`).

### Reembolsos ao mesmo tempo

É a última vaga outra vez, do lado do dinheiro. O `pedidos.md` diz «nunca mais
do que o que foi pago online e ainda não foi devolvido». Dois reembolsos pedidos
ao mesmo tempo — a gerente no telemóvel e no computador, ou um duplo clique —
leem os dois o mesmo «falta devolver», passam os dois a verificação, e juntos
devolvem mais do que se pagou.

Por isso o pedido guarda **`reembolso_reservado_cent`**: o que já foi devolvido
**ou está a caminho** (os reembolsos `pendente` e `concluido`), com
`CHECK (reembolso_reservado_cent <= pago_online_cent)`. Pedir um reembolso é um
lote só: soma ao contador e insere o reembolso. Se a soma passar o que foi pago,
o `CHECK` falha e o segundo reembolso não existe. Quando o Stripe diz que um
falhou (`pagamentos.md`), o contador desconta-o na mesma instrução que muda o
estado — o dinheiro volta a estar «por devolver».

Não contradiz a decisão sobre o `reembolsadoCent`: este contador não é o que o
contrato devolve — é uma trava, como os contadores das vagas, e o
`reembolsadoCent` continua a somar-se só dos `concluido`. Um teste confirma que
o contador bate sempre com a soma dos reembolsos `pendente` e `concluido`.

### Como o pedido muda de estado

- **Cada transição é um `UPDATE … WHERE estado = …` com `RETURNING`.** Zero
  linhas devolvidas quer dizer que o pedido já não estava no estado de partida
  — é o `estado-mudou` do contrato. Dois toques em «entregue», em dois tablets,
  entregam uma vez.
- **Os 5 minutos do balcão** para desfazer um «entregue» vão na mesma condição
  (`… AND entregue_em >= agora − 5 min`), com o `agora` do contexto.
- **Os pedidos pagos na loja** (`modo_pagamento = 'na-loja'`) seguem as mesmas
  ações do painel, com o estado de partida deles: entrega-se um `confirmado`
  com um toque, sem «dinheiro em falta» a perguntar (paga-se nesse toque);
  desfazer o «entregue» volta a `confirmado`, e não a `pago`; a equipa cancela
  um `por-confirmar`, um `a-aguardar-aceite` ou um `confirmado`, sem reembolso,
  e a vaga liberta-se; a gerente pode ainda reagendar um `confirmado`. As listas de estados vivem no
  `regras.ts` (`podeCancelar`, `REAGENDAVEIS`, `estadoAntesDeEntregue`), para as
  duas fontes decidirem igual. Responder e confirmar são o
  `responderPedido` (#139), que o balcão também usa para o «sim» tal como está
  (#125); o aceite é o `aceitarProposta`, pelo link.
- **Cancelar não ultrapassa a expiração:** um `por-confirmar` só se cancela
  com `expira_em > agora`, tanto na regra partilhada como no `WHERE`. Se o prazo
  já passou, devolve `estado-mudou`; a limpeza grava a expiração e liberta a vaga.
- **Os avisos de dia fechado e possível duplicado** leem os `confirmado` e os
  `pago`. Nos confirmados, os dez minutos contam de `confirmado_em`; nos pagos,
  de `pago_em`. O filtro da base de dados acompanha o cálculo partilhado.
- **Os efeitos vão na mesma instrução**, em passos do mesmo `WITH`
  (`bd-painel-pedidos.ts`): a vaga, o reembolso e a versão. Sem isso, um pedido que
  já não está no estado de partida descontava a vaga na mesma, e o driver HTTP da
  Neon não tem transações interativas para ler a meio.
- **Cada escrita num pedido sobe `casa.versao_pedidos` na mesma instrução**, e a
  ação chama a seguir o `avisarQuePedidosMudaram()`. Assim o polling do painel
  não falha uma alteração e a base de dados continua a dormir (`painel.md`).
- **Editar conserva o estado e o prazo.** Um único `UPDATE` verifica a versão
  recebida e aceita um confirmado ou um pedido ainda dentro do prazo para
  confirmar. Os passos que dependem de `mudado` acertam as linhas e a vaga, acrescentam o histórico e, num confirmado, põem o T17
  na fila. O gatilho incrementa a versão. Uma alteração só da hora guarda
  também o levantamento anterior. Uma edição sem diferenças termina na leitura.
- **A paginação é por cursor** — `(levantamento_em, id)` ou `(criado_em, id)`,
  conforme a `ordem` — e o cursor vai para o browser codificado e opaco, como o
  contrato pede. Nunca `OFFSET`: com pedidos a entrar, uma página saltava ou
  repetia linhas.
- **Sem N+1**: a lista do painel traz os pedidos, as linhas, os reembolsos e o
  registo em quatro consultas em lote. O histórico é ordenado por instante.

## Vagas e quantidades — os contadores

É aqui que a regra 5 do `AGENTS.md` se cumpre: **a última vaga decide-a a base
de dados**.

| Tabela | Chave | Colunas |
|---|---|---|
| `vagas` | `inicio` (`timestamptz`) | `ocupadas integer`, `limite integer` nulo |
| `quantidades_dia` | `(produto_id, dia)` | `ocupadas numeric`, `limite integer` |
| `quantidades_total` | `produto_id` | `ocupadas numeric`, `limite integer` |

As três com `CHECK (ocupadas >= 0)` e `CHECK (limite IS NULL OR ocupadas <= limite)`.

**Como se reserva.** Criar o pedido soma aos contadores com
`INSERT … ON CONFLICT DO UPDATE SET ocupadas = ocupadas + n, limite = <limite de agora>`,
no mesmo lote que insere o pedido. Se a soma passar o limite, o `CHECK` falha, o
lote inteiro cai e ninguém fica com meia reserva: o cliente recebe `vaga-cheia`.
Dois clientes na última vaga — um passa, o outro é recusado pela base de dados.

**O limite é copiado para a linha do contador** porque um `CHECK` não pode ler
outra tabela. Vem um efeito que é exatamente o que o `painel-gerente.md` pede:
se a gerente baixar o limite abaixo do que já está vendido, os pedidos que
existem ficam, e o próximo a tentar reservar é recusado.

⚠️ **Descontar nunca mexe no `limite`.** Expirar, cancelar e reagendar só baixam
o `ocupadas`. Se o desconto escrevesse o limite novo, cancelar um pedido depois
de a gerente baixar o limite falhava no `CHECK` — e um cancelamento que falha é
um bolo feito para ninguém.

⚠️ **Pago depois de expirar volta a ocupar, e nunca falha** (`pedidos.md`: pago
ganha sempre). Nesse caminho a soma sobe o limite da linha até caber
(`limite = CASE WHEN limite IS NULL THEN NULL ELSE GREATEST(limite, ocupadas + n) END`):
a vaga fica acima do limite, e isso é verdade — a cozinha tem mesmo mais um. A
gerente vê o aviso `chegou-tarde` e decide. ⚠️ O `CASE` faz falta: o `GREATEST`
ignora os `NULL`, e `GREATEST(NULL, 3)` dá 3 — uma vaga sem limite ficava cheia,
e um reagendar para lá era recusado.

**A vaga identifica-se pelo instante em que começa**, e não por «dia + hora»: a
25 de outubro a hora 01:00 repete-se. A loja não abre a essa hora, mas um
instante não tem de pensar nisso.

**O que ocupa:** `por-confirmar`, `a-aguardar-aceite`, `confirmado`, `pendente`,
`pago` e `entregue`. Só `expirado` e `cancelado` libertam a vaga. ⚠️ **Uma entrega
ao domicílio nunca ocupa vaga** (`pedidos.md` › Entrega ao domicílio, #186): não
soma ao nascer, e por isso cada desconto — a limpeza, recusar a proposta,
cancelar, reagendar — salta os pedidos com `entrega_rua`. Sem esse filtro, uma
entrega cancelada tirava a vaga a um levantamento da mesma hora. O `entregue`
continua a ocupar porque já gastou a capacidade daquela hora e pode ser desfeito.
O `ocupacao(desde, ate)` do contrato é um `SELECT` nesta tabela, sem cache, e
devolve `{ inicio, pedidos: ocupadas }`.

**Reagendar** é um lote só: desconta na vaga antiga, soma na nova (com o
`CHECK`) e muda o pedido. Se a nova estiver cheia, cai tudo e o pedido fica onde
estava.

## Expirar sem tarefa agendada

Dois prazos libertam a vaga sozinhos:

- **um `por-confirmar` a que a casa não respondeu até `expira_em`** (48 horas
  corridas depois de nascer) passa a `expirado`, com a causa
  `sem-resposta-da-casa`. `agora >= expira_em` já conta como expirado
  (`pedidos.md` › Expirar às 48 horas);
- **um `pendente` do Stripe com mais de 31 minutos** passa a `expirado`, com a
  causa `sem-pagamento`. O pagamento online dorme e nenhum pedido nasce
  `pendente`, mas a limpeza continua para os que tenham ficado de antes. ⚠️
  Nunca antes: os 31 minutos são o prazo da sessão do Stripe, e até lá o
  cliente ainda pode pagar.

Quem o faz, por ordem:

1. o regresso do cliente que voltou atrás no checkout, e o webhook
   `checkout.session.expired` (`pagamentos.md`, do Gonçalo);
2. **uma limpeza que corre antes de ler a ocupação e dentro do `criarPedido`** —
   só quando há um cliente no site, ou seja, com a base de dados já acordada.

Não há tarefa agendada a acordar a base de dados para isto (regra 6). A limpeza
(`limparExpirados`, em `bd-pedidos.ts`) é uma instrução só: muda os dois para
`expirado`, com a causa que o estado de partida dá, e desconta-os dos
contadores, e grava na mesma instrução o email ao cliente (T10 ou T14). Desde
28/11 corre também na tarefa horária (`prepararTarefaHoraria`), no mesmo lote
que os lembretes à casa às 24 h e às 40 h — a exceção à regra 6 já aceite para
essa tarefa (`recuperacao-emails.md`), por ativar. A lógica completa é da #41. O pedido expirado pelo id, no ponto 1,
usa a mesma instrução (`expirarPedido`).

⚠️ **Se a limpeza falhar, o calendário e o `criarPedido` continuam.** O erro fica
no log, com a regra que falhou, e a vaga fica ocupada: é o lado seguro, porque
não se vende nada duas vezes e só se liberta mais tarde.

## Limites de pedidos

- **Criar pedido**: 5 pedidos em curso por IP e 3 por email ao mesmo tempo.
  Conta-se na própria instrução que insere o pedido, com índices parciais
  (`WHERE estado in (…)`, o `ESTADOS_EM_CURSO`: os que esperam pela casa ou
  pelo cliente, os `confirmado` e o `pendente` do Stripe) em `ip` e em
  `cliente_email`. ⚠️ Os índices já os têm desde a `0006`; a contagem do
  `criarPedido` passa a contá-los no PR da fonte. O `INSERT … SELECT … WHERE`
  não insere nada fora dos limites, e a instrução seguinte do lote — as linhas —
  falha na chave estrangeira por não haver pedido: o lote cai inteiro, e essa
  falha é o `demasiados-pedidos`. Sem IP, só conta o email.
- **PIN e código da gerente**: tabela `limites`, chave `(chave, janela)`, com
  uma `contagem`. A janela é o início do intervalo (os 15 minutos do PIN), e a
  chave diz o quê e de onde (`pin:<dispositivo>`, `codigo:<email>`).

## A entrada no painel (#33)

As tabelas estão em `src/db/esquema.ts` e na migração `0001_sessoes.sql`, num
PR de esquema próprio.

| Tabela | O que guarda |
|---|---|
| `sessoes_painel` | `id` (chave), `token_hash` (único), `papel`, `lembrar`, `dispositivo`, `criada_em`, `ultimo_uso_em`, `expira_em` |
| `codigos_gerente` | `id` (chave), `email`, `codigo_hash`, `criado_em`, `expira_em`, `usado_em`, `tentativas` |
| `limites` | `(chave, janela)` (chave), `contagem` |

O PIN da equipa é o `casa.pin_equipa_hash`.

- **O cookie leva um token aleatório; a base de dados guarda o *hash* dele.**
  Quem lesse a base de dados não ficava com sessões abertas.
- **A sessão tem um `id` à parte do hash.** É o que o ecrã da gerente usa para
  mostrar e terminar uma sessão — o hash nunca vai ao browser.
- **O PIN e o código da gerente guardam-se com *hash* lento (`scrypt`).** São
  seis dígitos: com um hash rápido, quem tivesse esta tabela adivinhava-os em
  segundos. O token da sessão é aleatório e comprido, e chega-lhe um rápido.
- **Quem decide se uma sessão vale é o `expira_em`, e não o prazo do cookie.**
  O cookie dura muito; os 30 dias renovam-se aqui, a cada uso — e só se o
  último uso foi há mais de uma hora, para a base de dados não ser acordada a
  cada clique (regra 6).
- **Os limites contam por chave e janela**, somados com `ON CONFLICT` numa
  instrução só: o PIN conta por IP (`pin:<ip>`), porque antes de entrar não há
  nada que identifique o dispositivo, e um cookie apagava-se para fugir ao
  limite. As janelas são fixas: o bloqueio dura até ao fim da janela.
- ⚠️ **A tentativa conta-se antes de ser conferida.** «Ver se está bloqueado,
  tentar, contar o erro» deixava passar vinte tentativas mandadas ao mesmo
  tempo — todas viam o contador a zero. Somada primeiro, cada uma recebe o seu
  número, e só as cinco primeiras chegam a ser conferidas. Acertar apaga o
  contador: contam os erros seguidos. Há um teste que o prova, e que falha com
  a forma ingénua.
- **Mudar o PIN apaga as sessões de funcionário no mesmo lote** — é assim que se
  tira o acesso a quem saiu da casa (`painel.md`).

O que ainda falta para isto estar inteiro — no contrato, no ecrã e no ar — está
em `ligar-a-neon.md` › A entrada no painel.

## As contas de cliente (migração `0028`, 02/12/2026)

Decidido pelo Gonçalo a 02/12: a conta volta, e **só quem tem conta vê a página
com o estado e o histórico dos pedidos**. Quem encomenda sem conta segue o pedido
pelos emails, como sempre, e a conta continua a nunca ser obrigatória
(`AGENTS.md` › A conta de cliente, regra 1).

⚠️ **As campanhas por email não estão aqui** (decidido a 10/12): estão
orçamentadas à parte e a casa ainda não as escolheu. Quando entrarem, trazem a
sua migração: o estado de agora na conta e o registo de cada consentimento, com
o texto exato que a pessoa viu (RGPD, art. 7.º, e Lei 41/2004), que só se
acrescenta.

| Tabela | O que guarda |
|---|---|
| `contas` | `id` (texto, gerado pela base), `email` (único, em minúsculas), `nome`, `criada_em`, `ultima_entrada_em` |
| `contas_identidades` | `(fornecedor, sujeito)` (chave), `conta_id`, `email_verificado`, `criada_em` |

E `pedidos.conta_id` passa a apontar para `contas.id`.

- **Uma conta por email.** Quem entra pelo Google e depois pelo Facebook, com o
  mesmo email, fica na mesma conta, com duas identidades. O email guarda-se em
  minúsculas e sem espaços (`CHECK`), para a mesma pessoa não ficar com duas
  contas e o histórico partido.
- ⚠️ **Só se junta a uma conta pelo email quando o fornecedor diz que o email é
  da pessoa** (`email_verificado`). Sem isso, quem pusesse o email de outra
  pessoa num Facebook novo via os pedidos dela. O mesmo vale para os pedidos: a
  página da conta mostra os que têm o `conta_id` dela e, **só com o email
  confirmado**, os feitos sem sessão com o mesmo email
  (`pedidos_cliente_email_minusculas`, porque o pedido guarda o email como a
  pessoa o escreveu).
- **Apagar a conta** (direito ao apagamento) é um lote: tira o `conta_id` dos
  pedidos, e apaga as identidades e a conta. Os pedidos ficam,
  porque **um pedido nunca se apaga** (`pedidos.md`) e guarda o cliente como
  fotografia do momento. As chaves estrangeiras não têm `ON DELETE CASCADE`, de
  propósito: apagar uma conta com pedidos sem os desligar primeiro é recusado.
- ⚠️ **A ligação dos pedidos entrou `NOT VALID`.** Vale para todos os pedidos
  novos e não confere os antigos: no `production` não havia nenhum com conta
  (conferido a 02/12 e a 19/12, a conta esteve suspensa; volta a conferir-se logo antes de
  aplicar, porque a frase vai no cabeçalho do SQL); no `desenvolvimento` pode haver
  ids antigos do Google. Um `VALIDATE CONSTRAINT` só depois de os tirar de lá.
- **Entrar grava a conta numa instrução só** (`src/lib/contas/bd.ts`): pela
  identidade (o `sub` do Google não muda se a pessoa mudar de email), senão pelo
  email, senão cria-a, com `ON CONFLICT`. Duas entradas ao mesmo tempo dão uma
  conta só. O id da sessão passa a ser o da conta, e é ele que vai no
  `pedidos.conta_id` (`autenticacao.ts`).
- ⚠️ **O email da conta acompanha o do fornecedor.** Quem entra por uma identidade
  conhecida fica com o email confirmado de agora, se nenhuma outra conta o tiver
  (se tiver, fica o antigo e diz-se no log, só com o id). Preso ao antigo, a conta
  não via os pedidos feitos sem sessão com o novo, e o endereço antigo, se um dia
  passasse a outra pessoa, juntava-a a esta conta e mostrava-lhe os pedidos dela.
- ⚠️ **Uma sessão cuja conta já não existe não impede uma encomenda.** O JWT dura
  30 dias e não volta a ler a conta; o `criarPedido` grava
  `(select id from contas where id = …)`, e uma conta apagada, ou um cookie de
  antes da `0028`, deixa o pedido sem conta em vez de o recusar.
- **Hoje só se entra com o Google**, que diz se o email está confirmado. Um email
  por confirmar é recusado antes de se gravar seja o que for.

As tabelas provam-se em `src/db/esquema-contas.test.ts`, a fonte em
`src/lib/contas/bd.test.ts`. A migração só cria: não escreve nem muda nenhum
valor que já exista.

## O Stripe

`eventos_stripe`: `id` (o id do evento, chave primária), `tipo`, `api_version`
(nulo — o Stripe não a dá em eventos antigos) e `recebido_em`. Um evento
repetido bate na chave primária e faz cair o lote inteiro, e **só essa violação**
quer dizer «repetido» (`pagamentos.md`). A versão da API guarda-se porque um
evento nunca muda depois de criado: uma retentativa que chega depois de uma
subida da API vem na forma antiga. Mais
as colunas `pedidos.stripe_session_id`, `pedidos.stripe_payment_intent_id` e
`reembolsos.stripe_refund_id`, únicas. Estão no esquema para o Gonçalo não
precisar de uma migração para começar a #42.

⚠️ **O `stripe_payment_intent_id` grava-o o `marcarPago`**, com o que a sessão
traz. Um reembolso ou uma disputa feitos no painel do Stripe trazem o
`payment_intent` e não o nosso id, e é por esta coluna que se encontra o pedido,
sem uma consulta ao Stripe a cada evento (migração `0004`).

## Índices

Os de `robustez.md` › Consultas, e mais nenhum:

- `pedidos(referencia)`, `pedidos(chave_idempotencia)`,
  `pedidos(stripe_session_id)` e `pedidos(stripe_payment_intent_id)`, únicos
- `pedidos(estado, levantamento_em)` — as listas do balcão
- `pedidos(criado_em, id)` — o arquivo e os pedidos da gerente, por cursor
- `pedidos(cliente_email)` — o histórico e os possíveis duplicados
- `pedidos(lower(cliente_email))` e `pedidos(conta_id, criado_em)` parcial, só os
  com conta — a página da conta (`0028`)
- `contas(email)`, único; `contas_identidades(conta_id)`
- `pedidos(ip)` e `pedidos(cliente_email)` parciais, só os em curso (`ESTADOS_EM_CURSO`) — os limites
- `linhas_pedido(pedido_id)` — é o princípio da chave primária, não precisa de outro
- `reembolsos(pedido_id)` — a soma do `reembolsadoCent` e a lista do painel
- `emails_por_enviar(criado_em)` parcial, só os por enviar
- as chaves primárias dos contadores, das sessões e dos limites

## A migração do catálogo (#28)

O `json.ts` já converte os JSON no `Produto` do contrato (`CATALOGO_JSON`) —
euros em cêntimos, com o erro a rebentar em vez de arredondar em silêncio. **A
migração insere exatamente isso**, e a verificação é ler tudo da base de dados e
comparar com o `CATALOGO_JSON`, campo a campo, sem diferenças. Os ids ficam os de
hoje: vão no URL.

O horário da loja sai do `casa.json` para `casa.horario_loja`; a cozinha fica
`NULL`. As fotos de `public/` ficam onde estão: nenhuma é de
um produto, por isso não há nada a migrar para o Blob.

## O modo de teste e a base de dados

⚠️ **Os dados de exemplo nunca entram na base de dados.** Com a `DATABASE_URL`,
a fonte é sempre a base de dados, e o `LOJA_EM_TESTE=1` põe-lhe por cima a
camada `comExemplo` (`exemplo.ts`): tapa os tempos, a cozinha e o limite que
faltam, e junta os pedidos de exemplo à ocupação — **só nas leituras da loja**.
Um pedido de exemplo gravado não se distinguia de um verdadeiro, e ia parar a um
relatório de vendas.

⚠️ **O painel lê sempre o que está gravado** — `produtosDoPainel` e
`configuracaoDoPainel`, que a camada não tapa. Era a armadilha: a gerente via a
cozinha de exemplo em «Horários», gravava outra coisa qualquer, e a cozinha
inventada ficava na base de dados como sendo a da casa. Há um teste que o prova,
e que falha se a camada deixar passar o exemplo para o painel.

Os pedidos de exemplo do painel e o «Simular pedido novo» ficam na fonte dos
JSON. Com a base de dados, o balcão mostra os pedidos que lá estão, e abre vazio
se não houver nenhum.

⚠️ **O `criarPedido` confere o pedido pela vista, e grava-o na base de dados.**
No modo de teste, os produtos não têm tempos de produção gravados (a casa ainda
não os deu) e é a camada que os tapa. Um `criarPedido` que lesse a base de dados
crua dava sempre «indisponível» enquanto o calendário mostrava vagas. Por isso
lê os produtos, a casa e as vagas por uma **leitura** que o `fonteDoAmbiente` lhe
dá: a vista com os exemplos (`bd-pedidos.ts` › `LeituraDoPedido`). A camada
continua a não gravar nada; o pedido grava-se como sempre, com `de_teste` a
`true` («Os pedidos de teste», acima).

## Os testes

**O `npm test` dá duas voltas** (`vitest.config.mts`). A primeira, `json`, é a
de sempre: tudo, contra a fonte dos JSON. A segunda, `bd`, corre os testes do
contrato (`dados.test.ts`, `painel.test.ts`, `ordem.test.ts`) contra a fonte da
base de dados, numa cópia limpa do catálogo importado para um PGlite
(`src/lib/dados/fontes-de-teste.ts`). É a prova de que a troca no `index.ts`
não muda nada para as páginas.

Os testes que precisam do que a base de dados ainda não tem — os tempos de
produção, que a casa ainda não deu — **saltam a volta `bd`, marcados**, com o
motivo escrito ao lado. O `pedidos-painel.test.ts` é a especificação do painel
dos pedidos, e corre nas duas voltas.

**O que só a base de dados garante no painel** prova-se em
`src/lib/dados/pedidos-painel-bd.test.ts`: dois tablets a entregar, dois reembolsos
que juntos passam o pago, a última vaga ao reagendar com a leitura desatualizada,
os contadores depois de cada mudança e o cursor sem saltos.

**Os pedidos da loja provam-se em `src/lib/dados/pedidos-bd.test.ts`**, com o
cenário dos testes do `criarPedido` dos JSON (o mesmo dia, o mesmo kit, o mesmo
total) e o que só a base de dados garante: a última vaga recusada **mesmo com uma
leitura desatualizada**, os limites por IP e por email, a limpeza que não expira
aos 30 min 59 s e expira aos 31 min 1 s, e o `de_teste` conforme o modo.

As regras das tabelas dos pedidos provam-se em `src/db/esquema-pedidos.test.ts`:
cada `CHECK`, as chaves únicas e estrangeiras, o gatilho do `de_teste` e a
reserva da última vaga com `ON CONFLICT`. As transições provam-se com a fonte.

Além disso, `bd.test.ts` e `bd-escritas.test.ts` põem as duas fontes a
responder às mesmas perguntas, lado a lado.

⚠️ **O PGlite tem uma ligação só**: não reproduz dois clientes ao mesmo tempo. O
teste da última vaga prova que o `CHECK` recusa a segunda reserva, não a corrida
em si. A corrida verdadeira testa-se no ramo de desenvolvimento da Neon, depois
da visita.

## Em aberto

1. ~~De que dia é o limite «por dia»~~ — **o dia de levantamento**, decidido a
   05/10. É o `dia` de `quantidades_dia`.
2. **Os avisos `disputa` e `apanhado-pela-verificacao`** estão no contrato, mas
   o pedido ainda não tem onde os guardar. Entram numa migração própria, depois
   de o `pedidos.md` os ter (#42, #43). *(Gonçalo)*
3. ~~Pago depois de expirar sobe o limite da vaga~~ — decidido a 05/10: volta a
   ocupar mesmo acima do limite (o `GREATEST`, acima).
4. **PIN de 4 ou 6 dígitos** — pergunta à Damira (#25). Não muda o esquema.
5. ~~O telefone obrigatório aqui e opcional no contrato~~ — alinhado a 05/10
   (#74): obrigatório nos dois, em E.164.
6. **O `estadoStripe` e o `motivo` do reembolso** já têm colunas, e o contrato
   ainda não os tem (`EsquemaReembolso`). Entram no contrato com a #49.
   *(Gonçalo)*
7. **As quantidades por produto ainda não se reservam.** As tabelas
   (`quantidades_dia`, `quantidades_total`) existem, mas o `criarPedido` só
   reserva a vaga: nenhum produto tem limite hoje, e o contrato não tem erro
   para «este artigo esgotou» (`ErroCriarPedido`). Quando a gerente puser o
   primeiro limite, falta esse erro e a soma no mesmo lote. Quando o limite por produto for ligado,
   a edição e os cancelamentos do painel entram no mesmo trabalho que a compra
   e a expiração. *(Gonçalo)*
