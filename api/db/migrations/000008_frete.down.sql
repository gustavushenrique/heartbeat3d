-- Desfaz a 000008. As cotações guardadas se perdem, o que não afeta pedido nenhum: cotação vale
-- 30 minutos.
REVOKE DELETE ON cotacao_frete FROM hb3d_app;
DROP TABLE cotacao_frete;

ALTER TABLE formato
    DROP COLUMN peso_embalado_g,
    DROP COLUMN embalagem_profundidade_mm,
    DROP COLUMN embalagem_altura_mm,
    DROP COLUMN embalagem_largura_mm;
