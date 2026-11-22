-- Desfaz a 000013. Apaga os pagamentos, os estornos e os avisos do gateway: só para o
-- desenvolvimento, porque o registro do que foi cobrado se perde.
DELETE FROM email_saida WHERE tipo IN ('PAGAMENTO_APROVADO', 'PEDIDO_CANCELADO', 'ESTORNO_FEITO');
ALTER TABLE email_saida DROP CONSTRAINT email_saida_tipo_check;
ALTER TABLE email_saida ADD CONSTRAINT email_saida_tipo_check CHECK (tipo IN (
    'CODIGO_CADASTRO', 'CODIGO_ACESSO', 'CONTA_EXISTENTE', 'SESSAO_SUSPEITA',
    'PEDIDO_CONFIRMADO', 'PEDIDO_ENVIADO', 'PAGAMENTO_EXPIRADO',
    'CHAMADO_RESPONDIDO', 'PRODUTO_DISPONIVEL',
    'ORCAMENTO_NOVO', 'ORCAMENTO_RECEBIDO'));
DROP TABLE evento_pagamento;
DROP TABLE estorno;
DROP TABLE pagamento;
UPDATE cupom_uso SET reservado_ate = NULL WHERE situacao = 'RESERVADO';
DROP INDEX pedido_pagamento_expira_idx;
ALTER TABLE pedido_item DROP COLUMN desconto_pagamento_centavos;
ALTER TABLE pedido DROP COLUMN pago_em;
ALTER TABLE pedido DROP COLUMN pagamento_expira_em;
ALTER TABLE pedido DROP CONSTRAINT pedido_forma_pagamento_check;
ALTER TABLE pedido ADD CONSTRAINT pedido_forma_pagamento_check CHECK (forma_pagamento IN ('PIX', 'CARTAO', 'BOLETO'));
