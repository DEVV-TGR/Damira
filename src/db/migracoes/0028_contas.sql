-- As contas de cliente (base-de-dados.md › As contas de cliente): a conta, as
-- identidades por onde se entra (Google, Facebook).
-- Só cria tabelas e índices, e a ligação pedidos.conta_id → contas. Não escreve
-- nem muda nenhum valor que já exista (regra 1 do catálogo do production).
-- ⚠️ A ligação dos pedidos entra NOT VALID: vale para todos os pedidos novos, e não
-- confere os antigos. No production não há nenhum pedido com conta_id (conferido a
-- 02/12 e outra vez a 19/12/2026, a conta esteve suspensa; volta a conferir-se
-- logo antes de aplicar);
-- no desenvolvimento pode haver ids antigos do Google, e um ALTER ... VALIDATE
-- CONSTRAINT falhava por causa deles.
-- O código em produção ainda não lê estas tabelas, e com a conta suspensa nenhum
-- pedido leva conta_id: pode aplicar-se antes do PR que liga a entrada.
-- Antes de aplicar no production, criar o ramo de segurança antes-0028;
-- aplicar primeiro no desenvolvimento e depois no production.
-- ⚠️ No desenvolvimento esta migração já esteve aplicada com o número 0026
-- (10/12/2026, a linha do registo com o hash 1a8f9683…). As tabelas contas e
-- contas_identidades, a ligação pedidos_conta_id_contas_id_fk, os quatro índices e
-- essa linha do registo desfazem-se lá numa transação antes de aplicar esta. A
-- coluna pedidos.conta_id é da 0002 e fica. No production nunca existiram
-- (conferido a 19/12/2026).
CREATE TABLE "contas" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"email" text NOT NULL,
	"nome" text,
	"criada_em" timestamp with time zone NOT NULL,
	"ultima_entrada_em" timestamp with time zone NOT NULL,
	CONSTRAINT "contas_email_normalizado" CHECK ("contas"."email" = lower(btrim("contas"."email")) and "contas"."email" like '%_@_%'),
	CONSTRAINT "contas_nome" CHECK ("contas"."nome" is null or (btrim("contas"."nome") <> '' and char_length("contas"."nome") <= 120)),
	CONSTRAINT "contas_datas" CHECK ("contas"."ultima_entrada_em" >= "contas"."criada_em")
);
--> statement-breakpoint
CREATE TABLE "contas_identidades" (
	"fornecedor" text NOT NULL,
	"sujeito" text NOT NULL,
	"conta_id" text NOT NULL,
	"email_verificado" boolean NOT NULL,
	"criada_em" timestamp with time zone NOT NULL,
	CONSTRAINT "contas_identidades_fornecedor_sujeito_pk" PRIMARY KEY("fornecedor","sujeito"),
	CONSTRAINT "contas_identidades_fornecedor" CHECK ("contas_identidades"."fornecedor" in ('google', 'facebook')),
	CONSTRAINT "contas_identidades_sujeito" CHECK (btrim("contas_identidades"."sujeito") <> '')
);
--> statement-breakpoint
ALTER TABLE "contas_identidades" ADD CONSTRAINT "contas_identidades_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."contas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contas_email_unico" ON "contas" USING btree ("email");--> statement-breakpoint
CREATE INDEX "contas_identidades_conta" ON "contas_identidades" USING btree ("conta_id");--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."contas"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
CREATE INDEX "pedidos_cliente_email_minusculas" ON "pedidos" USING btree (lower("cliente_email"));--> statement-breakpoint
CREATE INDEX "pedidos_conta" ON "pedidos" USING btree ("conta_id","criado_em") WHERE "pedidos"."conta_id" is not null;