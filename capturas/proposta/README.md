# Proposta — centragem e largura

Verificação a 30/11/2026, na branch `codex/centrar-proposta`.

A proposta e os avisos usam a largura do painel: `mx-auto w-full max-w-5xl`,
com `sm:px-6` (1024 px de moldura, 976 px úteis). No telemóvel mantém-se
`px-5`, a margem pública anterior.
Em 1440 px, o bloco passa de x=136 e 640 px de largura para x=232 e 976 px:
232 px livres de cada lado. Em 390 px mantém x=20 e largura=350; em 320 px,
x=20 e largura=280. Sem rolagem horizontal nos três cenários.

Capturas `antes` e `depois`: proposta de bolo personalizado, proposta de entrega
com taxa e intervalo, e confirmação de aceite; larguras de 1440, 390 e 320 px.
Os JSON guardam as medições.

Para não consultar nem alterar pedidos reais, o HTML foi renderizado pelo
componente real da página num arnês temporário Vitest, com dados fictícios e
traduções portuguesas reais. Esse HTML foi inserido no `main` da página local,
com cabeçalho, rodapé, fontes e CSS do site. O depois aplica a moldura e remove
o limite interior tal como no código. Ocultaram-se apenas o ecrã de espera e o
indicador de desenvolvimento. As capturas verificam apresentação; não testam o aceite,
a assinatura do link nem o envio de emails.

Avaliação independente de layout e pre-scan por dois subagentes: causa confirmada,
sem outros achados no âmbito da correção. Mantiveram-se a hierarquia, os espaços
entre blocos e a disposição em coluna.

Validação final: `npm run lint`, `npm run build` e `npm test` concluídos
com código 0; 82 ficheiros, 1904 testes passados e 41 ignorados.
`git diff --check` e novo pre-scan de layout sem achados.
