CREATE TABLE "registo_pedidos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pedido_id" uuid NOT NULL,
	"acao" text NOT NULL,
	"iniciativa" text,
	"papel" text NOT NULL,
	"sessao_id" uuid NOT NULL,
	"dispositivo" text NOT NULL,
	"em" timestamp with time zone NOT NULL,
	"antes" jsonb,
	"depois" jsonb,
	CONSTRAINT "registo_pedidos_acao" CHECK ("registo_pedidos"."acao" in ('editado', 'cancelado', 'recusado', 'cancelado-sem-pagamento')),
	CONSTRAINT "registo_pedidos_iniciativa" CHECK ("registo_pedidos"."iniciativa" in ('cliente', 'loja')),
	CONSTRAINT "registo_pedidos_iniciativa_obrigatoria" CHECK ("registo_pedidos"."acao" = 'cancelado-sem-pagamento' or "registo_pedidos"."iniciativa" is not null),
	CONSTRAINT "registo_pedidos_papel" CHECK ("registo_pedidos"."papel" in ('funcionario', 'gerente')),
	CONSTRAINT "registo_pedidos_edicao" CHECK (case when "registo_pedidos"."acao" = 'editado'
        then nullif("registo_pedidos"."antes", 'null'::jsonb) is not null and nullif("registo_pedidos"."depois", 'null'::jsonb) is not null
        else "registo_pedidos"."antes" is null and "registo_pedidos"."depois" is null end)
);
--> statement-breakpoint
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_cancelado_por";--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "versao" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "alterado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pedidos" ADD COLUMN "talao_alteracao_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "registo_pedidos" ADD CONSTRAINT "registo_pedidos_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedidos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registo_pedidos_pedido_em" ON "registo_pedidos" USING btree ("pedido_id","em");--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_versao" CHECK ("pedidos"."versao" >= 1);--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_talao_alteracao" CHECK ("pedidos"."talao_alteracao_em" is null or ("pedidos"."alterado_em" is not null and "pedidos"."talao_alteracao_em" <= "pedidos"."alterado_em"));--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cancelado_por" CHECK ("pedidos"."cancelado_por" in ('cliente', 'gerente', 'loja'));
--> statement-breakpoint
-- O drizzle-kit não gera gatilhos. Entregar, imprimir ou responder também invalida
-- a versão que o painel abriu: uma escrita esquecida no código permitiria sobrepor uma edição.
CREATE FUNCTION pedidos_subir_versao() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.versao := OLD.versao + 1;
    RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER pedidos_subir_versao BEFORE UPDATE ON pedidos
    FOR EACH ROW EXECUTE FUNCTION pedidos_subir_versao();
--> statement-breakpoint
CREATE FUNCTION registo_pedidos_imutavel() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'o histórico do pedido só admite novos registos'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'registo_pedidos_imutavel';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER registo_pedidos_imutavel BEFORE UPDATE OR DELETE ON registo_pedidos
    FOR EACH ROW EXECUTE FUNCTION registo_pedidos_imutavel();
