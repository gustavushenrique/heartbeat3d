-- Desfaz a 000015. Só para o desenvolvimento: as etiquetas, as embalagens e o remetente se perdem.
DELETE FROM email_saida WHERE tipo = 'PRONTO_PARA_RETIRADA';
ALTER TABLE email_saida DROP CONSTRAINT email_saida_tipo_check;
ALTER TABLE email_saida ADD CONSTRAINT email_saida_tipo_check CHECK (tipo IN (
    'CODIGO_CADASTRO', 'CODIGO_ACESSO', 'CONTA_EXISTENTE', 'SESSAO_SUSPEITA',
    'PEDIDO_CONFIRMADO', 'PEDIDO_ENVIADO', 'PAGAMENTO_EXPIRADO',
    'PAGAMENTO_APROVADO', 'PEDIDO_CANCELADO', 'ESTORNO_FEITO', 'PREVISAO_ATUALIZADA',
    'CHAMADO_RESPONDIDO', 'PRODUTO_DISPONIVEL',
    'ORCAMENTO_NOVO', 'ORCAMENTO_RECEBIDO'));
DROP TABLE pedido_rastreio;
DROP TABLE etiqueta;
DROP TABLE embalagem;
DROP TABLE configuracao_loja;
