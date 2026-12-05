# Plano de auditoria de segurança da Damira

A auditoria cobre o site público, a compra, o painel, a base de dados e as
integrações que recebem dados ou alteram pedidos. O objetivo é encontrar
controlos que falham, priorizar correções e confirmar que cada correção funciona.
Este documento define o trabalho a rever antes de iniciar a auditoria.

## Âmbito e ambientes

- Fixar o commit publicado, o commit do `main` e as opções ativas em Production
  e Preview. Incluir código adiado ou desligado na revisão estática e registar
  separadamente a sua exposição atual.
- Mapear as fronteiras entre visitante, cliente, balcão, gerente e integrações.
  Inventariar as rotas públicas e privadas e seguir os pedidos, moradas, fotos
  e dados de pagamento através da Vercel, Neon, Blob, Resend, Nominatim e GitHub.
  O Sentry não está no projeto (não há `@sentry/*` no `package.json`): entra
  na lista no dia em que for instalado.
- Em produção, consultar apenas configuração autorizada e sinais públicos de
  funcionamento. Fazer os ensaios de falha em local ou num ambiente isolado de
  teste, com base, contas, pedidos e fotografias fictícios. Simular falhas de
  dependências e encaminhar mensagens para uma caixa de ensaio. Confirmar o
  ambiente e o destino dos efeitos antes de qualquer ensaio.

## Referências e ferramentas

- Usar a análise estática e o modelo de ameaças do AWS Security Agent, agora
  parte do AWS Continuum. Propor acesso de leitura apenas ao repositório
  Damira, sem publicação automática de achados ou alterações. Confirmar preço,
  permissões e condições de tratamento dos dados antes de ligar a integração.
  [Documentação AWS](https://docs.aws.amazon.com/securityagent/latest/userguide/how-it-works.html) ·
  [Toolkit oficial no GitHub](https://github.com/aws/agent-toolkit-for-aws)
- Usar a skill da Cloudflare para inventário, revisão e triagem. Mapear os
  resultados aos controlos relevantes do OWASP ASVS 5.0. Rever as correções
  com a análise diferencial da Trail of Bits.
  [Cloudflare Security Audit](https://github.com/cloudflare/security-audit-skill) ·
  [OWASP ASVS 5.0](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release) ·
  [Trail of Bits Differential Review](https://github.com/trailofbits/skills/blob/main/plugins/differential-review/skills/differential-review/SKILL.md)
- As evidências ficam numa matriz do ASVS num ficheiro privado da equipa: o
  AWS Audit Manager é demasiado para uma pastelaria. A evidência da Vercel,
  Neon, Resend e GitHub vem da configuração e registos autorizados de cada
  serviço.
- O repositório é público, por isso dar o código a uma ferramenta não é o
  risco; o risco é dar-lhe acesso a mais do que o código. **Antes de correr
  qualquer skill ou repositório desta lista com acesso ao projeto, ler o
  código**, como para qualquer dependência nova: ainda não se confirmou que
  existem nem o que fazem.

## Ordem da auditoria

| Área | O que verificar |
|---|---|
| Painel e conta | Sessões, validade dos códigos, limites de tentativas, cookies, permissões por papel e autorização no servidor em cada ação. O link do pedido preserva a autenticação e o papel. |
| Loja e pedidos | Validação dos dados do cesto, dinheiro em cêntimos, preços e descontos calculados no servidor, concorrência nas vagas, reenvios, transições de estado e validade dos links de proposta. |
| Entregas e pagamentos | Taxa por orçamento, integridade do total, zona e horários, acesso aos dados bancários, confirmação da transferência e cancelamento. Rever também as fronteiras do Stripe que existam no código. |
| Fotografias e integrações | Acesso, validação e retenção das fotos no Blob, fila e recuperação dos emails, geocodificação, ligação à impressora, limites de pedidos e falhas de serviços. |
| Configuração e operação | Cabeçalhos, cache e CSP, separação entre ambientes, proteção do `main`, permissões do GitHub Actions, backups e restauro da Neon. |

### As superfícies que temos de facto

- **As server actions são endpoints públicos.** Cada `"use server"` aceita um
  POST de qualquer pessoa, com quaisquer argumentos. Inventariar todas
  (`grep -rn '"use server"' src`) e confirmar, em cada uma, o papel verificado
  no servidor e o `zod` à entrada — a regra 8 do `AGENTS.md` testada a sério.
- **O histórico do git, não só o código de hoje.** Procurar segredos em todos
  os commits e branches, incluindo as antigas como a do Stripe (`gitleaks` ou
  `trufflehog`).
- **Os segredos com finalidade própria:** o que acontece aos links de proposta
  em circulação se o `PROPOSTA_SEGREDO` for trocado; se a
  `/api/tarefas/emails` recusa sem `CRON_SECRET`; o `AUTH_SECRET`.
- **As fotografias do bolo personalizado no Blob:** se os URLs são públicos e
  adivinháveis, e quanto tempo ficam depois do pedido. São fotografias de
  clientes, às vezes de pessoas.
- **Os limites de tentativas** no PIN do painel, no código por email (#120,
  quando vier), no `/api/auth` e na criação de pedidos (`robustez.md` ›
  Limites).
- **`npm audit` e as versões das dependências.** O `next-auth` é
  `^5.0.0-beta.32`: beta e com `^`. O lock segura a versão, mas um
  `npm update` traz outra beta sem ninguém dar por isso.

### Por onde começar

A execução fica para depois de entrarem o #234 (conta) e o #213 (observações),
para a auditoria olhar para o código que vai ficar. Começar por painel, links de proposta e dados dos pedidos. Para cada área,
comparar o que o projeto especifica com o código e a configuração efetiva.
Consultar [contrato dos pedidos](pedidos.md), [papéis e sessões](painel.md),
[robustez](robustez.md) e [restauro](restauro.md).

## Pedido de revisão ao Sobral e ao agente que o apoiar

1. Pesquisar mais em documentação primária e repositórios oficiais. Confirmar
   as versões e ferramentas aplicáveis e apontar os controlos em falta, as
   suposições erradas e as verificações que dependem de acesso adicional.
2. Tentar fazer falhar os fluxos do ambiente de ensaio com testes de
   comportamento. Usar contas fictícias de papéis diferentes, links expirados,
   reenvios, mudanças concorrentes de estado e dependências simuladas a
   falhar. Verificar as rejeições esperadas e que os pedidos não ficam
   parcialmente gravados, duplicados ou com dados expostos.
3. Dar prioridade a autorização, integridade dos pedidos e exposição de dados.
   Levar à equipa os achados com evidência mínima e tratada. Guardar os
   detalhes sensíveis num canal privado da equipa.

## Entrega e fecho

A revisão deve produzir um inventário de superfícies, uma matriz de cobertura
do ASVS e uma lista de achados. Cada achado indica gravidade, impacto na Damira,
ficheiro e commit, evidência tratada, correção proposta e teste de regressão.
Marcar cada controlo como verificado, falhou, não aplicável ou por verificar.

Antes de fechar a auditoria, voltar a correr os testes relevantes depois das
correções e registar o estado dos riscos críticos e altos. Guardar no
repositório público apenas o plano e os resultados que possam ser publicados
sem expor clientes, segredos ou detalhes sensíveis.
