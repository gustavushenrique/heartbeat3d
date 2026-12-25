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
  Módulos 1 a 9 já falam com a API; o resto ainda roda sobre mock (MSW). 268 testes, axe-core
  em todas as rotas.
- **API** (`api/`): Go + PostgreSQL 18, construída módulo a módulo; módulos 0 a 9 prontos (o
  arquivo de impressão espera o script, PT-023).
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
- Os testes de tela não aplicam o CSS: erro de layout (o menu recolhido mostrando os nomes, por um
  `display: contents` que anulava o recorte) passa verde. Mudança de CSS se confere no navegador.
- Menu, calendário ou etiqueta dentro de tabela ou de área com rolagem é cortado (`overflow` corta
  o que passa da caixa). Use o `MenuDeAcoes` e o `CampoDeData`, que abrem num portal com posição
  fixa e sobem quando falta espaço embaixo.
- A navegação do roteador (`v7_startTransition`) chega depois de uma atualização do Zustand: limpar
  a sessão e navegar no mesmo clique faz a tela protegida ver a sessão vazia primeiro. O "Sair"
  marca `saiuPorVontade` na sessão, e as telas protegidas mandam para a home.

**Back-end (do módulo 0)**
- O `go mod tidy` apaga do `go.mod` a dependência que nenhum arquivo importa ainda: baixe a
  biblioteca junto com o código que a usa.
- `go tool sqlc` compila o sqlc na primeira vez (alguns minutos, com cgo); depois é imediato.
- O sqlc não entende `CREATE DOMAIN`: coluna de domínio vira `interface{}`. Use `CHECK` na coluna.
- Coluna derivada (`CASE`, expressão booleana) sai do sqlc como `interface{}` ou não nula: prefira
  a coluna crua ou um `LEFT JOIN`, que o sqlc tipa como anulável.
- Desde o Postgres 17, `CREATE INDEX` roda com `search_path` restrito: função chamada dentro do
  índice precisa do schema (`public.sem_acento`).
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

**Etapa A2, módulo 1 (acesso), concluída em 16/11/2026.** Cadastro em duas etapas, login,
"esqueci minha senha", sessão e proteção do `/admin` rodam pela API real; o mock de acesso foi
apagado.

- API: `usuario`, `codigo_verificacao` e `sessao`; Argon2id com pepper; JWT de 15 minutos com
  refresh rotativo e fingerprint em cookies; detecção de reuso com aviso por e-mail; Turnstile
  validado no servidor; comando `create-admin`; três rotinas de limpeza no worker.
- Front: sessão só em memória, recuperada pelo refresh ao abrir; renovação automática do token;
  lista de requisitos da senha; tela de código também no cadastro; `/admin` exige o papel.
- Testes: `go test ./...` cobre o módulo pela cadeia inteira, contra Postgres real; 135 testes
  no front, com um simulador da API v1 em `app/src/test/handlers/acesso.ts`.

**Falta conferir no navegador** os checklists de
[`validacao/modulo-00-fundacao.md`](./validacao/modulo-00-fundacao.md) e
[`validacao/modulo-01-acesso.md`](./validacao/modulo-01-acesso.md).

Decisões desta etapa:

- **Cadastro com e-mail que já tem conta responde igual** ao de e-mail novo, e o dono recebe um
  aviso por e-mail (RN-006). Saiu o `ERR_EMAIL_EM_USO`.
- **O reenvio de código é contado em memória**, por e-mail, para valer também para quem não tem
  conta. Com mais de uma instância da API, cada uma conta a sua (DT-01).
- **Duas abas não renovam a sessão ao mesmo tempo:** o front usa uma trava entre abas. A regra
  do servidor continua rígida (RN-012): refresh antigo que reaparece encerra a sessão.
- **`create-admin` não recebe senha.** Conta nova de admin nasce sem senha, e a pessoa entra pela
  primeira vez com código.
- **Logout identifica a sessão pelo cookie de refresh**, sem exigir o token de acesso: dá para
  sair com o token vencido.
- **Teto de `/auth`: 20 requisições por minuto por IP** (`RATE_LIMIT_AUTH_PER_MINUTE`, PT-012).
- **Turnstile no desenvolvimento** usa as chaves de teste do Cloudflare e precisa de internet;
  domínio e ação só são conferidos com `TURNSTILE_HOSTNAMES` preenchida, obrigatória em produção.

**Etapa A3, módulo 2 (dados do cliente), concluída em 17/11/2026.** "Meus dados" e "Endereços"
rodam pela API real, e o checkout, o suporte e o "me avise" leem o perfil dela; o mock de
clientes foi apagado.

- API: `telefone` e `endereco`; `GET` e `PUT /sessao`, com as listas substituídas numa transação;
  CPF pelo dígito verificador; consulta de CEP em `GET /ceps/:cep`, pelo ViaCEP, com cache.
- Front: telas com os campos do contrato, erro do servidor no campo certo, e o CEP preenchendo
  rua, bairro, cidade e UF.
- Testes: 141 no front; na API, o módulo é testado pela cadeia inteira, inclusive com dois
  clientes (um não alcança o que é do outro).

**Falta conferir no navegador** os checklists dos módulos
[0](./validacao/modulo-00-fundacao.md), [1](./validacao/modulo-01-acesso.md) e
[2](./validacao/modulo-02-clientes.md).

Decisões desta etapa:

- **Telefone em formato rígido** (RN-021): celular com 11 dígitos e 9 depois do DDD, ou fixo com
  10. O banco também confere, por `CHECK`.
- **Até 5 telefones e 5 endereços** por pessoa.
- **O servidor corrige o principal** em vez de recusar (RN-023).
- **Consulta de CEP no servidor, como ajuda e não como validação** (RN-025): CEP desconhecido
  ou ViaCEP fora do ar não impedem salvar. Cache de 24 horas em memória e teto de 30 consultas
  por minuto por IP.
- **Um CPF por conta** (PN-031, decidida em 17/11): o índice único do banco recusa o repetido
  com `ERR_CPF_EM_USO`. Trocar e apagar são livres até o primeiro pedido pago; a trava entra no
  módulo 7.
- **Números trafegam só com dígitos** (CPF, telefone, CEP); a máscara é da tela.

**Armadilhas até os próximos módulos:**

- Pedidos e suporte ainda são mock. O mock não confere o token real: ele acha a conta mock pelo
  e-mail de quem está logado, ou cria uma
  ([`front/integracao-com-a-api.md`](./front/integracao-com-a-api.md#dependências-entre-módulos)).
- O checkout ainda é mock: uma compra **não grava** telefone nem endereço no perfil. Isso volta
  no módulo 7.
- Todas as consultas de CEP saem do IP do servidor, e o ViaCEP bloqueia abuso por IP. O cache e
  o limite por visitante reduzem o risco; se virar problema, o provedor troca sem mexer no front.

**17/11/2026, entre o módulo 2 e o 3.**

- **CPF único por conta** (PN-031): migração `000004_cpf_unico`, erro `ERR_CPF_EM_USO` no campo
  do CPF, testado na API e na tela.
- **CPF sem cifra na coluna:** a LGPD não exige essa técnica. O que protege de verdade é o dump
  do backup sair cifrado com `age` (PT-006), o CPF mascarado nas listas do admin (PT-027) e a
  cifra reavaliada se surgir motivo (PT-028), já com o desenho anotado.
- **Pendências resolvidas saem do arquivo**; a decisão do dono fica em
  [`negocio/decisoes.md`](./negocio/decisoes.md).

**Etapa A4, módulo 3 (catálogo), concluída em 17/11/2026.** A loja inteira navega com dados do
banco: home, catálogo, categorias, busca, produto, montador, kits, profissões, mega menu e o
terminal (Ctrl+K). O mock do catálogo foi apagado.

- API: migração `000005_catalogo` (18 tabelas), nove rotas públicas em `/api/v1`, busca sem acento
  por índice de trigramas, paletas filtradas por material, kits com soma avulsa e economia, cache
  com `ETag`. Seed em `api/db/seed/*.json`, carregado por `cmd/seed` (o Compose roda sozinho).
- Front: tipos do contrato no catálogo; categorias vindas da API (saíram de `lib/labels.ts`);
  carrinho na versão 2, com o id da opção; o terminal busca no servidor.
- Testes: 142 no front, com um simulador do catálogo que lê o seed da API; na API, a vitrine é
  testada pela cadeia inteira contra o seed de verdade.

**Falta conferir no navegador** os checklists dos módulos
[0](./validacao/modulo-00-fundacao.md), [1](./validacao/modulo-01-acesso.md),
[2](./validacao/modulo-02-clientes.md) e [3](./validacao/modulo-03-catalogo.md).

Decisões desta etapa:

- **"A partir de" com o material mais barato** (RN-054, nova).
- **Dados de produção opcionais** (peso, embalagem, filamento, impressão) até os valores reais
  (PN-025, antes do módulo 6). A publicação passa a exigi-los no módulo 5.
- **Subcategoria única dentro da raiz:** porta e mesa existem em Decoração e em Personalizáveis.
- **Os mocks que ficam leem o catálogo da API** (`src/mocks/catalogoDaApi.ts`): o de pedidos
  valida e calcula o preço sobre os dados reais.
- **Seed só cria**, pelo slug: rodar de novo não duplica nem desfaz edição.
- **Identificadores públicos:** paleta, cor, material, formato, acabamento e frase pelo slug;
  produto, opção e kit pelo id.

**Armadilhas até os próximos módulos:**

- **Produto oculto não fecha pedido no mock:** o mock de pedidos acha o produto pela vitrine.
  Volta a funcionar no módulo 7.
- **Imagens do produto ainda não saem na API** (módulo 5, PT-026); a vitrine usa a prévia gerada.

**Fora dos módulos, em 17/11/2026:** avisos novos no estilo "Status HTTP" (`notify`, em
`app/src/components/Toast/`), no topo à direita, com 382 px, e um **sininho** no cabeçalho com o
histórico da sessão. Adicionar ao carrinho não leva mais à página do carrinho: o aviso oferece
"Ver carrinho" e "Desfazer". O total do montador saiu do rodapé fixo para a coluna da prévia. O frete, no
carrinho e no checkout, mostra para onde vai o pedido ("Entrega em Centro · Uberlândia/MG"), pela
consulta de CEP da API.

**Etapa A5, módulo 4 (admin: personalização), concluída em 17/11/2026.** Cores, formatos,
acabamentos, paletas e o montador são cadastrados no admin pela API real, e o que se salva
aparece na loja na hora. O mock de personalização foi apagado.

- API: migração `000006_admin_personalizacao` (só o `DELETE` nas tabelas de ligação); CRUD com
  `uso` de cada item, exclusão lógica recusada quando em uso, montador salvo inteiro numa
  transação travada, auditoria de toda escrita só com o que mudou.
- Front: aba nova de Paletas e de Montador; o editor de cadastro genérico sobre o contrato v1; o
  simulador de testes do admin altera o mesmo cadastro que o do catálogo lê.
- Testes: 164 no front; na API, o módulo é testado pela cadeia inteira, com o admin, o cliente e
  o visitante.

**Falta conferir no navegador** os checklists dos módulos
[0](./validacao/modulo-00-fundacao.md), [1](./validacao/modulo-01-acesso.md),
[2](./validacao/modulo-02-clientes.md), [3](./validacao/modulo-03-catalogo.md) e
[4](./validacao/modulo-04-personalizacao.md).

Decisões desta etapa:

- **O admin cria e edita paletas** (PN-022, decidida em 17/11): RN-049.
- **Slug imutável**, tirado do nome na criação (RN-048). Renomear muda só o nome.
- **A vitrine revalida sempre** (`Cache-Control: public, no-cache` com `ETag`): o que o admin
  salva aparece na hora, ao custo de uma ida ao servidor quase sempre respondida com 304.
- **Edição inteira por `PUT`**, e não `PATCH`: o formulário manda o item todo.
- **O domínio valida, o binding só limita tamanho:** todos os campos errados voltam de uma vez.
- **Excluir abre um diálogo** (17/11, depois do módulo): item em uso não oferece exclusão, só
  "Marcar como indisponível" (RN-041) ou a explicação, no caso da paleta; a API continua
  recusando com 409. Os cards de uma linha do cadastro têm a mesma altura.
- **Paleta em uso em produtos e kits só sai depois do módulo 5**, que traz a tela para tirá-la
  deles.

**Para você:** cadastrar as cores reais da bancada, com o hex calibrado por foto (PN-017).

**Etapa A6, módulo 5 (admin: produtos, kits e profissões), concluída em 18/11/2026.** O cadastro
de produtos, kits e profissões roda pela API real, com as telas desenhadas em
`telas-referencia/admin-produtos-referencia.zip`. Não havia mock para apagar.

- API: migração `000007_admin_produtos` (rascunho sem descrição e sem prazo, opção sem preço no
  rascunho, `DELETE` nas listas trocadas inteiras); 18 rotas em `/admin/produtos`, `/admin/kits`
  e `/admin/profissoes`; conferência de publicação (RN-033) no domínio, devolvida por campo em
  `ERR_PRODUTO_INCOMPLETO`; auditoria de toda escrita, com o status como `STATUS`.
- Front: `/admin/produtos` (lista com filtros na URL, criação num diálogo), o editor em página
  longa com índice, checklist e prévia ao vivo, `/admin/kits[/:id]` e `/admin/profissoes` (sobre
  o cadastro genérico do módulo 4).
- Testes: 190 no front, com o simulador `src/test/handlers/produtos.ts`; na API, o módulo é
  testado pela cadeia inteira.

**Falta conferir no navegador** os checklists dos módulos
[0](./validacao/modulo-00-fundacao.md) a [4](./validacao/modulo-04-personalizacao.md) e o
[5](./validacao/modulo-05-produtos.md).

Decisões desta etapa:

- **RN-033 vale também ao salvar produto publicado**, e passou a exigir os dias de produção e
  preço em toda opção ativa. Os 42 produtos do seed só voltam a ser salvos no editor depois de
  ter a embalagem (PN-025).
- **Excluir produto em kit é permitido**; o kit sai da loja até o item ser trocado (RN-051).
  Produto vendido não sai (RN-039): a conferência por pedido entra no módulo 7 (`TODO(decisão)`).
- **Slug de profissão e de kit nasce do nome e não muda** (RN-048 ampliada). O do produto muda até
  a primeira publicação (RN-034).
- **Opção atualizada pelo id**, porque carrinho e kit apontam para ela; a que está em kit não sai
  do produto. Trocar tamanho por nível deixa as antigas inativas.
- **Paleta do kit vale em todos os itens**: as paletas do próprio produto, menos as proibidas em
  porta. A disponibilidade das cores continua conferida pela vitrine.
- **Toda publicação exige paleta** até a PN-026 (produto sem escolha de cor).
- **Criação num diálogo** sobre a lista (`/admin/produtos/novo` abre a lista com ele); "caracteres
  aceitos" com três escolhas fixas; o limite de caracteres é do texto inteiro, não por linha.
- **Fora do módulo:** imagens do produto (esperam a PT-026), gerador do `catalogo.md` (PT-024),
  cadastro de categorias (seed), arrastar para reordenar (só as setas) e o "quem" na data.

**Armadilhas até os próximos módulos:**

- O aviso do "me avise" ao sair de em breve (RN-121) não é disparado: a lista de espera é do
  módulo 12 (PN-053).
- O aviso de sair sem salvar usa o `useBlocker`, que só existe no roteador de dados: nos testes de
  tela (`MemoryRouter`) ele não é exercitado, só no navegador.

**Etapa A7, módulo 6 (carrinho e frete), concluída em 20/11/2026.** O carrinho e o checkout
mostram o preço calculado pelo servidor, e o frete é cotado no Melhor Envio (sandbox). O mock de
frete foi apagado.

- API: migração `000008_frete` (tabela `cotacao_frete` e embalagem no `formato`);
  `POST /carrinho/calcular`, `POST /frete/cotacao` e `GET /frete/cotacao/:id`; cliente do Melhor
  Envio em `internal/frete`; rotina do worker que apaga as cotações vencidas; seed com embalagens
  provisórias, que completa o que estiver vazio.
- Front: carrinho e checkout sobre o cálculo do servidor (`features/cart/servidor.ts`), item
  indisponível marcado, "faltam … para o frete grátis", opções de frete com prazo e transportadora,
  embrulho com o valor da API; o mock de pedidos lê a cotação real.
- Testes: 197 no front, com o simulador `src/test/handlers/carrinho.ts`; na API, o módulo pela
  cadeia inteira e o cliente do Melhor Envio contra um servidor de teste.

**Falta conferir no navegador** os checklists dos módulos
[0](./validacao/modulo-00-fundacao.md) a [5](./validacao/modulo-05-produtos.md) e o
[6](./validacao/modulo-06-carrinho-frete.md). Para o 6: token do sandbox no `.env` e as cores do
cadastro local disponíveis (em 20/11 estavam todas indisponíveis no banco local, e nada vendia).

Decisões desta etapa:

- **Melhor Envio** como agregador (PN-062), começando pelo sandbox. Serviços: PAC, SEDEX e Jadlog
  .Package; a Loggi saiu, porque o sandbox não a oferece.
- **Frete grátis a partir de R$ 300,00** (RN-159), só na entrega mais barata, sobre o subtotal
  com desconto e sem o embrulho.
- **A cotação é do servidor** (RN-160): vale 30 minutos, presa ao CEP e à assinatura dos itens;
  o pedido manda só os ids.
- **O CEP de destino é conferido na consulta de CEP antes de cotar** (RN-160): o Melhor Envio cota
  até CEP que não existe. Com o ViaCEP fora do ar, a cotação segue sem conferir.
- **Retirada em Uberlândia continua** (RN-161), sempre oferecida, sem endereço.
- **O carrinho calcula mesmo com item indisponível**: o item volta marcado e fora do subtotal; quem
  recusa é o pedido (módulo 7).
- **Embalagem provisória** (PN-025) por tamanho, nível e formato; na placa montada, ela fica no
  formato (campos ainda fora do admin, PT-061). CEP de origem provisório `38400100`: o geral da cidade (`38400000`) é recusado pelas
  transportadoras, e com ele só a retirada aparecia.
- **Embrulho a R$ 5,00, provisório** (PN-050), e o preço vem da API para a tela.
- **Token do painel** numa variável de ambiente, sem o login OAuth: basta para uma loja só.

**Armadilhas até os próximos módulos:**

- O mock de pedidos confere a opção e o valor pela cotação, mas **não confere os itens** pela
  assinatura: isso entra no pedido de verdade (módulo 7), com `domain.HashDosItens`.
- Sem `MELHORENVIO_TOKEN`, a API sobe e a cotação responde `ERR_SERVICO_INDISPONIVEL`; só a
  retirada não basta para fechar compra sem cotação.

**20/11/2026, depois do módulo 6: envio e rastreio decididos** (para o módulo 9). A etiqueta é
gerada pelo admin depois da impressão, no Melhor Envio (RN-162); o pedido ganha os status
`AGUARDANDO_POSTAGEM` e `AGUARDANDO_RETIRADA` (RN-077), com e-mail de pronto para retirada
(RN-164); o rastreio vem só do Melhor Envio, com o histórico no pedido e o status andando sozinho
na postagem e na entrega (RN-163). Falta conferir permissões do token e o formato do rastreio
(PT-063, PT-064).

**Etapa A8, entrega 7.1 (pedido), concluída em 21/11/2026.** O checkout cria o pedido na API, a
página do pedido e "Meus pedidos" leem a API, e o mock de pedidos do cliente foi apagado.

- API: migração `000009_pedidos` (pedido, itens, histórico e o contador sem buraco); `POST
  /pedidos`, `GET /pedidos/:id`, `PUT /pedidos/:id/itens/:item_id/texto` e `GET /sessao/pedidos`;
  autenticação opcional (visitante compra); conta automática com o contato da compra; e-mail de
  confirmação com o link assinado; CPF travado depois do pedido pago. A cotação passou a conferir o
  CEP e cotar ao mesmo tempo.
- Front: conferência do texto no checkout, chave de idempotência por aba, "pedido já feito",
  página do pedido com a linha do tempo dos status novos e a correção do texto, "Meus pedidos" e o
  suporte sobre os pedidos da API.
- Testes: 201 no front, com o simulador `src/test/handlers/pedidos.ts`; na API, a cadeia inteira,
  inclusive dez cliques simultâneos que viram um pedido só.

**Falta conferir no navegador** os checklists dos módulos 0 a 6 e o
[7.1](./validacao/modulo-07a-pedidos.md).

Decisões desta etapa:

- **Duas barreiras contra pedido duplicado** (RN-079): a chave de idempotência, travada no banco
  até o fim da transação, e uma cotação que vira no máximo um pedido.
- **Texto conferido no checkout** (RN-165) e **corrigível até a impressão** (RN-075), inclusive antes
  do pagamento; pago, o pedido vai direto para a fila, sem espera de 24 horas.
- **O link do e-mail não guarda segredo no banco**: o token é o HMAC do id com uma chave derivada
  do segredo do JWT.
- **Cupons**: vale o maior desconto, nunca acumulam, automático só na primeira compra, limites total
  e por pessoa, e acumulam com o desconto do Pix (PN-040, PN-041, PN-042). Entram na 7.2.

**Armadilhas até os próximos módulos:**

- O pedido nasce em "aguardando pagamento" e fica assim até o módulo 8.
- O admin de pedidos, a produção e o financeiro ainda são mock (`pedidos.json`): pedido novo não
  aparece lá até o módulo 9.

**Entrega 7.2 (cupons) concluída em 21/11/2026; o módulo 7 está fechado.** O cupom vale no carrinho,
no checkout e no pedido, com o cadastro em `/admin/cupons` e o destaque na página do produto.

- API: migração `000010_cupons` (cupom, escopo, usos e `cupom_codigo` no pedido); o cálculo como
  regra pura no domínio; a aplicação compartilhada entre o carrinho e o pedido, que trava as linhas
  do cupom antes de contar os usos e reserva o uso na transação; `/admin/cupons` com auditoria.
- Front: campo do cupom no carrinho e no checkout (o código fica guardado no carrinho), linha do
  desconto, aviso de primeira compra, CPF do checkout no cálculo, etiqueta do cupom no produto e a
  tela nova do admin, com o ícone `tag` no design system.
- Testes: 207 no front; na API, "as 3 primeiras" com seis pedidos simultâneos.

**Falta conferir no navegador** os checklists dos módulos 0 a 7, incluindo o
[7.2](./validacao/modulo-07b-cupons.md).

Decisões desta etapa:

- **Cupom de frete grátis zera a entrega mais barata** (RN-060), como o frete grátis por valor.
- **Primeira compra:** logado, aparece no carrinho; visitante, no checkout, com o CPF (RN-064).
- **Categoria inclui as subcategorias**, identificada pelo caminho (`decoracao/porta`); a placa
  montada só entra em cupom do pedido todo (RN-061).
- **Os limites contam os usos reservados e confirmados**, com as linhas travadas; não há contador.
- **Percentual em centésimos de ponto no Go** (15% = 1500), `numeric(5,2)` no banco e decimal em
  texto no JSON: nunca `float`.

**Armadilhas até os próximos módulos:**

- A reserva do cupom só é liberada quando houver cancelamento e expiração de pagamento (módulos 8
  e 9): até lá, pedido abandonado segura a vaga (`TODO(decisão)` na migração).
- A cotação decide o frete grátis pelo subtotal sem o cupom; o pedido recalcula com o desconto.
  Um cupom que derrube o subtotal abaixo de R$ 300,00 só mostra o frete cobrado no pedido.

**Próximo passo: etapa A9, módulo 8 (pagamento).** Depende da PN-060 (gateway, parcelamento e
desconto do Pix) e da PN-061 (prazos do Pix e do boleto). Começa com o plano do módulo.

**Entrega 7.3 (banners da home) concluída em 21/11/2026**, acrescentada antes do pagamento porque o
módulo 8 espera a PN-060 e a PN-061, e a Black Friday é em 27/11. A home abre com um carrossel de
banners cadastrados em `/admin/banners`, inclusive o hero de sempre.

- API: migração `000011_banners`; `GET /banners` devolve só os banners no ar, com o card do produto
  (preço do servidor) e o cupom vigente já resolvidos; o banner cujo produto, destino ou cupom sai de
  cena some sozinho; `/admin/banners` com ordem, limite de 6 ativos conferido com trava e auditoria.
  O hero entra pelo `seed`, só quando a tabela nunca teve banner.
- Front: `Carrossel` e `MenuDeAcoes` no design system; o slide do banner compartilhado entre a home e
  a prévia do editor; a faixa simples quando não há banner; a tela nova do admin; o campo de data da
  loja (`CampoDeData`) no lugar do calendário do navegador, em todo o sistema.
- Testes: 230 no front; na API, o limite de 6 com duas criações simultâneas e o banner saindo do ar
  com o produto inativo e o cupom desativado.

**Falta conferir no navegador** os checklists dos módulos 0 a 7, incluindo o
[7.2](./validacao/modulo-07b-cupons.md) e o [7.3](./validacao/modulo-07c-banners.md).

Decisões desta etapa:

- **Destino só interno, como tipo e slug** (RN-171): o banner nunca guarda URL.
- **Sem foto por enquanto:** o visual é a prévia renderizada do produto; o upload fica na PT-037
  (feito na mesma data, ver adiante).
- **No máximo 6 ativos, passagem a cada 6 segundos** com pausa, e parado com movimento reduzido
  (RN-170, RN-174).
- **O primeiro slide leva o `h1` da home**; os outros, `h2`.
- **Sem marca de terceiros nos banners** (CLAUDE.md): tema do momento com nome e arte próprios.

**Armadilhas até os próximos módulos:**

- O banner confere a vitrine a cada leitura da home (produtos, categorias e kits). Com o catálogo
  grande, vale um cache curto no serviço.

**Próximo passo: etapa A9, módulo 8 (pagamento).** Continua dependendo da PN-060 e da PN-061.

**Rodada de validação e ajustes do admin, 21/11/2026.** Depois da entrega 7.3, conferimos no
navegador o menu do admin, as listas e os campos novos, e ajustamos o que apareceu. Tudo comitado;
fora dos commits, só o `.claude/settings.json`, com mudanças do dono.

- Menu do admin em grupos, na ordem da dependência (Cadastros, Vendas, Gestão), com ícone próprio por
  tela, rodapé com a conta ("Ver loja", "Sair") e marca verde no item aberto. Recolhido: só ícones,
  o nome numa etiqueta fora do menu, que rola com barra fina no recuo. No celular, faixa no topo que
  rola de lado e a conta pelas iniciais.
- Listas do admin no mesmo formato (filtros na URL, chips com contagem, tabela, "⋯" do
  `MenuDeAcoes`): Produtos, Cupons, Banners e agora Kits, com o editor em página própria.
- `CampoDeData` no lugar do calendário do navegador; olho para mostrar a senha em todo campo de senha;
  "Alterar senha" no menu da conta; excluir em vermelho em todo o admin.
- Diálogo "Não dá para excluir" com os produtos e kits pelo nome e link para o editor (a API devolve
  `produtos_em_uso` e `kits_em_uso`); filtro por profissão na lista de produtos do admin.
- Corrigidos: o "Sair" que caía no login, o "⋯" cortado na última linha de Produtos e o espaço entre
  os kits e a faixa de presente na home.
- Testes: 240 no front; `make verificar` passando na API.

**Falta conferir no navegador:**

- O checklist da entrega [7.3](./validacao/modulo-07c-banners.md) (banners e carrossel), que a
  validação desta rodada ainda não cobriu.
- Os checklists dos módulos 0 a 7.2, todos sem conferência.
- O menu, a lista de kits, o calendário e a senha ainda não estão em nenhum checklist; foram
  conferidos nesta rodada, item a item, na conversa.

**Pendências novas desta rodada:**

- **PT-040:** cabeçalho da loja no celular (botões encolhendo, categorias cortadas), com a proposta
  registrada. Adiado a pedido do dono.
- **PN-033:** rever a troca e o reset de senha (código por e-mail em vez da senha atual).
- **PT-038:** contadores no menu do admin, quando pedidos e suporte saírem do mock.
- Sugerido e sem resposta: um teste visual com navegador (Playwright), que pegaria erro de CSS.

**Para o módulo 9**, já combinado: o detalhe do pedido no admin (hoje não existe; o número na lista
vira link), e decidir se o CSV da lista de pedidos continua. O "Gerar SVG" é o arquivo de impressão
(RN-093, PT-023) e ainda roda sobre mock.

**Controles do carrossel e imagem de fundo dos banners, 21/11/2026.** Pedidos do dono durante a
validação da 7.3, antes da Black Friday.

- Carrossel: sem botão de pausa na web; setas nas laterais, numa faixa que o texto do banner respeita;
  tracinhos no centro de baixo, que enchem em 6 s e congelam com o mouse em cima ou o foco (RN-174
  reescrita). O jeito de parar no celular ficou na PT-040.
- Imagem de fundo (RN-172 ampliada, PT-037 resolvida): fundo `IMAGEM`, sozinha ou com o produto por
  cima, com véu marinho. Migração `000012_imagem_de_banner`; upload em `POST /admin/banners/imagens`
  (JPEG, PNG ou WebP, até 2 MB, mínimo 1600×600, conferidos no conteúdo; SVG recusado), o banner
  guarda o `imagem_id`. A API entrega o arquivo: em público só com o banner no ar (cache imutável,
  `nosniff`), no admin pela rota com token. Rotina nova no worker apaga a imagem órfã depois de 24 h.
- Fora do comum: o limite de corpo passou a aceitar exceção por rota; o armazenamento ganhou `Abrir`;
  a `golang.org/x/image` entrou para ler o cabeçalho do WebP; o cliente HTTP do front aceita
  `FormData` e resposta em `Blob`.
- Testes: 244 no front; `make verificar` passando na API.

**Armadilhas desta rodada:**

- No jsdom, o `FormData` e o `File` não passam pelo `fetch` nem pelo `formData()` do Node: o
  `setup.ts` monta o multipart à mão, e o simulador lê o arquivo pelo texto do corpo.
- A imagem é decorativa (`alt=""`): título e texto do banner precisam dizer tudo sozinhos.
- Trocar o fundo de "Imagem" para uma cor solta a imagem ao salvar; a faxina apaga o arquivo no dia
  seguinte. Imagem de banner excluído fica, para a auditoria.

**Falta conferir no navegador** o checklist da [7.3](./validacao/modulo-07c-banners.md), agora com a
seção da imagem de fundo, e os dos módulos 0 a 7.2.

**Próximo passo:** terminar a validação no navegador (7.3 e depois 0 a 7.2) e decidir a PN-060
(gateway, parcelamento e desconto do Pix) e a PN-061 (prazos do Pix e do boleto). Com as duas
decididas, começa a etapa A9, módulo 8 (pagamento), pelo plano do módulo.

**Etapa A9, módulo 8 (pagamento), concluída em 22/11/2026.** O cliente paga na página do pedido,
por Pix ou cartão, pelo Mercado Pago, e cancela sozinho até a impressão. A PN-060 e a PN-061 foram
decididas ([`negocio/decisoes.md`](./negocio/decisoes.md)). Não havia mock de pagamento para apagar.

- API: migração `000013_pagamentos` (`pagamento`, `estorno`, `evento_pagamento`, prazo e data de
  pagamento no pedido, desconto do Pix por item, três e-mails novos); cliente da API de Orders em
  `internal/pagamento`; serviço `pagamentos` (cobrar, aviso, expirar, cancelar, estornar); rotas
  `/pedidos/:id/pagamento`, `/pedidos/:id/cancelamento`, `/webhooks/pagamentos` (fora do teto por
  IP) e `/admin/pedidos/:id/pagamentos|estornos`; duas rotinas novas no worker, a cada minuto.
- Front: bloco de pagamento em `/pedido/:id` (QR e copia e cola com contagem, ou o Card Payment
  Brick, `@mercadopago/sdk-react` 1.0.7), "Cancelar pedido" com confirmação, preço no Pix no produto,
  no carrinho e no checkout, boleto fora.
- Provado contra o sandbox em 22/11: Pix gerado; cartão recusado e depois aprovado em 2x, com o
  pedido mudando só com o aviso assinado (o falso recusado com 401); taxa real gravada (7,51% no 2x
  sem juros, 4,98% no 4x com juros, que o cliente pagou); cancelamento com estorno total e taxa
  devolvida; pedido Pix vencido cancelado pelo worker.
- Testes: 250 no front; `make verificar` passando na API.

**Falta conferir no navegador** o checklist do [módulo 8](./validacao/modulo-08-pagamento.md), que
pede o túnel (`cloudflared`) para o aviso do Mercado Pago chegar, e os dos módulos 0 a 7.3.

Decisões desta etapa:

- **Mercado Pago, API de Orders, com o cartão no Card Payment Brick** (RN-080, RN-084): o cartão
  nunca passa pela API da loja, e o pagamento fica todo no front.
- **Pix com 3% de desconto** (RN-086) e **parcelas pela parcela mínima de R$ 50 sem juros, até 3x,
  e até 5x com juros do cliente** (RN-085). O sem juros é configurado na conta do gateway, que o
  aplica pelo valor; a loja repete a regra para anunciar e confere o máximo de 5x.
- **Pix vale 15 minutos, cartão 1 hora** (RN-082); o prazo é do pedido, e a reserva do cupom vence
  com ele.
- **Só o aviso do gateway muda o pedido** (RN-081), mesmo com o cartão aprovado na hora. Pagamento
  que chega depois do cancelamento, ou em duplicidade, é devolvido sozinho.
- **Cancelamento pelo cliente até a fila, com estorno automático** (RN-087); o cupom volta no
  cancelamento, e o frete volta antes da postagem (RN-088). Chargeback é só registrado (RN-089).
- **A taxa sai do líquido do pagamento, não da lista de taxas**, que no sandbox veio incompleta; a
  taxa devolvida em cada estorno é a diferença do total devolvido.
- **Painel financeiro** (módulo 11) com custo do produto, do envio e da transação e o que sobra; a
  taxa real já é gravada.

**Armadilhas desta etapa:**

- O cartão de teste antigo do Mercado Pago (`5031 4332 1540 6351`) é recusado com 422 genérico na
  API de Orders; o atual é `5480 8328 0103 3311`.
- **Dependência nova no front não chega sozinha ao container:** o `node_modules` do `app` é um volume
  próprio (`app-node-modules`), que nem o `--build` renova. Depois de um `npm install`, rode
  `docker compose exec app npm ci` e `docker compose restart app`; sem isso, o Vite acusa "Failed to
  resolve import".
- O SDK do Mercado Pago não roda no jsdom: os testes de tela trocam o `@mercadopago/sdk-react` por
  um formulário falso (`src/test/pagamento.test.tsx`).
- Sem o túnel (`cloudflared tunnel --url http://localhost:8080`, com a URL no painel de Webhooks),
  o aviso do Mercado Pago não chega à máquina. A rede de segurança do worker confirma o pedido pago
  2 a 3 minutos depois, consultando o gateway (RN-081); com o túnel, é em segundos. Em produção o
  aviso chega pelo Cloudflare (PT-067).
- O admin de pedidos ainda é mock: o estorno pelo admin só existe na API até o módulo 9.

**Próximo passo:** validar no navegador (módulo 8, com o túnel, e depois 0 a 7.3) e começar a
etapa A10, módulo 9 (admin de pedidos e produção), pelo plano do módulo.

**Etapa A10, entrega 9.1 (pedidos no admin), concluída em 22/11/2026.** O módulo 9 foi dividido em
três entregas: **9.1** pedidos no admin, **9.2** envio (etiqueta, retirada, rastreio) e **9.3**
produção (lotes, fila pública, capacidade).

- API: `GET /admin/pedidos` (filtros de status, busca e atrasados, paginada, com as contagens),
  `GET /admin/pedidos/:id`, `PATCH /admin/pedidos/:id/status`, `PUT /admin/pedidos/:id/previsao` e
  `GET /admin/contadores`. Migração 000014: data prevista e nova previsão de envio no pedido, com a
  data prevista dos pedidos já pagos preenchida.
- O admin faz à mão só o que o pagamento e o envio não fazem: na fila → imprimindo, pronto para
  retirada → entregue, e o cancelamento, que devolve o dinheiro pelo serviço de pagamentos e manda
  o e-mail "Precisamos cancelar…" com o motivo.
- Front: `/admin/pedidos` (indicadores, chips, busca, filtros na URL) e `/admin/pedidos/:id` (itens,
  cliente, entrega, pagamento com estorno, histórico, nova previsão); contadores ao lado de
  "Pedidos" no menu (PT-038); "Atrasado" e a previsão de envio na página do cliente.
- Mock apagado: a lista, o detalhe, o status e o SVG do admin (`AdminOrdersPage`,
  `features/admin/mutations.ts`, as rotas em `mocks/handlers/producao.ts`). Os lotes e a fila
  pública ficam no mock até a 9.3; o painel "Por cores e acabamento" saiu da tela de pedidos e volta
  com os lotes de verdade.
- Testes: 254 no front; `make verificar` passando na API.

**Falta conferir no navegador** o checklist da
[9.1](./validacao/modulo-09a-pedidos-admin.md), o do [módulo 8](./validacao/modulo-08-pagamento.md)
e os dos módulos 0 a 7.3.

Decisões desta etapa (22/11):

- **Atrasado não é status** (RN-077): a data prevista é o pagamento mais os dias de produção, em
  dias úteis no fuso de Brasília; o admin informa a nova previsão, que vai por e-mail, e o cliente
  vê o atraso e a nova data (PN-056).
- **Cada item no seu lote** (RN-090, PN-013), **a fila pública mostra a cidade** (RN-092, PN-052),
  **capacidade de 6 por dia editável pelo admin**: para a 9.3.
- **Rastreio por consulta do worker de 3 em 3 horas** (RN-163); o webhook do Melhor Envio exige
  aplicativo OAuth e fica para depois (PT-064). O token atual já tem as permissões de etiqueta e
  rastreio. Tudo em tela, sem CSV; o arquivo de impressão espera o script (PT-023).

**Armadilhas desta etapa:**

- A data sem hora (`AAAA-MM-DD`) não passa por `new Date()` no front: vira meia-noite em UTC e
  aparece como o dia anterior no Brasil. Use `src/lib/datas.ts`.
- O `formatMoney` põe espaço não separável depois do "R$": nos testes, procure o valor com `\s`.

**Próximo passo:** validar a 9.1 no navegador e começar a entrega 9.2 (envio), pelo plano.

**Entrega 9.2 (envio) concluída em 23/11/2026.**

- API: `POST /admin/pedidos/:id/etiqueta` (compra e gera no Melhor Envio), `GET` da etiqueta e do
  PDF, `GET/PUT /admin/configuracao` (remetente) e `/admin/embalagens`. A retirada usa a troca de
  status, com o e-mail de pronto para retirada. Migração 000015: `configuracao_loja`,
  `embalagem`, `etiqueta` e `pedido_rastreio`.
- Worker: "consultar o rastreio dos envios" de 3 em 3 horas (postado leva a `ENVIADO`, com o
  e-mail do código; entregue a `ENTREGUE`) e "terminar etiquetas pagas" de 2 em 2 minutos.
- Front: `/admin/configuracao` (remetente e embalagens, no grupo Gestão do menu); no detalhe do
  pedido, "Gerar etiqueta…" com a caixa e o peso, "Pronto para retirada", e o painel da etiqueta
  com rastreio, custo e PDF; na página do cliente, o código com o link e os eventos.
- `FRETE_CEP_ORIGEM` saiu: a cotação parte do CEP do remetente da configuração, ou de um CEP
  provisório enquanto ele não foi salvo (RN-176).
- Contrato do Melhor Envio provado no sandbox em 22/11 (`TestEtiquetaNoSandbox`, opcional).
- Testes: 261 no front; `make verificar` passando na API.

**Falta conferir no navegador** o checklist da [9.2](./validacao/modulo-09b-envio.md), o da
[9.1](./validacao/modulo-09a-pedidos-admin.md), o do [módulo 8](./validacao/modulo-08-pagamento.md)
e os dos módulos 0 a 7.3.

Decisões desta etapa (22 e 23/11): remetente numa tela do admin e CEP dele na cotação (RN-176);
loja como pessoa física, com declaração de conteúdo, CNPJ depois (PN-088); o admin escolhe a
caixa num cadastro de embalagens e informa o peso do conteúdo, sem acréscimo automático
(RN-177); sem saldo, a tela avisa para incluir saldo no painel deles (RN-178).

**Armadilhas desta etapa:**

- **A geração da etiqueta é uma fila do Melhor Envio:** a data de geração aparece em segundos,
  mas o código de rastreio levou de segundos a uns 3 minutos no sandbox. A loja espera o código,
  e não a data; a etiqueta paga sem código é terminada pelo worker.
- A rota de rastreio em lote do Melhor Envio (`/shipment/tracking`) demorou a refletir a geração;
  o código e as datas saem da consulta do envio (`/orders/:id`).
- As datas do Melhor Envio vêm sem fuso e estão em UTC.
- O token do painel não lê o saldo nem a conta (`users-read`): a falta de saldo só aparece na
  compra (PT-070).
- `TestEtiquetaNoSandbox` gasta saldo de teste e cancela a etiqueta no fim; só roda com
  `MELHORENVIO_SANDBOX=1` e o token no ambiente.

**Formulário do cartão próprio, 23/11/2026** (PT-069 encerrada). O Card Payment Brick saiu: o
cartão é digitado num formulário da loja com os Secure Fields do Mercado Pago (número, validade e
CVV em iframe), com nome e documento da loja, o ícone da bandeira pelo BIN e as parcelas em dois
cartões (sem juros, com o 1x dentro, e com juros), começando em 1x. O back-end não mudou. O ícone da bandeira é
a exceção à regra de logo (`docs/front/orientacoes.md`). Nos testes, o SDK falso imita os campos
(`src/test/pagamento.test.tsx`).

**Próximo passo (de 23/11):** validar a 9.2 no navegador e planejar a entrega 9.3.

**Entrega 9.3 (produção) concluída em 25/12/2026; o módulo 9 está fechado**, menos o arquivo de
impressão, que espera o script (PT-023).

- API: `GET /admin/producao/lotes` (lotes por cores, acabamento e material, RN-090),
  `PUT`/`DELETE /admin/pedidos/:id/itens/:item_id/impressao` (andamento por item, RN-179),
  `GET`/`PUT /admin/configuracao/producao` (capacidade e prazo base, RN-091) e `GET /fila` (fila
  pública com 60 segundos de cache, RN-092). O detalhe do admin traz o andamento e as
  contestações. Migração 000017: `impresso_em`/`impresso_por` no item, `pecas_por_dia` e
  `prazo_base_dias` em `configuracao_loja` e a tabela `contestacao` (RN-089).
- O status anda pelos itens: a primeira peça impressa leva o pedido a `IMPRIMINDO`, e a etiqueta e
  a retirada são recusadas com peça por imprimir (`ERR_PECAS_POR_IMPRIMIR`). A troca manual
  `NA_FILA → IMPRIMINDO` saiu.
- Front: `/admin/producao` ("Fila de impressão", ativa no menu) e o atalho "Próximo lote" na lista;
  no detalhe, a caixa "Impressa" por item, "faltam N peças" e o alerta de contestação; o bloco
  "Produção" na configuração; a faixa "Na fila agora", a linha da página de produto e o "[N] dias
  úteis" da home lendo `GET /fila`.
- Mock apagado: `mocks/handlers/producao.ts`, a fila pública de `mocks/extras.ts` e os tipos
  `ProductionBatch` e `PublicQueue`.
- Testes: 268 no front; `make verificar` passando na API.

**Falta conferir no navegador** o checklist da [9.3](./validacao/modulo-09c-producao.md), os da
[9.2](./validacao/modulo-09b-envio.md) e da [9.1](./validacao/modulo-09a-pedidos-admin.md), o do
[módulo 8](./validacao/modulo-08-pagamento.md) e os dos módulos 0 a 7.3.

Decisões desta etapa (25/12): tela própria para a fila; status pelos itens, sem botão de iniciar
(RN-179); lote com o material na chave (RN-090); prazo base editável ao lado da capacidade, 3 dias
e 6 peças por enquanto (RN-091, PN-002). Detalhe em [`negocio/decisoes.md`](./negocio/decisoes.md).

**Armadilhas desta etapa:**

- A cópia do item guarda **slugs** de paleta, material e cores da placa; o nome que o admin e a
  vitrine mostram sai da consulta (tabelas `paleta` e `cor_filamento`) ou do `detalhe` do item
  (`acabamento`, `material_nome`). Não mostre o slug.
- O pedido com texto pede `texto_conferido` também nos testes de integração, senão volta 422.
- A fila pública fica em memória no processo da API: com mais de uma réplica, cada uma teria o
  seu cache de 60 segundos. Hoje há uma só.

**Próximo passo:** validar a 9.3 no navegador e começar o módulo 10 (suporte), pelo plano.
