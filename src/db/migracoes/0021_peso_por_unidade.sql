ALTER TABLE "linhas_pedido" ADD COLUMN "unidades" integer;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "peso_unidade_g" integer;--> statement-breakpoint
ALTER TABLE "linhas_pedido" ADD CONSTRAINT "linhas_pedido_unidades" CHECK ("linhas_pedido"."unidades" is null or ("linhas_pedido"."unidade" = 'kg' and "linhas_pedido"."unidades" > 0));--> statement-breakpoint
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_peso_unidade" CHECK ("produtos"."peso_unidade_g" is null or ("produtos"."unidade" = 'kg' and "produtos"."peso_unidade_g" between 1 and 100000));