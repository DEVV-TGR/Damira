# Painel — a vista da gerente

A gerente vê tudo o que o balcão vê (`painel-balcao.md`) e, por cima disso, a
gestão. Usa-o no tablet e no telemóvel — **tudo aqui tem de funcionar num
telemóvel**, incluindo tirar uma foto a um bolo e pô-la no site.

## Como se navega (proposta de 25/11)

Ao lado da pesquisa, três menus em vez de uma fila de separadores:

| Menu | Vistas |
|---|---|
| **Produtos** | Todos os produtos · Famílias e categorias · Bolos personalizados · Por preencher · Esgotados |
| **Pedidos** | Levantam hoje · Produzir hoje · Próximos · Todos os pedidos · Arquivo |
| **Loja** | Precisa de atenção · Horários · Definições · Emails que não saíram · Equipa |

As migalhas por baixo dizem onde se está. A pesquisa procura produtos na lista
de produtos, e pedidos em todo o resto. **Todos os produtos ficam por ordem alfabética**, na lista do painel e na
`/encomendas` — um produto novo entra logo no sítio dele. As famílias e as
categorias seguem a ordem que a gerente escolhe (Famílias e categorias). **Levantam hoje** e **Próximos**
aparecem à gerente em lista compacta (hora, referência, cliente, estado,
total). Em **Próximos**, cada dia de Lisboa tem um cabeçalho com a data e o
número de pedidos desse dia. A contagem total aparece no topo. «Ver pedido»
abre o mesmo cartão do balcão, com o «Entregue». O balcão
continua com cartões grandes e separadores (`painel-balcao.md`).

O catálogo é lista à esquerda e ficha à direita a partir de 1024 px; abaixo, a
ficha toma o lugar da lista. A ficha tem separadores e o guardar num rodapé
fixo. Desde a #88 (`EditorProduto.tsx`, `PecasProduto.tsx`) os separadores
dependem do tipo: no **simples**, Geral, Preço e tamanhos, Variâncias, Opções,
Extras, Encomenda, Alergénios, Fotografias; no **composto**, Geral, **Grupos**,
Encomenda, Alergénios, Fotografias. «Opção» quer dizer *tirar* (ver › Simples e
compostos). Com
alterações por guardar, trocar de produto ou de menu pergunta primeiro, e o
painel não recarrega sozinho.

Cada parâmetro tem um «?» com a explicação e um exemplo (`Ajuda.tsx`): abre
com clique, toque ou teclado, e fecha com Escape ou um toque fora. O que é
preciso para não errar fica à vista, fora do «?».

Ordem de construção: **Produtos primeiro.** É por lá que a casa preenche fotos,
alergénios e tempos de produção dos 95 artigos, e os testes reais só acontecem
depois disso.

## Precisa de atenção

Em **Loja › Precisa de atenção** está a lista do que espera pela gerente. Com
alguma coisa lá, é onde o painel abre, e o menu «Loja» leva um ponto:

- pedidos à espera da resposta da loja ou do aceite do cliente, por ordem de prazo;
- pedidos pagos que chegaram depois de expirar (`chegouTarde`, ver `pedidos.md`);
- possíveis pedidos duplicados (ver `robustez.md`);
- reembolsos que falharam e disputas abertas (ver `pagamentos.md`);
- pagamentos que o webhook não entregou e a verificação periódica apanhou;
- pedidos marcados para um dia que entretanto foi fechado (ver `horarios.md`);
- produtos por preencher (ver abaixo). O aviso inteiro abre Produtos › Por
  preencher (pedido da Andreia, 02/12).

**Cada aviso traz as suas decisões** — um aviso que só se lê não resolve nada
(pedido do cliente a 04/10). O que ela decide tira-o da lista, e o facto fica
(`pedidos.md` › Avisos tratados):

| Aviso | Decisões |
|---|---|
| À espera da loja ou do cliente | **Abrir o pedido** para responder, cancelar ou recusar |
| Pago depois de expirar | **aceitar o pedido** · mudar a data · cancelar e reembolsar |
| Possível duplicado | **comparar lado a lado** → «ficar com este» (o outro é cancelado e reembolsado por inteiro) · «são dois pedidos diferentes» |
| Dia que fechou | mudar a data · cancelar e reembolsar · manter neste dia |
| Reembolso falhado | «já devolvi por outra via» |

Mudar a data só deixa escolher horas em que a loja está aberta e com vaga, e o
servidor confirma ao gravar. Cancelar pergunta de quem foi a iniciativa. Quando
há um pagamento a devolver, pergunta também quanto e mostra o valor antes
de confirmar. No bloco «Responder», «Recusar» regista a decisão da loja de
não avançar com um pedido que ainda não confirmou.

## Emails que não saíram (#119)

Em **Loja › Emails que não saíram**, os emails dos pedidos que a fila não
conseguiu enviar (`emailsFalhados`, só a gerente). É para aqui que remete o
alerta da recuperação horária, que avisa **uma vez** de cada falha
(`recuperacao-emails.md`): o histórico é deste ecrã. Os mais recentes primeiro,
em três grupos:

| Grupo | O que é | O que pede |
|---|---|---|
| **Não chegaram** | o site desistiu (5 tentativas, ou uma recusa definitiva) | ligar ao cliente; num aviso à loja, ver o pedido no painel |
| **Ainda a tentar** | falhou, mas ainda tem tentativas | nada: sai no próximo envio do site, ou sobe para cima |
| **Não enviados de propósito** (fechado) | `saltado: …` — uma proposta mais nova, um pedido já respondido | nada |

Cada email diz, em palavras, **que email era** (nunca o nome do modelo), a quem,
o pedido (referência, cliente e, se era ao cliente, o telefone), **porque não
saiu** e as tentativas. Os erros que a loja não resolve sozinha (a chave do
serviço de email, falta de dados para o escrever, um erro do site) acrescentam
«avise a DevPlus». As palavras vivem em `src/lib/painel-emails.ts`: **um modelo
novo em `MODELOS_EMAIL` sem nome lá não compila**.

O menu conta os que não saíram (os de propósito não) e fica a tijolo quando há
algum que não chegou.

⚠️ **Não há «Tentar outra vez».** Um email de que o site desistiu pode já ter
passado as 24 horas em que o Resend reconhece uma repetição, ou ter sido
recusado pelo próprio serviço: repô-lo podia mandá-lo duas vezes, ou escrito com
um pedido que entretanto mudou. O remédio é o telefone. Um botão de repetir
precisa de regras próprias.

⚠️ **«Saiu» não é «chegou».** O ecrã diz isso por cima de si próprio: um email
aceite pelo serviço pode estar no spam do cliente.

## Produtos

### O que cada produto tem

| Campo | Notas |
|---|---|
| Nome, descrição, fotos | fotos tiradas no telemóvel, reduzidas no browser antes de subir |
| Carta e categoria | como hoje no `ementa.json` |
| Alergénios | lista, ou «sem alergénios» marcado expressamente; um produto novo traz «Glúten» e «Ovos» |
| Vegan, sem glúten | marcados pela gerente |
| Unidade | à unidade ou ao quilo |
| Quantidade mínima e múltiplo | ex.: mínimo 6, de 6 em 6 |
| Tempo de produção | Mostrado na ficha pública quando a casa o preenche. Define-se em `horas` ou `dias` (ver `horarios.md`) |
| À venda online | sim / não |
| Dias em que não se encomenda | intervalos de levantamento por produto; pedidos existentes não mudam |
| Limitar quantidade | interruptor; ligado pede **quantos** e **por dia / no total** |
| Pede sinal | interruptor; ligado pede a percentagem (ver `pagamentos.md`) |
| Necessita de confirmação da loja | sim / não — ver abaixo |

**«À venda online» decide se o artigo chega à `/encomendas`.** A carta tem
95 artigos e nem todos se encomendam — não se encomenda um galão para sexta. Hoje
essa regra está numa tabela em `encomendavel.ts`; passa a ser este campo.

⚠️ **Saiu a caixa «Aparece na ementa»** com a `/ementa` (#123, 12/11): nenhuma
página lia o valor, e uma caixa que não muda nada no site engana quem a marca.
A coluna `aparece_na_ementa` continua na base de dados, e o valor que lá está
guarda-se ao gravar; sai, ou ganha um uso, com as categorias da gerente (#124).

⚠️ **Decidido a 25/11, por fazer: «Mostrar nas encomendas».** A proposta dos
painéis separa **mostrar** (o produto aparece na `/encomendas`, na sua
categoria) de **vender** (tem botão de encomendar — «À venda online»). Hoje não
há onde o guardar: a coluna `aparece_na_ementa` está a `true` nos 95 da carta e
a `false` nos kits, e reaproveitá-la escondia os kits todos. Pede um campo (ou a
coluna renomeada, com os valores acertados numa migração): **PR do esquema,
revisto pelo Sobral**. Até lá, a ficha mostra só «À venda online».

**Limitar quantidade.** Desligado (por defeito), o artigo vende sem limite e só
contam as regras de horários. Ligado: **por dia** é a capacidade da cozinha e
repõe-se sozinha todos os dias; **no total** é um stock que não se repõe (os
bolos-rei de um Natal). Se a gerente baixar o limite abaixo do que já está
vendido, o artigo deixa de estar à venda — **os pedidos já feitos nunca são
cancelados por isso**.

### Necessita de confirmação da loja

Decidido a 11/11, com a loja a deixar o pagamento online: uns produtos ficam
confirmados logo, outros só depois de a casa os ver. **Quem decide é a gerente,
produto a produto**, com esta caixa na ficha — está em **todos** os produtos,
com preço ou sem ele. No código é o `pedeConfirmacao` (`tipos.ts`).

- **De partida, ligada só nos produtos sem preço** — sem nenhuma variante com
  preço, que é «sob orçamento» e nunca zero (hoje, só o bolo por medida).
  Calcula-se (`pedeConfirmacaoInicial`, em `regras.ts`); não se escreve à mão
  em 107 produtos. Daí para a frente é o que ela marcar. Um produto novo
  começa desligado.
- ⚠️ **Só a gerente a muda**: grava-se com o produto (`editarProduto`,
  `criarProduto`), e o papel verifica-se no servidor (`papeis.ts`).
- ⚠️ **Ainda não muda nada na loja.** Nenhum pedido fica à espera por causa
  dela até o pedido ganhar esse caminho (`pedidos.md`, que é quem o decide).
- **Mudar o preço não mexe na caixa**, nem a caixa no preço: o valor de
  partida conta só uma vez. Na base de dados é a coluna `pede_confirmacao`, e
  a migração `0005` liga-a de partida nos produtos que lá estão sem preço
  (`base-de-dados.md`).

### Simples e compostos

Decidido a 25/11 (#88), e feito a 26/11 — no painel, na fronteira e na loja.
O que ficou diferente do desenho, ou por fazer, está em › O que ficou de fora,
no fim desta secção.

**O catálogo é da gerente.** Nós não decidimos que tamanhos, grupos, variâncias,
opções ou extras existem, nem em que produtos: o painel dá-lhe as peças, livres, e
ela monta o que quiser. O sistema não conhece «queijo», «topper» ou «20
pessoas», e não tem regras sobre o que faz sentido juntar a quê. Só valida o
que não é conteúdo (`pedidos.md` › Personalização).

Há dois tipos de produto (`produtos.tipo`, #124), e marca-o ela.

⚠️ **O bolo personalizado é a exceção** (decidido a 26/11): é um simples, mas
não leva tamanhos, variâncias, opções nem extras da #88 — a ficha dele não os
mostra, e tudo o que se escolhe nele está em › Bolos personalizados, mais
abaixo. O preço é sempre o que a gerente der a cada pedido.

| | **Produto simples** | **Produto composto** |
|---|---|---|
| O que é | um produto só: um cachorro, um bolo ao quilo | é feito de produtos simples: um kit, uma box |
| Preço | **um preço, ou um por tamanho** (se ela lhe der tamanhos), por unidade ou por quilo, **× a quantidade** | **o do grupo** que o cliente escolhe |
| O cliente escolhe | o tamanho (se houver), variâncias, opções, extras, quantidade | **um grupo**, a quantidade, e as variâncias dos simples lá dentro |
| Separadores da ficha | Preço e tamanhos · Variâncias · Opções · Extras | Grupos |

**No simples:**

| Peça | O que é | O cliente escolhe | Preço |
|---|---|---|---|
| **Tamanho** (opcional) | versões do produto com preço próprio: 390 g / 470 g; pequeno / grande; caixa de 6 / de 12 | **1**, e depois a quantidade | **o preço do tamanho** × a quantidade |
| **Variância** | **trocar** uma coisa por outra, sem tirar nem pôr: Salsicha — alemã / americana; Sabor; Cor | **1 por variância** | 0 € ou `+X €` em cada escolha |
| **Opção** | **tirar**: sem queijo, sem cebola | as que quiser | sem preço; tirar não desconta |
| **Extra** | **pôr a mais**: + fatia de queijo, + ovo, topper | as que quiser, até ao máximo que ela define | `+X €` por unidade, ou 0 € |

- **Os tamanhos põem-se ou não**: sem tamanhos, o produto tem um preço só; com
  tamanhos, cada um tem o seu, e o produto deixa de ter um preço à parte. O
  tamanho **é** o preço; a variância **soma** ao preço. O nome do tamanho é
  dela («470 g», «Caixa de 12»), e o mínimo e o múltiplo continuam a ser do
  produto.
- **Extras e opções não se ligam a ingredientes.** Um extra é um nome, um
  preço e um máximo; se ela quiser um extra que o produto não leva, põe-no.
- **Não há combinações proibidas.** «Sem queijo» e «+ queijo» na mesma linha
  passam: é ela e a cozinha que sabem se é erro.
- **Reaproveitar:** além de «Criar», «Usar de outro produto» — **ligar**
  (partilhado: mudar o preço num muda em todos, e o painel diz em quantos
  está) ou **copiar** (independente). Variâncias e extras ligam-se; opções são
  de cada produto.

**No composto, grupos.** Um grupo tem **nome**, **preço** (ou sob orçamento) e
a lista dos **produtos simples** que leva — **quantos ela quiser**, cada um com
a quantidade que ela quiser, ou sem quantidade. No painel há sempre um
«+ Juntar produto» no grupo e um «+ Juntar grupo» no composto, sem limite. O
cliente **escolhe um grupo**; para dois, junta o produto duas vezes.

- O nome é dela, e o sistema não lhe dá sentido: no kit de festa os grupos são
  «20 pessoas» · 335 € e «40 pessoas» · 650 €; no kit de Natal podem ser «Kit
  bolo-rei» e «Kit pão de ló». Um kit de bolo ou uma box têm um grupo só, com
  todos os produtos que levam lá dentro.
- **Só produtos simples dentro de um grupo** — não há kits dentro de kits.
- **Pode entrar um simples que não se vende sozinho** (fora de venda):
  «Salgados variados» cria-se como produto só para entrar em kits.
- Na página do composto aparecem **as variâncias dos simples lá dentro** (o
  sabor do bolo do kit), porque sem elas a cozinha não sabe o que fazer. As
  opções e os extras deles **não**: um kit de 40 salgados não pede 40 caixas
  «sem queijo».
- O composto **não herda** limites, esgotados nem tempos de produção dos simples
  lá dentro: tem os seus.
- **Arquivar um simples não o tira dos grupos** — lá dentro é conteúdo, e um kit
  não muda sozinho. O painel avisa «está em 3 kits», e é no kit que se tira.

**Para os dois:**

- Cada escolha, opção, extra, tamanho e grupo **desliga-se** sem se apagar
  («esgotou o morango», caixa «Disponível»), e a ordem muda-se com ↑ e ↓ — é a
  que o cliente vê. Não se arrasta: no telemóvel arrastava-se a página em vez
  do item, e as setas também se usam com o teclado.
- ⚠️ **Livre é livre para errar**: um extra a 40 € em vez de 0,40 € cobra
  40 €. Cada preço repete-se por extenso ao lado do campo («+0,40 € cada»), e
  a ficha tem um **«Como o cliente vê»**: o que se pergunta e quanto custa uma
  unidade, do mais barato ao mais caro.
- **Uma página por produto**, os da carta incluídos (decidido a 26/11,
  `temPagina`): é lá que se personaliza (`ComprarProduto`). O «+» do cartão só
  junta logo num produto sem nada para escolher; nos outros, leva à página.
- **Várias fotografias por produto**, numa galeria na página. Cada escolha de
  uma variância pode ter uma delas («Fotografia» na escolha): escolher o sabor
  mostra a fotografia dele. Ligada a outro produto, a variância leva as
  fotografias junto; copiada, não.

**No código**, o tamanho do simples e o grupo do composto são os dois a
**`variante`** de hoje: já tem nome e preço, e os pedidos gravados já guardam o
`varianteId` e o nome dela. Um simples sem tamanhos fica com uma só, a
`"unica"` — como hoje. O que muda é o que a variante do composto leva: a
`composicao` em texto passa a uma lista de produtos simples com quantidade
(`base-de-dados.md`).

**Os produtos de hoje ficam**, e convertem-se para testarmos:

- as `escolhas` passam a uma variância «Sabor» a 0 € (`<produto>-sabor`, com
  as escolhas `s1`, `s2`…), na migração `0011` e na fonte dos JSON
  (`varianciaDosSabores`). Um cesto de antes, que manda o sabor pelo nome,
  continua a valer: o servidor procura-o nessa variância;
- as variantes dos simples ficam como tamanhos (o Chocolate do Dubai, quatro
  pesos, quatro preços), sem mudar nada;
- os escalões dos kits ficam como grupos, com o que levam **ainda em texto**
  (a `composicao`). Passa-se à mão a produtos simples fora de venda — não há
  conversão automática que acerte em «1 unidade (800gr)». A ficha mostra o
  texto antigo por baixo de cada grupo, e o site continua a mostrá-lo até o
  grupo levar produtos.

#### O que ficou de fora

- **Personalizações de exemplo** (extras e opções inventados em alguns
  produtos, só nos JSON com `LOJA_EM_TESTE`) não se fizeram: testa-se criando-os
  no painel de teste, que não grava nada.
- **O talão** ainda não existe; o cartão do pedido no balcão já escreve uma
  escolha por linha, com o `SEM` a negrito (`impressao.md`).
- **O mínimo por linha** continua em aberto (`pedidos.md` › Personalização).

**Quando ela se sentar para montar o catálogo**, apagam-se os produtos e ela
cria-os um a um. ⚠️ Só se apagam **enquanto nenhum pedido verdadeiro apontar
para eles** (`linhas_pedido.produto_id` tem chave estrangeira; regra 9);
depois do primeiro, arquivam-se. É um script nosso, com cópia de segurança
antes (`restauro.md`), não um botão.

### Variantes e escolhas (antes da #88)

Fica para se perceber de onde vêm os dados. Duas coisas diferentes, e a
diferença era o preço:

- **Variantes mudam o preço** — tamanho, quilos, pessoas («Kit 20 pessoas»,
  «Kit 40 pessoas»). Cada variante tem o seu preço.
- **Escolhas não mudam o preço** — sabor, cor. É uma lista simples.

Um bolo pode ter as duas: variantes de tamanho e uma escolha de sabor. Isto evita
a explosão de combinações («Chocolate · 1 kg», «Chocolate · 2 kg», «Morango ·
1 kg»…) que ninguém consegue manter num telemóvel. Com a #88, as escolhas passam
a variâncias e as variantes a grupos dos compostos (acima).

### Regras que mudam em relação ao site atual

O `AGENTS.md` tem três regras escritas para um site em que **nós** púnhamos os
dados. Com a gerente a editar, mudam — e o código que as impõe tem de mudar com
elas, no mesmo PR, ou o painel rebenta ao gravar:

1. **Vegan.** O `superRefine` só aceitava `vegan: true` na carta vegan, porque
   o site não podia afirmar o que a casa não afirmava. Agora quem marca é a casa:
   **a regra saiu** (#40). Fica a do outro sentido (a carta vegan é toda vegan).
2. **Mínimos por categoria.** O mínimo **passou a ser do produto** (#40) — é o
   que a gerente percebe quando abre um artigo. A tabela de `encomendavel.ts` só
   preenche o JSON, e a migração tira dela os 70 mínimos, para ninguém os ter de
   escrever.
3. **Alergénios.** Desde 28/11, a pedido da casa, trazem «Glúten» e «Ovos» por
   defeito, e a gerente retira onde não houver. O resto continua a não se
   deduzir. Ver o ⚠️ abaixo.

### ⚠️ Sem alergénios respondidos, não vai à venda online

Um produto só pode ter «à venda online» ligado se os alergénios estiverem
**respondidos**: uma lista, ou «sem alergénios» marcado de propósito. Um campo
vazio não conta como «não tem».

Na venda à distância, a informação obrigatória dos alimentos — alergénios
incluídos — tem de estar disponível antes da compra. Vender um bolo com o campo em
branco é o site a não cumprir isso. A advogada confirma; até lá, a regra fica.

⚠️ Com «Glúten» e «Ovos» por defeito, esta regra **já não garante que alguém
olhou para o produto**: um produto novo passa-a sem a gerente abrir o separador,
e o contador «sem alergénios» não o conta.

Na ficha pública, a linha «Alergénios» aparece abaixo da descrição quando a
gerente assinala **Alergénios revistos para publicar** e guarda. Os valores
existentes ficam por confirmar até essa revisão. Mudar a lista no editor
desmarca a confirmação, para a gerente a poder confirmar de novo antes de
guardar. Nos produtos com escolhas, a ficha avisa que a informação pode
variar consoante as opções. Alterar uma variante, uma opção, um extra ou a
composição de um kit também desmarca a revisão. Se a gerente alterar uma peça
partilhada, os outros produtos ligados a ela ficam por rever; quando muda as
opções globais dos bolos, a revisão de todos os produtos «Os nossos Bolos» também se retira, incluindo os arquivados.

### Por preencher

Um filtro com contadores — «62 sem foto · 95 sem alergénios · 40 sem tempo de
produção» — e a lista do que falta. É a lista de tarefas da casa antes do
lançamento, e é o que nos diz quando podemos fazer os testes reais.

A lista combina a pesquisa e o estado com os filtros de família e categoria.
As opções seguem a árvore do catálogo. Nos produtos novos, «À venda online»
vem ligado. As quebras de linha das descrições aparecem na ficha do produto.

### ⚠️ Mudar um preço tem efeito imediato — mas em três sítios

1. **O site.** As páginas são estáticas; gravar um produto revalida as páginas
   onde ele aparece. Sem isto, o site mostra o preço antigo durante horas.
2. **O checkout.** Lê sempre da base de dados (ver `pedidos.md`), por isso já
   cobra o preço novo.
3. **O cesto de quem já lá tinha o artigo.** O cesto guarda o preço que viu. No
   checkout, se o preço mudou, o cliente vê «o preço deste artigo mudou» antes
   de pagar — nunca descobre no extrato.

### Ao quilo, encomendado à unidade (03/12)

A Andreia recusou o campo «Peso de uma unidade»: pesar todo o catálogo complicava
criar produtos. No separador **Encomenda**, só nos produtos com preço ao kg, a
gerente escolhe com dois botões: **À unidade / Ao quilo**. Por defeito, Ao quilo.
O preço continua ao kg, em Preços e tamanhos.

À unidade, o mínimo e o «de quanto em quanto» são unidades inteiras. Ao mudar
a forma de contar, voltam a 1 (passo 0,5 ao kg) para a gerente os preencher.
Não há peso nem estimativa de valor. No cliente, no painel, no email e no talão
escrevem-se as unidades e o preço do kg; pesa-se na loja. A frase do cliente é:
«O preço final será calculado em loja, de acordo com o peso real do produto.»

O total destas linhas fica por saber e não entra no total conhecido, no desconto,
no mínimo da loja nem nos limites de entrega. Não obriga à confirmação da casa.
O comportamento Ao quilo mantém-se. O campo de peso sai do editor; a coluna
`peso_unidade_g` fica até outra migração, e os pedidos antigos conservam-se.

### Dias em que não se encomenda

No editor, junto de «À venda online»: intervalos «De» e «Até» (vazio = o mesmo
dia), um «Mínimo nestes dias» opcional, na unidade do produto, e «Juntar»,
«Editar» (muda o mínimo de uma data já posta) e «Tirar». Os passados dizem «já
passou». Só mudam ao gravar; o servidor valida até 50 intervalos, datas reais e
ordenadas, sem repetidos, e um mínimo positivo. Um mínimo vazio ou inválido
grava a data sem mínimo, e a linha diz «não se encomenda».
O campo continua nos produtos arquivados ou fora de venda. É **do produto**:
um kit não herda os dias dos simples que leva, como nos tempos e esgotados.

O produto continua no site com uma nota; os dias sem mínimo ficam indisponíveis
no calendário da compra, com os nomes. Num dia com mínimo (o bolo-rei no
Natal, só a partir de 2 kg), só a linha abaixo dele bloqueia, e o checkout
oferece «Passar para 2 kg» (`horarios.md`). Os pedidos já existentes **não mudam**,
e este campo **não cria avisos em «Precisa de atenção»**.

Ao mudar o levantamento ou responder com outra hora, a gerente vê «Este dia está
bloqueado para: … Pode marcar na mesma.». A leitura é do servidor, pelos produtos
e quantidades do pedido (uma linha acima do mínimo do dia não entra no aviso), e **não impede gravar**: a gerente conhece a cozinha. Mantêm-se as
horas da loja, sem tempos de produção, e a verificação do papel no servidor.

### ⚠️ Arquivar e eliminar

«Arquivar» (no separador Geral, com dois toques) tira o produto do site, mas
fica no painel, em «Arquivados», e volta com «Voltar a pôr no site».

**«Eliminar»** (ponto 44 do feedback da Andreia, 03/12/2026) aparece só num
arquivado, ao lado de «Voltar a pôr no site», também com dois toques («Eliminar
de vez»). Tira-o também do painel, e não se desfaz no painel. Por baixo, uma de
duas (`base-de-dados.md` › a `0020`):

- **nunca foi encomendado** → apaga-se de verdade, com as fotos;
- **já foi encomendado** → fica na base, escondido de todas as leituras: os
  pedidos antigos apontam para ele, e um produto apagado a sério deixava
  pedidos pagos a referir uma coisa que não existe. A mensagem diz «Os pedidos
  antigos continuam a mostrá-lo.»

Não se elimina um produto que um kit ainda leve, mesmo arquivado: o painel diz
em que kits está, e é no kit que se tira. ⚠️ O `sitemap.xml` só se refaz no
deploy seguinte — já era assim com o «Arquivar» —, mas a página do produto
eliminado dá logo 404.

### Famílias, categorias e secções

Pedido da casa a 26/11, com a **família «Natal»** como primeira nova — que **a
gerente cria aqui** (decidido a 27/11: nenhuma migração escreve uma família
vazia). Substitui a
«Ordem das categorias» (#87), que só ordenava as da carta. Em **Produtos ›
Famílias, categorias e secções**, a gerente arruma a `/encomendas` inteira num
sítio só, em três níveis — **Família › Categoria › Secção** (decidido a 27/11):

- **As famílias, pela ordem em que aparecem na loja**: Kit Festas, Bolo e mesa
  decorada, Boxes para dias especiais, Da carta — e as que ela criar, o Natal
  primeiro.
- **Dentro de cada família, as categorias, pela ordem dela.** Cria categorias
  novas, muda-lhes o nome e **passa uma categoria para outra família** («Passar
  para»): os produtos vão com ela.
- **Dentro de cada categoria, as secções**, opcionais e pela ordem dela («Doces ›
  Da casa / Vegan»). **Cada secção é de uma categoria só**. Nascem vazias: é ela
  quem as cria (27/11). Apagar uma secção com produtos não pede destino: ficam
  na categoria, sem secção, e continuam à vista.
- **Cada produto vive numa categoria só** (decidido a 26/11), e numa secção dela
  ou em nenhuma. **No editor são dois campos, Categoria e Secção**, e mais nada
  sobre o sítio (27/11): antes eram cinco (Como se vende, Secção, Categoria,
  Grupo, Onde aparece). Um produto sem categoria não grava. A carta, a
  categoria e o grupo do impresso ficam fechados em «Do impresso · não muda
  onde aparece no site»: o contrato pede-os num artigo da carta, mas já não
  decidem nada à vista.
- **As ajudas «?» mostram como aparece no site** (`ExemploLoja`): um desenho
  pequeno da loja com o nível de que se fala marcado — família, categoria,
  secção ou cartão. ⚠️ Se a loja mudar de forma, o desenho muda com ela.
- **Dentro de cada categoria, os produtos ficam por ordem alfabética**, e isso
  não se escolhe: ninguém ordena noventa e cinco artigos à mão num telemóvel.
- ⚠️ **Uma família ou categoria sem produtos não aparece no site** — nem secção,
  nem link no índice ou no menu do cabeçalho. O ecrã diz-o ao lado de cada uma
  («Sem produtos — ainda não aparece no site»). O Natal criado vazio só se vê
  quando tiver o primeiro produto.
- **Apaga-se qualquer família ou categoria, mas nenhum produto fica sem
  sítio** (decidido a 27/11). Ao apagar uma com produtos, aparece **«A apagar
  ao gravar»**, e a gerente escolhe para que categoria passa cada uma — uma que
  já exista e fique (uma nova grava-se primeiro). Passam todos, arquivados
  incluídos, e só depois a categoria sai: os pedidos antigos continuam a
  apontar para os mesmos produtos. Sem destino o «Gravar» não se liga, e o
  servidor recusa na mesma (`destinos` no `EsquemaFamilias`). Apagar uma família
  é apagá-la com as categorias dela.
- **Subir e descer, sem arrastar**, como na #87: arrastar num telemóvel briga
  com a rolagem, não se faz com o teclado e pede uma biblioteca.
- Tudo muda num rascunho e **só vai para o site ao gravar** — a árvore inteira
  de uma vez (`EsquemaFamilias`, `guardarFamilias`). Gravar revalida as páginas,
  como um preço. Ganha a última gravação.
- ⚠️ **Só a gerente**: o papel verifica-se no servidor (`papeis.ts`).
- **Os nomes repetem-se entre famílias, nunca dentro da mesma** (uns «Doces» no
  Natal e outros na carta). Um nome mudado perde a tradução inglesa, que era a
  do nome antigo; a loja em inglês mostra o português até haver tradução.
- **O título de cada família** no site usa o nome que a gerente deu no painel.
- **A quantidade mínima no título da categoria** só aparece quando é a mesma em
  todos os artigos da carta dessa categoria. Os «Salgados vegan» misturam
  artigos ao quilo e à unidade, e ficam sem ela: antes mostravam a do primeiro
  artigo, que estava errada para metade.
- ⚠️ **Não é a `familia` do produto.** Essa decide o cartão e a página — pessoas
  num kit de festa, o configurador no bolo por medida — e no editor junta-se à
  `origem` num campo só, **«Tipo de cartão»** (Artigo da carta, Kit de festa,
  Kit de bolo, Box, Os nossos Bolos). Um bolo de Natal pode ser um «Kit de bolo»
  na família «Natal». **Um produto novo começa em «Artigo da carta»** (pedido
  da Andreia, 02/12), com a primeira carta e a primeira categoria do impresso.
- **Alfabética é a portuguesa** (`localeCompare` com `pt`, em
  `src/lib/ordenar.ts`): «Éclair» vem antes de «Tosta», e «Pão» antes de
  «pastel». Ordena-se pelo nome português também na página inglesa.
- Na base de dados: `familias` e `categorias.familia_id` (migração `0012`,
  `base-de-dados.md`). Sem base de dados, a árvore vive na memória da fonte
  JSON, e ⚠️ **não passa do painel para a loja**: cada uma tem a sua cópia (o
  limite que a «Ordem das categorias» já tinha).
- A ordem das categorias de antes (`casa.ordem_ementa`, `guardarOrdemCategorias`)
  continua na fronteira, sem ecrã: ainda ordena os artigos que o
  `listarProdutos` devolve, mas a `/encomendas` já não a usa para desenhar.

#### O olhinho: ocultar uma família (ponto 45, 03/12)

Cada família tem um **olhinho** ao lado das setas. Fechado (e gravado):

- a família **sai do site**, e os produtos dela comportam-se como **arquivados**:
  não aparecem, a página deles deixa de existir e o servidor recusa-os no cesto;
- **nenhum produto muda** — o «arquivado» de cada um fica como estava —, e abrir
  o olhinho devolve tudo ao que era. É para o fim do Natal: esconde-se a família
  inteira de uma vez, em vez de arquivar produto a produto;
- no painel a família **continua à vista, esbatida**, com o tracejado e a frase
  «Oculta: não aparece no site». Os produtos dela, em Produtos, ficam esbatidos e
  com a etiqueta **«família oculta»**, e não contam como «à venda».

Lê-se da família e não se grava no produto (`familias.oculta`, migração `0022`;
o produto traz `familiaOculta`, só na leitura). Gravar a árvore sem mandar o
olhinho deixa-o como estava. Só a gerente.

### Vários produtos «Os nossos Bolos» (10/12)

No separador **Geral**, com este Tipo de cartão, aparecem dois campos com ajuda:
**Bolo personalizável** (Sim/Não, por defeito Sim) e **Cobertura** (Todas,
Pasta de Açúcar, Butter Cream, Outra - sem Pasta de Açúcar nem Butter Cream).
«Todas» mantém o comportamento anterior. As duas coberturas fixas vêm escolhidas
no site; as massas só aparecem se forem compatíveis. O campo Cobertura
esconde-se com «Não» e grava `null`.

**Provisório, a confirmar com a Andreia:** «Não» pede o bolo da fotografia,
só com pessoas, fotos, mensagem e observações, sempre sob orçamento.
Cada produto tem nome, fotos e descrição próprios e as combinações são
partilhadas em **Produtos › Bolos personalizados**, como antes.
Mudar estes campos desmarca os alergénios revistos do produto. O preço oculto
não impede criar um bolo novo; todos estes produtos gravam como simples, com
variante única sob orçamento e sem peças dos produtos comuns.

### Bolos personalizados

Em **Produtos › Bolos personalizados** (#51, 26/11): tudo o que o configurador
do site oferece, e nada que a gerente não tenha escrito lá.

- **Separadores:** Tamanhos · Massas · Coberturas · Recheios · À volta ·
  Toppings · Fotos, cada um com o número de opções ligadas.
- **Cada lista:** juntar, mudar o nome, ligar/desligar e subir/descer (a ordem
  é a que o cliente vê). **Desligar não apaga**: os pedidos antigos continuam a
  dizer o que se pediu. Apagar só existe numa linha nova, ainda por gravar. O
  id sai do nome quando a opção se grava e nunca muda.
- **Compatibilidade:** nas massas, recheios, «à volta» e toppings, uma coluna
  por cobertura, como o PDF da casa. ⚠️ **Lista positiva**: uma cobertura nova,
  ou uma opção nova, entra **desmarcada** — não fica permitida por esquecimento.
- **Número de pessoas:** o cliente escreve quantas pessoas, a partir de 4.
  A gerente recebe o número no pedido e prepara o orçamento.
- **Toppings extra:** no separador Toppings, quantos o cliente pode juntar a
  mais (0 desliga, e é o de partida), e o preço de cada topping **como extra**
  — indicativo; o orçamento final é dado pela gerente.
- **Fotos:** quantas de referência (0 a 3, com 1 por defeito) e **que topping pede a foto para
  imprimir** («Foto em folha de hóstia»).
- **Pré-visualizar no site** abre o configurador numa aba nova.
- **Na base de dados, grava na tabela `opcoes_bolo`** (#152, `base-de-dados.md`):
  até à primeira gravação o painel e o site mostram as do PDF da casa
  (`src/data/bolos-personalizados.json`); a partir dela, as gravadas, e o
  servidor confere cada bolo do cesto e do pedido contra elas. ⚠️ **Ganha a
  última gravação**: duas pessoas a gravar ao mesmo tempo ficam com a de quem
  gravou depois. Nos JSON (modo de teste sem base de dados) grava em memória.
  Nos dois casos o site mostra logo as novas (o «Gravar» revalida as páginas).

### Fotos

- **No editor** (`FotosProduto`): «Juntar foto» abre a câmara ou a galeria do
  telemóvel; dá para escolher várias de uma vez. A primeira é a que o site
  mostra, e «Pôr como principal» troca-a. «Tirar» tira-a da lista. Nada disto
  fica no produto antes de gravar, e enquanto uma foto está a chegar o «Gravar»
  espera.
- Reduzidas **no browser** (`src/lib/reduzir-foto.ts`): 1600 px no lado maior,
  em WebP — ou em JPEG no Safari, que não escreve WebP num canvas. Desenhar a
  foto de novo deita fora o EXIF, e com ele o sítio onde foi tirada. Depois vão
  diretamente para o Vercel Blob. Uma foto de telemóvel tem 3–8 MB e as funções
  da Vercel recusam pedidos acima de ~4,5 MB: se a foto passar pelo nosso
  servidor, o envio falha.
  O servidor só dá um token curto, em `/painel/fotos` (`src/lib/fotos.ts`), e só à
  gerente: WebP ou JPEG, até 8 MB, dez minutos. No componente, é o `enviarFoto`
  (`src/lib/fotos-envio.ts`), que devolve o endereço para gravar com o produto.
- Trocar uma foto apaga a antiga do Blob, depois de gravar o produto. Se apagar
  falhar, fica uma foto esquecida no Blob e um erro no log, e o produto continua
  gravado. ⚠️ **Uma foto enviada e não gravada também fica esquecida** (cancelar o
  editor, ou tirá-la antes de gravar): o browser não a pode apagar, e o servidor
  só apaga as que o produto tinha. Custa uns cêntimos.
- ⚠️ **Só a fotografia desse produto.** Nunca uma da loja, da montra ou de outro
  artigo (`AGENTS.md` › As páginas de produto). Sem foto, o `FotoProduto` guarda
  o espaço e diz que a fotografia está por chegar.
- ⚠️ **A CSP só abre ao Blob em `/painel`** (`next.config.ts`). O resto do site
  recebe as fotos pelo otimizador de imagens, que é a mesma origem: o
  `FotoProduto` usa `next/image`, e nunca um `<img>` direto ao Blob. No painel, as
  miniaturas do editor são `<img>` diretos, que a CSP do painel deixa.
- As fotos que já existem em `public/` ficam onde estão: nenhuma é de um produto
  (`AGENTS.md` › As páginas de produto), por isso não há nada a migrar.

## Pedidos

Numa entrega, **Responder** pede a taxa em euros (0 para entrega grátis) e,
se a casa combinar um intervalo, a hora a que termina. **Com 100 € ou mais em
produtos** (antes do desconto, com os preços que ela está a fixar) o campo
desaparece e diz «Taxa de entrega: grátis»: o servidor recusa outra taxa
(`pedidos.md` › A entrega grátis). A gerente vê no botão
o total dos produtos com desconto mais a taxa. O orçamento segue para o
cliente aceitar. A proposta e o reagendamento conferem a janela de entrega
das 7h00 às 19h00, em Lisboa, sem consultar a ocupação das vagas de
levantamento.

O detalhe mostra a morada, a distância, a taxa, o total e a indicação
«Transferência por receber», com o prazo. A gerente pode usar os mesmos botões
de confirmação da transferência e de cancelamento por falta de pagamento que
o balcão. O cancelamento geral da gerente continua disponível segundo as regras
do pedido.

- Lista com filtros: dia, estado, referência, nome. Paginada (ver `robustez.md`).
- Detalhe do pedido, com tudo o que o balcão vê e mais o histórico (quando foi
  pago, impresso, entregue, cancelado, reembolsado).
- **Reembolsar**, total ou parcial (ver `pagamentos.md`).
- **Cancelar** (ver `pedidos.md`).
- **Reimprimir** o talão.
- **Desfazer «entregue»** depois dos 5 minutos do balcão.

## Horários

Tudo o que o `horarios.md` diz que é configurável: horário da cozinha e da loja
por dia da semana, dias fechados, tamanho da vaga, limite por vaga (interruptor),
até quantos dias à frente.

## Equipa e dispositivos

- Mudar o PIN da equipa — termina todas as sessões de funcionário.
- Lista de dispositivos com sessão aberta; terminar qualquer um.

No contrato da entrada (`FonteSessao`, decidido a 05/10): `listarSessoes`,
`terminarSessao` e `mudarPin`, só para a gerente — a ação confirma o papel no
servidor antes de chegar à entrada. O PIN tem 4 ou 6 dígitos (#25). Com a
entrada provisória, só se veem as sessões do próprio aparelho e o PIN é fixo, e
o ecrã di-lo. A implementação sobre a base de dados é do Sobral (#33).

(Ver `painel.md`.)

## Definições da loja

- **Aceitar cancelamentos pelo site** e **devolver o sinal ao cancelar** (ver
  `pedidos.md`).
- **Valor mínimo das encomendas online**, se a casa o quiser (pergunta feita à
  Damira).

## O que não está aqui

Relatórios de vendas (ficam para depois — os dados guardam-se desde o primeiro
pedido) · editar os textos das outras páginas do site · cupões e campanhas (em
aberto) · as opções dos bolos personalizados (ver `bolos-personalizados.md`).

## Responder a um pedido que espera pela casa (#126, #119)

No detalhe de um pedido `por-confirmar`, o bloco **«Responder ao pedido»**:

- **Sem nada novo**, o botão é **«Confirmar o pedido»**: o pedido fica
  `confirmado`, e o cliente recebe a confirmação. O balcão também o pode dar.
- **Com o preço de uma linha sem preço** (o bolo por medida), **ou com outra
  hora**, o botão é **«Enviar a proposta · total»**: o pedido fica «À espera do
  cliente» (`a-aguardar-aceite`), e o cliente aceita ou recusa por um link. Só a
  gerente: fixa dinheiro.
- O preço que o cliente viu ao pedir não se muda aqui. Escreve-se o preço
  unitário; o total da linha e do pedido faz-se no servidor.
- **À espera do cliente**, o bloco deixa rever a proposta (o link antigo deixa de
  servir) e mostra **o link para o cliente**, com «Copiar», para o mandar por
  mensagem enquanto os emails não saem sozinhos.


### Observações ao confirmar ou propor (30/11, ligadas a 09/12)

O bloco «Responder ao pedido» tem «Observações para o cliente (opcional)», com
até 1000 caracteres, a indicação de que segue no email e, por baixo, «Para mudar
o que o cliente pediu, envie uma proposta»: num pedido por confirmar, a nota
confirma sem o cliente aceitar nada. Serve qualquer produto, ao confirmar ou
propor; a mensagem enviada aparece no cartão do pedido, separada das
observações do cliente, e na página da proposta. Numa proposta pendente, mudar
só a nota permite rever e reenviar, invalidando o link anterior; o botão
inativo diz «Altere o preço, a hora (a taxa) ou as observações para rever». Não
vai no talão: é para o cliente, não para a cozinha. Ver
[`observacoes-da-loja.md`](observacoes-da-loja.md).
