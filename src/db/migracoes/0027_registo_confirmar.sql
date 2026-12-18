-- O registo dos pedidos passa a guardar quem confirmou e quem respondeu com uma proposta (18/12):
-- `confirmado` e `respondido`, sem iniciativa. Só refaz duas restrições; não mexe em dados.
-- Antes de aplicar no production, criar o ramo de segurança antes-0027.
ALTER TABLE "registo_pedidos" DROP CONSTRAINT "registo_pedidos_acao";--> statement-breakpoint
ALTER TABLE "registo_pedidos" DROP CONSTRAINT "registo_pedidos_iniciativa_obrigatoria";--> statement-breakpoint
ALTER TABLE "registo_pedidos" ADD CONSTRAINT "registo_pedidos_acao" CHECK ("registo_pedidos"."acao" in ('editado', 'cancelado', 'recusado', 'cancelado-sem-pagamento', 'confirmado', 'respondido'));--> statement-breakpoint
ALTER TABLE "registo_pedidos" ADD CONSTRAINT "registo_pedidos_iniciativa_obrigatoria" CHECK ("registo_pedidos"."acao" in ('cancelado-sem-pagamento', 'confirmado', 'respondido') or "registo_pedidos"."iniciativa" is not null);