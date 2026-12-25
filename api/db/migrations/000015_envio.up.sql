-- Envio (módulo 9.2): o remetente da etiqueta na configuração da loja (RN-176), as embalagens que o
-- admin escolhe ao gerar a etiqueta (RN-177), a etiqueta comprada no Melhor Envio (RN-162) e os
-- eventos do rastreio (RN-163).

-- Uma linha só: a configuração é da loja, não de alguém. Os campos ficam nulos até o admin salvar
-- a primeira vez, e a etiqueta não sai enquanto o remetente estiver incompleto.
CREATE TABLE configuracao_loja (
    id                    smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    remetente_nome        text        NULL CHECK (char_length(remetente_nome) BETWEEN 3 AND 100),
    remetente_cpf         text        NULL CHECK (remetente_cpf ~ '^[0-9]{11}$'),
    remetente_telefone    text        NULL CHECK (remetente_telefone ~ '^[0-9]{10,11}$'),
    remetente_email       text        NULL CHECK (char_length(remetente_email) BETWEEN 5 AND 254),
    remetente_cep         text        NULL CHECK (remetente_cep ~ '^[0-9]{8}$'),
    remetente_logradouro  text        NULL CHECK (char_length(remetente_logradouro) BETWEEN 2 AND 120),
    remetente_numero      text        NULL CHECK (char_length(remetente_numero) BETWEEN 1 AND 20),
    remetente_complemento text        NULL CHECK (char_length(remetente_complemento) <= 60),
    remetente_bairro      text        NULL CHECK (char_length(remetente_bairro) BETWEEN 2 AND 80),
    remetente_cidade      text        NULL CHECK (char_length(remetente_cidade) BETWEEN 2 AND 80),
    remetente_uf          text        NULL CHECK (remetente_uf ~ '^[A-Z]{2}$'),
    atualizado_em         timestamptz NOT NULL DEFAULT now()
);
INSERT INTO configuracao_loja (id) VALUES (1);

-- RN-177: as caixas que a loja usa. Medidas internas em milímetros e o peso da caixa vazia.
CREATE TABLE embalagem (
    id              uuid        PRIMARY KEY,
    nome            text        NOT NULL CHECK (char_length(nome) BETWEEN 2 AND 60),
    largura_mm      integer     NOT NULL CHECK (largura_mm BETWEEN 1 AND 2000),
    altura_mm       integer     NOT NULL CHECK (altura_mm BETWEEN 1 AND 2000),
    profundidade_mm integer     NOT NULL CHECK (profundidade_mm BETWEEN 1 AND 2000),
    peso_g          integer     NOT NULL CHECK (peso_g BETWEEN 0 AND 30000),
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz NOT NULL DEFAULT now(),
    excluido_em     timestamptz NULL
);
CREATE UNIQUE INDEX embalagem_nome_uq ON embalagem (lower(nome)) WHERE excluido_em IS NULL;

-- RN-162: uma etiqueta por pedido. A situação acompanha os passos no Melhor Envio, para gerar de
-- novo continuar de onde parou sem comprar outra. A caixa e o peso são cópia (RN-075, RN-177).
CREATE TABLE etiqueta (
    id              uuid        PRIMARY KEY,
    pedido_id       uuid        NOT NULL UNIQUE REFERENCES pedido (id),
    situacao        text        NOT NULL CHECK (situacao IN ('NO_CARRINHO', 'PAGA', 'GERADA')),
    envio_id        text        NOT NULL CHECK (char_length(envio_id) BETWEEN 1 AND 100),
    protocolo       text        NULL CHECK (char_length(protocolo) BETWEEN 1 AND 60),
    codigo_rastreio text        NULL CHECK (char_length(codigo_rastreio) BETWEEN 1 AND 60),
    custo_centavos  bigint      NULL CHECK (custo_centavos >= 0),
    embalagem_nome  text        NOT NULL,
    largura_mm      integer     NOT NULL CHECK (largura_mm > 0),
    altura_mm       integer     NOT NULL CHECK (altura_mm > 0),
    profundidade_mm integer     NOT NULL CHECK (profundidade_mm > 0),
    peso_conteudo_g integer     NOT NULL CHECK (peso_conteudo_g > 0),
    peso_total_g    integer     NOT NULL CHECK (peso_total_g >= peso_conteudo_g),
    criado_por      uuid        NOT NULL REFERENCES usuario (id),
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz NOT NULL DEFAULT now(),

    -- RN-094: a etiqueta gerada tem o código de rastreio.
    CHECK (situacao <> 'GERADA' OR codigo_rastreio IS NOT NULL)
);

-- RN-163: os eventos da entrega, só de inclusão. A chave única deixa a consulta repetida do worker
-- sem efeito.
CREATE TABLE pedido_rastreio (
    id          uuid        PRIMARY KEY,
    pedido_id   uuid        NOT NULL REFERENCES pedido (id),
    evento      text        NOT NULL CHECK (evento IN ('GERADA', 'POSTADA', 'ENTREGUE')),
    ocorrido_em timestamptz NOT NULL,
    criado_em   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (pedido_id, evento)
);
REVOKE UPDATE ON pedido_rastreio FROM hb3d_app;

-- RN-164: o aviso de pronto para retirada.
ALTER TABLE email_saida DROP CONSTRAINT email_saida_tipo_check;
ALTER TABLE email_saida ADD CONSTRAINT email_saida_tipo_check CHECK (tipo IN (
    'CODIGO_CADASTRO', 'CODIGO_ACESSO', 'CONTA_EXISTENTE', 'SESSAO_SUSPEITA',
    'PEDIDO_CONFIRMADO', 'PEDIDO_ENVIADO', 'PAGAMENTO_EXPIRADO',
    'PAGAMENTO_APROVADO', 'PEDIDO_CANCELADO', 'ESTORNO_FEITO', 'PREVISAO_ATUALIZADA',
    'PRONTO_PARA_RETIRADA',
    'CHAMADO_RESPONDIDO', 'PRODUTO_DISPONIVEL',
    'ORCAMENTO_NOVO', 'ORCAMENTO_RECEBIDO'));
