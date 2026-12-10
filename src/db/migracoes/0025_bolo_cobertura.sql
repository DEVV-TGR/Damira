ALTER TABLE "produtos" ADD COLUMN "bolo_personalizavel" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "bolo_cobertura" text;--> statement-breakpoint
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_bolo_cobertura" CHECK ("produtos"."bolo_cobertura" is null or "produtos"."bolo_cobertura" in ('pasta-de-acucar', 'butter-cream', 'outra'));