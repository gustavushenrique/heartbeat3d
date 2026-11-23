-- Pagamento (módulo 8, RN-080 a RN-089). O pedido é lido e travado pelas consultas de
-- pedidos.sql; o cupom é confirmado e liberado aqui.

-- name: CriarPagamento :exec
INSERT INTO pagamento (
    id, pedido_id, forma, gateway, gateway_order_id, gateway_pagamento_id, situacao, situacao_detalhe,
    valor_centavos, parcelas, valor_cliente_centavos, pix_copia_cola, pix_qr_base64, expira_em, aprovado_em,
    chave_idempotencia
) VALUES (
    @id, @pedido_id, @forma, @gateway, @gateway_order_id, sqlc.narg('gateway_pagamento_id'), @situacao,
    sqlc.narg('situacao_detalhe'), @valor_centavos, sqlc.narg('parcelas'), sqlc.narg('valor_cliente_centavos'),
    sqlc.narg('pix_copia_cola'), sqlc.narg('pix_qr_base64'), sqlc.narg('expira_em'), sqlc.narg('aprovado_em'),
    @chave_idempotencia
);

-- name: AtualizarPagamento :exec
-- O que o gateway disse na última leitura. A taxa e o líquido só chegam com o pagamento aprovado.
UPDATE pagamento SET
    situacao = @situacao, situacao_detalhe = sqlc.narg('situacao_detalhe'),
    gateway_pagamento_id = COALESCE(sqlc.narg('gateway_pagamento_id'), gateway_pagamento_id),
    valor_cliente_centavos = COALESCE(sqlc.narg('valor_cliente_centavos'), valor_cliente_centavos),
    taxa_centavos = COALESCE(sqlc.narg('taxa_centavos'), taxa_centavos),
    liquido_centavos = COALESCE(sqlc.narg('liquido_centavos'), liquido_centavos),
    aprovado_em = COALESCE(aprovado_em, sqlc.narg('aprovado_em')),
    atualizado_em = now()
WHERE id = @id;

-- name: BuscarPagamentoPorChave :one
SELECT * FROM pagamento WHERE chave_idempotencia = @chave;

-- name: BuscarPagamentoPorOrder :one
-- O aviso do gateway acha o pagamento pela order, com a linha travada: dois avisos da mesma
-- cobrança esperam um pelo outro.
SELECT * FROM pagamento WHERE gateway = @gateway AND gateway_order_id = @gateway_order_id FOR UPDATE;

-- name: BuscarPagamentoParaEstornar :one
-- RN-083: o pagamento aprovado do pedido, travado; a soma dos estornos é conferida com ele preso.
SELECT * FROM pagamento
WHERE pedido_id = @pedido_id AND situacao IN ('APROVADO', 'ESTORNADO_PARCIAL')
FOR UPDATE;

-- name: BuscarPagamentoPorID :one
SELECT * FROM pagamento WHERE id = @id;

-- name: UltimoPagamentoDoPedido :one
SELECT * FROM pagamento WHERE pedido_id = @pedido_id ORDER BY criado_em DESC, id DESC LIMIT 1;

-- name: PagamentoPendenteDoPedido :one
SELECT * FROM pagamento WHERE pedido_id = @pedido_id AND situacao = 'PENDENTE';

-- name: ListarPagamentosDoPedido :many
SELECT * FROM pagamento WHERE pedido_id = @pedido_id ORDER BY criado_em, id;

-- name: EncerrarPagamentosPendentes :exec
-- RN-082 e RN-087: o pedido venceu ou foi cancelado, e a cobrança pendente dele acaba junto.
UPDATE pagamento SET situacao = @situacao, atualizado_em = now()
WHERE pedido_id = @pedido_id AND situacao = 'PENDENTE';

-- name: CriarEstorno :exec
INSERT INTO estorno (
    id, pagamento_id, valor_centavos, inclui_frete, motivo, origem, usuario_id, situacao, gateway_id,
    taxa_devolvida_centavos, comprovante, chave_idempotencia
) VALUES (
    @id, @pagamento_id, @valor_centavos, @inclui_frete, @motivo, @origem, sqlc.narg('usuario_id'), @situacao,
    sqlc.narg('gateway_id'), sqlc.narg('taxa_devolvida_centavos'), sqlc.narg('comprovante'), @chave_idempotencia
);

-- name: BuscarEstornoPorChave :one
SELECT * FROM estorno WHERE chave_idempotencia = @chave;

-- name: ListarEstornosDoPagamento :many
SELECT * FROM estorno WHERE pagamento_id = @pagamento_id ORDER BY criado_em, id;

-- name: ListarEstornosDoPedido :many
SELECT e.* FROM estorno e JOIN pagamento p ON p.id = e.pagamento_id
WHERE p.pedido_id = @pedido_id ORDER BY e.criado_em, e.id;

-- name: TaxaDevolvidaDoPagamento :one
-- A taxa que já voltou à loja nos estornos gravados: o estorno novo grava só a diferença.
SELECT COALESCE(sum(e.taxa_devolvida_centavos), 0)::bigint FROM estorno e WHERE e.pagamento_id = @pagamento_id;

-- name: RegistrarEventoDePagamento :one
-- RN-081: o aviso repetido bate na chave única e não volta linha nenhuma.
INSERT INTO evento_pagamento (id, gateway, evento_id, tipo, recurso_id, payload)
VALUES (@id, @gateway, @evento_id, @tipo, @recurso_id, @payload)
ON CONFLICT (gateway, evento_id) DO NOTHING
RETURNING id;

-- name: BuscarEventoDePagamento :one
SELECT * FROM evento_pagamento WHERE gateway = @gateway AND evento_id = @evento_id;

-- name: MarcarEventoProcessado :exec
UPDATE evento_pagamento SET processado_em = now(), tentativas = tentativas + 1, erro = NULL WHERE id = @id;

-- name: MarcarEventoComErro :exec
UPDATE evento_pagamento SET tentativas = tentativas + 1, erro = @erro WHERE id = @id;

-- name: ListarEventosParaReprocessar :many
-- O worker tenta de novo o aviso que falhou, até o limite de tentativas, do mais antigo ao novo.
SELECT * FROM evento_pagamento
WHERE processado_em IS NULL AND tentativas < @maximo_tentativas AND criado_em < now() - interval '1 minute'
ORDER BY criado_em LIMIT @limite;

-- name: MarcarPedidoPago :exec
-- RN-081: só o que o gateway confirma chega aqui. A previsão de envio nasce junto (RN-077).
UPDATE pedido SET status = 'PAGO', pago_em = now(), envio_previsto_em = @envio_previsto_em, atualizado_em = now()
WHERE id = @id AND status = 'AGUARDANDO_PAGAMENTO';

-- name: MudarStatusDoPedido :exec
UPDATE pedido SET status = @status, atualizado_em = now() WHERE id = @id;

-- name: ListarPedidosVencidos :many
-- RN-082: os pedidos cujo prazo para pagar passou. SKIP LOCKED: o pedido que alguém está pagando
-- agora fica para a próxima rodada.
SELECT id FROM pedido
WHERE status = 'AGUARDANDO_PAGAMENTO' AND pagamento_expira_em <= now()
ORDER BY pagamento_expira_em
LIMIT @limite
FOR UPDATE SKIP LOCKED;

-- name: ConfirmarUsoDoCupom :exec
-- RN-069: o pagamento aprovado confirma a vaga reservada.
UPDATE cupom_uso SET situacao = 'CONFIRMADO', reservado_ate = NULL, atualizado_em = now()
WHERE pedido_id = @pedido_id AND situacao = 'RESERVADO';

-- name: LiberarUsoDoPedidoCancelado :exec
-- RN-088: o pedido cancelado devolve a vaga, reservada ou já confirmada.
UPDATE cupom_uso SET situacao = 'LIBERADO', atualizado_em = now()
WHERE pedido_id = @pedido_id AND situacao IN ('RESERVADO', 'CONFIRMADO');

-- name: CobrancasParaConferir :many
-- RN-081, rede de segurança: cobranças sem confirmação do gateway há mais de 2 minutos. A pendente
-- ou aprovada de pedido que ainda espera (o aviso pode ter se perdido) e a aprovada de pedido já
-- cancelado (precisa ser devolvida). Cada leitura atualiza a cobrança, e a próxima consulta da
-- mesma só vem 2 minutos depois.
SELECT p.pedido_id, p.gateway_order_id
FROM pagamento p
JOIN pedido d ON d.id = p.pedido_id
WHERE p.gateway = @gateway
  AND p.atualizado_em < now() - interval '2 minutes'
  AND ((p.situacao IN ('PENDENTE', 'APROVADO') AND d.status = 'AGUARDANDO_PAGAMENTO')
       OR (p.situacao = 'APROVADO' AND d.status = 'CANCELADO'))
ORDER BY p.atualizado_em
LIMIT @limite;

-- name: CobrancasDePedidosVencidos :many
-- RN-082: antes de cancelar o pedido vencido, a cobrança dele é conferida no gateway; paga, o pedido
-- não é cancelado.
SELECT p.pedido_id, p.gateway_order_id
FROM pagamento p
JOIN pedido d ON d.id = p.pedido_id
WHERE p.gateway = @gateway
  AND d.status = 'AGUARDANDO_PAGAMENTO' AND d.pagamento_expira_em <= now()
  AND p.situacao IN ('PENDENTE', 'APROVADO')
LIMIT @limite;
