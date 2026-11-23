-- Pedidos no admin (módulo 9.1). O atraso segue RN-077: não enviado e com a previsão que vale (a
-- nova, do admin, ou a do pagamento) antes de hoje. A mesma conta está no domínio, em
-- Pedido.Atrasado; aqui ela filtra e conta no banco.

-- name: ListarPedidosDoAdmin :many
SELECT sqlc.embed(p), sqlc.embed(i),
       (SELECT count(*) FROM pedido_item x WHERE x.pedido_id = p.id)::int AS quantos_itens
FROM pedido p
JOIN pedido_item i ON i.pedido_id = p.id AND i.ordem = 0
WHERE (sqlc.narg('status')::text IS NULL OR p.status = sqlc.narg('status'))
  AND (sqlc.narg('busca')::text IS NULL
       OR ('#' || lpad(p.numero::text, 4, '0')) ILIKE '%' || sqlc.narg('busca') || '%'
       OR p.cliente_nome ILIKE '%' || sqlc.narg('busca') || '%'
       OR p.cliente_email::text ILIKE '%' || sqlc.narg('busca') || '%'
       OR EXISTS (SELECT 1 FROM pedido_item t WHERE t.pedido_id = p.id AND t.texto_personalizado ILIKE '%' || sqlc.narg('busca') || '%'))
  AND (NOT @so_atrasados::boolean
       OR (p.status IN ('PAGO', 'NA_FILA', 'IMPRIMINDO', 'AGUARDANDO_POSTAGEM')
           AND COALESCE(p.nova_previsao_envio_em, p.envio_previsto_em) < @hoje::date))
ORDER BY p.criado_em DESC, p.id DESC
LIMIT @limite OFFSET @deslocamento;

-- name: ContarPedidosDoAdmin :one
SELECT count(*)::int
FROM pedido p
WHERE (sqlc.narg('status')::text IS NULL OR p.status = sqlc.narg('status'))
  AND (sqlc.narg('busca')::text IS NULL
       OR ('#' || lpad(p.numero::text, 4, '0')) ILIKE '%' || sqlc.narg('busca') || '%'
       OR p.cliente_nome ILIKE '%' || sqlc.narg('busca') || '%'
       OR p.cliente_email::text ILIKE '%' || sqlc.narg('busca') || '%'
       OR EXISTS (SELECT 1 FROM pedido_item t WHERE t.pedido_id = p.id AND t.texto_personalizado ILIKE '%' || sqlc.narg('busca') || '%'))
  AND (NOT @so_atrasados::boolean
       OR (p.status IN ('PAGO', 'NA_FILA', 'IMPRIMINDO', 'AGUARDANDO_POSTAGEM')
           AND COALESCE(p.nova_previsao_envio_em, p.envio_previsto_em) < @hoje::date));

-- name: ContarPedidosPorStatus :many
SELECT status, count(*)::int AS quantidade FROM pedido GROUP BY status;

-- name: ContarPedidosAtrasados :one
SELECT count(*)::int FROM pedido
WHERE status IN ('PAGO', 'NA_FILA', 'IMPRIMINDO', 'AGUARDANDO_POSTAGEM')
  AND COALESCE(nova_previsao_envio_em, envio_previsto_em) < @hoje::date;

-- name: DefinirNovaPrevisaoDeEnvio :exec
UPDATE pedido SET nova_previsao_envio_em = @data, atualizado_em = now() WHERE id = @id;
