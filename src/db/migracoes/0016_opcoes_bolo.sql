-- As opções do bolo personalizado gravadas pela gerente (#152): uma linha só, com o
-- objeto inteiro em jsonb (o mesmo que o EsquemaOpcoesBolo valida).
-- Nasce VAZIA de propósito: sem linha, a fonte lê as de partida (o PDF da casa, em
-- src/data/bolos-personalizados.json), como hoje. A migração não as copia para aqui
-- (regra 1 do catálogo do production, base-de-dados.md: nada escrito à mão no SQL
-- num valor que a gerente edita). A primeira gravação no painel cria a linha.
-- Só acrescenta uma tabela: não muda nem lê nenhuma das que existem. O código em
-- produção ainda não a lê: pode aplicar-se antes do PR da fonte.
-- Antes de aplicar no production, criar o ramo de segurança antes-0016;
-- aplicar primeiro no desenvolvimento e depois no production.
CREATE TABLE "opcoes_bolo" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"opcoes" jsonb NOT NULL,
	"gravadas_em" timestamp with time zone NOT NULL,
	CONSTRAINT "opcoes_bolo_uma_so" CHECK ("opcoes_bolo"."id" = 1),
	CONSTRAINT "opcoes_bolo_objeto" CHECK (jsonb_typeof("opcoes_bolo"."opcoes") = 'object')
);
