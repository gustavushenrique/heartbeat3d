-- Desfaz a 000012. Banner com imagem volta para o fundo marinho; os arquivos ficam no
-- armazenamento e precisam ser apagados à mão. Só para o desenvolvimento.
UPDATE banner SET fundo = 'MARINHO' WHERE fundo = 'IMAGEM';
ALTER TABLE banner DROP CONSTRAINT banner_imagem_com_fundo_check;
ALTER TABLE banner DROP CONSTRAINT banner_fundo_check;
ALTER TABLE banner ADD CONSTRAINT banner_fundo_check CHECK (fundo IN ('CLARO', 'MARINHO', 'VERDE', 'ESCURO'));
DROP INDEX banner_imagem_idx;
ALTER TABLE banner DROP COLUMN imagem_id;
REVOKE DELETE ON imagem_de_banner FROM hb3d_app;
DROP TABLE imagem_de_banner;
