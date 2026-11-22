-- Pedido (módulo 7.1). Usuário, telefone e endereço da conta automática usam as consultas de
-- acesso.sql e clientes.sql, dentro da mesma transação.

-- name: TravarChaveDoPedido :exec
-- RN-079: dois envios com a mesma chave (ou da mesma cotação) esperam um pelo outro até o fim
-- da transação; o segundo encontra o pedido do primeiro em vez de criar outro.
SELECT pg_advisory_xact_lock(hashtextextended(@chave::text, 0));

-- name: BuscarPedidoPorChave :one
SELECT id, requisicao_hash FROM pedido WHERE chave_idempotencia = @chave;

-- name: BuscarPedidoPorCotacao :one
SELECT id FROM pedido WHERE cotacao_id = @cotacao_id;

-- name: ProximoNumeroDoPedido :one
-- RN-076: a linha travada até o fim da transação; se ela desfaz, o número volta.
UPDATE pedido_contador SET ultimo = ultimo + 1 WHERE id = 1 RETURNING ultimo;

-- name: BuscarUsuarioPorCPF :one
SELECT id FROM usuario WHERE cpf = @cpf AND excluido_em IS NULL;

-- name: DefinirCPFSeVazio :exec
-- PN-032: a conta recebe o CPF do pedido só se ainda não tiver um.
UPDATE usuario SET cpf = @cpf, atualizado_em = now() WHERE id = @id AND cpf IS NULL;

-- name: ContarContatosDoUsuario :one
SELECT
    (SELECT count(*) FROM telefone t WHERE t.usuario_id = @usuario_id AND t.excluido_em IS NULL)::int AS telefones,
    (SELECT count(*) FROM endereco e WHERE e.usuario_id = @usuario_id AND e.excluido_em IS NULL)::int AS enderecos;

-- name: UsuarioTemPedidoPago :one
-- RN-020: depois do primeiro pedido pago, o CPF da conta não muda pela loja.
SELECT EXISTS (
    SELECT 1 FROM pedido
    WHERE usuario_id = @usuario_id AND status NOT IN ('AGUARDANDO_PAGAMENTO', 'CANCELADO')
)::boolean;

-- name: CriarPedido :exec
INSERT INTO pedido (
    id, numero, usuario_id, status, cliente_nome, cliente_email, cliente_cpf, cliente_telefone, cpf_em_outra_conta,
    entrega_destinatario, entrega_cep, entrega_logradouro, entrega_numero, entrega_complemento, entrega_bairro,
    entrega_cidade, entrega_uf, cotacao_id, frete_opcao_id, frete_servico, frete_transportadora, frete_nome,
    frete_prazo_dias, subtotal_centavos, desconto_centavos, desconto_pagamento_centavos, frete_centavos,
    embrulho_centavos, total_centavos, forma_pagamento, dias_producao, presente, presente_mensagem,
    presente_embrulho, texto_conferido_em, chave_idempotencia, requisicao_hash, cupom_codigo, pagamento_expira_em
) VALUES (
    @id, @numero, @usuario_id, @status, @cliente_nome, @cliente_email, @cliente_cpf, @cliente_telefone, @cpf_em_outra_conta,
    sqlc.narg('entrega_destinatario'), sqlc.narg('entrega_cep'), sqlc.narg('entrega_logradouro'), sqlc.narg('entrega_numero'),
    sqlc.narg('entrega_complemento'), sqlc.narg('entrega_bairro'), sqlc.narg('entrega_cidade'), sqlc.narg('entrega_uf'),
    @cotacao_id, @frete_opcao_id, @frete_servico, @frete_transportadora, @frete_nome, sqlc.narg('frete_prazo_dias'),
    @subtotal_centavos, @desconto_centavos, @desconto_pagamento_centavos, @frete_centavos, @embrulho_centavos,
    @total_centavos, @forma_pagamento, @dias_producao, @presente, sqlc.narg('presente_mensagem'), @presente_embrulho,
    sqlc.narg('texto_conferido_em'), @chave_idempotencia, @requisicao_hash, sqlc.narg('cupom_codigo'),
    @pagamento_expira_em
);

-- name: CriarItemDoPedido :exec
INSERT INTO pedido_item (
    id, pedido_id, ordem, tipo, produto_opcao_id, kit_id, titulo, descricao, material, paleta, texto_personalizado,
    detalhe, quantidade, preco_unitario_centavos, desconto_centavos, total_centavos, dias_producao,
    desconto_pagamento_centavos
) VALUES (
    @id, @pedido_id, @ordem, @tipo, sqlc.narg('produto_opcao_id'), sqlc.narg('kit_id'), @titulo, @descricao,
    sqlc.narg('material'), sqlc.narg('paleta'), sqlc.narg('texto_personalizado'), @detalhe, @quantidade,
    @preco_unitario_centavos, @desconto_centavos, @total_centavos, @dias_producao, @desconto_pagamento_centavos
);

-- name: RegistrarHistoricoDoPedido :exec
INSERT INTO pedido_historico (id, pedido_id, status_anterior, status_novo, origem, usuario_id, observacao)
VALUES (@id, @pedido_id, sqlc.narg('status_anterior'), @status_novo, @origem, sqlc.narg('usuario_id'), sqlc.narg('observacao'));

-- name: BuscarPedido :one
SELECT * FROM pedido WHERE id = @id;

-- name: BuscarPedidoParaAlterar :one
-- A correção do texto trava o pedido: a mudança para IMPRIMINDO espera, e vice-versa (RN-075).
SELECT * FROM pedido WHERE id = @id FOR UPDATE;

-- name: ListarItensDoPedido :many
SELECT * FROM pedido_item WHERE pedido_id = @pedido_id ORDER BY ordem;

-- name: ListarHistoricoDoPedido :many
SELECT status_anterior, status_novo, origem, observacao, criado_em
FROM pedido_historico WHERE pedido_id = @pedido_id ORDER BY criado_em, id;

-- name: ListarPedidosDoUsuario :many
SELECT * FROM pedido WHERE usuario_id = @usuario_id
ORDER BY criado_em DESC, id DESC
LIMIT @limite OFFSET @deslocamento;

-- name: ContarPedidosDoUsuario :one
SELECT count(*)::int FROM pedido WHERE usuario_id = @usuario_id;

-- name: ListarItensDosPedidos :many
SELECT * FROM pedido_item WHERE pedido_id = ANY(@pedido_ids::uuid[]) ORDER BY pedido_id, ordem;

-- name: CorrigirTextoDoItem :exec
UPDATE pedido_item
SET texto_personalizado = @texto_personalizado, detalhe = @detalhe, texto_corrigido_em = now(), atualizado_em = now()
WHERE id = @id AND pedido_id = @pedido_id;
