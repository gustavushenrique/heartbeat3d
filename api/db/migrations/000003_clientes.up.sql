-- Módulo 2 (dados do cliente): telefones e endereços (docs/features/clientes.md).
-- São tabelas, e não colunas de usuario: a pessoa tem vários de cada, com um principal.

-- RN-021: celular (11 dígitos, 9 depois do DDD) ou fixo (10 dígitos, de 2 a 5 depois do DDD).
CREATE TABLE telefone (
    id            uuid        PRIMARY KEY,
    usuario_id    uuid        NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
    numero        text        NOT NULL CHECK (numero ~ '^[1-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$'),
    rotulo        text        NOT NULL CHECK (char_length(rotulo) BETWEEN 1 AND 30),
    whatsapp      boolean     NOT NULL DEFAULT false,
    principal     boolean     NOT NULL DEFAULT false,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    excluido_em   timestamptz NULL,
    -- Telefone excluído não é o principal de ninguém.
    CHECK (NOT (principal AND excluido_em IS NOT NULL))
);

-- RN-023: no máximo um principal por pessoa. Que exista um quando a lista não está vazia é
-- garantido pelo serviço, na mesma transação.
CREATE UNIQUE INDEX telefone_principal_uq ON telefone (usuario_id) WHERE principal AND excluido_em IS NULL;
CREATE INDEX telefone_usuario_idx ON telefone (usuario_id) WHERE excluido_em IS NULL;

-- RN-022: CEP, rua, número, bairro, cidade e UF válida. Complemento é opcional.
CREATE TABLE endereco (
    id            uuid        PRIMARY KEY,
    usuario_id    uuid        NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
    rotulo        text        NOT NULL CHECK (char_length(rotulo) BETWEEN 1 AND 30),
    destinatario  text        NOT NULL CHECK (char_length(destinatario) BETWEEN 1 AND 120),
    cep           text        NOT NULL CHECK (cep ~ '^[0-9]{8}$'),
    logradouro    text        NOT NULL CHECK (char_length(logradouro) BETWEEN 1 AND 160),
    -- Texto: "s/n", "120-A".
    numero        text        NOT NULL CHECK (char_length(numero) BETWEEN 1 AND 20),
    complemento   text        NULL CHECK (char_length(complemento) BETWEEN 1 AND 80),
    bairro        text        NOT NULL CHECK (char_length(bairro) BETWEEN 1 AND 80),
    cidade        text        NOT NULL CHECK (char_length(cidade) BETWEEN 1 AND 80),
    uf            text        NOT NULL CHECK (uf IN (
                      'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
                      'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO')),
    principal     boolean     NOT NULL DEFAULT false,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    excluido_em   timestamptz NULL,
    CHECK (NOT (principal AND excluido_em IS NOT NULL))
);

CREATE UNIQUE INDEX endereco_principal_uq ON endereco (usuario_id) WHERE principal AND excluido_em IS NULL;
CREATE INDEX endereco_usuario_idx ON endereco (usuario_id) WHERE excluido_em IS NULL;
