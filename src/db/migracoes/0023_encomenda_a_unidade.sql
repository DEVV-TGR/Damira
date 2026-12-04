ALTER TABLE "linhas_pedido" DROP CONSTRAINT "linhas_pedido_precos";--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "encomenda_em" text DEFAULT 'kg' NOT NULL;--> statement-breakpoint
ALTER TABLE "linhas_pedido" ADD CONSTRAINT "linhas_pedido_precos" CHECK (("linhas_pedido"."preco_unitario_cent" is null and "linhas_pedido"."total_cent" is null)
        or ("linhas_pedido"."preco_unitario_cent" is not null and "linhas_pedido"."preco_unitario_cent" >= 0
          and (("linhas_pedido"."total_cent" is not null and "linhas_pedido"."total_cent" >= 0)
            or ("linhas_pedido"."total_cent" is null and "linhas_pedido"."unidade" = 'kg' and "linhas_pedido"."unidades" is not null))));--> statement-breakpoint
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_encomenda_em" CHECK ("produtos"."encomenda_em" in ('kg', 'un') and ("produtos"."encomenda_em" = 'kg' or "produtos"."unidade" = 'kg'));
--> statement-breakpoint
UPDATE "produtos" SET "encomenda_em" = 'un' WHERE "peso_unidade_g" IS NOT NULL;
