# Loja (front-end)

Front-end do e-commerce de placas, chaveiros e acessórios impressos em 3D. Marca **Heartbeat 3D** (`hb3d`), definida só em `src/config/brand.ts`.

Hoje roda **inteiro com dados fictícios** servidos pelo [MSW](https://mswjs.io/) no próprio navegador. A API real (Go, em [`../api/`](../api/README.md)) entra módulo a módulo: cada módulo que migra passa a chamar as rotas `/api/v1` e apaga o mock dele ([`../docs/front/integracao-com-a-api.md`](../docs/front/integracao-com-a-api.md)).

## Rodar

Requer Node 20 ou mais novo.

```bash
npm install
npm run dev          # http://localhost:5173
```

Abra em `http://localhost:5173`. Pelo IP da rede (`http://192.168…`) o MSW **não funciona**, porque o service worker só roda em `localhost` ou em HTTPS.

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | checagem de tipos + build de produção em `dist/` |
| `npm run preview` | serve o `dist/` |
| `npm run lint` | ESLint |
| `npm run test` | testes (Vitest + Testing Library + MSW + axe-core) |
| `npm run a11y:contraste` | confere o contraste das cores do tema claro e escuro |
| `npm run docs:catalogo` | gera `../docs/negocio/catalogo.md` a partir de `mocks/produtos.json` |
| `npm run api:tipos` | gera `src/api/v1.gerado.ts` a partir de `../api/openapi.yaml` |

## Entrar na loja (API real)

Cadastro, login, código e sessão já são da API (módulo 1): não há mais conta pronta no mock.
Suba o ambiente inteiro (`docker compose up -d`, na raiz) e:

| O quê | Como |
|---|---|
| Criar conta | `/conta/cadastro`. O código de 6 dígitos chega no Mailpit, em `http://localhost:8025` |
| Virar admin | `cd api && make admin email=<seu e-mail>` |
| Conta sem senha (compra sem cadastro) | Por enquanto criada à mão no banco: [`modulo-01-acesso.md`](../docs/validacao/modulo-01-acesso.md) |

Dados do cliente e endereços também já são da API (módulo 2), e o catálogo inteiro (módulo 3):
vitrine, produto, montador, kits, profissões, mega menu e o terminal (Ctrl+K) leem o banco. O
admin de personalização (módulo 4) também: cores, formatos, acabamentos, paletas e montador
salvos lá aparecem na loja na hora.
Pedidos e suporte ainda são mock:
ele acha a conta mock pelo e-mail de quem está logado (`ana@exemplo.com` já tem pedidos e
chamados de exemplo) ou cria uma. O mock guarda contas e chamados no `localStorage` (chave
`pn-mock-contas`) para sobreviverem ao F5. Pedidos novos, estoque e cadastros do admin voltam ao
estado inicial ao recarregar. Para zerar tudo: DevTools → Application → Local Storage → apagar
as chaves `pn-*`.

O token de acesso fica **só em memória**; o que mantém a sessão depois do F5 é o cookie de
refresh, `HttpOnly`. O widget do Turnstile usa a chave de teste do Cloudflare
(`VITE_TURNSTILE_SITE_KEY`) e precisa de internet.

## Mocks × API real

O MSW só sobe quando `VITE_USE_MOCKS=true`.

| Arquivo | Para quê |
|---|---|
| `.env.development` | já vem com `VITE_USE_MOCKS=true` |
| `.env.local` (crie) | sobrescreve sem ir para o git |

**Ligar a API real:**

```bash
# .env.local
VITE_USE_MOCKS=false
VITE_API_URL=https://api.exemplo.com.br   # sem barra no final; vazio = mesma origem (/api)
```

Todas as chamadas passam por `src/api/` (`client.ts` + `endpoints.ts`). O cliente:
- monta a URL `VITE_API_URL + /api + rota`;
- envia `Authorization: Bearer <token>` quando o cliente está logado;
- entende os dois formatos de resposta: o envelope da API real (`{ success, message, data, error }`) e o `application/problem+json` do mock. Nos dois o erro vira `ApiError`, com `status`, `message`, `code` (`ERR_*`, só na API real) e `fieldErrors` por campo nos `422`;
- limpa a sessão local se uma rota `/me` responder `401`.

Componentes nunca chamam `fetch` direto. Para trocar o comportamento de um endpoint no mock, edite o arquivo do módulo em `src/mocks/handlers/`. Os dados ficam em `mocks/*.json`.

As rotas da API real (`/api/v1/...`) e o `/health` passam pelo proxy do Vite para `http://localhost:8080` (ou `API_PROXY_TARGET`). O jeito mais simples de ter a API no ar é `docker compose up -d` na raiz do repositório.

## Onde está cada coisa

```
src/
  api/            tipos do contrato (types.ts), cliente HTTP, endpoints e hooks do TanStack Query
  app/            rotas, providers, QueryClient
  components/ds/  design system em TSX + CSS Modules (Button, Badge, PlatePreview, ProductVisual, …)
  components/charts/  gráfico de barras do admin
  components/Toast/   avisos "Status HTTP" (notify), região no topo e o sininho com o histórico
  features/       carrinho (Zustand), conta/sessão, montador, tema, admin
  layouts/        loja (com mármore + mega menu), checkout, admin (sem mármore)
  lib/            dinheiro/datas, máscaras, validadores, paletas, personalização, preço (pricing.ts)
  mocks/          MSW: handlers por módulo (handlers/), "bancos" em memória (db, finance, accounts) e catalogoDaApi (o catálogo lido da API pelos mocks)
  test/handlers/  simuladores da API v1 nos testes (acesso, clientes, catálogo sobre o seed da API)
  pages/          telas da loja, conta, admin e /dev/componentes
  styles/         tokens.css (cópia do design system) e CSS global
mocks/            dados fictícios dos módulos ainda mock: produtos (pedidos de exemplo, financeiro, comunidade), pedidos, changelog
scripts/          gerador do catálogo e checagem de contraste
```

## Notificações

Avisos no estilo **"Status HTTP"**: cada um começa com o código que representaria (`200 OK`,
`201 Created`, `422`, `ERR`). Ficam no topo à direita, logo abaixo do cabeçalho, até 3 por vez
(o mais novo em cima; o resto espera na fila). O **sininho** do cabeçalho guarda os últimos 20
avisos da sessão, com o número dos ainda não vistos. Código em `src/components/Toast/`, montado
uma vez na rota raiz (`src/app/Raiz.tsx`).

```ts
import { notify, notifyFromProblem } from '@/components/Toast';

notify({ code, title, description?, actions?, key?, duration?, persistent? }); // devolve o id
notify.ok(title, opts?);        // 200
notify.created(title, opts?);   // 201
notify.accepted(title, opts?);  // 202
notify.promise(promise, { loading, success, error? }); // 102 e depois o resultado, no mesmo aviso
notify.update(id, opts); notify.dismiss(id?);
notifyFromProblem(erro, opts?); // problem+json do mock, ApiError da API, falha de rede
```

| Código | Tom | Leitor de tela | Fecha sozinho? |
|---|---|---|---|
| 1xx | marinho, com spinner | polite | não: espera a promise |
| 2xx | verde | polite | sim |
| 3xx | marinho | polite | sim |
| 400, 422 | danger | assertive | não |
| 401, 403, 404, 409, 429 | warn | assertive | sim, com o dobro do tempo |
| 5xx e `ERR` (sem resposta) | danger | assertive | não |

- **Tempo:** 4 s + 60 ms por caractere de título e descrição, teto de 10 s. Para com o mouse em
  cima ou o foco dentro, e retoma de onde parou. Aviso com "Desfazer" (`desfazer: true` na ação)
  só fecha à mão.
- **Agrupamento:** a mesma `key` atualiza o aviso que já aparece e mostra `×N`.
- **Teclado:** `Alt+T` leva o foco ao aviso mais novo; `Esc` fecha o aviso focado.
- **O cliente HTTP não mostra aviso sozinho.** Quem chama decide: erro de formulário aparece no
  campo, e o aviso só resume. `notifyFromProblem(erro, { title: 'Não deu para salvar.' })` usa o
  título da tela e põe o que a API disse na descrição.

Exemplos em uso:

| Onde | Aviso |
|---|---|
| Adicionar ao carrinho (produto, kit, placa montada) | `200 OK` "Adicionada ao carrinho", "{produto} · {paleta} · {opção}", "Ver carrinho" e "Desfazer", `key: 'cart-add'` |
| Remover do carrinho | `200 OK` "{produto} saiu do carrinho", "Desfazer" |
| Fechar o pedido | `102` "Processing… criando o pedido" → `201 Created` "Pedido criado" |
| CEP recusado na cotação de frete | `422` "CEP não encontrado", "Confira os 8 dígitos." (o campo também fica marcado) |
| Muitas tentativas | `429` "Calma, dev: muitas tentativas", "Tente de novo em {n} s." (do `Retry-After`) |
| Admin: mudar status | `204 No Content` "Status atualizado", com "Desfazer" |
| Admin: gerar SVG | `202 Accepted` "SVG na fila de geração" |

Todos os casos têm um botão em `/dev/componentes`, na seção "Avisos (Toast)".

## Telas

**Loja**
- `/`: home com uma seção por categoria.
- `/catalogo` e `/categoria/:slug`: catálogo, com filtro de tipo.
- `/profissoes` e `/profissao/:slug`: produtos por profissão.
- `/produto/:slug`: página de produto.
- `/monte-sua-placa`: montador (o link guarda a placa; botão "Compartilhar").
- `/kits` e `/kit/:slug`: kits prontos para presente.
- `/quem-faz`, `/changelog` e `/empresas` (pedido de orçamento).
- Em qualquer tela da loja: **Ctrl+K** (ou `/`) abre o terminal da loja. Tente `help`, `cd kits`, `tema escuro` ou `sudo`. E ↑↑↓↓←→←→BA.
- `/carrinho`, `/checkout` e `/pedido/:id`: compra e confirmação.

**Conta**
- `/conta/entrar`, `/conta/cadastro`, `/conta/esqueci`, `/conta/codigo` e `/conta/nova-senha`: acesso e recuperação de senha.
- `/conta`: pedidos.
- `/conta/dados` e `/conta/enderecos`: dados pessoais, telefones e endereços.
- `/conta/suporte`: pedidos de ajuda.

**Admin**
- `/admin/pedidos` e `/admin/suporte`.
- `/admin/orcamentos`: orçamentos de empresas e lista de espera.
- `/admin/faturamento`, `/admin/estoque` e `/admin/calculadora`.
- `/admin/personalizacao`: cores, formatos, acabamentos, paletas e montador (API real).

**Referência:** `/dev/componentes` mostra todos os componentes e estados.

## Regras do projeto

As regras do front (tokens, cores, temas, acessibilidade, conteúdo) estão em [`../docs/front/orientacoes.md`](../docs/front/orientacoes.md). Como cada módulo troca o mock pela API real: [`../docs/front/integracao-com-a-api.md`](../docs/front/integracao-com-a-api.md). Mapa geral da documentação: [`../docs/README.md`](../docs/README.md).

## Acessibilidade

- `npm run test` roda o **axe-core** em todas as telas (rótulos, nomes acessíveis, ARIA, títulos, landmarks).
- `npm run a11y:contraste` confere o contraste dos pares de cor nos dois temas (texto 4,5:1; bordas de controle e foco 3:1).
- Foco visível em todo controle (`:focus-visible`, 2px), inclusive nos rádios customizados.
- Status nunca só por cor: sempre ícone e texto.
- `prefers-reduced-motion` respeitado.
