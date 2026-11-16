-- name: EnfileirarEmail :exec
INSERT INTO email_saida (
    id, tipo, destinatario, assunto, corpo_texto, corpo_html, referencia_tipo, referencia_id
) VALUES (
    @id, @tipo, @destinatario, @assunto, @corpo_texto, @corpo_html,
    sqlc.narg('referencia_tipo'), sqlc.narg('referencia_id')
);

-- name: ReservarEmails :many
-- Claim-then-send: a reserva é uma transação curta. O SKIP LOCKED deixa dois workers
-- rodarem sem pegar o mesmo e-mail.
UPDATE email_saida
SET situacao = 'ENVIANDO', atualizado_em = now()
WHERE id IN (
    SELECT e.id
    FROM email_saida e
    WHERE e.situacao = 'PENDENTE' AND e.proxima_tentativa_em <= now()
    ORDER BY e.proxima_tentativa_em
    LIMIT @limite
    FOR UPDATE SKIP LOCKED
)
RETURNING id, tipo, destinatario, assunto, corpo_texto, corpo_html, tentativas;

-- name: MarcarEmailEnviado :exec
UPDATE email_saida
SET situacao = 'ENVIADO', enviado_em = now(), ultimo_erro = NULL, atualizado_em = now()
WHERE id = @id AND situacao = 'ENVIANDO';

-- name: MarcarEmailFalha :exec
UPDATE email_saida
SET situacao = @situacao,
    tentativas = @tentativas,
    proxima_tentativa_em = @proxima_tentativa_em,
    ultimo_erro = @ultimo_erro,
    atualizado_em = now()
WHERE id = @id AND situacao = 'ENVIANDO';

-- name: DevolverEmailsPresos :execrows
-- O worker morreu entre a reserva e o envio: o e-mail volta para a fila.
UPDATE email_saida
SET situacao = 'PENDENTE', atualizado_em = now()
WHERE situacao = 'ENVIANDO' AND atualizado_em < @parados_desde;

-- name: ApagarEmailsEnviados :execrows
-- E-mail de código sai depois de um dia, porque leva o código em claro. Os demais, 90 dias.
DELETE FROM email_saida
WHERE situacao = 'ENVIADO'
  AND (
    (tipo IN ('CODIGO_CADASTRO', 'CODIGO_ACESSO') AND enviado_em < @codigos_antes_de)
    OR enviado_em < @demais_antes_de
  );
