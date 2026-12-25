-- name: BuscarUsuarioPorEmail :one
SELECT * FROM usuario WHERE email = @email AND excluido_em IS NULL;

-- name: BuscarUsuarioPorEmailParaAlterar :one
-- A trava de linha serializa dois cadastros, dois logins ou duas conferências de código do
-- mesmo e-mail: a contagem de tentativas não se perde (RN-005, RN-008).
SELECT * FROM usuario WHERE email = @email AND excluido_em IS NULL FOR UPDATE;

-- name: BuscarUsuarioPorID :one
SELECT * FROM usuario WHERE id = @id AND excluido_em IS NULL;

-- name: CriarUsuario :exec
INSERT INTO usuario (id, nome, email, senha_hash, papel, status, origem, email_verificado_em)
VALUES (@id, @nome, @email, sqlc.narg('senha_hash'), @papel, @status, @origem, sqlc.narg('email_verificado_em'));

-- name: RefazerCadastroPendente :exec
-- Quem repete o cadastro antes de verificar troca o nome e a senha do registro pendente.
UPDATE usuario
SET nome = @nome, senha_hash = @senha_hash, atualizado_em = now()
WHERE id = @id AND status = 'PENDENTE_VERIFICACAO';

-- name: AtivarUsuario :exec
-- RN-004: o código correto ativa o cadastro e verifica o e-mail.
UPDATE usuario
SET status = 'ATIVO', email_verificado_em = now(), ultimo_login_em = now(), atualizado_em = now()
WHERE id = @id AND status = 'PENDENTE_VERIFICACAO';

-- name: RegistrarSenhaErrada :exec
UPDATE usuario
SET tentativas_senha = @tentativas_senha,
    senha_bloqueada_ate = sqlc.narg('senha_bloqueada_ate'),
    atualizado_em = now()
WHERE id = @id;

-- name: RegistrarLoginPorSenha :exec
-- O acerto zera a contagem (RN-008). O hash só muda quando os parâmetros subiram (RN-003).
UPDATE usuario
SET tentativas_senha = 0,
    senha_bloqueada_ate = NULL,
    senha_hash = coalesce(sqlc.narg('senha_hash_novo'), senha_hash),
    ultimo_login_em = now(),
    atualizado_em = now()
WHERE id = @id;

-- name: RegistrarLoginPorCodigo :exec
-- Entrar com código desfaz o bloqueio da senha (RN-008) e verifica o e-mail (RN-010).
UPDATE usuario
SET tentativas_senha = 0,
    senha_bloqueada_ate = NULL,
    email_verificado_em = coalesce(email_verificado_em, now()),
    ultimo_login_em = now(),
    atualizado_em = now()
WHERE id = @id;

-- name: DefinirSenha :exec
UPDATE usuario
SET senha_hash = @senha_hash, tentativas_senha = 0, senha_bloqueada_ate = NULL, atualizado_em = now()
WHERE id = @id;

-- name: DefinirPapel :exec
UPDATE usuario SET papel = @papel, atualizado_em = now() WHERE id = @id;

-- name: ApagarCadastrosPendentesVencidos :one
SELECT apagar_cadastros_pendentes_vencidos()::bigint AS quantidade;

-- name: CriarCodigo :exec
INSERT INTO codigo_verificacao (id, usuario_id, finalidade, codigo_hash, expira_em)
VALUES (@id, @usuario_id, @finalidade, @codigo_hash, @expira_em);

-- name: InvalidarCodigosVivos :exec
-- RN-005: pedir um código novo invalida o anterior da mesma finalidade.
UPDATE codigo_verificacao
SET invalidado_em = now()
WHERE usuario_id = @usuario_id AND finalidade = @finalidade
  AND usado_em IS NULL AND invalidado_em IS NULL;

-- name: BuscarCodigoMaisRecente :one
SELECT * FROM codigo_verificacao
WHERE usuario_id = @usuario_id AND finalidade = @finalidade
ORDER BY criado_em DESC, id DESC
LIMIT 1
FOR UPDATE;

-- name: RegistrarCodigoErrado :exec
UPDATE codigo_verificacao
SET tentativas = @tentativas, invalidado_em = sqlc.narg('invalidado_em')
WHERE id = @id;

-- name: MarcarCodigoUsado :exec
UPDATE codigo_verificacao SET usado_em = now() WHERE id = @id;

-- name: ApagarCodigosEncerrados :execrows
DELETE FROM codigo_verificacao
WHERE coalesce(usado_em, invalidado_em, expira_em) < @antes_de;

-- name: CriarSessao :exec
INSERT INTO sessao (
    id, usuario_id, refresh_hash, fingerprint_hash, aberta_por_codigo_em, expira_em, ip, user_agent
) VALUES (
    @id, @usuario_id, @refresh_hash, @fingerprint_hash, sqlc.narg('aberta_por_codigo_em'), @expira_em,
    sqlc.narg('ip'), sqlc.narg('user_agent')
);

-- name: BuscarSessaoPorID :one
SELECT * FROM sessao WHERE id = @id;

-- name: BuscarSessaoPorRefresh :one
SELECT * FROM sessao WHERE refresh_hash = @refresh_hash FOR UPDATE;

-- name: BuscarSessaoPorRefreshAnterior :one
SELECT * FROM sessao WHERE refresh_anterior_hash = @refresh_anterior_hash FOR UPDATE;

-- name: RodarRefresh :exec
-- RN-012: cada renovação troca o refresh e guarda o anterior, para reconhecer o reuso, e a
-- hora da troca, que vem do serviço para a janela de tolerância usar o mesmo relógio.
UPDATE sessao
SET refresh_anterior_hash = refresh_hash,
    refresh_hash = @refresh_hash_novo,
    refresh_trocado_em = @trocado_em,
    expira_em = @expira_em,
    ultimo_uso_em = now()
WHERE id = @id;

-- name: RevogarSessao :exec
UPDATE sessao
SET revogada_em = now(), motivo_revogacao = @motivo_revogacao
WHERE id = @id AND revogada_em IS NULL;

-- name: RevogarOutrasSessoes :execrows
-- RN-013: trocar ou redefinir a senha encerra todas as outras sessões da pessoa.
UPDATE sessao
SET revogada_em = now(), motivo_revogacao = @motivo_revogacao
WHERE usuario_id = @usuario_id AND id <> @sessao_atual_id AND revogada_em IS NULL;

-- name: EncerrarJanelaDeCodigo :exec
-- A troca de senha sem a atual vale uma vez (RN-009).
UPDATE sessao SET aberta_por_codigo_em = NULL WHERE id = @id;

-- name: ApagarSessoesEncerradas :execrows
DELETE FROM sessao
WHERE expira_em < @antes_de OR revogada_em < @antes_de;

-- name: RegistrarEventoAuditoria :exec
INSERT INTO evento_auditoria (id, entidade, entidade_id, acao, alteracoes, origem, usuario_id, request_id, ip)
VALUES (@id, @entidade, @entidade_id, @acao, @alteracoes, @origem, sqlc.narg('usuario_id'), sqlc.narg('request_id'), sqlc.narg('ip'));
