# Capa Folha e grelha das famílias — 04/12/2026

Aprovação da Andreia em 03/12. Build local servido por `npx next start -p 4500`,
com o catálogo JSON deste clone, sem base de dados.

## Lint

`npm run lint`: passou.

## Build

`npm run build`: passou, incluindo TypeScript e 185 páginas estáticas.

## Testes

`npm test`: 85 ficheiros passaram; 2001 testes passaram e 42 foram ignorados.
Os três comandos correram um de cada vez.

## Rolagem horizontal

Chromium do Playwright, altura 844 px, depois de carregar fontes e página.
Mediu-se `max(documentElement.scrollWidth, body.scrollWidth) - innerWidth`.

| Largura | `/` | `/encomendas` |
|---|---|---|
| 320 | 0 px | 0 px |
| 340 | 0 px | 0 px |
| 360 | 0 px | 0 px |
| 375 | 0 px | 0 px |
| 390 | 0 px | 0 px |
| 414 | 0 px | 0 px |

Dados: [medicoes.json](medicoes.json).

## Capturas e revisão visual

Capturadas com o Chromium instalado pelo Playwright (151.0.7922.34), escala 1.
Foram abertas e revistas: texto à esquerda, quebra e frases aprovadas, fotografia
desimpedida, botão visível e cores legíveis na capa; famílias em duas colunas.
A capa do computador mantém o desenho e o texto anteriores: confirmado pelo diff
e pela inspeção da captura. Não se trata de uma comparação automática de píxeis
com um segundo build do main.

- [Inicial, 390×844](inicio-390x844.png)
- [Inicial, 1440×900](inicio-1440x900.png)
- [Catálogo, 390×844](encomendas-390x844.png)
- [Catálogo, 1440×900](encomendas-1440x900.png)
- [Inicial em inglês, 390×844](inicio-en-390x844.png)
- [Catálogo com três famílias, 390×844](encomendas-390x844-impar.png)

O catálogo local tem quatro famílias. Para confirmar o caso ímpar, retirou-se
apenas o último `li` no DOM do browser: a grelha ficou com três itens e o último
mediu 350 px, igual à largura total da grelha. A captura ímpar é esta simulação;
o catálogo e os dados não foram alterados. Com quatro, cada coluna mede 171 px,
com um intervalo de 8 px.

## Arnês do scrollcraft

Executado o `shoot.mjs` do AGENTS.md em quatro passagens, todas sem rolagem morta
detetada: 1440×900; 390×844; 390×844 com `--reduced-motion`; `/en` a 390×844.
Todos os quadros indicaram `settled=true`. O arnês atual reporta zero cues, pelo
que não oferece uma medição automática do contraste destes textos.

Os relatórios e folhas de contacto ficam localmente em
`scrollcraft/builds/damira-inicio/lab/folha-{desktop,mobile,reduzido,en}/`,
ignorados pelo Git. As capturas acima ficam versionadas para revisão do PR.

Aviso comum nas quatro passagens: `/_vercel/insights/script.js` responde 404
no `next start` local; o browser também recusa o MIME dessa resposta.
Não houve outros erros reportados.

## Revisão do diff

Revisão com Claude antes do PR, conforme AGENTS.md: sem bloqueadores no diff.
A inspeção visual confirmou título escuro sobre papel e cabeçalho legível.
Mantiveram-se os tamanhos da proposta aprovada; o texto introdutório é pequeno
(11 px, ou 10 px até 360 px). A redução da fotografia em ecrãs baixos também
se mantém conforme o commit aprovado; não se fez uma validação visual específica
em orientação horizontal.
