-- Desfaz a 000014. Só para o desenvolvimento: a previsão de envio dos pedidos se perde.
DELETE FROM email_saida WHERE tipo = 'PREVISAO_ATUALIZADA';
ALTER TABLE email_saida DROP CONSTRAINT email_saida_tipo_check;
ALTER TABLE email_saida ADD CONSTRAINT email_saida_tipo_check CHECK (tipo IN (
    'CODIGO_CADASTRO', 'CODIGO_ACESSO', 'CONTA_EXISTENTE', 'SESSAO_SUSPEITA',
    'PEDIDO_CONFIRMADO', 'PEDIDO_ENVIADO', 'PAGAMENTO_EXPIRADO',
    'PAGAMENTO_APROVADO', 'PEDIDO_CANCELADO', 'ESTORNO_FEITO',
    'CHAMADO_RESPONDIDO', 'PRODUTO_DISPONIVEL',
    'ORCAMENTO_NOVO', 'ORCAMENTO_RECEBIDO'));
ALTER TABLE pedido DROP COLUMN nova_previsao_envio_em;
ALTER TABLE pedido DROP COLUMN envio_previsto_em;
