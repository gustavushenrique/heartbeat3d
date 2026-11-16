-- Papel da aplicação, criado uma vez, na primeira subida do container do Postgres.
--
-- As migrações rodam como o dono do banco. A API e o worker conectam como hb3d_app, que não
-- cria nem altera tabela e não apaga linha: exclusão é lógica (RN-153) e a trilha de auditoria
-- é só de inclusão (RN-142). A garantia fica no banco, e não na lembrança de quem escreve o
-- código.
--
-- A senha vem do ambiente do container (HB3D_APP_PASSWORD), lida pelo psql. Assim ela não
-- fica escrita em arquivo versionado.
\getenv senha_app HB3D_APP_PASSWORD
\if :{?senha_app}
\else
  \echo 'HB3D_APP_PASSWORD não definida: o papel hb3d_app não pode ser criado.'
  \quit
\endif

CREATE ROLE hb3d_app LOGIN PASSWORD :'senha_app'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION;

GRANT CONNECT ON DATABASE :"DBNAME" TO hb3d_app;

-- Só uso do schema: sem CREATE, o hb3d_app não faz DDL.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO hb3d_app;

-- Toda tabela e sequência que o dono criar depois já nasce com estas permissões, sem GRANT
-- em cada migração. Não há DELETE nem TRUNCATE. As exceções são concedidas ou retiradas na
-- migração que cria a tabela: DELETE nas filas que o worker limpa, e sem UPDATE nas tabelas
-- de evento.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO hb3d_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO hb3d_app;
