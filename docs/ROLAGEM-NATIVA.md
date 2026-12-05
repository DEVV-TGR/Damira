# Rolagem dos Reels — 02/12/2026

A secção conserva o desenho e o percurso vertical, mas o movimento horizontal
passa a seguir uma `ViewTimeline` nativa, adaptada do
[Preguiça](https://github.com/DEVV-TGR/Cafe-Preguica/blob/HEAD/docs/ROLAGEM-NATIVA.md).
A implementação está em `src/components/cartaz/PercursoReels.tsx`.

## O problema

A página pode avançar antes de entregar um evento `scroll` ao JavaScript.
Mesmo com `requestAnimationFrame` e `translate3d`, os cartões ficavam na posição
anterior até esse evento chegar. A correção anterior do gesto (#227) evitava a
competição com o `scrollLeft`, mas não esta dependência.

O teste de regressão bloqueia a entrega dos eventos após 25% do percurso e
avança a página para 50%. Na versão antiga, os cartões ficaram em cerca de
−197 px em vez de −393 px, no formato 390 × 844. Com a timeline nativa,
acompanham a posição sem depender desses eventos.

## A adaptação à Damira

- O próprio percurso é o `subject`; `contain 0%` a `contain 100%` cobre o trecho
  preso. Os insets ajustam o topo do cabeçalho e a altura real do palco, que usa
  `svh`, à janela do browser. Não se copia uma timeline de ecrã inteiro sem
  contar com estas diferenças.
- Só `transform` é animado, com limites numéricos medidos ao montar ou mudar os
  tamanhos. O ouvinte de scroll não agenda desenhos enquanto a via nativa está ativa.
- O foco usa a transformação efetivamente apresentada para alinhar a página.
  Os links continuam a ser links normais; não há iframes ou scripts do Instagram.
- Sem `ViewTimeline` ou suporte aos ranges, mantém-se a alternativa anterior.
  Esta alternativa continua dependente dos eventos; não se promete a mesma fluidez.
- Com movimento reduzido ou sem JavaScript, o carril é manual. Mudar a
  preferência cancela ou volta a montar a animação. Ao desmontar, cancelam-se
  animações, quadros e observadores, removendo também os ouvintes e o estilo temporário.

Não se altera o motor de terceiros nem as outras secções.

## Repetir a verificação

Com a build local a servir, executar:

```sh
node scripts/testes-browser/reels.mjs http://localhost:3100
```

Requer os browsers do Playwright instalados. Verifica Chromium e WebKit em
390 × 844 e 1440 × 900: eventos bloqueados, extremos, inversão, redimensionamento,
mudança da preferência de movimento, foco e área clicável, e alternativa sem API.
O contexto de teste ignora a CSP local sem alterar os cabeçalhos do site.

A emulação não garante o comportamento de um iPhone físico. Confirmar no
telemóvel: gesto lento e rápido, parar e inverter, barra de endereços aberta e
recolhida, e abrir um Reel. Sem suporte nativo, o mecanismo anterior é esperado.

## Resultado da verificação

Lint, build e suite Vitest passaram: 82 ficheiros, 1 936 testes aprovados e
42 ignorados. A regressão foi observada com o componente anterior e corrigida
com a via nativa. Os cenários de browser passaram em desenvolvimento e na build de produção local em
Chromium e WebKit nos dois formatos. A revisão independente não encontrou
problemas materiais. A validação num iPhone físico continua por fazer.
