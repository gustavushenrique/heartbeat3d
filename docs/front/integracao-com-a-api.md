# Integração do front com a API, módulo a módulo

> Como o `app/` sai do mock para a API real **sem mudar nada no que ainda não migrou**.
> Ordem dos módulos: [`../cronograma-backend.md`](../cronograma-backend.md). Rotas novas e
> antigas lado a lado: [`../api/endpoints.md`](../api/endpoints.md).

## A ideia

Hoje tudo é mock. Desde o primeiro dia, **front, API e banco sobem juntos** no ambiente
local (`docker compose up`, ver [`../infra/infraestrutura.md`](../infra/infraestrutura.md)).
A API começa só com `/health`; o front continua inteiro no MSW.

Quando um módulo do back-end fica pronto:

1. O front passa a chamar as **rotas v1** daquele módulo.
2. **Os mocks daquele módulo são apagados**: os handlers do MSW, os dados em `app/mocks/` e
   o estado em `src/mocks/` que só ele usava.
3. Todo o resto continua no mock, **sem mudar nada**.

Não há chave liga-desliga por módulo. Mock apagado é mock que não volta a divergir da API.

## Como o MSW e a API convivem

O MSW já sobe com `onUnhandledRequest: 'bypass'` (`src/main.tsx`): requisição sem handler
segue para a rede. O caminho é este:

```
navegador ──► MSW tem handler para a rota?
               ├── sim ──► resposta do mock (módulos que ainda não migraram)
               └── não ──► Vite proxy /api/v1 ──► API Go :8080 ──► Postgres
```

- **Rotas antigas e novas não colidem.** O mock responde em `/api/...` em inglês
  (`/api/products`); a API real responde em `/api/v1/...` em português (`/api/v1/produtos`).
  Uma rota v1 nunca tem handler no MSW, então sempre chega à API.
- **O proxy do Vite** (`vite.config.ts`) manda `/api/v1` e `/health` para
  `http://localhost:8080` no desenvolvimento. Na produção, front e API ficam no mesmo
  domínio, atrás do mesmo proxy reverso, e não há CORS.
- `VITE_USE_MOCKS=false` desliga o MSW inteiro. Só faz sentido quando o último módulo
  migrar; até lá, fica `true`.

## O que muda no código, uma vez só (módulo 0)

1. **Handlers do MSW separados por módulo**, um arquivo por grupo, para apagar um sem
   tocar nos outros:

   ```
   src/mocks/handlers/
     acesso.ts        clientes.ts      catalogo.ts      personalizacao.ts
     frete.ts         pedidos.ts       producao.ts      suporte.ts
     financeiro.ts    comunidade.ts    orcamentos.ts
     comum.ts         (o que mais de um mock usa; sai com o último)
     index.ts         (junta os que ainda existem)
   ```

   A separação não mudou comportamento: os testes continuaram passando como estavam. Os
   módulos 5 (cadastro de produtos) e 8 (pagamento) são novos e não têm mock para apagar.

2. **O cliente HTTP entende os dois formatos de resposta.** `src/api/client.ts` passa a
   reconhecer o envelope (`{ success, message, data, error }`) e o problem+json do mock,
   e entrega a mesma coisa para as telas (resposta que não é JSON, como o 403 e o 429 do
   Cloudflare, vira erro de rede com mensagem própria): o dado em caso de sucesso, ou um `ApiError` com
   `status`, `code` (`ERR_*`), `message` e `fieldErrors` (de `data.campos`). Quando o último
   módulo migrar, o ramo do problem+json é apagado.

3. **Rotas v1 com o prefixo próprio.** As funções novas em `src/api/` usam `/v1/...`; as do
   mock continuam como estão até o módulo delas.

4. **Proxy do Vite** para `/api/v1` e `/health`. O destino é `http://localhost:8080`, ou o
   valor de `API_PROXY_TARGET` (dentro do Compose, `http://api:8080`).

5. **Tipos gerados do contrato.** `npm run api:tipos` lê `api/openapi.yaml` e escreve
   `src/api/v1.gerado.ts`, que é versionado e não se edita. Rode de novo sempre que o
   contrato mudar.

## O que cada módulo faz no front

Para o módulo N, nesta ordem:

1. **Tipos:** os tipos daquele módulo saem de `src/api/types.ts` e passam a ser **gerados**
   de `api/openapi.yaml` (`npm run api:tipos`), com os campos do contrato v1
   (`preco_centavos`, `forma_pagamento`).
2. **Funções** em `src/api/endpoints.ts` apontando para as rotas v1.
3. **Telas** ajustadas aos campos novos e aos códigos `ERR_*` (a tela decide pelo `code`,
   mostra a `message`).
4. **Apagar o mock:** o arquivo de handlers do módulo, os dados em `app/mocks/` e o estado
   em `src/mocks/` que só ele usava. Se outro mock ainda usa um dado (ex.: o mock de pedidos
   usa produtos), ele fica até o último usuário migrar.
5. **Testes:** os testes de tela do módulo passam a usar handlers de teste **no formato
   v1**, declarados no próprio teste ou em `src/test/handlers/<módulo>.ts`. Eles simulam a
   API, não o mock antigo. Teste de integração de verdade (front + API + banco) é o roteiro
   manual do módulo, no navegador.
6. `npm run build`, `npm run lint`, `npm run test` passando; fluxo conferido no navegador
   com a API real.

## Dependências entre módulos

Um módulo pode precisar de dado que outro ainda serve pelo mock. A regra: **quem migra
passa a ser a fonte; quem ainda é mock lê do mock até migrar.**

| Situação | O que fazer |
|---|---|
| Catálogo (3) migrou; pedidos (7), frete (6), produção (9) e comunidade (12) ainda eram mock (até a 9.3) | Quem migra passa a ser a fonte: esses mocks **consultam o catálogo na rota v1** (`src/mocks/catalogoDaApi.ts`) para validar o item e calcular o preço, em vez de aceitar o que o carrinho manda. É um `fetch` comum para `/api/v1`: no navegador ele chega à API real, porque nenhum handler do MSW responde `/api/v1`; nos testes, ao simulador. Limitação até o módulo 7: o mock acha o produto pela vitrine, então **produto oculto não fecha pedido** no mock. O `produtos.json` fica só para os pedidos de exemplo do admin, o financeiro, a fila pública e a lista de espera |
| Acesso (1) e clientes (2) migraram; pedidos (7) e suporte (10) ainda são mock | O mock aceita qualquer `Authorization` e acha a conta mock pelo **e-mail de quem está logado** (lido da store da sessão, porque os handlers do MSW rodam na própria página); se não existir, cria uma vazia. É `accountFromRequest`, em `src/mocks/accounts.ts`, e sai com o último mock que usa conta |
| Pedido (7.1) migrou; suporte (10) ainda é mock | O mock do suporte liga o chamado ao pedido **lendo o pedido na rota v1** (`pedidoDaApi`), com a sessão de quem abriu o chamado: a API só devolve o pedido ao dono |
| Pedidos do admin (9.1) migraram; lotes e fila pública (9.3) eram mock até 25/12/2026 | Resolvido na 9.3: os lotes e a fila pública leem a API, com os pedidos de verdade |
| Frete (6) migrou; pedidos (7) ainda é mock (até 21/11) | O checkout manda ao mock o `quoteId` (o `cotacao_id` da API) e o id da opção. O mock **lê a cotação na rota v1** (`cotacaoDaApi`, em `src/mocks/catalogoDaApi.ts`) e cobra o valor cotado; cotação vencida volta como erro do campo de frete. A conferência dos itens pela assinatura da cotação fica para o pedido de verdade (módulo 7). O embrulho do mock continua com o valor provisório, igual ao da API (PN-050) |

## Sessão e chamadas autenticadas (desde o módulo 1)

- **O token de acesso vive só em memória** (`src/features/account/session.ts`), nunca no
  `localStorage`. Quem sobrevive ao F5 é o cookie de refresh, `HttpOnly`: ao abrir, o app pede a
  renovação. Uma marca sem segredo (`hb3d-sessao`) evita essa chamada para quem nunca entrou e
  avisa as outras abas de um logout.
- **Enquanto a renovação da abertura não responde, o estado é `carregando`.** Tela que exige
  login espera esse estado acabar antes de mandar para `/conta/entrar`.
- **O cliente HTTP renova sozinho.** Em `ERR_SESSAO_EXPIRADA` ele renova uma vez e repete a
  requisição; em `ERR_SESSAO_REVOGADA` ou `ERR_NAO_AUTENTICADO`, limpa a sessão local.
- **Só uma renovação por vez**, na aba e entre abas (`navigator.locks`): o refresh é rotativo, e
  dois pedidos com o mesmo cookie derrubariam a sessão (RN-012).
- **Turnstile:** `useTurnstile('acao')` entrega o token e o widget. O token é de uso único:
  chame `reset()` depois de cada envio.
- **Testes de tela** usam o simulador de `src/test/handlers/acesso.ts`, com contas prontas
  (`entrarComo`, `entrarComoAdmin`) e a leitura do código enviado (`codigoEnviadoPara`).

## Perfil e números (desde o módulo 2)

- **CPF, telefone e CEP trafegam só com dígitos.** A máscara é aplicada na hora de mostrar
  (`maskCpf`, `maskPhone`, `maskCep`) e tirada antes de enviar.
- **`PUT /sessao` manda o perfil inteiro.** "Meus dados" reenvia os endereços como estão, e
  "Endereços" reenvia nome, CPF e telefones: lista que falta no corpo é erro.
- **Erro de campo vem com o caminho completo** (`telefones[1].numero`) e aparece no campo.
- **CEP:** `consultarCep` só é chamado com os 8 dígitos e é ajuda de preenchimento (RN-025).
  404 e 503 viram um aviso embaixo do campo, e a pessoa preenche à mão. A consulta passa por
  `consultaDeCep` (`src/api/queries.ts`), com 24 horas de cache na tela, e é a mesma em três
  lugares: o formulário de endereços e a linha "Entrega em {bairro} · {cidade}/{UF}" do frete,
  no carrinho e no checkout (`DestinoDoCep`). CEP não achado ou serviço fora do ar não mostram a
  linha.
- **O checkout ainda é mock:** ele lê o perfil da API para preencher o formulário, mas a compra
  não grava telefone nem endereço no perfil até o módulo 7.

## Catálogo (desde o módulo 3)

- **Categorias, paletas, cores, profissões, montador, produtos e kits vêm da API.** As
  categorias deixaram de ser fixas no front: nome, título, comando e descrição chegam em
  `GET /categorias`, e o menu aparece quando a resposta chega.
- **O servidor já filtra o que se oferece.** A tela não recalcula RN-038: usa `paletas` do card
  e `paletas_oferecidas` do detalhe (por material). `lib/palettes.ts` só converte a paleta do
  contrato para o formato das prévias (`coresDaPaleta`).
- **O preço da tela é estimativa** (opção + acréscimo do material). O "a partir de" vem pronto
  do servidor (RN-054).
- **Busca** (`/catalogo?q=` e o terminal Ctrl+K) vai ao servidor: sem acento, de 2 a 60
  caracteres. O terminal espera 250 ms depois da última tecla. Fora do tamanho, a tela mostra a
  mensagem de `ERR_VALIDACAO` em vez do aviso de falha.
- **Cache:** as respostas trazem `ETag` e `Cache-Control: public, no-cache`. As queries do
  catálogo ficam frescas por um minuto dentro da aba; ao buscar de novo, a API responde 304 se
  nada mudou.
- **Carrinho, versão 2:** o item guarda o id da opção (`optionId`) no lugar de tamanho e nível, e
  os slugs do catálogo. Carrinho salvo antes do módulo 3 é descartado ao abrir, porque aponta
  para produtos do mock.
- **Testes de tela** usam o simulador de `src/test/handlers/catalogo.ts`, que lê o próprio seed da
  API (`api/db/seed/*.json`): os testes veem o mesmo catálogo do banco local.
  `tirarCorDeEstoque` e `tirarProdutoDeVenda` mudam o estado para um teste.
- **Admin de personalização (desde o módulo 4):** o simulador de `src/test/handlers/personalizacao.ts`
  altera o mesmo cadastro que o do catálogo lê. O teste salva no admin, abre o montador e
  confere que a mudança chegou à loja. A tela invalida as chaves `['admin', 'personalizacao']`
  e `['catalogo']` depois de cada escrita.

## Tabela de migração

Preencher ao concluir cada módulo.

| Módulo | Rotas v1 no ar | Mocks apagados | Data |
|---|---|---|---|
| 0 Fundação | `/health`, `/ready` | — | 15/11/2026 |
| 1 Acesso | `/auth/*`, `PUT /sessao/senha`, `GET /admin/sessao` | `handlers/acesso.ts`; senhas, sessões e códigos de `src/mocks/accounts.ts` | 16/11/2026 |
| 2 Clientes | `GET`/`PUT /sessao`, `GET /ceps/:cep` | `handlers/clientes.ts`; telefones, endereços e CPF de `src/mocks/accounts.ts` | 17/11/2026 |
| 3 Catálogo | `/categorias`, `/produtos`, `/produtos/:slug`, `/paletas`, `/cores`, `/profissoes`, `/montador`, `/kits`, `/kits/:slug` | `handlers/catalogo.ts`; `mocks/kits.json`, `montagem.json`, `profissoes.json`; paletas, montador, profissões, resumo e detalhe de produto de `src/mocks/db.ts`; kits de `src/mocks/extras.ts`. `produtos.json` fica para os mocks de pedidos de exemplo, financeiro e comunidade | 17/11/2026 |
| 4 Personalização | `/admin/cores`, `/admin/formatos`, `/admin/acabamentos`, `/admin/paletas` (com `/:id`), `/admin/montador` | `handlers/personalizacao.ts`, `mocks/personalizacao.json`; o cadastro (`registry`) de `src/mocks/db.ts`. O mock do financeiro passou a conferir a cor pela API (`coresDaApi`) | 17/11/2026 |
| 5 Produtos (admin) | `/admin/produtos` (com `/:id`, `/publicar`, `/inativar`, `/vitrine`, `/duplicar`), `/admin/kits` (com `/:id`), `/admin/profissoes` (com `/:id`) | — (novo) | 18/11/2026 |
| 6 Carrinho e frete | `POST /carrinho/calcular`, `POST /frete/cotacao`, `GET /frete/cotacao/:id` | `handlers/frete.ts`; `shippingOptions` de `src/mocks/db.ts` (os pedidos de exemplo do admin ficaram com um frete fixo, só deles); os tipos `ShippingOption` e `ShippingQuoteRequest` | 20/11/2026 |
| 7.1 Pedido | `POST /pedidos`, `GET /pedidos/:id`, `PUT /pedidos/:id/itens/:item_id/texto`, `GET /sessao/pedidos` | `handlers/pedidos.ts` (`/orders`, `/me/orders`); a conta criada pelo pedido em `accounts.ts`; `priceBuild`, `saveOrder` e `nextOrderNumber` de `db.ts`; os tipos `CreateOrderRequest` e `CustomerOrderSummary`. O `pedidos.json` fica para o admin de pedidos, a produção e o financeiro mockados (módulos 9 e 11) | 21/11/2026 |
| 7.2 Cupons | `/admin/cupons` (com `/:id`, `/desativar`, `/usos`); cupom em `POST /carrinho/calcular` e `POST /pedidos`; `cupons_destaque` em `GET /produtos/:slug` | — (novo) | 21/11/2026 |
| 7.3 Banners da home | `GET /banners`, `/admin/banners` (com `/:id` e `/ordem`) | — (novo; o hero fixo da home saiu do código e virou o primeiro banner do seed) | 21/11/2026 |
| 8 Pagamento | | — (novo) | |
| 9 Produção | 9.1: `/admin/pedidos` (com `/:id`, `/status`, `/previsao`, `/pagamentos`, `/estornos`), `/admin/contadores`; 9.2: `/admin/pedidos/:id/etiqueta` (com `/impressao`), `/admin/configuracao`, `/admin/embalagens`; 9.3: `/admin/producao/lotes`, `/admin/pedidos/:id/itens/:item_id/impressao`, `/admin/configuracao/producao`, `GET /fila` | 9.1: a lista, o detalhe, o status e o SVG do admin; 9.3: `handlers/producao.ts` inteiro (lotes e fila), a fila pública de `src/mocks/extras.ts` e os tipos `ProductionBatch` e `PublicQueue` | 22/11, 23/11 e 25/12/2026 |
| 10 Suporte | | `handlers/suporte.ts`, chamados de `accounts.ts` | |
| 11 Financeiro | | `handlers/financeiro.ts`, `src/mocks/finance.ts` | |
| 12 Comunidade | | `handlers/comunidade.ts`, `changelog.json` | |
| 13 Orçamentos | | `handlers/orcamentos.ts`, `src/mocks/extras.ts` | |
