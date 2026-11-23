-- Pedidos no admin (módulo 9.1, RN-077): a data prevista de envio, calculada quando o pagamento é
-- confirmado, e a nova previsão que o admin informa quando o pedido atrasa.
ALTER TABLE pedido ADD COLUMN envio_previsto_em date NULL;
ALTER TABLE pedido ADD COLUMN nova_previsao_envio_em date NULL;

-- Os pedidos já pagos ganham a previsão pela mesma regra do código: a data do pagamento em
-- Brasília mais os dias de produção, contando só de segunda a sexta.
UPDATE pedido p SET envio_previsto_em = CASE
    WHEN p.dias_producao = 0 THEN (p.pago_em AT TIME ZONE 'America/Sao_Paulo')::date
    ELSE (
        SELECT dia::date
        FROM generate_series((p.pago_em AT TIME ZONE 'America/Sao_Paulo')::date + 1,
                             (p.pago_em AT TIME ZONE 'America/Sao_Paulo')::date + p.dias_producao * 2 + 7,
                             interval '1 day') AS dia
        WHERE extract(isodow FROM dia) < 6
        ORDER BY dia
        OFFSET p.dias_producao - 1 LIMIT 1)
    END
WHERE p.pago_em IS NOT NULL;

-- RN-077: o aviso da nova previsão ao cliente.
ALTER TABLE email_saida DROP CONSTRAINT email_saida_tipo_check;
ALTER TABLE email_saida ADD CONSTRAINT email_saida_tipo_check CHECK (tipo IN (
    'CODIGO_CADASTRO', 'CODIGO_ACESSO', 'CONTA_EXISTENTE', 'SESSAO_SUSPEITA',
    'PEDIDO_CONFIRMADO', 'PEDIDO_ENVIADO', 'PAGAMENTO_EXPIRADO',
    'PAGAMENTO_APROVADO', 'PEDIDO_CANCELADO', 'ESTORNO_FEITO', 'PREVISAO_ATUALIZADA',
    'CHAMADO_RESPONDIDO', 'PRODUTO_DISPONIVEL',
    'ORCAMENTO_NOVO', 'ORCAMENTO_RECEBIDO'));
