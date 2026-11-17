-- Módulo 4 (admin: personalização). As tabelas são do módulo 3; aqui só a permissão que a edição
-- precisa.
--
-- A edição troca a lista inteira de materiais de uma cor e de materiais do montador. São
-- tabelas de ligação, sem histórico próprio (o histórico da mudança fica em evento_auditoria):
-- apagar a linha que saiu da lista é o jeito direto, e manter linhas "excluídas" só complicaria
-- as consultas. As demais tabelas continuam sem DELETE: cor, formato, acabamento, paleta e frase
-- saem por exclusão lógica (RN-041, RN-153).
GRANT DELETE ON cor_filamento_material TO hb3d_app;
GRANT DELETE ON montador_material TO hb3d_app;
