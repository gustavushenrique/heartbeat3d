-- Módulo 1 (acesso): usuário, código de verificação e sessão (docs/features/acesso.md).

-- RN-001 a RN-010. Cliente e admin são o mesmo registro, com papel diferente (RN-014).
CREATE TABLE usuario (
    id                  uuid        PRIMARY KEY,
    nome                text        NOT NULL CHECK (char_length(nome) BETWEEN 3 AND 120),
    -- citext: a unicidade não diferencia maiúscula de minúscula (RN-001).
    email               citext      NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254 AND email = btrim(email)),
    cpf                 text        NULL CHECK (cpf ~ '^[0-9]{11}$'),
    -- Nulo é estado válido: conta criada numa compra ainda não tem senha (RN-010).
    senha_hash          text        NULL,
    papel               text        NOT NULL DEFAULT 'CLIENTE' CHECK (papel IN ('CLIENTE', 'ADMIN')),
    status              text        NOT NULL CHECK (status IN ('PENDENTE_VERIFICACAO', 'ATIVO', 'BLOQUEADO')),
    email_verificado_em timestamptz NULL,
    tentativas_senha    integer     NOT NULL DEFAULT 0 CHECK (tentativas_senha BETWEEN 0 AND 5),
    senha_bloqueada_ate timestamptz NULL,
    origem              text        NOT NULL CHECK (origem IN ('CADASTRO', 'CHECKOUT')),
    ultimo_login_em     timestamptz NULL,
    criado_em           timestamptz NOT NULL DEFAULT now(),
    atualizado_em       timestamptz NOT NULL DEFAULT now(),
    excluido_em         timestamptz NULL
);

CREATE UNIQUE INDEX usuario_email_uq ON usuario (email) WHERE excluido_em IS NULL;
-- Primeira compra por CPF (RN-064).
CREATE INDEX usuario_cpf_idx ON usuario (cpf) WHERE cpf IS NOT NULL;
-- A rotina que apaga cadastros não verificados procura só os pendentes.
CREATE INDEX usuario_pendente_idx ON usuario (criado_em) WHERE status = 'PENDENTE_VERIFICACAO';

-- RN-005: código de 6 dígitos, guardado como HMAC com o pepper.
CREATE TABLE codigo_verificacao (
    id            uuid        PRIMARY KEY,
    usuario_id    uuid        NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
    finalidade    text        NOT NULL CHECK (finalidade IN ('CADASTRO', 'ACESSO', 'TROCA_EMAIL')),
    codigo_hash   text        NOT NULL,
    tentativas    integer     NOT NULL DEFAULT 0 CHECK (tentativas BETWEEN 0 AND 5),
    expira_em     timestamptz NOT NULL,
    usado_em      timestamptz NULL,
    invalidado_em timestamptz NULL,
    criado_em     timestamptz NOT NULL DEFAULT now()
);

-- Um código vivo por pessoa e finalidade: pedir outro invalida o anterior (RN-005).
CREATE UNIQUE INDEX codigo_verificacao_vivo_uq ON codigo_verificacao (usuario_id, finalidade)
    WHERE usado_em IS NULL AND invalidado_em IS NULL;
CREATE INDEX codigo_verificacao_recente_idx ON codigo_verificacao (usuario_id, finalidade, criado_em DESC);

-- RN-011 a RN-013: a sessão vive no banco. Nenhuma credencial fica em claro.
CREATE TABLE sessao (
    id                    uuid        PRIMARY KEY,
    usuario_id            uuid        NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
    refresh_hash          text        NOT NULL,
    refresh_anterior_hash text        NULL,
    fingerprint_hash      text        NOT NULL,
    aberta_por_codigo_em  timestamptz NULL,
    expira_em             timestamptz NOT NULL,
    revogada_em           timestamptz NULL,
    motivo_revogacao      text        NULL CHECK (motivo_revogacao IN (
                              'LOGOUT', 'SENHA_ALTERADA', 'SENHA_REDEFINIDA', 'REUSO_DE_REFRESH', 'ADMIN')),
    ip                    inet        NULL,
    user_agent            text        NULL CHECK (char_length(user_agent) <= 400),
    criado_em             timestamptz NOT NULL DEFAULT now(),
    ultimo_uso_em         timestamptz NOT NULL DEFAULT now(),
    -- Revogação tem data e motivo, ou não tem nenhum dos dois.
    CHECK ((revogada_em IS NULL) = (motivo_revogacao IS NULL))
);

CREATE UNIQUE INDEX sessao_refresh_uq ON sessao (refresh_hash);
-- O refresh que acabou de ser trocado e reaparece indica roubo (RN-012): a busca é por ele.
CREATE INDEX sessao_refresh_anterior_idx ON sessao (refresh_anterior_hash) WHERE refresh_anterior_hash IS NOT NULL;
CREATE INDEX sessao_usuario_idx ON sessao (usuario_id) WHERE revogada_em IS NULL;

-- Exceções à regra de não apagar: o worker remove códigos e sessões que já não servem, para
-- as tabelas não crescerem sem teto (docs/base/stack.md).
GRANT DELETE ON codigo_verificacao, sessao TO hb3d_app;

-- O cadastro que não foi verificado em 7 dias é apagado, para um e-mail digitado errado não
-- travar o cadastro do dono dele. A aplicação não tem DELETE em usuario: a função roda como
-- o dono e só apaga esse caso, com o prazo fixo aqui dentro.
CREATE FUNCTION apagar_cadastros_pendentes_vencidos() RETURNS bigint
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    WITH apagados AS (
        DELETE FROM usuario
        WHERE status = 'PENDENTE_VERIFICACAO'
          AND email_verificado_em IS NULL
          AND criado_em < now() - interval '7 days'
        RETURNING 1
    )
    SELECT count(*) FROM apagados;
$$;

REVOKE ALL ON FUNCTION apagar_cadastros_pendentes_vencidos() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION apagar_cadastros_pendentes_vencidos() TO hb3d_app;

-- E-mail novo: aviso para quem tentou se cadastrar com um e-mail que já tem conta. O cadastro
-- responde igual nos dois casos (RN-006), e é o e-mail que conta a diferença ao dono.
ALTER TABLE email_saida DROP CONSTRAINT email_saida_tipo_check;
ALTER TABLE email_saida ADD CONSTRAINT email_saida_tipo_check CHECK (tipo IN (
    'CODIGO_CADASTRO', 'CODIGO_ACESSO', 'CONTA_EXISTENTE', 'SESSAO_SUSPEITA',
    'PEDIDO_CONFIRMADO', 'PEDIDO_ENVIADO', 'PAGAMENTO_EXPIRADO',
    'CHAMADO_RESPONDIDO', 'PRODUTO_DISPONIVEL',
    'ORCAMENTO_NOVO', 'ORCAMENTO_RECEBIDO'));
