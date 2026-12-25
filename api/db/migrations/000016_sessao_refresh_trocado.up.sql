-- RN-012: o refresh anterior que reaparece logo depois da troca é tolerado. A troca pode ter
-- acontecido sem a resposta chegar ao navegador (recarga, aba fechada, rede que caiu), e ele
-- manda o cookie antigo de boa-fé. Para medir essa janela, a sessão guarda quando trocou.
ALTER TABLE sessao ADD COLUMN refresh_trocado_em timestamptz NULL;

-- Até aqui, ultimo_uso_em só mudava na troca do refresh: é a hora da última troca.
UPDATE sessao SET refresh_trocado_em = ultimo_uso_em WHERE refresh_anterior_hash IS NOT NULL;

-- Refresh anterior e hora da troca andam juntos.
ALTER TABLE sessao ADD CONSTRAINT sessao_refresh_trocado_check
    CHECK ((refresh_anterior_hash IS NULL) = (refresh_trocado_em IS NULL));
