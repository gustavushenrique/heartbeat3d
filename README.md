# Heartbeat 3D

Loja de placas, chaveiros e acessórios nerd impressos em 3D. Na forma que se digita: `hb3d`
(domínio `hb3d.com.br`, Instagram `@hb3d`).

| Pasta | O que é |
|---|---|
| [`app/`](./app/) | Front-end em React. Hoje roda inteiro com dados simulados (MSW) |
| [`api/`](./api/) | API em Go, construída módulo a módulo |
| [`docs/`](./docs/README.md) | Documentação: regras, contrato da API, modelo de dados, infraestrutura, pendências |
| [`design-system/`](./design-system/) | Tokens e componentes de referência |
| [`telas-referencia/`](./telas-referencia/) | Telas desenhadas |
| [`modelos-3d/`](./modelos-3d/) | Arquivos de impressão dos produtos, sempre versionados |

## Rodar o front

```bash
cd app
npm install
npm run dev     # http://localhost:5173
```

Logins de teste e o resto em [`app/README.md`](./app/README.md).

## Rodar tudo

```bash
docker compose up -d      # banco, migrações, API, worker, e-mail, arquivos e front
docker compose down -v    # derruba e apaga o banco e os arquivos
```

| Endereço | O quê |
|---|---|
| `http://localhost:5173` | Loja (ainda sobre mock, módulo a módulo passa para a API) |
| `http://localhost:8080/health` | API |
| `http://localhost:8025` | Mailpit: todo e-mail enviado aparece aqui |

Detalhes da API em [`api/README.md`](./api/README.md); do ambiente, em
[`docs/infra/infraestrutura.md`](./docs/infra/infraestrutura.md).
