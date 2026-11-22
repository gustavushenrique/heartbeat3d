# API

API em Go da loja, sobre PostgreSQL 18. Construída um módulo por vez, na ordem do
[cronograma](../docs/cronograma-backend.md). Hoje existem a **fundação (módulo 0)**, o **acesso (módulo 1)** e os **dados do cliente (módulo 2)**.

| O quê | Onde |
|---|---|
| Stack, versões e layout de pastas | [`../docs/base/stack.md`](../docs/base/stack.md) |
| Modelo de dados | [`../docs/base/conventions.md`](../docs/base/conventions.md) e [`../docs/features/`](../docs/features/) |
| Contrato HTTP | [`../docs/api/conventions.md`](../docs/api/conventions.md), [`../docs/api/endpoints.md`](../docs/api/endpoints.md) e [`openapi.yaml`](./openapi.yaml) |
| Regras de negócio | [`../docs/regras/regras-de-negocio.md`](../docs/regras/regras-de-negocio.md) |
| Ambiente local e produção | [`../docs/infra/infraestrutura.md`](../docs/infra/infraestrutura.md) |

## Rodar

Precisa de Docker e de Go 1.26. Nada mais se instala: `sqlc` e `air` são fixados no `go.mod`
e rodam com `go tool`.

```bash
docker compose up -d      # na raiz do repositório: banco, migrações, API, worker e o resto
curl localhost:8080/health
```

A API sobe com hot reload: salvar um arquivo Go recompila e reinicia. O worker não tem hot
reload; depois de mexer nele, `docker compose restart worker`.

| Comando (em `api/`) | O que faz |
|---|---|
| `make testar` | Todos os testes. Precisa do Docker: Postgres, Mailpit e servidor S3 dos testes são reais |
| `make verificar` | Formatação, `go vet`, código do sqlc em dia e testes |
| `make gerar` | Regenera `db/sqlc` depois de mudar `db/queries` ou `db/migrations` |
| `make migracao nome=cria_usuario` | Cria o par de arquivos da próxima migração |
| `make migrar` | Aplica as migrações pendentes no banco local |
| `make admin email=ana@exemplo.com nome="Ana Souza"` | Cria ou promove um admin no banco local (RN-015) |
| `make seed` | Põe o catálogo inicial no banco local. Só cria o que falta; o Compose já roda sozinho na subida |
| `make logs` | Acompanha o log da API e do worker |

**Banco do zero:** `docker compose down -v && docker compose up -d`. O usuário `hb3d_app` é
criado pelo script de `db/init/`, que só roda quando o volume está vazio.

## Variáveis de ambiente

A falta de uma obrigatória, ou um valor inválido, derruba o processo na subida, com a lista de
tudo o que está errado. O Compose já traz valores de desenvolvimento para todas.

| Variável | Obrigatória | Padrão | Para quê |
|---|---|---|---|
| `DATABASE_URL` | sim | | Conexão como `hb3d_app`, nunca como dono das tabelas |
| `JWT_SECRET` | sim | | Assina o token de acesso. 32 caracteres ou mais |
| `PASSWORD_PEPPER` | sim | | Entra no hash da senha. 32 caracteres ou mais. **Trocar invalida todas as senhas** |
| `SMTP_ADDR` | sim | | Servidor de saída, `host:porta` |
| `SMTP_FROM` | sim | | Remetente dos e-mails, como `Nome <endereco@dominio>` |
| `SMTP_USER`, `SMTP_PASSWORD` | não | | Vêm juntas ou não vêm. A senha só é enviada por conexão com TLS |
| `S3_ENDPOINT` | sim | | URL do armazenamento, sem caminho |
| `S3_BUCKET` | sim | | |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | sim | | |
| `S3_REGION` | não | `us-east-1` | |
| `APP_URL` | sim | | Origem do front: links dos e-mails e única origem aceita pelo CORS |
| `TRUSTED_PROXIES` | sim | | Redes (CIDR ou IP, separadas por vírgula) de onde a API aceita o cabeçalho com o IP real do visitante |
| `TURNSTILE_SECRET` | sim | | Chave secreta do Turnstile (RN-158). No desenvolvimento, a de teste do Cloudflare |
| `TURNSTILE_HOSTNAMES` | em produção | | Domínios do widget, separados por vírgula. Preenchida, liga a conferência de domínio e de ação |
| `JWT_TTL` | não | `15m` | Validade do token de acesso (RN-011), de `10s` a `1h` |
| `RATE_LIMIT_PER_MINUTE` | não | `120` | Teto global de requisições por IP (RN-154) |
| `RATE_LIMIT_AUTH_PER_MINUTE` | não | `20` | Teto das rotas de `/auth` por IP (RN-154) |
| `RATE_LIMIT_CEP_PER_MINUTE` | não | `30` | Teto da consulta de CEP por IP (RN-025) |
| `VIACEP_URL` | não | `https://viacep.com.br/ws` | Base do serviço de consulta de CEP |
| `RATE_LIMIT_CARRINHO_PER_MINUTE` | não | `60` | Teto de `POST /carrinho/calcular` por IP (RN-154) |
| `RATE_LIMIT_FRETE_PER_MINUTE` | não | `20` | Teto da cotação de frete por IP, que sai para o Melhor Envio (RN-154) |
| `MELHORENVIO_URL` | não | `https://sandbox.melhorenvio.com.br` | Base da API do Melhor Envio: o sandbox no desenvolvimento |
| `MELHORENVIO_TOKEN` | em produção | | Token do painel, com o escopo `shipping-calculate`. Vazio, a API sobe e a cotação responde `ERR_SERVICO_INDISPONIVEL` |
| `MELHORENVIO_USER_AGENT` | com o token | | Nome da aplicação e e-mail de contato técnico, exigidos pelo Melhor Envio |
| `MELHORENVIO_SERVICOS` | não | `1,2,3` | Ids dos serviços oferecidos: PAC, SEDEX e Jadlog .Package (PN-062) |
| `MERCADOPAGO_URL` | não | `https://api.mercadopago.com` | Base da API do Mercado Pago. Teste e produção usam a mesma; quem decide é o token |
| `MERCADOPAGO_ACCESS_TOKEN` | em produção | | Access Token da aplicação (API de Orders). Vazio, a API sobe e a cobrança responde `ERR_SERVICO_INDISPONIVEL` |
| `MERCADOPAGO_WEBHOOK_SECRET` | em produção | | Assinatura secreta da tela de Webhooks. Sem ela, todo aviso é recusado com `ERR_ASSINATURA_INVALIDA` (RN-081) |
| `FRETE_CEP_ORIGEM` | não | `38400100` | CEP de onde os pacotes saem (provisório). CEP geral de cidade é recusado pelas transportadoras |
| `APP_ENV` | não | `development` | `production` liga o log em JSON e o modo de produção do Gin |
| `LOG_LEVEL` | não | `info` | `debug`, `info`, `warn` ou `error` |
| `PORT` | não | `8080` | |

## Rotas existentes

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | Processo vivo, sem consultar dependência |
| GET | `/ready` | Banco e armazenamento respondendo |
| POST | `/api/v1/auth/cadastro` · `/cadastro/verificar` · `/cadastro/reenviar-codigo` | Cadastro em duas etapas (RN-004) |
| POST | `/api/v1/auth/login` | Login por senha (RN-007, RN-008) |
| POST | `/api/v1/auth/codigo` · `/codigo/verificar` | Entrar com código (RN-009) |
| POST | `/api/v1/auth/refresh` · `/logout` | Renovar e encerrar a sessão (RN-012, RN-013) |
| PUT | `/api/v1/sessao/senha` | Trocar a senha |
| GET | `/api/v1/admin/sessao` | Conferir o papel de admin (RN-014) |
| GET · PUT | `/api/v1/sessao` | Dados do cliente: nome, CPF, telefones e endereços (RN-016, RN-020 a RN-023) |
| GET | `/api/v1/ceps/:cep` | Endereço de um CEP, para preencher o formulário (RN-025) |
| GET | `/api/v1/categorias` · `/produtos` · `/produtos/:slug` | Vitrine: categorias, cards com filtros e busca, detalhe (RN-030 a RN-038, RN-054) |
| GET | `/api/v1/paletas` · `/cores` · `/profissoes` · `/montador` | Paletas por material, cores, profissões e o "Monte sua placa" (RN-038, RN-040, RN-044, RN-046) |
| GET | `/api/v1/kits` · `/kits/:slug` | Kits à venda, com soma avulsa e economia (RN-050, RN-051) |
| GET · POST · PUT · DELETE | `/api/v1/admin/cores` · `/formatos` · `/acabamentos` · `/paletas` (`/:id`) | Cadastro de personalização, com o uso de cada item (RN-040 a RN-042, RN-048, RN-049) |
| GET · PUT | `/api/v1/admin/montador` | Configuração do "Monte sua placa", salva inteira (RN-043, RN-044, RN-046) |
| POST | `/api/v1/carrinho/calcular` | Carrinho calculado pelo servidor, com o item indisponível marcado (RN-070, RN-071) |
| POST · GET | `/api/v1/frete/cotacao` · `/frete/cotacao/:id` | Cotação de frete no Melhor Envio, guardada por 30 min (RN-072, RN-159 a RN-161) |

Toda rota registrada precisa estar no `openapi.yaml`: um teste compara os dois.

## Rotinas do worker

| Rotina | Frequência | Regra |
|---|---|---|
| Enviar e-mails pendentes | 10 s | RN-156 |
| Devolver à fila e-mail preso em envio há mais de 10 min | 1 min | RN-156 |
| Apagar e-mails enviados (código: 1 dia; demais: 90 dias) | 1 h | [`emails.md`](../docs/features/emails.md) |
| Apagar códigos de verificação encerrados há mais de 1 dia | 1 h | RN-005 |
| Apagar sessões vencidas ou revogadas há mais de 30 dias | 6 h | RN-012 |
| Apagar cadastros não verificados há 7 dias | 6 h | [`acesso.md`](../docs/features/acesso.md) |
| Apagar cotações de frete vencidas há mais de 1 dia | 6 h | RN-160 |

## Catálogo inicial (seed)

O banco nasce com o catálogo de hoje: 42 produtos, cores, paletas, formatos, acabamentos,
frases, categorias, profissões e kits, em `db/seed/*.json` (valores fictícios, PN-003). O
serviço `seed` do Compose roda depois das migrações, a cada `docker compose up`, e a API só sobe
depois dele. Na mão: `make seed` (local) ou `seed` (imagem de produção).

O seed **só cria**: item que já existe, pelo slug, fica como está, e com ele o que pende dele.
Rodar de novo não duplica nada nem desfaz o que o admin editou. A exceção é a embalagem
(peso e medidas, módulo 6): nas opções e nos formatos que já existiam, o seed preenche só o
campo vazio, com os valores provisórios da PN-025. Os JSONs entram no binário
(`embed`), e os testes da API usam o mesmo seed para conferir a vitrine que o dono vai ver.

## Criar um admin

Ninguém vira admin pela interface (RN-015). No servidor:

```bash
create-admin -email ana@exemplo.com -nome "Ana Souza"   # na imagem de produção
make admin email=ana@exemplo.com nome="Ana Souza"       # no ambiente local
```

Conta existente é promovida, e vale na requisição seguinte. E-mail novo ganha uma conta **sem
senha**: a pessoa entra pela loja com "Esqueci minha senha", recebe o código e define a senha.
Nenhuma senha passa pela linha de comando.

## Decisões da implementação

**Rotas montadas em `cmd/api`.** Os middlewares usam o envelope de `internal/handler` para
responder erro, então `handler` não pode importar `middleware`. Quem conhece os dois é o
binário, que registra as rotas em `cmd/api/rotas.go`.

**Papel do banco no script de inicialização, e não em migração.** O `hb3d_app` nasce em
`db/init/01-papel-app.sql`, com `ALTER DEFAULT PRIVILEGES`: tabela nova já nasce com `SELECT`,
`INSERT` e `UPDATE`, sem `GRANT` a cada migração. O que foge disso é dito na migração da
tabela: `GRANT DELETE` nas filas que o worker limpa e `REVOKE UPDATE` nas tabelas de evento.
A senha do papel vem de `HB3D_APP_PASSWORD`, lida pelo `psql`.

**Catálogo só lê, sem transação.** O serviço do catálogo monta a vitrine com poucas consultas
por lista de ids (opções, materiais, paletas e profissões de todos os produtos de uma vez), e
não uma consulta por produto. A regra do que a loja enxerga fica no `WHERE` das consultas.

**Busca sem acento por função imutável.** `sem_acento` fixa o dicionário do `unaccent`, e por
isso pode entrar no índice GIN de trigramas. Desde o Postgres 17, a criação de índice roda com
`search_path` restrito: a função chamada dentro do índice precisa vir com o schema
(`public.sem_acento`).

**Cache da vitrine.** `middleware.CachePublico` guarda o corpo até o handler terminar, calcula o
`ETag` sobre ele e responde 304 quando o cliente já tem a versão. O ETag muda sozinho quando o
catálogo muda; não há invalidação manual. O `Cache-Control` é `public, no-cache`: o cliente
sempre confere, e o que o admin salva aparece na hora, ao custo de uma ida ao servidor quase
sempre respondida com 304.

**Cadastro do admin: o domínio valida, o binding só limita tamanho.** Os DTOs do admin não usam
`required`: o binding para no primeiro campo e esconderia os outros. O domínio devolve todos os
campos errados de uma vez, e o binding fica com o teto de tamanho.

**Auditoria na mesma transação.** Toda escrita do admin grava o evento em `evento_auditoria`
com o que mudou (`domain.Diferencas`), dentro da transação da mudança: se uma falha, as duas
voltam (RN-140, RN-141).

**Request id sempre gerado no servidor.** O que o cliente manda em `X-Request-Id` é ignorado:
aceitar o valor deixaria qualquer um escrever no log.

**IP do visitante.** A API lê `CF-Connecting-IP` e depois `X-Forwarded-For`, e só quando a
conexão vem de uma rede de `TRUSTED_PROXIES`. De fora delas vale o IP da conexão. É o que
impede alguém de ganhar um limite novo a cada requisição forjando o cabeçalho.

**Limite por IP em memória.** Cada IP tem um balde de `RATE_LIMIT_PER_MINUTE` fichas, que se
repõe nesse ritmo. Quem esvazia recebe 429 com `Retry-After` e volta a passar sozinho. Vale
para uma instância (DT-01).

**Serviço recebe o repositório já preso à transação.** `cmd/api` entrega ao serviço de acesso
uma função que abre a transação e monta o repositório sobre ela. O serviço não importa o
`pgx`, e tudo o que uma operação grava (inclusive o e-mail da fila) é confirmado junto.

**Recusa de negócio depois do commit.** Senha errada e código errado precisam ficar contados
(RN-005, RN-008). O serviço guarda a recusa, deixa a transação confirmar e só então devolve o
erro; com rollback a contagem nunca subiria.

**Respostas que não contam se o e-mail existe (RN-006).** O login confere a senha contra um
hash fictício quando a conta não existe; o cadastro faz o hash antes de olhar o banco; e as
rotas que mandam código têm um piso de 300 ms de resposta.

**Testes do acesso pela cadeia inteira.** `cmd/api/acesso_test.go` sobe as rotas reais sobre o
banco de teste, com o Turnstile trocado por um verificador falso e um relógio que o teste
adianta (60 s do reenvio, 15 min do token, 30 dias da sessão).

**Posse conferida no repositório.** Toda consulta de `/sessao` leva o `usuario_id` da sessão no
`WHERE`. Atualizar um telefone ou endereço de outra pessoa altera zero linhas, e o repositório
devolve "não encontrado": o handler não tem como esquecer a conferência (RN-016).

**Consulta de CEP atrás de interface, com cache.** `internal/cep` tem o cliente do ViaCEP e um
cache em memória que o embrulha. A rota é ajuda de preenchimento: salvar endereço nunca passa
por ela (RN-025).

**Frete atrás de interface.** `internal/frete` tem o cliente do Melhor Envio, que só cota as
entregas. Retirada, frete grátis e a ordem das opções são regra da loja, no domínio
(`domain.MontarOpcoes`), e o provedor pode ser trocado sem mexer nelas. Peso e valor saem para
a API como decimal em texto, nunca como `float`.

**Carrinho calculado sobre a vitrine.** `service/carrinho` lê produto, kit e montador pelo
serviço do catálogo, com as mesmas regras do que a loja mostra (status, disponibilidade,
paletas oferecidas), e não por consultas próprias que poderiam divergir.

**Erro de e-mail gravado sem o endereço.** O servidor SMTP costuma repetir o destinatário na
resposta; antes de gravar em `ultimo_erro` e de logar, o endereço é trocado por
`[destinatário]`.

**Servidor S3 local: Versity Gateway.** Substitui o MinIO do plano original, cuja imagem saiu
dos registros públicos. No backend `posix` cada pasta da raiz é um bucket, e o Compose cria a
pasta na subida.

**Testes com dependências reais.** `internal/bancoteste` sobe um Postgres 18 por pacote de
teste, com o mesmo script de inicialização e as mesmas migrações do ambiente local. Os testes
preparam dados como dono e exercitam o código como `hb3d_app`.
