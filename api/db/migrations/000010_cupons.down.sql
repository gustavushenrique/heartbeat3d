-- Desfaz a 000010. Apaga os cupons e os usos: só para o desenvolvimento.
ALTER TABLE pedido DROP COLUMN cupom_codigo;
DROP TABLE cupom_uso;
REVOKE DELETE ON cupom_categoria FROM hb3d_app;
REVOKE DELETE ON cupom_produto FROM hb3d_app;
DROP TABLE cupom_categoria;
DROP TABLE cupom_produto;
DROP TABLE cupom;
