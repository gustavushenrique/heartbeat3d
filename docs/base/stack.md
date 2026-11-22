# Stack técnica

> Ferramentas, versões e escolhas já feitas. O **porquê** das decisões de API está em
> [`../api/conventions.md`](../api/conventions.md); a infraestrutura, em
> [`../infra/infraestrutura.md`](../infra/infraestrutura.md).
>
> O front existe em `app/`. A API em `api/` ainda não tem código: a coluna "Em uso" diz o
> que já está instalado. O resto entra com o módulo que precisa dele, na ordem de
> [`../cronograma-backend.md`](../cronograma-backend.md).

---

## Pré-requisitos

| Ferramenta | Versão mínima | Como verificar |
|---|---|---|
| Go | 1.26 | `go version` |
| Node.js | 22 LTS | `node --version` |
| npm | 10 | `npm --version` |
| PostgreSQL | 18 | `psql --version` (só para o cliente; o banco roda em container) |
| Docker | 24 | `docker --version` |
| Docker Compose | v2 | `docker compose version` |
| Make | 3.81 | `make --version` |
| golang-migrate | v4 | roda pela imagem `migrate/migrate` do Compose (`make migrar`) |
| sqlc | v1.25 | `go tool sqlc version` |
| air | recente | `go tool air -v` |

São pisos, não travas. **`make` 3.81 de propósito:** é o que o macOS traz. `Makefile` com
`.ONESHELL` ou `$(file ...)` quebra só na máquina de quem não instalou o `gmake`.

**`sqlc` e `air` não se instalam à parte.** As duas ferramentas são fixadas no `api/go.mod`
(diretiva `tool`) e rodam com `go tool`: a versão é a mesma em toda máquina e no pipeline. O
`golang-migrate` roda pela imagem do Compose, com a versão fixada no `compose.yaml`.

**Go não tem LTS.** A linguagem dá suporte às duas versões mais recentes; fixar um piso
antigo é compilar com toolchain sem correção de segurança.

---

## Banco

**PostgreSQL 18**, em container no desenvolvimento e na produção (a escolha da hospedagem
está em [`../infra/infraestrutura.md`](../infra/infraestrutura.md)).

Extensões obrigatórias: `citext`, `unaccent`, `pg_trgm`. O porquê de cada uma está em
[`conventions.md`](./conventions.md#extensões).

**O id é gerado na aplicação**, mesmo com `uuidv7()` nativo na versão 18: ele precisa
existir antes do `INSERT` para compor FK na mesma transação, entrar no log e voltar na
resposta sem nova ida ao banco.

**O banco roda em UTC** (RN-152). Configurar o container no fuso local é a origem clássica do
"o cupom venceu um dia antes".

**O volume do Postgres 18 é `/var/lib/postgresql`**, não `.../data`. No caminho antigo o
container sobe e morre com uma mensagem sobre `pg_upgrade` que não aponta a causa.

**Dois usuários no banco.** As migrações rodam como o dono (`hb3d`). A API conecta como
`hb3d_app`: sem DDL, sem `DELETE` (exclusão é lógica, RN-153) e só `INSERT`/`SELECT` nas
tabelas de evento (RN-142). O `hb3d_app` é criado por um script de inicialização do
container (`db/init/01-papel-app.sql`), com `ALTER DEFAULT PRIVILEGES`: as tabelas que as
migrações criarem depois já nascem com as permissões certas, sem `GRANT` em cada migração
(padrão do adois). As exceções (`DELETE` em `email_saida` e `cotacao_frete`, que são
limpas pelo worker) são concedidas na migração que cria a tabela. Um teste falha se alguém
conceder mais.

---

## Back-end

| Componente | Escolha | Versão mínima | Em uso |
|---|---|---|---|
| Linguagem | Go | 1.26 | módulo 0 |
| HTTP | Gin | v1.10 | módulo 0 |
| Driver Postgres | pgx | v5 | módulo 0 |
| Queries tipadas | sqlc | v1.25 | módulo 0 |
| Migrações | golang-migrate | v4 | módulo 0 |
| UUID | `google/uuid` | **v1.6+** | módulo 0 |
| Tokens | `golang-jwt/jwt/v5` | v5 | — |
| Hash de senha | Argon2id (`golang.org/x/crypto/argon2`) + pepper | — | — |
| Validação | `go-playground/validator` via `binding` do Gin | v10 | módulo 0 |
| Log | `log/slog` | stdlib | módulo 0 |
| Agendador | `robfig/cron/v3`, no `cmd/worker` | v3 | módulo 0 |
| CORS | `gin-contrib/cors` | v1 | módulo 0 |
| Limite de requisições | `golang.org/x/time/rate` | — | módulo 0 |
| E-mail | `net/smtp`, enviado pelo worker a partir da fila `email_saida` (outbox); Mailpit no desenvolvimento | stdlib | módulo 0 |
| Arquivos | API compatível com S3 (`aws-sdk-go-v2/service/s3`) | v2 | módulo 0 |
| Configuração | `os.Getenv` em struct tipada, validada no boot | stdlib | módulo 0 |

### Escolhas que não são óbvias

**`google/uuid` v1.6 ou mais nova.** `NewV7` só existe a partir da 1.6.0. Com a 1.5 o código
compila, gera v4, e a ordenação por tempo some sem erro nenhum.

**Centavos como `int64`, sem biblioteca de decimal.** Dinheiro é inteiro (RN-151). Os
percentuais (`numeric(7,4)`) são lidos como `pgtype.Numeric` e convertidos para um tipo de
domínio `Percentual` com aritmética em inteiros (basis points × 100), em `internal/domain`.
Converter percentual para `float64` é proibido pelo mesmo motivo que dinheiro em float.

**Limite de requisições em memória, por IP.** Basta para uma instância. Com mais de uma
réplica cada uma conta o próprio teto; resolver isso exige contador compartilhado (Redis) e
fica para quando houver segunda instância.

**Configuração sem biblioteca.** Falta de variável obrigatória derruba o processo na
subida, não no meio de um pedido.

**Versity Gateway no lugar do MinIO.** A imagem oficial `minio/minio` saiu do Docker Hub e do
Quay (conferido em 15/11/2026), e o plano previa o MinIO só como servidor S3 local. O Versity
Gateway (`versity/versitygw`, Apache 2.0) tem versão fixável e serve uma pasta como bucket, sem
container extra para criá-lo. O código fala só a API do S3, então a troca não o alcança.

**Arquivo nunca no disco do container.** Fotos de chamado, anexo de orçamento e imagem de
produto vão para armazenamento compatível com S3 (Versity Gateway no desenvolvimento, Object Storage
na produção). Disco local some no próximo deploy.

### `cmd/worker` não é opcional

A loja tem trabalho sem autor humano:

| Rotina | Regra | O que acontece sem ela |
|---|---|---|
| Enviar a fila de e-mails | RN-156 | Nenhum e-mail sai: nem código de cadastro, nem confirmação de pedido |
| Expirar pedido não pago (Pix 15 min, cartão 1 h) | RN-082 | Pedido fica "aguardando pagamento" para sempre e o cupom continua reservado |
| Liberar reserva de cupom | RN-069 | O limite de usos esgota com pedidos que nunca foram pagos |
| Avisar a lista de espera | RN-121 | O "me avise" não avisa |
| Gerar arquivo de impressão | RN-093 | O admin espera a geração na requisição |
| Limpar códigos usados e sessões vencidas | RN-005, RN-012 | As tabelas crescem sem teto |

**Binário próprio, com agendador embutido.** Goroutine dentro da API faria cada réplica rodar
as rotinas em dobro. Cron externo tira o agendamento do repositório. Cada rotina é uma função
comum, testável sem esperar o horário.

### Ciclo de uma requisição

Exemplo: `POST /api/v1/pedidos`.

1. **Middleware**: request id, limite por IP, limite de corpo, log. Se há token, confere a
   sessão no banco e põe o usuário no contexto (RN-011).
2. **Handler**: lê o `Idempotency-Key`, faz o binding do corpo (forma, `data.campos` em caso
   de erro) e chama o serviço. Nenhuma regra de negócio aqui.
3. **Service** abre a transação e, dentro dela:
   - recalcula preço de cada item, cupom, frete e total com as funções puras de `domain`
     (RN-070);
   - cria a conta sem senha, se preciso (RN-073);
   - grava pedido, itens (cópia) e histórico;
   - reserva o cupom, travando a linha dele (RN-069);
   - enfileira o e-mail de confirmação em `email_saida` (RN-156);
   - grava o evento de auditoria (RN-140).
4. **Commit.** Qualquer falha desfaz tudo: não existe pedido sem reserva de cupom, nem
   e-mail de confirmação de pedido que não existe.
5. **Handler** responde `201` no envelope.
6. **Worker**, depois, envia o e-mail. Se o SMTP falhar, tenta de novo; o pedido não sabe.

### Testes

| Peça | Papel |
|---|---|
| `testify` | Asserções |
| `net/http/httptest` | Handlers, sem subir servidor |
| `testcontainers-go` | Postgres real e descartável, por suíte |

**Contrato em OpenAPI.** Além de [`../api/endpoints.md`](../api/endpoints.md), que é a
leitura para pessoas, cada módulo acrescenta as rotas dele a `api/openapi.yaml`. Um teste
confere que toda rota registrada no Gin está no arquivo, e o pipeline valida o arquivo. O
front gera os tipos do módulo a partir dele (`openapi-typescript`), em vez de escrever à
mão: tipo escrito à mão é o lugar onde front e API divergem em silêncio. (No adois o
`openapi.yaml` existe e é validado; aqui ele também alimenta o front.)

**O Postgres nos testes é real.** Unicidade parcial, `CHECK`, trava de linha do cupom
(RN-069) e permissões do usuário da aplicação (RN-142) só existem no banco. Mock de SQL
responde o que o teste mandar, e nunca recusaria o cupom que passou do limite.

---

## Layout do repositório

```
app/                        front-end (React)
api/                        back-end (Go)
  cmd/api/                  binário HTTP
  cmd/worker/               rotinas agendadas
  cmd/create-admin/         cria ou promove um admin (RN-015)
  cmd/seed/                 põe o catálogo inicial no banco (PT-020)
  internal/domain/          entidades, regras puras e sentinel errors
  internal/repository/postgres/
  internal/service/         regra de negócio e transação, com a auditoria dentro
  internal/handler/         DTOs, binding e envelope de resposta
  internal/sessao/          usuário e papel no contexto da requisição
  internal/middleware/      autenticação, papel, limite por IP, request id
  internal/bancoteste/      Postgres descartável dos testes (testcontainers)
  internal/credencial/      Argon2id com pepper, HMAC de código e token
  internal/token/           emissão e validação do JWT
  internal/cep/             consulta de endereço pelo CEP, com cache (RN-025)
  internal/verificacaohumana/ conferência do token do Turnstile (RN-158)
  internal/email/           modelos dos e-mails, fila de saída e envio SMTP
  internal/armazenamento/   arquivos (S3)
  internal/pagamento/       cliente do gateway
  internal/frete/           cliente da transportadora
  internal/config/          configuração validada no boot
  db/init/                  script que cria o usuário hb3d_app na primeira subida do banco
  db/migrations/            golang-migrate
  db/queries/               SQL fonte do sqlc
  db/sqlc/                  gerado, não se edita
  db/seed/                  catálogo inicial (JSON embutido no binário) e a carga, sem sqlc
  openapi.yaml              contrato v1 legível por máquina
  sqlc.yaml · Makefile · .air.toml · Dockerfile
docs/                       documentação (mapa em docs/README.md)
design-system/              tokens e componentes de referência
telas-referencia/           telas desenhadas
modelos-3d/                 arquivos de impressão (.3mf), uma pasta por slug de produto
compose.yaml                ambiente local: banco, API, front, e-mail, arquivos
```

A ordem `domain → repository → service → handler` é a de dependência entre os pacotes.
`domain` não importa ninguém; `handler` importa todos. Seta ao contrário é acoplamento que o
compilador aceita e a arquitetura não: a primeira consequência aparece quando a mesma regra
precisa rodar no `cmd/worker`, que não tem requisição.

Nada em `internal/` é importável de fora. Promover algo para `pkg/` é decidir publicar uma
biblioteca, não arrumar pastas.

---

## Front-end

Existe em `app/`. A tabela é a stack em uso; as regras de interface estão em
[`../front/orientacoes.md`](../front/orientacoes.md).

| Peça | Versão | Papel |
|---|---|---|
| React | 18.3 | |
| Vite | 6 | Build e servidor de desenvolvimento |
| TypeScript | 5.6, `strict` + `noUncheckedIndexedAccess` | |
| React Router | 6 (`react-router-dom`) | |
| TanStack Query | 5 | Estado de servidor |
| Zustand | 5 | Carrinho (persistido) e sessão (em memória, a partir do módulo 1) |
| React Hook Form + Zod | RHF 7 + Zod 3 | Formulários |
| MSW | 2 | Mock da API no navegador e nos testes, **por módulo** |
| Vitest + Testing Library + axe-core | 3 / 16 / 4 | Testes de tela e de acessibilidade |
| Estilo | CSS Modules + tokens do design system | Sem Tailwind e sem biblioteca de UI |
| Gerenciador | npm, com `package-lock.json` | |

**Cliente HTTP sobre `fetch`, sem Axios.** O AGIIT usa Axios pelos interceptors de refresh e
de `Retry-After`. Aqui o cliente (`src/api/client.ts`) já é uma camada única sobre `fetch`,
com tratamento de erro e cabeçalho de autenticação. A renovação de sessão entra nele no
módulo 1, num lugar só. Trocar por Axios agora seria reescrever o cliente sem ganho.

**Atualização do React 19 e do React Router 7** fica para depois do lançamento: não há
funcionalidade que dependa delas, e misturar atualização de base com integração de API
esconde a causa de qualquer quebra.

---

## O que o projeto **não** usa

Cada item é comum e entraria sem resistência; cada um quebraria algo decidido.

| Item | Por que não |
|---|---|
| Tailwind, shadcn/ui, biblioteca de componentes | Os componentes vêm do design system, em CSS Modules com tokens. Um segundo vocabulário de estilo faz cada tela pintar do seu jeito |
| `lucide-react` ou outra biblioteca de ícones | O DS tem o componente `Icon`. Ícone que falta entra no dicionário dele |
| Logo oficial de tecnologia, personagem protegido | Proibido pelo briefing: tecnologias aparecem só como texto |
| ORM (GORM, ent) | SQL escrito à mão e tipado pelo sqlc: a consulta que roda é a que se lê |
| `float64` para dinheiro ou percentual | Perde centavo |
| Kubernetes | Uma loja deste tamanho cabe numa máquina. Ver a comparação em [`../infra/infraestrutura.md`](../infra/infraestrutura.md) |
| Redis | Nada precisa dele com uma instância. Entra junto com a segunda réplica |
