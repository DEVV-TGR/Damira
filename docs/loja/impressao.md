# Impressão — o talão

> ⚠️ **Falta a loja.** Desde 29/11 o talão sai sozinho do balcão pelo caminho do
> tablet (› Como o talão sai do balcão), mas nunca se imprimiu assim na loja: falta
> fixar o IP no router, pô-lo na Vercel (`IMPRESSORA_IP`) e o teste físico (#48).
> Se a casa trocar a impressora por uma com Server Direct Print, o talão é o mesmo
> e só muda quem o entrega.

## O que já se sabe

- A proposta foi escrita para a **Epson TM-m30III**, que vai buscar os talões ao
  nosso servidor (Server Direct Print) — e aí a mudança de IP não importa.
- **A impressora da loja é uma TM-m30II base** (visita, #46, 15/11), e **não faz
  Server Direct Print**. As variantes `-H`, `-NT`, `-SL` e `-S` fazem.
- Por isso há dois caminhos, e **a escolha é da casa** (o Gonçalo leva-lha):
  - **o tablet imprime**, com a impressora que existe: o aparelho do balcão
    manda o talão para o IP da impressora na rede da loja. Sem esse aparelho
    aberto não há talão (os que chegam ficam numa fila), e o IP tem de ficar
    fixo no router;
  - **trocar a impressora** por uma com Server Direct Print, que vem buscar os
    talões ao servidor.
- **Um servidor na Vercel não chega à impressora.** O IP dela é da rede da
  loja. Só um aparelho dentro dessa rede lhe fala — ou ela, se souber ir
  buscar.
- Está **na rede, mas o IP não está fixo**. O site na loja vai estar no iPad e
  no computador da loja (falta decidir se nos dois). Há uma segunda impressora,
  por Bluetooth: falta saber o modelo e se é precisa.

## Decidido

**O talão leva:** referência, dia da semana e data de levantamento, hora,
cliente e telefone, artigos (variante, escolhas, quantidade, notas), observações,
**subtotal e desconto** quando a loja o tem (o total já vem descontado, e o papel
diz-o para o balcão não descontar outra vez), total e **`A PAGAR NA LOJA`** com o
valor (`pedidos.md` › Dinheiro), NIF se o cliente o deu, e «documento sem valor
fiscal».

**Produtos ao kg, pagos na loja** (pedido da Andreia, 03/12): a funcionária
cobrou o valor do talão em vez de pesar o bolo. Por isso, num pedido pago na
loja, a linha ao kg leva o **preço do quilo** (`17,00 €/kg`), nunca o valor
estimado da linha, e por baixo, invertido, o texto da Andreia:
`VENDA AO KG - PESAR E COBRAR PELO PESO REAL`. No fim, o subtotal e o total do
pedido, que trazem a estimativa, **não se imprimem**: sai a parte que se cobra
sem pesar (`Produtos à unidade`, o desconto sobre ela e
`TOTAL sem os produtos ao kg`), a conta do resto («pesar, multiplicar pelo
preço/kg e descontar 10%») e, em grande, `A PAGAR NA LOJA` · o valor ·
`+ PRODUTOS AO KG`. Só com produtos ao kg, não há número: `A PAGAR NA LOJA` ·
`PRODUTOS AO KG`. A conta é a `cobrancaNaLoja` (`src/lib/painel.ts`), a mesma do
cartão do balcão. ⚠️ Com duas linhas invertidas (o `HOJE` e o aviso), o talão
sai com as linhas coladas, como o do bolo com foto para imprimir. Uma entrega e
o talão de cancelamento ficam como estavam: a entrega combina-se com a casa
(`pedidos.md` › Entregas) e o cancelamento não cobra nada.

**Uma entrega ao domicílio** (#186) leva, em vez do levantamento, a faixa
invertida `ENTREGA AO DOMICÍLIO`, a data com o intervalo, a morada, a taxa da
entrega (somada ao total, sem desconto; «grátis» quando é zero) e, em vez de `A PAGAR NA LOJA`,
`TRANSFERÊNCIA POR RECEBER` com o valor, ou `TRANSFERÊNCIA RECEBIDA` se já foi
marcada: a cozinha prepara sem esperar por ela (`pedidos.md` › O orçamento e o
aceite). ⚠️ **Nunca `PAGO`**: desde
04/11 paga-se na loja, e um talão a dizer «pago» manda o balcão entregar sem
cobrar. `PAGO` e `SINAL PAGO` só voltam com o pagamento online (#38).

Com a personalização (#88), cada artigo leva por baixo o que
se escolheu. Num simples, as variâncias, o que se tira e os extras, com o preço
dos extras; o **`SEM`** vai a negrito — é a linha que a cozinha não pode falhar.
Num composto, o grupo e tudo o que ele leva, com as variâncias dos produtos lá
dentro (exemplos inventados):

```
12 × Cachorro — salsicha alemã          27,60 €
     SEM fiambre
     + 1 fatia de queijo (+0,40 €)

1 × Kit de festa — 20 pessoas          335,00 €
     20 × Rissol · 20 × Croquete
     1 × Bolo — chocolate
```

**Pedidos para hoje:** um bloco **invertido** no topo (fundo preto, texto branco)
— `HOJE · QUINTA 14:30`. O talão inteiro a preto foi pedido na reunião; o
Sobral testa as duas versões na impressora verdadeira (um fundo todo preto
imprime mais devagar e pode manchar) e decide-se aí.

**Bolos personalizados:** as fotos **não** saem no talão — uma térmica a preto e
branco imprime-as ilegíveis. O talão anuncia cada tipo na sua linha, porque não
são a mesma coisa (`bolos-personalizados.md`):

- `FOTO PARA IMPRIMIR NO BOLO — ver no painel`, destacada, porque é um passo da
  produção: se passar despercebida, o bolo sai sem ela;
- `2 fotos de referência — ver no painel`.

O talão de um bolo personalizado só sai depois de o cliente aceitar o preço
que a gerente fixou (`bolos-personalizados.md`), por isso leva o preço final,
como qualquer outra linha — nunca «sob orçamento».

**Talão de cancelamento:** sai quando um pedido é cancelado, com
`CANCELADO` em bloco invertido, a referência e o levantamento previsto (ver
`pedidos.md`).

**Falhas:** se a impressora não responder, o balcão mostra o aviso vermelho e o
alarme repete-se até alguém reimprimir ou dar por tratado (ver
`painel-balcao.md`). Reimprimir é sempre possível, no balcão e na gerente.

**Quando imprime:** uma vez, quando o pedido fica **`confirmado`** (ver
`pedidos.md` › Estados) — ao nascer, se não tinha nada a confirmar, ou quando a
casa confirma. Um `por-confirmar` não imprime: ainda não é uma ordem para a
cozinha.

`impressoEm` guarda-se quando a impressora confirma, não quando se manda
(`marcarImpresso`, condicional: só a primeira; reimprimir não a muda). O talão de
cancelamento tem o seu, `talaoCancelamentoEm` (`marcarCancelamentoImpresso`, migração
`0018`), com as mesmas regras.

## Como o talão sai do balcão (#47, 29/11)

**Quem imprime é um aparelho do balcão**, porque a TM-m30II base não vai buscar
talões e um servidor na Vercel não chega à rede da loja. No fundo do balcão há
o quadro «Impressora», com o interruptor **«Este aparelho imprime os talões»**
(guardado no `localStorage` do aparelho) e um botão de talão de teste. O aparelho
ligado (`src/components/painel/balcao/Impressora.tsx`):

- imprime **uma vez** cada pedido a fazer (`aFazer`) sem `impressoEm`: ao chegar
  confirmado, quando a casa o confirma, e — **a fila** — os que chegaram com o
  aparelho fechado, logo que ele abre. A fila é a própria coluna `impresso_em`,
  e não uma lista à parte que se perdesse;
- grava o `impressoEm` (`talaoImpresso` → `marcarImpresso`) só quando a
  impressora responde que imprimiu, e a versão do polling sobe para os outros
  aparelhos dizerem «talão impresso ✓»;
- imprime o **talão de cancelamento** de um pedido que já tinha talão e foi
  cancelado, **com a mesma fila**: um cancelado com `impresso_em` e sem
  `talao_cancelamento_em` (migração `0018`). Um cancelamento feito à noite, com o
  aparelho fechado, sai de manhã quando ele abre — com o som e o aviso vermelho
  «CANCELADO», como um visto em direto. Sem isto, a cozinha tinha na mão o talão
  de ontem e nada lhe dizia para parar;
- **se a impressora falhar, não volta a tentar sozinho**: o aviso fica vermelho,
  com o que ela respondeu (sem papel, tampa aberta, sem ligação), e o alarme
  insiste até alguém carregar em **«Reimprimir»** ou «Já tratei».

**«Reimprimir»** está no aviso vermelho, em cada cartão do balcão e no detalhe
da gerente, em qualquer aparelho do painel (o CSP deixa todos falarem com a
impressora). O de um cancelado é o talão de cancelamento.

**O IP vem da Vercel, `IMPRESSORA_IP`**, e lê-se no build: o painel abre o
`connect-src` só a esse endereço (`next.config.ts`), e um valor que não seja da
rede local rebenta o build. **Sem ele, nenhum aparelho imprime**, e cada pedido
novo sem talão aparece logo com o aviso vermelho, para ser escrito à mão — como
antes.

Dois limites, escritos para não surpreenderem:

- ⚠️ **Um aparelho só.** Com dois ligados, cada talão sai duas vezes: os dois veem
  o pedido sem talão ao mesmo tempo, e o `impressoEm` só se grava depois de a
  impressora responder. O quadro diz isso por baixo do interruptor.
- **O aparelho tem de estar aberto**, no painel, com o ecrã ligado: é a mesma
  condição do som (`painel-balcao.md` › O tablet tem de estar acordado).

O fundo do talão a sério é o `FUNDO_DO_TALAO` (`src/lib/impressora.ts`): `bloco`
até se ver o talão inteiro a preto no papel.

## O talão no código

- `src/lib/impressora.ts` manda o talão do browser para o IP
  (`imprimirNoBrowser`), escolhe o talão de um pedido (`talaoPara`) e traduz os
  erros da impressora para português de balcão.
- `src/lib/talao.ts` compõe o talão em linhas de **46 colunas** (papel de
  80 mm, letra normal, menos a margem; 23 na letra grande). Puro: `agora` entra
  como argumento, e o «HOJE» é o dia de Lisboa.
- `src/lib/talao-epos.ts` traduz as linhas para **ePOS-Print XML**, a língua
  das TM pela rede. É a mesma nos dois caminhos — do tablet para o IP, ou do
  servidor pelo Server Direct Print —, por isso o talão não depende do modelo.
- **O texto vai como texto** e é a impressora que o converte. Havia um segundo
  modo (`cp858`, os bytes já convertidos); na visita os dois acentuaram bem, e
  ficou o mais simples.
- **Margem de 1,5 mm de cada lado** (`GS L` e `GS W`, 12 pontos): na visita, o
  talão a preto chegava às bordas do papel. No fim do talão a margem volta à de
  origem, porque a impressora guarda-a e pode imprimir outras coisas. ⚠️ **Ainda
  não foi impressa**: ver no papel na próxima ida à loja.
- O endereço da impressora segue o **protocolo da página**: https no site no
  ar, http no portátil.
- O fundo preto contínuo pede o espaçamento entre linhas igual à altura da
  letra (24 pontos); com o de origem fica às riscas.

## A página de teste

A página **`/painel/talao`** imprime talões de exemplo, com dados inventados e
como os de agora (`confirmado`, a pagar na loja): o pedido para hoje (bloco
«HOJE · QUINTA 14:30»), um para amanhã com NIF, o cancelamento e uma folha com
os acentos e o «€». Cada um em **só o bloco** ou **talão inteiro a preto**.

Pode correr de duas formas:

- **No site publicado** (um preview da Vercel, em https) — é o **ensaio do
  caminho do tablet a sério**: o browser fala com a impressora em https. Antes
  do primeiro talão, no aparelho: o https ligado na configuração da impressora,
  o certificado dela aceite uma vez (abrir `https://<IP>` e aceitar o aviso), e
  a autorização de rede local no Chrome, quando a pedir. Só «pelo browser»
  funciona aqui.
- **No portátil**, na rede da loja, em http — para ver o talão no papel sem
  depender do browser. É o que se fez na visita de outubro e na de novembro.

```bash
LOJA_EM_TESTE=1 npm run build      # o interruptor lê-se no build
LOJA_EM_TESTE=1 npx next start -H 0.0.0.0 -p 4500
```

No portátil abre-se `http://localhost:4500/painel`; no tablet,
`http://<IP do portátil>:4500/painel`. O `next start` escreve `0.0.0.0` em
«Network», que não serve: o IP do portátil sai de `ipconfig getifaddr en0`.
Entra-se com o PIN provisório, e depois vai-se a `/painel/talao` — a página
não tem link no painel, escreve-se o endereço.

⚠️ **No portátil, sem o `LOJA_EM_TESTE=1` no build, não há botões.** Sem base
de dados o painel diz que a entrada ainda não está ligada, e a página do talão
volta para lá. O terminal do `next start` tem de ficar aberto: fechá-lo desliga
o site. (Num preview da Vercel, com base de dados, entra-se como no painel.)

Dois botões, dois caminhos:

- **Pelo browser** — o aparelho fala direto com a impressora, no protocolo da
  página. É o caminho da TM-m30II base, e a prova de que o tablet o consegue
  fazer.
- **Pelo portátil** — quem manda é o servidor do portátil, em http. Não depende
  do browser. Só aceita IPs da rede local, não segue redirecionamentos, e na
  Vercel recusa.

Na próxima ida à loja, por ordem:

1. **A folha de estado**: desligar, segurar o FEED e ligar. Traz o IP.
2. No router, **fixar o IP** da impressora (reserva por endereço MAC).
3. **A margem nova**: o pedido para hoje, inteiro a preto, pelo portátil. Ver
   se ficou afastado das bordas. Imprimir também o bolo e a entrega.
4. Na configuração da impressora, **ligar o https**.
5. **O caminho do tablet**: no tablet, abrir o site em https, aceitar o
   certificado da impressora (`https://<IP>`) e a autorização do Chrome, e
   imprimir «pelo browser» em `/painel/talao`. É o que ainda nunca se testou.
6. **Pôr o IP na Vercel** (`IMPRESSORA_IP`, Production) e fazer um novo deploy.
7. **No tablet do balcão**, em `/painel`: ligar «Este aparelho imprime os
   talões» e carregar em «Imprimir talão de teste».
8. **O teste físico (#48)**: um pedido feito no site, confirmado, sai sozinho;
   um cancelado sai com o talão de cancelamento; com a impressora desligada, o
   aviso fica vermelho e «Reimprimir» resolve.
9. A segunda impressora (a do Bluetooth): modelo, e se é precisa.
10. Guardar os talões — fotografados, ou trazê-los.

## O que os testes já mostraram

**Na visita de 15/11 (#46):** a TM-m30II base imprimiu pelo portátil; os dois
modos de carateres acentuaram bem; o fundo preto saiu legível, mas colado às
bordas (daí a margem).

**Antes da loja:**

⚠️ **O caminho do tablet é mais difícil do que parecia.** Numa impressora
simulada, o browser só conseguiu imprimir depois de se abrir o CSP da página
(`connect-src`, em `next.config.ts`) — e isso foi em `http://localhost`. No
site a sério, com o painel em https, imprimir do tablet pede ainda:

- a impressora em **https** (certificado da própria impressora, aceite uma vez
  no tablet), porque uma página https não fala com http;
- o **IP da impressora no CSP** do painel;
- e, no Chrome, a **autorização de rede local**, que se dá uma vez no tablet.

Nada disto é preciso com o **Server Direct Print**: é a impressora que vem
buscar os talões ao servidor. Se a loja tiver a TM-m30II base, a decisão
entre viver com o caminho do tablet ou trocar a impressora é da casa e do
Gonçalo, e convém tomá-la com os números do teste.

### Edição depois de imprimir

Um pedido confirmado que já teve talão e foi editado tem um talão de alteração por imprimir enquanto a marca da edição impressa for anterior à última edição. O papel leva o pedido inteiro e a indicação «ALTERAÇÃO DE PEDIDO — substitui o talão anterior». A confirmação da impressora inclui o instante da edição impressa, para uma impressão atrasada não marcar como saída outra edição posterior. Cada edição indica o papel e a iniciativa registados na sessão.
