# Tarefas da API. Compatível com o make 3.81, que é o que o macOS traz: nada de .ONESHELL
# nem de $(file ...) (docs/base/stack.md).
#
# As ferramentas (sqlc, air) são fixadas no go.mod e rodam com "go tool": a versão é a mesma
# em toda máquina e no pipeline, sem instalação à parte.

COMPOSE = docker compose -f ../compose.yaml

.PHONY: ajuda
ajuda: ## Lista as tarefas
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  %-12s %s\n", $$1, $$2}'

.PHONY: testar
testar: ## Roda todos os testes (precisa do Docker: o Postgres dos testes é real)
	go test ./...

.PHONY: verificar
verificar: ## Formatação, vet, código gerado em dia e testes: o mesmo que o pipeline confere
	@test -z "$$(gofmt -l .)" || (echo "arquivos fora do gofmt:"; gofmt -l .; exit 1)
	go vet ./...
	go tool sqlc diff
	go test ./...

.PHONY: gerar
gerar: ## Regenera db/sqlc a partir de db/queries e db/migrations
	go tool sqlc generate

.PHONY: compilar
compilar: ## Compila a API, o worker e o create-admin em bin/
	go build -o bin/ ./cmd/api ./cmd/worker ./cmd/create-admin ./cmd/seed

.PHONY: subir
subir: ## Sobe o ambiente local inteiro
	$(COMPOSE) up -d

.PHONY: derrubar
derrubar: ## Para o ambiente local, mantendo os dados
	$(COMPOSE) down

.PHONY: migrar
migrar: ## Aplica as migrações pendentes no banco local
	$(COMPOSE) run --rm migracoes

.PHONY: seed
seed: ## Põe o catálogo inicial no banco local; só cria o que ainda não existe
	$(COMPOSE) run --rm seed

.PHONY: migracao
migracao: ## Cria um par de arquivos de migração: make migracao nome=cria_usuario
	@test -n "$(nome)" || (echo "informe o nome: make migracao nome=cria_usuario"; exit 1)
	$(COMPOSE) run --rm --no-deps --entrypoint migrate migracoes create -ext sql -dir /migrations -seq -digits 6 $(nome)

.PHONY: admin
admin: ## Cria ou promove um admin no banco local: make admin email=ana@exemplo.com nome="Ana Souza"
	@test -n "$(email)" || (echo 'informe o e-mail: make admin email=ana@exemplo.com nome="Ana Souza"'; exit 1)
	$(COMPOSE) exec api go run ./cmd/create-admin -email "$(email)" -nome "$(nome)"

.PHONY: logs
logs: ## Acompanha o log da API e do worker
	$(COMPOSE) logs -f api worker
