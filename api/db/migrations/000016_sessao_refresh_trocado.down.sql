-- Desfaz a 000016. A hora da troca do refresh se perde; o refresh anterior continua.
ALTER TABLE sessao DROP CONSTRAINT sessao_refresh_trocado_check;
ALTER TABLE sessao DROP COLUMN refresh_trocado_em;
