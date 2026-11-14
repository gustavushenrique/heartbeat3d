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

Logins de teste e o resto em [`app/README.md`](./app/README.md). O ambiente completo (front,
API e banco com `docker compose up`) entra no módulo 0 do
[cronograma do back-end](./docs/cronograma-backend.md).
