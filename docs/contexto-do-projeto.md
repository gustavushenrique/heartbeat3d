# Contexto do projeto (handoff)

> Para retomar o projeto numa conversa nova: cole este arquivo, ou peça para o agente lê-lo
> primeiro. Ele diz **onde estamos**, o que já foi decidido e as armadilhas já resolvidas. O
> detalhe vive nos documentos apontados. **Atualize a seção "Onde paramos" ao fim de cada
> sessão de trabalho.** Padrão trazido do adois.

## Visão geral

**Heartbeat 3D** (`hb3d`): loja própria de placas de porta e de mesa, chaveiros e acessórios nerd, impressos em 3D sob
demanda (Bambu Lab A1 com AMS Lite, PLA e PETG, sem pintura manual), em Uberlândia/MG. Não
abre em 2026. O dono trabalha nela de 5 a 10 horas por semana.

- **Front** (`app/`): React 18 + Vite + TypeScript, ~30 telas da loja, da conta e do admin.
  Roda **inteiro sobre mock** (MSW). 114 testes, axe-core em todas as rotas.
- **API** (`api/`): Go + PostgreSQL 18. Fundação pronta (módulo 0); construída módulo a módulo.
- **Documentação** (`docs/`): padrão AGIIT (base, features, regras numeradas, api) com o que o
  adois tem de melhor (este contexto, checklists de validação, outbox, OpenAPI).

## Decisões que mais pesam

| Decisão | Onde |
|---|---|
| Um módulo por vez, de ponta a ponta; mocks do módulo apagados na integração | [`cronograma-backend.md`](./cronograma-backend.md) |
| O servidor decide tudo; o front cadastra, mostra e avisa | RN-150 |
| API no padrão dos outros projetos: envelope, `ERR_*`, `snake_case` em português, `/api/v1` | [`api/conventions.md`](./api/conventions.md) |
| Dinheiro em **centavos inteiros**; percentual em decimal | [`base/conventions.md`](./base/conventions.md) |
| Sem multi-tenancy: uma loja, papéis `CLIENTE` e `ADMIN` | [`base/conventions.md`](./base/conventions.md) |
| Senha: 8 a 128, maiúscula, minúscula, número, especial; Argon2id com pepper; JWT 15 min + refresh rotativo | RN-002, RN-003, RN-011, RN-012 |
| Cadastro valida o e-mail por código de 6 dígitos | RN-004, RN-005 |
| Várias sessões por pessoa (diferente do AGIIT) | RN-013 |
| Cadastro de produtos no admin: rascunho, ativo, inativo; visível ou oculto; em breve | RN-030 a RN-032 |
| Cupons: código ou automático (primeira compra), escopo, limites, um por pedido | RN-060 a RN-069 |
| Pedido guarda cópia do que foi vendido | RN-075 |
| E-mail por fila na transação (outbox), enviado pelo worker | RN-156 |
| Infra: VM ARM da OCI (Always Free) + Docker Compose; Postgres em container; **Cloudflare gratuito na frente, por túnel, sem porta aberta** | [`infra/infraestrutura.md`](./infra/infraestrutura.md), [`infra/cloudflare.md`](./infra/cloudflare.md) |
| Marca **Heartbeat 3D**, forma curta `hb3d`; nome inteiro sempre junto da sigla | [`negocio/decisoes.md`](./negocio/decisoes.md), PN-080 |
| Decisões do dono, com data | [`negocio/decisoes.md`](./negocio/decisoes.md) |

## Armadilhas já resolvidas (para não repetir)

**Front**
- O MSW só funciona em `localhost` ou HTTPS: pelo IP da rede (`192.168…`) a loja abre sem
  dados.
- CSS Modules com `camelCaseOnly`: classe `wrap-lg` ou `a_xs` some sem erro. Use camelCase.
- `useEffect` com corpo de expressão única que devolve valor quebra com "destroy is not a
  function". Corpo sempre em bloco.
- Testes: o `AbortSignal` do jsdom é recusado pelo `fetch` do Node. O `setup.ts` remove o
  `signal` num wrapper instalado **depois** do `server.listen`. Por isso os testes usam
  `MemoryRouter` + `useRoutes`, e não o roteador de dados.
- Contraste: verde sobre verde-claro dava 4,49:1; o badge verde usa `--verde-hover`.
  `npm run a11y:contraste` confere.
- Data `AAAA-MM-DD` com `new Date()` mostra o dia anterior no Brasil. Quebrar à mão.

**Back-end (do módulo 0)**
- O `go mod tidy` apaga do `go.mod` a dependência que nenhum arquivo importa ainda: baixe a
  biblioteca junto com o código que a usa.
- `go tool sqlc` compila o sqlc na primeira vez (alguns minutos, com cgo); depois é imediato.
- O papel `hb3d_app` nasce no script de inicialização, que só roda com o volume vazio. Mudou o
  script? `docker compose down -v` antes de subir.

**Back-end (herdadas do AGIIT e do adois)**
- Postgres 18 monta o volume em `/var/lib/postgresql`, não em `.../data`.
- A extensão (`citext`) precisa ser criada antes da tabela que a usa.
- A aplicação **nunca** conecta como dono das tabelas (`hb3d_app` separado, com
  `ALTER DEFAULT PRIVILEGES`).
- Sem registrar o resolvedor de nomes do validador, `data.campos` sai com `Codigo` em vez de
  `codigo` e o formulário deixa de destacar o campo, em silêncio.
- `Retry-After` precisa estar em `Access-Control-Expose-Headers`, ou o navegador o esconde.
- Tentativa errada de código é gravada antes de devolver o erro; com rollback a contagem
  nunca sobe.
- `SUM` sobre zero linhas é `NULL`: `COALESCE`.
- Horário em e-mail formatado no fuso do `time.Time` (UTC) sai errado: formatar em
  `America/Sao_Paulo`.

## Onde paramos

**15/11/2026.** **Etapa A1 concluída: módulo 0 (fundação)** do
[cronograma do back-end](./cronograma-backend.md).

- `docker compose up -d` sobe banco, migrações, API, worker, Mailpit, armazenamento e front. A
  API responde `/health` e `/ready`, também pelo proxy do front (`localhost:5173/health`).
- API em `api/`: configuração validada no boot, envelope, tradutor de erros, validação com
  `data.campos`, os seis middlewares, fila de e-mails com o worker e armazenamento S3. Como
  rodar, variáveis e decisões em [`api/README.md`](../api/README.md).
- Front: handlers do MSW em `src/mocks/handlers/`, um arquivo por módulo; cliente HTTP lê o
  envelope e o problem+json do mock; tipos gerados com `npm run api:tipos`. Nenhuma tela mudou.
- Testes: `go test ./...` com Postgres, Mailpit e servidor S3 reais em container; 114 testes no
  front.
- Skills do Claude Code em `.claude/skills/`: `commit` (em uso) e `criar-task` (pronta, sem uso).

**Falta conferir no navegador** o checklist de
[`validacao/modulo-00-fundacao.md`](./validacao/modulo-00-fundacao.md).

Decisões desta etapa: o armazenamento local é o Versity Gateway, porque a imagem do MinIO saiu
dos registros públicos ([`base/stack.md`](./base/stack.md)); o teto global é de 120 requisições
por minuto por IP (PT-012); a API ainda não entrou no pipeline (PT-025).

Fora da sequência, para você: registrar `hb3d.com.br` e `@hb3d` (PN-082, PN-084) e, se quiser,
o pedido no INPI (PN-083).

**Próximo passo: etapa A2, módulo 1 (acesso).** Começa com o plano do módulo, apresentado para
aprovação antes de qualquer arquivo.
