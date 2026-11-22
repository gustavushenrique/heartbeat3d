-- Imagem de fundo do banner (RN-172). O arquivo fica no armazenamento S3, privado; a tabela guarda
-- o que a API precisa para entregar o arquivo e para a faxina achar a imagem órfã.

CREATE TABLE imagem_de_banner (
    id            uuid        PRIMARY KEY,
    -- Caminho no armazenamento. Único: dois registros nunca apontam para o mesmo arquivo.
    chave         text        NOT NULL UNIQUE CHECK (char_length(chave) BETWEEN 1 AND 200),
    -- Conferido no conteúdo do arquivo pelo servidor; SVG nunca entra (pode levar script).
    tipo          text        NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
    largura       integer     NOT NULL CHECK (largura >= 1600),
    altura        integer     NOT NULL CHECK (altura >= 600),
    tamanho_bytes integer     NOT NULL CHECK (tamanho_bytes BETWEEN 1 AND 2097152),
    criado_em     timestamptz NOT NULL DEFAULT now()
);

-- A faxina apaga a imagem que nenhum banner usa: enviada e nunca salva, ou trocada por outra.
GRANT DELETE ON imagem_de_banner TO hb3d_app;

ALTER TABLE banner ADD COLUMN imagem_id uuid NULL REFERENCES imagem_de_banner (id);

-- O fundo IMAGEM existe exatamente quando há imagem: sem ela, o slide ficaria sem fundo nenhum.
ALTER TABLE banner DROP CONSTRAINT banner_fundo_check;
ALTER TABLE banner ADD CONSTRAINT banner_fundo_check CHECK (fundo IN ('CLARO', 'MARINHO', 'VERDE', 'ESCURO', 'IMAGEM'));
ALTER TABLE banner ADD CONSTRAINT banner_imagem_com_fundo_check CHECK ((fundo = 'IMAGEM') = (imagem_id IS NOT NULL));

-- A faxina procura, entre as imagens, as que nenhum banner (nem excluído) referencia.
CREATE INDEX banner_imagem_idx ON banner (imagem_id) WHERE imagem_id IS NOT NULL;
