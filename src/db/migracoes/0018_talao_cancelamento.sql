-- O talão de cancelamento ganha fila (#47, impressao.md): quando a impressora o confirmou.
-- Um cancelado que já tinha talão (impresso_em) e ainda não tem este está por avisar a
-- cozinha, e o aparelho do balcão imprime-o quando abrir — mesmo que o cancelamento tenha
-- sido feito com ele fechado. Sem a coluna, um cancelamento à noite não chegava à cozinha.
--
-- Só acrescenta: a coluna nasce nula, e o CHECK só fala dela, por isso todos os pedidos de
-- antes ficam válidos. O código de antes não a lê nem a escreve: pode aplicar-se no
-- production antes do merge. Antes de aplicar no production, criar o ramo de segurança
-- antes-0018; aplicar primeiro no desenvolvimento e depois no production.
ALTER TABLE "pedidos" ADD COLUMN "talao_cancelamento_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_talao_cancelamento" CHECK ("pedidos"."talao_cancelamento_em" is null or ("pedidos"."estado" = 'cancelado' and "pedidos"."impresso_em" is not null));