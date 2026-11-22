-- Pagamento pelo Mercado Pago (módulo 8, RN-080 a RN-089). O gateway é a fonte da verdade: estas
-- tabelas guardam o que a loja pediu, o que o gateway respondeu e cada aviso recebido, para o
-- pedido nunca mudar sem rastro e para o painel financeiro ler a taxa real (módulo 11).

-- RN-080: só Pix e cartão. O boleto saiu antes de existir pedido com ele.
ALTER TABLE pedido DROP CONSTRAINT pedido_forma_pagamento_check;
ALTER TABLE pedido ADD CONSTRAINT pedido_forma_pagamento_check CHECK (forma_pagamento IN ('PIX', 'CARTAO'));

-- RN-082: o prazo para pagar é do pedido, definido na criação (Pix 15 minutos, cartão 1 hora). O
-- Pix gerado vence no mesmo instante, e a reserva do cupom também. Pedido criado antes desta
-- migração ganha 1 hora a partir da criação, o prazo mais longo, para a faxina tratá-lo igual.
ALTER TABLE pedido ADD COLUMN pagamento_expira_em timestamptz NULL;
UPDATE pedido SET pagamento_expira_em = criado_em + interval '1 hour';
ALTER TABLE pedido ALTER COLUMN pagamento_expira_em SET NOT NULL;

-- RN-081: quando o webhook confirmou o pagamento. Nulo enquanto não pago.
ALTER TABLE pedido ADD COLUMN pago_em timestamptz NULL;

-- RN-086 e RN-083: a parte do desconto do Pix em cada item, como a do cupom. É cópia (RN-075):
-- o estorno parcial sugere o valor pago por item sem recalcular com um percentual que pode ter
-- mudado depois da compra. A soma dos itens é o pedido.desconto_pagamento_centavos.
ALTER TABLE pedido_item ADD COLUMN desconto_pagamento_centavos bigint NOT NULL DEFAULT 0
    CHECK (desconto_pagamento_centavos >= 0);

-- A rotina de expiração procura só os pedidos que ainda esperam pagamento.
CREATE INDEX pedido_pagamento_expira_idx ON pedido (pagamento_expira_em) WHERE status = 'AGUARDANDO_PAGAMENTO';

-- RN-069 e RN-082: a reserva do cupom vence com o prazo do pedido. Resolve o TODO(decisão) da
-- migração 000010.
UPDATE cupom_uso u SET reservado_ate = p.pagamento_expira_em
FROM pedido p WHERE p.id = u.pedido_id AND u.situacao = 'RESERVADO';

-- Cada tentativa de cobrança. O cartão recusado pode ser tentado de novo dentro do prazo (RN-082),
-- e cada tentativa é uma linha.
CREATE TABLE pagamento (
    id                     uuid        PRIMARY KEY,
    pedido_id              uuid        NOT NULL REFERENCES pedido (id),
    forma                  text        NOT NULL CHECK (forma IN ('PIX', 'CARTAO')),
    gateway                text        NOT NULL CHECK (gateway IN ('MERCADOPAGO')),
    gateway_order_id       text        NOT NULL CHECK (char_length(gateway_order_id) BETWEEN 1 AND 100),
    gateway_pagamento_id   text        NULL CHECK (char_length(gateway_pagamento_id) BETWEEN 1 AND 100),
    situacao               text        NOT NULL CHECK (situacao IN (
        'PENDENTE', 'APROVADO', 'RECUSADO', 'EXPIRADO', 'CANCELADO', 'ESTORNADO', 'ESTORNADO_PARCIAL')),
    -- O motivo que o gateway deu (ex.: saldo insuficiente), para a tela e o suporte.
    situacao_detalhe       text        NULL CHECK (char_length(situacao_detalhe) <= 200),
    valor_centavos         bigint      NOT NULL CHECK (valor_centavos > 0),
    -- RN-085: até 5x. Nulo no Pix.
    parcelas               integer     NULL CHECK (parcelas BETWEEN 1 AND 5),
    -- O que o cliente pagou com os juros do parcelamento (4x e 5x, por exemplo); igual ao valor
    -- quando é sem juros.
    valor_cliente_centavos bigint      NULL CHECK (valor_cliente_centavos > 0),
    -- Os valores do gateway, gravados como vieram: base do custo de transação (módulo 11).
    taxa_centavos          bigint      NULL CHECK (taxa_centavos >= 0),
    liquido_centavos       bigint      NULL CHECK (liquido_centavos >= 0),
    pix_copia_cola         text        NULL,
    pix_qr_base64          text        NULL,
    expira_em              timestamptz NULL,
    aprovado_em            timestamptz NULL,
    -- Enviada ao gateway (X-Idempotency-Key): repetir a chamada não cria outra cobrança.
    chave_idempotencia     uuid        NOT NULL UNIQUE,
    criado_em              timestamptz NOT NULL DEFAULT now(),
    atualizado_em          timestamptz NOT NULL DEFAULT now(),

    CHECK ((forma = 'CARTAO') = (parcelas IS NOT NULL)),
    CHECK (forma = 'PIX' OR (pix_copia_cola IS NULL AND pix_qr_base64 IS NULL)),
    CHECK ((situacao IN ('APROVADO', 'ESTORNADO', 'ESTORNADO_PARCIAL')) = (aprovado_em IS NOT NULL))
);

CREATE UNIQUE INDEX pagamento_gateway_order_uq ON pagamento (gateway, gateway_order_id);
CREATE INDEX pagamento_pedido_idx ON pagamento (pedido_id, criado_em);
-- No máximo uma cobrança pendente e um pagamento aprovado por pedido: dois cliques ou dois
-- avisos simultâneos nunca cobram duas vezes. O pagamento que chega depois de outro (Pix pago com
-- o pedido já cancelado, ou em duplicidade) é estornado sozinho e fica como ESTORNADO, fora do
-- índice.
CREATE UNIQUE INDEX pagamento_pendente_uq ON pagamento (pedido_id) WHERE situacao = 'PENDENTE';
CREATE UNIQUE INDEX pagamento_aprovado_uq ON pagamento (pedido_id) WHERE situacao IN ('APROVADO', 'ESTORNADO_PARCIAL');

-- RN-083, RN-087 e RN-088: cada devolução, pelo gateway ou manual.
CREATE TABLE estorno (
    id                      uuid        PRIMARY KEY,
    pagamento_id            uuid        NOT NULL REFERENCES pagamento (id),
    valor_centavos          bigint      NOT NULL CHECK (valor_centavos > 0),
    inclui_frete            boolean     NOT NULL DEFAULT false,
    motivo                  text        NOT NULL CHECK (char_length(motivo) BETWEEN 3 AND 500),
    -- CLIENTE é o cancelamento pela página do pedido; SISTEMA, o Pix pago com o pedido já cancelado.
    origem                  text        NOT NULL CHECK (origem IN ('ADMIN', 'CLIENTE', 'SISTEMA')),
    usuario_id              uuid        NULL REFERENCES usuario (id),
    situacao                text        NOT NULL CHECK (situacao IN ('SOLICITADO', 'CONCLUIDO', 'FALHOU', 'MANUAL')),
    gateway_id              text        NULL CHECK (char_length(gateway_id) BETWEEN 1 AND 100),
    -- Se o gateway devolver parte da taxa (PT-065).
    taxa_devolvida_centavos bigint      NULL CHECK (taxa_devolvida_centavos >= 0),
    -- Estorno manual: como o dinheiro foi devolvido por fora.
    comprovante             text        NULL CHECK (char_length(comprovante) BETWEEN 3 AND 500),
    chave_idempotencia      uuid        NOT NULL UNIQUE,
    criado_em               timestamptz NOT NULL DEFAULT now(),
    atualizado_em           timestamptz NOT NULL DEFAULT now(),

    CHECK ((situacao = 'MANUAL') = (comprovante IS NOT NULL)),
    CHECK (origem = 'SISTEMA' OR usuario_id IS NOT NULL)
);

CREATE INDEX estorno_pagamento_idx ON estorno (pagamento_id);

-- RN-081: cada aviso do gateway, gravado antes de processar. A chave única descarta o repetido;
-- o que falhou fica para a nova tentativa.
CREATE TABLE evento_pagamento (
    id            uuid        PRIMARY KEY,
    gateway       text        NOT NULL CHECK (gateway IN ('MERCADOPAGO')),
    evento_id     text        NOT NULL CHECK (char_length(evento_id) BETWEEN 1 AND 200),
    tipo          text        NOT NULL CHECK (char_length(tipo) BETWEEN 1 AND 60),
    -- A order ou a contestação de que o aviso fala.
    recurso_id    text        NOT NULL CHECK (char_length(recurso_id) BETWEEN 1 AND 100),
    -- O corpo como chegou. O aviso do gateway não traz dado de cartão (RN-084).
    payload       jsonb       NOT NULL,
    processado_em timestamptz NULL,
    tentativas    integer     NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
    erro          text        NULL,
    criado_em     timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX evento_pagamento_uq ON evento_pagamento (gateway, evento_id);
-- A nova tentativa procura os eventos ainda não processados.
CREATE INDEX evento_pagamento_pendente_idx ON evento_pagamento (criado_em) WHERE processado_em IS NULL;

-- Os e-mails do pagamento (RN-081, RN-083, RN-087). O PAGAMENTO_EXPIRADO já existia (RN-082).
ALTER TABLE email_saida DROP CONSTRAINT email_saida_tipo_check;
ALTER TABLE email_saida ADD CONSTRAINT email_saida_tipo_check CHECK (tipo IN (
    'CODIGO_CADASTRO', 'CODIGO_ACESSO', 'CONTA_EXISTENTE', 'SESSAO_SUSPEITA',
    'PEDIDO_CONFIRMADO', 'PEDIDO_ENVIADO', 'PAGAMENTO_EXPIRADO',
    'PAGAMENTO_APROVADO', 'PEDIDO_CANCELADO', 'ESTORNO_FEITO',
    'CHAMADO_RESPONDIDO', 'PRODUTO_DISPONIVEL',
    'ORCAMENTO_NOVO', 'ORCAMENTO_RECEBIDO'));
