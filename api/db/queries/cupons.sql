-- Cupons (módulo 7.2). O percentual sai em centésimos de ponto (15,00% = 1500), para o Go nunca
-- ler numeric como float.

-- name: BuscarCupomPorCodigo :one
-- Ativo ou não: quem decide é o domínio, que responde igual para os dois (RN-060).
SELECT id, codigo::text AS codigo, descricao, texto_destaque, tipo, COALESCE((percentual * 100)::bigint, 0)::bigint AS percentual_centesimos,
       valor_centavos, desconto_maximo_centavos, aplicacao, escopo, valor_minimo_centavos, limite_usos_total,
       limite_usos_cliente, so_primeira_compra, aceita_kit, destacar_no_produto, valido_de, valido_ate, ativo
FROM cupom WHERE codigo = @codigo AND excluido_em IS NULL;

-- name: ListarCuponsAutomaticos :many
SELECT id, codigo::text AS codigo, descricao, texto_destaque, tipo, COALESCE((percentual * 100)::bigint, 0)::bigint AS percentual_centesimos,
       valor_centavos, desconto_maximo_centavos, aplicacao, escopo, valor_minimo_centavos, limite_usos_total,
       limite_usos_cliente, so_primeira_compra, aceita_kit, destacar_no_produto, valido_de, valido_ate, ativo
FROM cupom WHERE aplicacao = 'AUTOMATICA' AND ativo AND excluido_em IS NULL
ORDER BY criado_em;

-- name: ListarCuponsEmDestaque :many
-- RN-065: os cupons por código marcados para aparecer na página do produto.
SELECT id, codigo::text AS codigo, descricao, texto_destaque, tipo, COALESCE((percentual * 100)::bigint, 0)::bigint AS percentual_centesimos,
       valor_centavos, desconto_maximo_centavos, aplicacao, escopo, valor_minimo_centavos, limite_usos_total,
       limite_usos_cliente, so_primeira_compra, aceita_kit, destacar_no_produto, valido_de, valido_ate, ativo
FROM cupom WHERE destacar_no_produto AND ativo AND excluido_em IS NULL
ORDER BY criado_em;

-- name: ListarProdutosDosCupons :many
SELECT cupom_id, produto_id FROM cupom_produto WHERE cupom_id = ANY(@cupom_ids::uuid[]);

-- name: ListarCategoriasDosCupons :many
-- O caminho da categoria: a raiz ("decoracao") ou a subcategoria dentro dela ("decoracao/porta").
SELECT cc.cupom_id, (CASE WHEN pai.id IS NULL THEN c.slug ELSE pai.slug || '/' || c.slug END)::text AS caminho
FROM cupom_categoria cc
JOIN categoria c ON c.id = cc.categoria_id
LEFT JOIN categoria pai ON pai.id = c.categoria_pai_id
WHERE cc.cupom_id = ANY(@cupom_ids::uuid[]);

-- name: TravarCupons :exec
-- RN-069: a contagem do limite e a reserva acontecem com a linha do cupom travada, para dois
-- pedidos simultâneos não passarem do limite.
SELECT id FROM cupom WHERE id = ANY(@ids::uuid[]) ORDER BY id FOR UPDATE;

-- name: ContarUsosDosCupons :many
-- Reservados e confirmados (RN-069). O cliente é a conta ou o CPF (RN-063).
SELECT cupom_id,
       count(*)::int AS total,
       (count(*) FILTER (WHERE (sqlc.narg('usuario_id')::uuid IS NOT NULL AND usuario_id = sqlc.narg('usuario_id'))
                            OR (sqlc.narg('cpf')::text IS NOT NULL AND cpf = sqlc.narg('cpf'))))::int AS do_cliente
FROM cupom_uso
WHERE cupom_id = ANY(@cupom_ids::uuid[]) AND situacao IN ('RESERVADO', 'CONFIRMADO')
GROUP BY cupom_id;

-- name: ClienteTemPedidoPago :one
-- RN-064: primeira compra é não ter pedido pago, nem pela conta, nem pelo CPF.
SELECT EXISTS (
    SELECT 1 FROM pedido
    WHERE status NOT IN ('AGUARDANDO_PAGAMENTO', 'CANCELADO')
      AND ((sqlc.narg('usuario_id')::uuid IS NOT NULL AND usuario_id = sqlc.narg('usuario_id'))
           OR (sqlc.narg('cpf')::text IS NOT NULL AND cliente_cpf = sqlc.narg('cpf')))
)::boolean;

-- name: ReservarUsoDoCupom :exec
-- RN-069 e RN-082: a reserva vence com o prazo de pagamento do pedido.
INSERT INTO cupom_uso (id, cupom_id, pedido_id, usuario_id, cpf, desconto_centavos, situacao, reservado_ate)
VALUES (@id, @cupom_id, @pedido_id, @usuario_id, @cpf, @desconto_centavos, 'RESERVADO', @reservado_ate);

-- name: LiberarUsoDoCupom :exec
-- RN-069: pedido cancelado ou expirado devolve a vaga. Usado pelos módulos 8 e 9.
UPDATE cupom_uso SET situacao = 'LIBERADO', atualizado_em = now()
WHERE pedido_id = @pedido_id AND situacao = 'RESERVADO';

-- ---------- Admin ----------

-- name: ListarCuponsDoAdmin :many
SELECT c.id, c.codigo::text AS codigo, c.descricao, c.texto_destaque, c.tipo, COALESCE((c.percentual * 100)::bigint, 0)::bigint AS percentual_centesimos,
       c.valor_centavos, c.desconto_maximo_centavos, c.aplicacao, c.escopo, c.valor_minimo_centavos, c.limite_usos_total,
       c.limite_usos_cliente, c.so_primeira_compra, c.aceita_kit, c.destacar_no_produto, c.valido_de, c.valido_ate, c.ativo,
       (SELECT count(*) FROM cupom_uso u WHERE u.cupom_id = c.id AND u.situacao = 'RESERVADO')::int AS usos_reservados,
       (SELECT count(*) FROM cupom_uso u WHERE u.cupom_id = c.id AND u.situacao = 'CONFIRMADO')::int AS usos_confirmados
FROM cupom c
WHERE c.excluido_em IS NULL
  AND (sqlc.narg('ativo')::boolean IS NULL OR c.ativo = sqlc.narg('ativo'))
  AND (sqlc.narg('aplicacao')::text IS NULL OR c.aplicacao = sqlc.narg('aplicacao'))
  AND (sqlc.narg('busca')::text IS NULL OR c.codigo ILIKE '%' || sqlc.narg('busca') || '%' OR c.descricao ILIKE '%' || sqlc.narg('busca') || '%')
ORDER BY c.criado_em DESC;

-- name: BuscarCupomDoAdmin :one
SELECT c.id, c.codigo::text AS codigo, c.descricao, c.texto_destaque, c.tipo, COALESCE((c.percentual * 100)::bigint, 0)::bigint AS percentual_centesimos,
       c.valor_centavos, c.desconto_maximo_centavos, c.aplicacao, c.escopo, c.valor_minimo_centavos, c.limite_usos_total,
       c.limite_usos_cliente, c.so_primeira_compra, c.aceita_kit, c.destacar_no_produto, c.valido_de, c.valido_ate, c.ativo,
       (SELECT count(*) FROM cupom_uso u WHERE u.cupom_id = c.id AND u.situacao = 'RESERVADO')::int AS usos_reservados,
       (SELECT count(*) FROM cupom_uso u WHERE u.cupom_id = c.id AND u.situacao = 'CONFIRMADO')::int AS usos_confirmados
FROM cupom c WHERE c.id = @id AND c.excluido_em IS NULL;

-- name: TravarCupomDoAdmin :exec
SELECT id FROM cupom WHERE id = @id AND excluido_em IS NULL FOR UPDATE;

-- name: CriarCupom :exec
INSERT INTO cupom (id, codigo, descricao, texto_destaque, tipo, percentual, valor_centavos, desconto_maximo_centavos,
    aplicacao, escopo, valor_minimo_centavos, limite_usos_total, limite_usos_cliente, so_primeira_compra, aceita_kit,
    destacar_no_produto, valido_de, valido_ate, ativo)
VALUES (@id, @codigo, @descricao, sqlc.narg('texto_destaque'), @tipo, (sqlc.narg('percentual_centesimos')::bigint / 100.0)::numeric(5,2),
    sqlc.narg('valor_centavos'), sqlc.narg('desconto_maximo_centavos'), @aplicacao, @escopo, sqlc.narg('valor_minimo_centavos'),
    sqlc.narg('limite_usos_total'), sqlc.narg('limite_usos_cliente'), @so_primeira_compra, @aceita_kit, @destacar_no_produto,
    @valido_de, sqlc.narg('valido_ate'), @ativo);

-- name: AtualizarCupom :exec
UPDATE cupom SET codigo = @codigo, descricao = @descricao, texto_destaque = sqlc.narg('texto_destaque'), tipo = @tipo,
    percentual = (sqlc.narg('percentual_centesimos')::bigint / 100.0)::numeric(5,2), valor_centavos = sqlc.narg('valor_centavos'),
    desconto_maximo_centavos = sqlc.narg('desconto_maximo_centavos'), aplicacao = @aplicacao, escopo = @escopo,
    valor_minimo_centavos = sqlc.narg('valor_minimo_centavos'), limite_usos_total = sqlc.narg('limite_usos_total'),
    limite_usos_cliente = sqlc.narg('limite_usos_cliente'), so_primeira_compra = @so_primeira_compra, aceita_kit = @aceita_kit,
    destacar_no_produto = @destacar_no_produto, valido_de = @valido_de, valido_ate = sqlc.narg('valido_ate'), ativo = @ativo,
    atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ExcluirCupom :exec
UPDATE cupom SET excluido_em = now(), ativo = false, atualizado_em = now() WHERE id = @id AND excluido_em IS NULL;

-- name: ApagarEscopoDoCupom :exec
DELETE FROM cupom_produto WHERE cupom_id = @cupom_id;

-- name: ApagarCategoriasDoCupom :exec
DELETE FROM cupom_categoria WHERE cupom_id = @cupom_id;

-- name: IncluirProdutoNoCupom :exec
INSERT INTO cupom_produto (cupom_id, produto_id) VALUES (@cupom_id, @produto_id);

-- name: IncluirCategoriaNoCupom :exec
INSERT INTO cupom_categoria (cupom_id, categoria_id) VALUES (@cupom_id, @categoria_id);

-- name: BuscarCategoriasPorCaminho :many
SELECT c.id, (CASE WHEN pai.id IS NULL THEN c.slug ELSE pai.slug || '/' || c.slug END)::text AS caminho
FROM categoria c
LEFT JOIN categoria pai ON pai.id = c.categoria_pai_id
WHERE c.excluido_em IS NULL
  AND (CASE WHEN pai.id IS NULL THEN c.slug ELSE pai.slug || '/' || c.slug END) = ANY(@caminhos::text[]);

-- name: ListarProdutosExistentes :many
SELECT id FROM produto WHERE id = ANY(@ids::uuid[]) AND excluido_em IS NULL;

-- name: CupomTemUso :one
-- RN-069: cupom com uso confirmado não muda código, tipo nem valor; com qualquer uso, não sai.
SELECT
    EXISTS (SELECT 1 FROM cupom_uso u WHERE u.cupom_id = @id::uuid AND u.situacao = 'CONFIRMADO')::boolean AS confirmado,
    EXISTS (SELECT 1 FROM cupom_uso u WHERE u.cupom_id = @id::uuid AND u.situacao IN ('RESERVADO', 'CONFIRMADO'))::boolean AS algum;

-- name: ListarUsosDoCupom :many
SELECT u.id, u.situacao, u.desconto_centavos, u.criado_em, p.id AS pedido_id, p.numero, p.cliente_nome, p.status
FROM cupom_uso u JOIN pedido p ON p.id = u.pedido_id
WHERE u.cupom_id = sqlc.arg(cupom_id)
ORDER BY u.criado_em DESC
LIMIT @limite OFFSET @deslocamento;

-- name: ContarUsosDoCupom :one
SELECT count(*)::int FROM cupom_uso WHERE cupom_id = @cupom_id;
