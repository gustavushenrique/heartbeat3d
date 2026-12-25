-- Produção (módulo 9.3): os itens que alimentam os lotes (RN-090) e a fila pública (RN-092), o
-- andamento por item (RN-179), a capacidade e o prazo base (RN-091) e a contestação (RN-089).

-- Os itens dos pedidos nos status pedidos, do pagamento mais antigo para o mais novo, que é a ordem
-- dos lotes. O tipo da peça vem do produto, para a fila pública; o kit e a placa montada não têm.
-- A cópia do item guarda a paleta e as cores da placa montada pelo slug: o nome vem do catálogo,
-- preferindo o registro ativo, e o slug fica como reserva se ele tiver sumido.
-- name: ItensParaProduzir :many
SELECT i.id, i.pedido_id, i.ordem, i.tipo, i.titulo, i.material, i.paleta, i.texto_personalizado,
       i.detalhe, i.quantidade, i.impresso_em,
       p.numero, p.status, p.pago_em, p.entrega_cidade, p.entrega_uf,
       COALESCE(pr.tipo_rotulo, '')::text AS tipo_rotulo,
       COALESCE((SELECT pa.nome FROM paleta pa WHERE pa.slug = i.paleta
                 ORDER BY pa.excluido_em NULLS FIRST LIMIT 1), i.paleta, '')::text AS paleta_nome,
       COALESCE((SELECT c.nome FROM cor_filamento c WHERE c.slug = i.detalhe->'placa'->>'cor_base'
                 ORDER BY c.excluido_em NULLS FIRST LIMIT 1), i.detalhe->'placa'->>'cor_base', '')::text AS cor_base_nome,
       COALESCE((SELECT c.nome FROM cor_filamento c WHERE c.slug = i.detalhe->'placa'->>'cor_texto'
                 ORDER BY c.excluido_em NULLS FIRST LIMIT 1), i.detalhe->'placa'->>'cor_texto', '')::text AS cor_texto_nome,
       COALESCE((SELECT c.nome FROM cor_filamento c WHERE c.slug = i.detalhe->'placa'->>'cor_destaque'
                 ORDER BY c.excluido_em NULLS FIRST LIMIT 1), i.detalhe->'placa'->>'cor_destaque', '')::text AS cor_destaque_nome
FROM pedido_item i
JOIN pedido p ON p.id = i.pedido_id
LEFT JOIN produto_opcao o ON o.id = i.produto_opcao_id
LEFT JOIN produto pr ON pr.id = o.produto_id
WHERE p.status = ANY(@status::text[])
  AND (NOT @so_nao_impressos::boolean OR i.impresso_em IS NULL)
ORDER BY p.pago_em NULLS LAST, p.numero, i.ordem;

-- RN-179: marcar só o que ainda não está marcado; zero linhas é o item já impresso.
-- name: MarcarItemImpresso :execrows
UPDATE pedido_item
SET impresso_em = @impresso_em, impresso_por = @impresso_por, atualizado_em = now()
WHERE id = @id AND pedido_id = @pedido_id AND impresso_em IS NULL;

-- name: DesmarcarItemImpresso :execrows
UPDATE pedido_item
SET impresso_em = NULL, impresso_por = NULL, atualizado_em = now()
WHERE id = @id AND pedido_id = @pedido_id AND impresso_em IS NOT NULL;

-- name: SalvarConfiguracaoDeProducao :exec
UPDATE configuracao_loja
SET pecas_por_dia = @pecas_por_dia, prazo_base_dias = @prazo_base_dias, atualizado_em = now()
WHERE id = 1;

-- RN-089: o aviso repetido da mesma contestação não grava outra linha.
-- name: RegistrarContestacao :execrows
INSERT INTO contestacao (id, pedido_id, pagamento_id, gateway, contestacao_id)
VALUES (@id, @pedido_id, @pagamento_id, @gateway, @contestacao_id)
ON CONFLICT (gateway, contestacao_id) DO NOTHING;

-- name: ContestacoesDoPedido :many
SELECT contestacao_id, aberta_em FROM contestacao WHERE pedido_id = $1 ORDER BY aberta_em;
