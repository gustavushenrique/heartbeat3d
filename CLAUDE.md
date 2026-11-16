# CLAUDE.md

Instruções de trabalho para o agente. A documentação do produto está em
[`docs/`](./docs/README.md) e é a fonte da verdade: este arquivo não a repete.

**Heartbeat 3D** (`hb3d`): loja de placas, chaveiros e acessórios nerd impressos em 3D.
O front está em `app/` (React) e roda inteiro sobre mock (MSW). A API em Go fica em
`api/`, sobre PostgreSQL 18, e é construída **um módulo por vez, de ponta a ponta**, na ordem
de [`docs/cronograma-backend.md`](./docs/cronograma-backend.md): back-end completo,
integração com o front, mocks do módulo apagados, testes passando. Só então o próximo.

---

## Regras invioláveis

Valem para toda interação e têm prioridade sobre qualquer outra orientação.

**1. Melhores práticas primeiro.** Todo plano parte das melhores práticas da linguagem, do
framework e da arquitetura em uso. Simplicidade e velocidade são secundárias. Quando a melhor
prática divergir do caminho mais rápido, **declare a diferença e o custo de cada um, e adote
a correta**. O atalho só com instrução explícita. Exemplos: estado global de interface vai
em store Zustand e estado de servidor em TanStack Query, não em prop drilling; a lista de
requisitos da senha no front espelha exatamente a política do back-end (RN-002); rota nova
segue a ordem `domain → repository → service → handler`.

**2. O servidor decide.** Toda validação e toda proteção existem no back-end (RN-150). O front
cadastra, mostra e avisa; valida só para responder rápido. Preço, desconto, cupom, estoque,
permissão e status vêm sempre da API.

**3. Documentação de código em português.** Comentários, docstrings e logs em pt-BR, em
frase completa, explicando **o porquê** e não apenas o que a linha faz. Identificadores
seguem a fronteira de idioma de
[`docs/base/padroes-de-codigo.md`](./docs/base/padroes-de-codigo.md): **mecanismo em inglês**
(`FindByID`, `ctx`, `useQuery`), **domínio em português** (`Pedido`, `PrecoCentavos`,
`preco_centavos`).

**4. Respostas concisas.** Direto ao ponto, sem recapitular o pedido, sem repetir o que já
foi dito, sem ressalva ou sugestão não pedida.

**5. Perguntar antes de assumir.** Ambiguidade sobre comportamento, contrato de API, modelo
de dados ou escolha técnica: pergunte. **Regra de negócio indefinida não se inventa:** vira
`[DEFINIR · PN-xxx]` na regra, `TODO(decisão)` no código e item em
[`docs/pendencias/negocio.md`](./docs/pendencias/negocio.md).

**6. Commits seguem [`docs/base/commits.md`](./docs/base/commits.md).** Nunca incluir
`Co-Authored-By`, assinatura ou link de ferramenta na mensagem, mesmo que a ferramenta faça
isso por padrão.

---

## Fluxo de trabalho

**Plano antes de código.** Antes de criar ou editar arquivo, apresente o que será feito, em
que ordem e por quê, com os arquivos afetados e as decisões pendentes. Plano é lista, não
ensaio.

**Aguarde aprovação explícita.** Nenhum arquivo é criado ou editado antes de um "ok, pode
fazer" ou equivalente. Pergunta de esclarecimento e comentário sobre o plano **não são
aprovação**. Se o plano mudar durante a execução, pare e reapresente.

Leitura, busca e inspeção são livres; a regra vale para escrita.

**Antes de dar um módulo por concluído:** `go test ./...` em `api/`; `npm run build`,
`npm run lint` e `npm run test` em `app/`; checklist de [`docs/validacao/`](./docs/validacao/)
conferido no navegador; seção "Onde paramos" de
[`docs/contexto-do-projeto.md`](./docs/contexto-do-projeto.md) atualizada.

---

## Escopo

**Não expanda.** Trabalhe só no que está sendo criado ou alterado.

**Bug fora do escopo: registre, não corrija.** Anote em
[`docs/bugs-encontrados.md`](./docs/bugs-encontrados.md) e informe na resposta. **Quando o bug
bloqueia a tarefa**, aponte e aguarde decisão.

**Pendência nova** vai para [`docs/pendencias/`](./docs/pendencias/): técnica (`PT-xxx`) ou de
negócio (`PN-xxx`).

---

## Invariantes do projeto

Coisas que custam caro para violar e não são óbvias ao olhar o código.

**Regra de negócio tem número.** Vive em
[`docs/regras/regras-de-negocio.md`](./docs/regras/regras-de-negocio.md). Regra nova ganha
número **antes** de virar código, e o código cita o número. Número removido não é
reaproveitado.

**Dinheiro em centavos inteiros**, em todo lugar: banco (`bigint`), Go (`int64`), JSON,
front. Percentual em decimal (string no JSON). Nunca `float`.

**Pedido guarda cópia** do que foi vendido (RN-075). Mudar produto, preço ou endereço não
muda pedido feito.

**Mock apagado não volta.** Quando um módulo migra, os handlers do MSW e os dados dele saem
do front ([`docs/front/integracao-com-a-api.md`](./docs/front/integracao-com-a-api.md)).

**Front sem hex.** Só `var(--token)`; exceções: branco sobre `--marinho-fill` e as cores de
filamento (`--fil-*`). Regras completas em [`docs/front/orientacoes.md`](./docs/front/orientacoes.md).

**Conteúdo:** português do Brasil; nomes em exemplos e mocks: Ana, Lucas, Marina, Rafael,
Carla, Bruno, **nunca "Pedro"**; nada de logo oficial de tecnologia nem personagem
protegido; o nome da marca vive só em `app/src/config/brand.ts`.

---

## Onde está cada coisa

| Assunto | Arquivo |
|---|---|
| Onde paramos, decisões que pesam, armadilhas | [`docs/contexto-do-projeto.md`](./docs/contexto-do-projeto.md) |
| Mapa da documentação | [`docs/README.md`](./docs/README.md) |
| Checklist manual de cada módulo | [`docs/validacao/`](./docs/validacao/) |
| Todas as etapas até o lançamento, em ordem | [`docs/cronograma-geral.md`](./docs/cronograma-geral.md) |
| Ordem dos módulos do back-end | [`docs/cronograma-backend.md`](./docs/cronograma-backend.md) |
| Modelo de dados: nomes, tipos, centavos, exclusão lógica, fuso | [`docs/base/conventions.md`](./docs/base/conventions.md) |
| Stack, versões, layout, o que não usar | [`docs/base/stack.md`](./docs/base/stack.md) |
| Idioma e estilo de código | [`docs/base/padroes-de-codigo.md`](./docs/base/padroes-de-codigo.md) |
| Commits | [`docs/base/commits.md`](./docs/base/commits.md) |
| Entidades por área | [`docs/features/`](./docs/features/) |
| Regras numeradas | [`docs/regras/regras-de-negocio.md`](./docs/regras/regras-de-negocio.md) |
| Contrato HTTP | [`docs/api/conventions.md`](./docs/api/conventions.md) · [`endpoints.md`](./docs/api/endpoints.md) |
| Front: regras e integração com a API | [`docs/front/`](./docs/front/) |
| Infraestrutura | [`docs/infra/infraestrutura.md`](./docs/infra/infraestrutura.md) · proteções na borda: [`cloudflare.md`](./docs/infra/cloudflare.md) |
| Decisões do dono, catálogo, cronograma de produtos | [`docs/negocio/`](./docs/negocio/) |
| Pendências técnicas e de negócio | [`docs/pendencias/`](./docs/pendencias/) |
| Bugs abertos fora de escopo | [`docs/bugs-encontrados.md`](./docs/bugs-encontrados.md) |
| Arquivos de impressão dos produtos | [`modelos-3d/`](./modelos-3d/) |
| Design system e telas de referência | [`design-system/`](./design-system/) · [`telas-referencia/`](./telas-referencia/) |
| Front: como rodar | [`app/README.md`](./app/README.md) |
| API: como rodar | [`api/README.md`](./api/README.md) |
