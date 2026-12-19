import { sql, type SQL } from "drizzle-orm";
import type { Pedido } from "./tipos";

/** Todos os conjuntos dependem de mudado, mesmo quando o cliente remove todas as linhas antigas. */
export function linhasDaEdicao(antes: Pedido, depois: Pedido): SQL[] {
  const posicoes = new Set(antes.linhas.map((l, i) => l.posicao ?? i));
  const linhas = depois.linhas.map(l => ({ ...l, nova: !posicoes.has(l.posicao!) }));
  return [
    sql`linhas as (
      select mudado.id, l.* from mudado cross join jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb)
        as l(posicao int, nova boolean, "produtoId" text, "varianteId" text, nome text, variante text,
             escolhas text[], personalizacao jsonb, unidade text, quantidade numeric, unidades int,
             "precoUnitarioCent" int, "totalCent" int, notas text)
    )`,
    sql`mantidas as (
      update linhas_pedido p set quantidade = l.quantidade, unidades = l.unidades, total_cent = l."totalCent"
      from linhas l where p.pedido_id = l.id and p.posicao = l.posicao and not l.nova
        and (p.quantidade, p.unidades, p.total_cent) is distinct from (l.quantidade, l.unidades, l."totalCent")
    )`,
    sql`retiradas as (
      delete from linhas_pedido p using mudado where p.pedido_id = mudado.id
        and not exists (select 1 from linhas l where l.posicao = p.posicao)
    )`,
    sql`novas as (
      insert into linhas_pedido (pedido_id, posicao, produto_id, variante_id, nome, variante, escolhas,
        personalizacao, unidade, quantidade, unidades, preco_unitario_cent, total_cent, notas)
      select id, posicao, "produtoId", "varianteId", nome, variante, escolhas, personalizacao,
        unidade, quantidade, unidades, "precoUnitarioCent", "totalCent", notas from linhas where nova
    )`,
  ];
}
