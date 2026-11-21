-- Módulo 7.1 (pedido). O pedido sai do mock: guarda cópia do que foi vendido (RN-075), nasce de
-- uma cotação de frete do servidor (RN-160) e não se repete por clique duplo (RN-079).

-- RN-076: número sequencial sem buraco. Uma sequência do Postgres pula número quando a transação
-- desfaz; o contador numa linha só, atualizado dentro da transação do pedido, desfaz junto.
CREATE TABLE pedido_contador (
    id     smallint PRIMARY KEY CHECK (id = 1),
    ultimo bigint   NOT NULL CHECK (ultimo >= 0)
);
INSERT INTO pedido_contador (id, ultimo) VALUES (1, 0);

CREATE TABLE pedido (
    id                          uuid        PRIMARY KEY,
    numero                      bigint      NOT NULL CHECK (numero > 0),
    usuario_id                  uuid        NOT NULL REFERENCES usuario (id),
    status                      text        NOT NULL CHECK (status IN (
        'AGUARDANDO_PAGAMENTO', 'PAGO', 'NA_FILA', 'IMPRIMINDO', 'AGUARDANDO_POSTAGEM',
        'AGUARDANDO_RETIRADA', 'ENVIADO', 'ENTREGUE', 'CANCELADO')),

    -- Cópia do checkout (RN-075): mudar a conta depois não muda o pedido.
    cliente_nome                text        NOT NULL CHECK (char_length(cliente_nome) BETWEEN 3 AND 120),
    cliente_email               citext      NOT NULL CHECK (char_length(cliente_email) BETWEEN 3 AND 254),
    cliente_cpf                 text        NOT NULL CHECK (cliente_cpf ~ '^[0-9]{11}$'),
    cliente_telefone            text        NOT NULL CHECK (cliente_telefone ~ '^[0-9]{10,11}$'),
    -- PN-032: o CPF do checkout já é de outra conta. O pedido fica com a conta do e-mail, e o
    -- admin vê a marca para conferir.
    cpf_em_outra_conta          boolean     NOT NULL DEFAULT false,

    -- Endereço copiado, e não ligado ao cadastro: o cliente pode mudá-lo depois. Nulo na retirada.
    entrega_destinatario        text        NULL,
    entrega_cep                 text        NULL CHECK (entrega_cep ~ '^[0-9]{8}$'),
    entrega_logradouro          text        NULL,
    entrega_numero              text        NULL,
    entrega_complemento         text        NULL,
    entrega_bairro              text        NULL,
    entrega_cidade              text        NULL,
    entrega_uf                  text        NULL CHECK (entrega_uf ~ '^[A-Z]{2}$'),

    -- RN-160 e RN-079: o frete é o da cotação, e uma cotação vira no máximo um pedido. Sem chave
    -- estrangeira: o worker apaga a cotação vencida, e o pedido guarda a cópia do que importa.
    cotacao_id                  uuid        NOT NULL,
    frete_opcao_id              text        NOT NULL,
    frete_servico               text        NOT NULL CHECK (frete_servico IN ('ENTREGA', 'RETIRADA')),
    frete_transportadora        text        NOT NULL DEFAULT '',
    frete_nome                  text        NOT NULL,
    frete_prazo_dias            integer     NULL CHECK (frete_prazo_dias >= 0),

    subtotal_centavos           bigint      NOT NULL CHECK (subtotal_centavos >= 0),
    desconto_centavos           bigint      NOT NULL DEFAULT 0 CHECK (desconto_centavos >= 0),
    desconto_pagamento_centavos bigint      NOT NULL DEFAULT 0 CHECK (desconto_pagamento_centavos >= 0),
    frete_centavos              bigint      NOT NULL CHECK (frete_centavos >= 0),
    embrulho_centavos           bigint      NOT NULL DEFAULT 0 CHECK (embrulho_centavos >= 0),
    total_centavos              bigint      NOT NULL CHECK (total_centavos >= 0),
    forma_pagamento             text        NOT NULL CHECK (forma_pagamento IN ('PIX', 'CARTAO', 'BOLETO')),
    -- O maior prazo de produção entre os itens, para a previsão de envio no pagamento (RN-091).
    dias_producao               integer     NOT NULL CHECK (dias_producao >= 0),

    presente                    boolean     NOT NULL DEFAULT false,
    presente_mensagem           text        NULL CHECK (char_length(presente_mensagem) BETWEEN 1 AND 200),
    presente_embrulho           boolean     NOT NULL DEFAULT false,

    -- RN-165: quando o cliente confirmou que conferiu o texto personalizado. Nulo sem texto.
    texto_conferido_em          timestamptz NULL,

    -- RN-079: a mesma chave devolve o mesmo pedido; o hash da requisição recusa a mesma chave
    -- com outro conteúdo.
    chave_idempotencia          uuid        NOT NULL,
    requisicao_hash             text        NOT NULL CHECK (char_length(requisicao_hash) = 64),

    criado_em                   timestamptz NOT NULL DEFAULT now(),
    atualizado_em               timestamptz NOT NULL DEFAULT now(),

    CHECK (total_centavos = subtotal_centavos - desconto_centavos - desconto_pagamento_centavos + frete_centavos + embrulho_centavos),
    CHECK (frete_servico = 'RETIRADA' OR (entrega_destinatario IS NOT NULL AND entrega_cep IS NOT NULL
        AND entrega_logradouro IS NOT NULL AND entrega_numero IS NOT NULL AND entrega_bairro IS NOT NULL
        AND entrega_cidade IS NOT NULL AND entrega_uf IS NOT NULL)),
    CHECK (presente OR (presente_mensagem IS NULL AND NOT presente_embrulho))
);

CREATE UNIQUE INDEX pedido_numero_uq ON pedido (numero);
CREATE UNIQUE INDEX pedido_chave_idempotencia_uq ON pedido (chave_idempotencia);
CREATE UNIQUE INDEX pedido_cotacao_uq ON pedido (cotacao_id);
CREATE INDEX pedido_usuario_idx ON pedido (usuario_id, criado_em DESC);
CREATE INDEX pedido_status_idx ON pedido (status, criado_em);
-- Primeira compra e limite de cupom por CPF (RN-063, RN-064), e a trava do CPF (RN-020).
CREATE INDEX pedido_cpf_idx ON pedido (cliente_cpf);

-- O item é cópia do que foi vendido (RN-075). As chaves para produto, opção e kit servem a
-- relatório; a tela lê só a cópia.
CREATE TABLE pedido_item (
    id                      uuid        PRIMARY KEY,
    pedido_id               uuid        NOT NULL REFERENCES pedido (id),
    ordem                   integer     NOT NULL CHECK (ordem >= 0),
    tipo                    text        NOT NULL CHECK (tipo IN ('PRODUTO', 'KIT', 'PLACA_MONTADA')),
    produto_opcao_id        uuid        NULL REFERENCES produto_opcao (id),
    kit_id                  uuid        NULL REFERENCES kit (id),
    titulo                  text        NOT NULL,
    descricao               text        NOT NULL DEFAULT '',
    material                text        NULL,
    paleta                  text        NULL,
    texto_personalizado     text        NULL,
    -- Cores, linhas, formato, a regra do texto do produto e a composição do kit.
    detalhe                 jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(detalhe) = 'object'),
    quantidade              integer     NOT NULL CHECK (quantidade BETWEEN 1 AND 99),
    preco_unitario_centavos bigint      NOT NULL CHECK (preco_unitario_centavos >= 0),
    desconto_centavos       bigint      NOT NULL DEFAULT 0 CHECK (desconto_centavos >= 0),
    total_centavos          bigint      NOT NULL CHECK (total_centavos >= 0),
    dias_producao           integer     NOT NULL CHECK (dias_producao >= 0),
    -- RN-075: a última correção do texto pelo cliente, que o admin vê marcada.
    texto_corrigido_em      timestamptz NULL,
    criado_em               timestamptz NOT NULL DEFAULT now(),
    atualizado_em           timestamptz NOT NULL DEFAULT now(),
    CHECK (total_centavos = preco_unitario_centavos * quantidade - desconto_centavos),
    CHECK ((tipo = 'PRODUTO') = (produto_opcao_id IS NOT NULL)),
    CHECK ((tipo = 'KIT') = (kit_id IS NOT NULL))
);

CREATE UNIQUE INDEX pedido_item_ordem_uq ON pedido_item (pedido_id, ordem);

-- A linha do tempo do pedido: cada mudança de status e cada correção de texto. Só inclusão.
CREATE TABLE pedido_historico (
    id              uuid        PRIMARY KEY,
    pedido_id       uuid        NOT NULL REFERENCES pedido (id),
    status_anterior text        NULL,
    status_novo     text        NOT NULL,
    origem          text        NOT NULL CHECK (origem IN ('CLIENTE', 'ADMIN', 'WEBHOOK', 'SISTEMA')),
    usuario_id      uuid        NULL REFERENCES usuario (id),
    observacao      text        NULL,
    criado_em       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pedido_historico_pedido_idx ON pedido_historico (pedido_id, criado_em);

-- O histórico é trilha: a aplicação inclui e lê, nunca altera.
REVOKE UPDATE ON pedido_historico FROM hb3d_app;
