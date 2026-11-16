---
name: criar-task
description: Gera os artefatos de uma task do hb3d (Heartbeat 3D) no padrão do projeto - descrição da issue do GitHub, spec técnica, diagrama do fluxo, orientações para o front e desenho de tela. Ainda não está em uso (o trabalho segue por módulo do cronograma); roda só quando o usuário chamar /criar-task.
disable-model-invocation: true
---

# Criar task do hb3d

> **Ainda não está em uso.** Hoje o hb3d trabalha por módulo do [cronograma do back-end](../../../docs/cronograma-backend.md), com o plano apresentado na conversa, e não usa issues. Esta skill fica pronta para quando o projeto passar a abrir issues no GitHub.

Gere os artefatos da task seguindo este padrão. **Antes de gerar, pergunte sobre qualquer ponto ambíguo em vez de assumir** (regra 5 do `CLAUDE.md`).

## Contexto do hb3d

- **Repositório único**, com o front em `app/` (React + Vite + TypeScript) e a API em `api/` (Go + Gin + pgx + sqlc, PostgreSQL 18, worker com agendador).
- **Perfis:** cliente (loja e conta) e admin (`/admin`). Não há outros papéis.
- **Fonte da verdade:** `docs/`. Regras numeradas em `docs/regras/regras-de-negocio.md`, entidades em `docs/features/`, contrato em `docs/api/`. A task **cita** esses documentos e não os repete.
- **Regra nova ganha número antes do código.** Se a task cria ou muda regra, a spec traz o texto da RN e o número proposto; regra indefinida vira `[DEFINIR · PN-xxx]` e item em `docs/pendencias/negocio.md`.
- **Fluxo:** trabalho na `develop`; a `main` nasce na primeira versão estável. Validação local, com front, API e banco no Compose, pelo checklist de `docs/validacao/`. Não há homologação ainda.

## Classificação (toda task tem)

- **Tipo:** `Feature` (algo novo), `Bugfix` (corrige comportamento errado) ou `Task` (técnica, sem mudança visível: infra, refatoração, dependências).
- **Área:** `Backend`, `Frontend`, `Infra` ou `Docs`. A fatia vertical (API e tela da mesma funcionalidade) é **uma task só**, com área `Backend`.
- **Módulo:** o número e o nome do módulo do cronograma a que ela pertence, quando houver.

## Identificação e arquivos

- **ID da task:** o número da issue (ex.: `42`). Se a issue ainda não existir, pergunte: o usuário pode passar o número ou pedir para criar a issue (ver "Publicar no GitHub").
- **descricao:** resumo curto em minúsculas, sem acento, com hífens (ex.: `cupom-primeira-compra`). É igual em todos os arquivos.

Todos os artefatos ficam em `docs/tasks/`, versionados:

| Artefato | Arquivo |
|---|---|
| 1. Descrição da issue | `ISSUE-<id>-<descricao>.md` |
| 2. Spec técnica | `SPEC-<id>-<descricao>.md` |
| 3. Diagrama do fluxo | `FLUXO-<id>-<descricao>.svg` + `.png` |
| 4. Orientações para o front (quando necessário) | `FRONTEND-<id>-<descricao>.md` |
| 5. Desenho de tela (quando muda tela) | `TELA-<id>-<descricao>.svg` + `.png` |

---

## 1) Descrição da issue: linguagem humana

Em português, tom natural, para quem não vai implementar. Sem jargão, nomes de arquivos, tabelas, funções ou código. Termo técnico inevitável: explique em poucas palavras.

No topo: linha com **Tipo · Área · Módulo**. Depois, cinco seções:
- **Contexto:** como funciona hoje e por que o assunto surgiu agora.
- **Problema:** o que falta ou incomoda e o impacto prático (para o cliente, para o admin ou para a operação da loja).
- **Solução:** o que muda para quem usa ou depende do resultado (o "o quê", não o "como").
- **Fora do escopo:** só o que alguém poderia razoavelmente esperar que estivesse incluído, com uma linha dizendo por que ficou de fora ou para onde vai. Não invente itens.
- **Critérios de aceite:** comportamento observável e verificável ("quando X acontecer, o sistema deve Y"), em checklist `- [ ]`.

## 2) Spec técnica

Nível técnico integral, sem simplificação, seguindo `docs/base/` e `docs/api/conventions.md`:
- **Regras:** as RN que a task implementa, cria ou altera, pelo número.
- **Dados:** tabelas, campos, tipos, índices e `CHECK`; dinheiro em centavos (`bigint`), percentual em `numeric`, nunca `float`. Toda migração criada pela task (`api/db/migrations/`) é transcrita por inteiro, `up` e `down`.
- **Contrato:** rotas, autorização, corpo e resposta no envelope, códigos `ERR_*` com o status e a RN de cada um. Diga o que entra em `docs/api/endpoints.md` e em `api/openapi.yaml`.
- **Camadas:** o que entra em `domain`, `repository`, `service` e `handler`; onde a transação abre, o que trava linha, o evento de auditoria e o e-mail enfileirado em `email_saida`.
- **Worker:** rotina nova ou alterada, com a frequência.
- **Configuração:** variáveis de ambiente novas e impacto no `compose.yaml`.
- **Front:** telas e mocks do MSW afetados; mock de módulo migrado não volta.
- **Casos de borda** e pendências (`PT-xxx`, `PN-xxx`) abertas pela task.
- Diagramas Mermaid dentro do markdown, só quando houver o que mostrar, com os nomes reais:
  - `sequenceDiagram`: mensagens entre front, API, worker, banco ou sistema externo (gateway, transportadora, SMTP), com ordem, retentativa e caminho de falha;
  - `stateDiagram-v2`: máquina de status criada ou alterada (ex.: status do pedido);
  - `erDiagram`: tabela nova com relacionamento.
  - Não gere diagrama de classes.
- Termine com **Plano de testes:** testes em Go com Postgres real (testcontainers), testes do front (Vitest) e os itens a acrescentar no checklist de `docs/validacao/`.

## 3) Diagrama do fluxo (SVG): sempre que possível

Mostra o caminho de ponta a ponta para quem não leu a spec. Usa a mesma linguagem da descrição: **sem nomes técnicos**.

**Quando gerar:** fluxo entre duas ou mais partes (tela, API, worker, banco, sistema externo) ou etapas com decisão ou espera. **Quando não gerar:** mudança pontual sem fluxo; diga em uma linha por quê.

**Estrutura:**
- Raias verticais, uma por participante que a task toca (ex.: "Cliente / Tela", "Loja", "Gateway de pagamento"), com título em negrito e subtítulo opcional.
- Fases horizontais numeradas ("1 · CHECKOUT"), cada uma em faixa clara com cor própria. O subtítulo avisa quando fases são simultâneas.
- Setas entre raias em ordem, com rótulo em pílula (fundo branco, borda da cor da fase).
- Caixas para ações internas de um participante; caixa de destaque para o que o usuário vê.
- Erro ou recusa em vermelho, separado do caminho feliz.
- Título "<funcionalidade> passo a passo" e subtítulo dizendo de onde até onde vai.

**Visual:**
- Largura de 1400 px e fundo branco explícito (o GitHub pode estar em modo escuro).
- Fonte `Segoe UI, Roboto, Helvetica, Arial, sans-serif`: título 24 px negrito, subtítulo 13 px, raia 14 px negrito, caixas 12–13 px.
- Cores (o diagrama é documento, não tela: a regra "front sem hex" não se aplica a ele):
  - texto `#1b2230`, texto secundário `#5a6475`;
  - raias `#f8f9fb` com borda `#d9dde5`;
  - fases: azul `#1a56c4` (faixa `#e8f0fe`), âmbar `#9a6200`, verde `#1e7b3a`, cinza `#4a5563`;
  - erro `#b3261e`, atenção `#fff4dc`;
  - seta, pílula e título de uma mesma fase usam a mesma cor.
- Um `<marker>` de seta por cor. Cantos com `rx` entre 8 e 14.

**Regras técnicas (valem também para a tela):**
- SVG puro e autocontido: sem CSS externo, `@import`, fontes web, `<foreignObject>`, imagens ou script.
- Quebre os textos em várias linhas `<text>` sem estourar caixas. Gere o SVG com um script (ex.: Python), salvo no scratchpad e fora do repositório.
- Renderize para PNG (ex.: Chrome headless) e confira texto estourado, setas sobre texto e sobreposições. Corrija antes de entregar.
- **Anexe o PNG na issue**, porque nem todo visualizador do GitHub mostra SVG. O SVG fica como fonte editável.

## 4) Orientações para o front: quando necessário

Para quem implementa a tela, em linguagem de front, com os nomes reais do contrato. Detalhes internos do back-end ficam na spec: aponte a seção.

**Quando gerar:** rota nova ou alterada, campo novo na requisição ou resposta, código `ERR_*` novo, regra que a tela precisa refletir, ou fluxo novo (espera, renovação de sessão, modal). **Quando não gerar:** mudança só interna; diga em uma linha por quê.

**Contrato da API do hb3d** (`docs/api/conventions.md`):
- **Envelope em toda resposta:** `{ "success", "message", "data", "error" }`. A tela decide o comportamento pelo `error` (`ERR_*`) e exibe a `message`.
- **Validação:** `422 ERR_VALIDACAO` com `data.campos`, chaves no nome público e caminho completo (`itens[1].quantidade`).
- **Tipos:** dinheiro em centavos inteiros (`*_centavos`), percentual em string decimal, datas em UTC com `Z`, ausência como `null`, coleção sempre em `data.itens`. Não existe `204`.
- **Avisos** em `data.avisos[]`, em resposta de sucesso.
- **Chamadas:** `/api/v1/...` no próprio domínio (proxy do Vite no desenvolvimento). Tipos gerados de `api/openapi.yaml` (`npm run api:tipos`), não escritos à mão.
- **O servidor decide** (RN-150): preço, desconto, cupom, estoque, permissão e status vêm sempre da API; a tela só estima para responder rápido.

**Estrutura (use as seções que fizerem sentido):**
- **Cabeçalho:** título "<funcionalidade>: contrato para o front"; linha com ID, data e revisão; link para a spec (seções) e para o desenho de tela; uma frase dizendo se a mudança é **aditiva** ou **quebra** algo (se quebra, liste o que muda e o que sai de uso).
- **O que muda para o usuário:** poucas linhas, incluindo o que o front **não** precisa fazer.
- **Uma seção por rota:**
  - método, caminho, quem pode chamar;
  - quando chamar e se pode ficar em cache (TanStack Query);
  - exemplo completo de requisição e resposta em JSON;
  - regras de tela: onde fica, o que exibir, estados vazios, textos sugeridos e componentes existentes que servem de modelo (`app/src/components/` e o design system);
  - tabela de erros com status, `error`, quando acontece, o que a tela faz e o uso de `data.campos`.
- **Mocks:** handlers e dados do MSW que saem com a integração.
- **Validações que o front repete:** regra e mensagem (o back-end valida de novo).
- **Estados da tela:** carregando, vazio, erro, sucesso.
- **Cuidados:** clique duplo e `Idempotency-Key`, repetição, cache, fuso horário (`America/Sao_Paulo`; data `AAAA-MM-DD` quebrada à mão), acessibilidade (axe-core e contraste).
- **Fora desta entrega.**
- **Roteiro de teste local:** passos numerados com ação e resultado esperado, no formato de `docs/validacao/`.

## 5) Desenho de tela: quando a task cria ou muda tela

- **Conteúdo:**
  - onde a mudança entra na tela atual e o estado principal;
  - outros estados (vazio, erro, sucesso) numa coluna à direita;
  - marcadores numerados ligados a um quadro de pontos de atenção.
- **Visual do design system:** cores, cantos, botões e componentes de `design-system/`, com `telas-referencia/` como base. Sem referência da tela atual, **peça um print antes de desenhar**.
- **Dados fictícios:** nomes Ana, Lucas, Marina, Rafael, Carla ou Bruno, **nunca "Pedro"**; nada de logo oficial de tecnologia nem personagem protegido; o nome da marca como em `app/src/config/brand.ts`.
- **Regras técnicas do item 3:** 1400 px, fundo branco, SVG autocontido, conferência em PNG. A fonte e as cores seguem o design system.

---

## Regras gerais

- **Não misture artefatos.** Implementação fica só na spec; a descrição e o fluxo não a cobrem. As orientações para o front e a tela cobrem só contrato e tela.
- **Não duplique a documentação.** O que a task decide de permanente (regra, entidade, rota) entra em `docs/regras/`, `docs/features/` e `docs/api/` quando ela for implementada; a spec aponta para lá.
- **Não quebre linhas manualmente** em 72, 80 ou 90 colunas. Cada parágrafo ou bullet é uma linha contínua. Exceções: nos SVGs a quebra é obrigatória, e em Mermaid ou JSON vale uma declaração por linha.
- **Divisórias** (descrição, spec, front): uma linha só com `---`, com linha em branco antes e depois, colocada após o cabeçalho e entre seções `##`. Nunca entre `###`, dentro de listas, tabelas ou blocos de código, nem no fim do documento.

## Publicar no GitHub (só com confirmação do usuário)

1. **Criar a issue**, de dentro do repositório:
   ```bash
   gh issue create --title "<título>" --body-file docs/tasks/ISSUE-<id>-<descricao>.md
   ```
2. **Se a issue foi criada agora:** renomeie os arquivos com o número dela.
3. **Anexar o PNG do fluxo:** a CLI não anexa imagens, então avise o usuário para arrastar o PNG para a issue.

## Entrega

Ao terminar, informe:
- os arquivos gerados, com o caminho;
- os artefatos que não se aplicaram e o motivo;
- as decisões tomadas sem estarem no pedido, para revisão;
- a sugestão de título, tipo e área da issue, se ela ainda não existir.
