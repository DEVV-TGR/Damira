-- As entregas ao domicílio (#186): a morada, o custo da entrega e a transferência.
-- O contrato está em docs/loja/pedidos.md › Entrega ao domicílio e › O orçamento e o aceite.
--
-- Só acrescenta. As colunas nascem nulas, menos o entrega_cent, que nasce 0: é o valor de um
-- levantamento, e todos os pedidos de antes são levantamentos. O modo `transferencia` entra
-- nas duas restrições que listam os modos (largam-se e voltam a criar-se, na mesma transação).
-- Nenhum pedido existente muda, e o código de antes não lê nem escreve estas colunas: pode
-- aplicar-se no production antes do merge. Antes de aplicar no production, criar o ramo de
-- segurança antes-0017; aplicar primeiro no desenvolvimento e depois no production.
--
-- O limite dos 6 km não vive aqui: é uma regra da casa, e muda sem migração.
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_modo_pagamento";--> statement-breakpoint
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_estado_do_modo";--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "entrega_rua" text;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "entrega_porta" text;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "entrega_codigo_postal" text;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "entrega_localidade" text;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "entrega_distancia_m" integer;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "entrega_cent" integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "entrega_ate" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "transferencia_prazo" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "transferencia_recebida_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "transferencia_recebida_por" text;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_entrega_morada" CHECK (("pedidos"."entrega_rua" is null) = ("pedidos"."entrega_codigo_postal" is null)
        and ("pedidos"."entrega_rua" is null) = ("pedidos"."entrega_localidade" is null)
        and ("pedidos"."entrega_rua" is null) = ("pedidos"."entrega_distancia_m" is null)
        and ("pedidos"."entrega_porta" is null or "pedidos"."entrega_rua" is not null)
        and ("pedidos"."entrega_rua" is null or "pedidos"."modo_pagamento" = 'transferencia')
        and ("pedidos"."entrega_codigo_postal" is null or "pedidos"."entrega_codigo_postal" ~ '^[0-9]{4}-[0-9]{3}$')
        and ("pedidos"."entrega_distancia_m" is null or "pedidos"."entrega_distancia_m" >= 0));--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_entrega_cent" CHECK (("pedidos"."entrega_cent" is null or "pedidos"."entrega_cent" >= 0)
        and ("pedidos"."entrega_rua" is not null or "pedidos"."entrega_cent" is not distinct from 0)
        and ("pedidos"."entrega_rua" is null or "pedidos"."estado" not in ('a-aguardar-aceite', 'confirmado', 'entregue')
          or "pedidos"."entrega_cent" is not null));--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_entrega_ate" CHECK ("pedidos"."entrega_ate" is null or ("pedidos"."entrega_rua" is not null and "pedidos"."entrega_ate" > "pedidos"."levantamento_em"));--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_transferencia" CHECK (("pedidos"."transferencia_prazo" is null or ("pedidos"."modo_pagamento" = 'transferencia' and "pedidos"."proposta_versao" > 0))
        and ("pedidos"."transferencia_recebida_em" is null) = ("pedidos"."transferencia_recebida_por" is null)
        and ("pedidos"."transferencia_recebida_por" is null or "pedidos"."transferencia_recebida_por" in ('funcionario', 'gerente'))
        and ("pedidos"."transferencia_recebida_em" is null
          or ("pedidos"."modo_pagamento" = 'transferencia' and "pedidos"."confirmado_em" is not null)));--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_modo_pagamento" CHECK ("pedidos"."modo_pagamento" in ('na-loja', 'total', 'sinal', 'transferencia'));--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_estado_do_modo" CHECK (case
        when "pedidos"."modo_pagamento" in ('total', 'sinal')
          then "pedidos"."estado" not in ('por-confirmar', 'a-aguardar-aceite', 'confirmado')
        when "pedidos"."modo_pagamento" in ('na-loja', 'total', 'sinal', 'transferencia') then "pedidos"."estado" not in ('pendente', 'pago')
        else true end);