-- Fundação: extensões, trilha de auditoria e fila de saída de e-mails.

-- As extensões vêm antes de qualquer tabela que as use: citext para e-mail sem diferenciar
-- maiúscula (RN-001), unaccent e pg_trgm para a busca do catálogo.
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- O controle de versão das migrações é do dono. A aplicação não lê nem escreve nele.
REVOKE ALL ON schema_migrations FROM hb3d_app;

-- RN-140 a RN-143: trilha de auditoria, só de inclusão.
CREATE TABLE evento_auditoria (
    id          uuid        PRIMARY KEY,
    entidade    text        NOT NULL CHECK (char_length(entidade) BETWEEN 1 AND 60),
    entidade_id uuid        NOT NULL,
    acao        text        NOT NULL CHECK (acao IN ('CRIAR', 'ALTERAR', 'EXCLUIR', 'STATUS', 'ESTORNAR')),
    alteracoes  jsonb       NOT NULL DEFAULT '{}'::jsonb,
    origem      text        NOT NULL CHECK (origem IN ('ADMIN', 'CLIENTE', 'SISTEMA', 'WEBHOOK')),
    usuario_id  uuid        NULL,
    request_id  text        NULL,
    ip          inet        NULL,
    criado_em   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX evento_auditoria_entidade_idx ON evento_auditoria (entidade, entidade_id, criado_em DESC);
CREATE INDEX evento_auditoria_usuario_idx ON evento_auditoria (usuario_id, criado_em DESC);

-- RN-142: a aplicação inclui e lê. Não altera nem apaga evento.
REVOKE UPDATE ON evento_auditoria FROM hb3d_app;

-- RN-156: fila de saída. O e-mail é gravado na transação que o origina e enviado depois
-- pelo worker.
CREATE TABLE email_saida (
    id                   uuid        PRIMARY KEY,
    tipo                 text        NOT NULL CHECK (tipo IN (
                             'CODIGO_CADASTRO', 'CODIGO_ACESSO', 'SESSAO_SUSPEITA',
                             'PEDIDO_CONFIRMADO', 'PEDIDO_ENVIADO', 'PAGAMENTO_EXPIRADO',
                             'CHAMADO_RESPONDIDO', 'PRODUTO_DISPONIVEL',
                             'ORCAMENTO_NOVO', 'ORCAMENTO_RECEBIDO')),
    destinatario         citext      NOT NULL CHECK (char_length(destinatario) BETWEEN 3 AND 254),
    assunto              text        NOT NULL CHECK (char_length(assunto) BETWEEN 1 AND 200),
    corpo_texto          text        NOT NULL,
    corpo_html           text        NOT NULL,
    referencia_tipo      text        NULL,
    referencia_id        uuid        NULL,
    situacao             text        NOT NULL DEFAULT 'PENDENTE'
                             CHECK (situacao IN ('PENDENTE', 'ENVIANDO', 'ENVIADO', 'FALHOU')),
    tentativas           integer     NOT NULL DEFAULT 0 CHECK (tentativas BETWEEN 0 AND 5),
    proxima_tentativa_em timestamptz NOT NULL DEFAULT now(),
    ultimo_erro          text        NULL,
    enviado_em           timestamptz NULL,
    criado_em            timestamptz NOT NULL DEFAULT now(),
    atualizado_em        timestamptz NOT NULL DEFAULT now(),
    -- A referência vem inteira ou não vem.
    CHECK ((referencia_tipo IS NULL) = (referencia_id IS NULL))
);

-- O worker só procura o que ainda tem trabalho a fazer.
CREATE INDEX email_saida_fila_idx ON email_saida (situacao, proxima_tentativa_em)
    WHERE situacao IN ('PENDENTE', 'ENVIANDO');

-- Exceção à regra de não apagar: o worker remove os e-mails já enviados, porque o de código
-- leva o código em claro no corpo (docs/features/emails.md).
GRANT DELETE ON email_saida TO hb3d_app;
