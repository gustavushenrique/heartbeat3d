# Catálogo e cadastro de produtos

> **Regras:** RN-030 a RN-039 (produto) · RN-050 a RN-053 (kits e profissões) · RN-120
> (em breve).
>
> **Telas da loja:** home, `/catalogo`, `/categoria/:slug`, `/profissoes`,
> `/profissao/:slug`, `/produto/:slug`, `/kits`, `/kit/:slug`, mega menu e o terminal
> (Ctrl+K), que usa a mesma busca.
>
> **Telas do admin:** `/admin/produtos`, `/admin/produtos/:id`, `/admin/kits`,
> `/admin/profissoes`. **Ainda não existem** e são desenhadas no módulo 5.
>
> **Rotas:** [vitrine](../api/endpoints.md#catálogo) e
> [admin](../api/endpoints.md#admin-produtos-kits-e-profissões). Módulos 3 e 5 do
> [cronograma](../cronograma-backend.md).

## O que o cadastro precisa permitir

Pedido do dono, e a razão de esta feature existir: lançar um **produto novo** (um chaveiro
novo, uma placa de decoração nova), **editar** os existentes, **tirar de venda** sem apagar
o histórico e **mostrar ou esconder** no site. Tudo isso hoje vive em
`app/mocks/produtos.json`; a partir do módulo 5, vive no banco e é editado no admin.

| Quero... | Faço no cadastro |
|---|---|
| Lançar um produto | Crio em `RASCUNHO`, preencho, confiro a prévia e publico (`ATIVO`) |
| Mostrar que vem aí | `ATIVO` + `EM_BREVE` + previsão ("dezembro"): aparece, não vende, aceita "me avise" |
| Parar de vender | `INATIVO`: some do site, pedidos antigos continuam intactos |
| Esconder sem parar de vender | `ATIVO` + oculto: some das listas, o link direto ainda vende |
| Mudar preço | Edito a opção. Pedidos já feitos não mudam (RN-075) |
| Tirar uma opção (ex.: Premium) | Desativo a opção. As outras continuam |

## Decisões de modelagem

**Três eixos independentes, não um status só.** `status` (rascunho, ativo, inativo),
`visivel` e `disponibilidade` (disponível, em breve) respondem perguntas diferentes: existe
para venda, aparece nas listas, já pode ser comprado. Um enum único com todas as
combinações (`ATIVO_OCULTO_EM_BREVE`) explode e esconde regra em nome de valor.

**Opção com preço absoluto, não acréscimo.** Hoje o mock tem preço base + acréscimo por
tamanho ou por opção (Essencial/Padrão/Premium). No banco, cada opção guarda o **próprio
preço**. Acréscimo sobre base obriga quem edita a fazer conta para saber quanto custa a
Premium, e mudar o preço base muda todas sem querer. O "a partir de" da vitrine é o menor
preço entre as opções ativas, calculado pelo servidor.

**Tamanho e nível são o mesmo conceito: opção.** Placa tem opções de tamanho ("24 × 12 cm",
"18 × 9 cm"); produto específico tem Essencial, Padrão e Premium (RN-035). Os dois são uma
linha de `produto_opcao` com `tipo` diferente. Cada opção carrega o que muda junto com ela:
medidas, peso, gramas de filamento, tempo de impressão e limite do texto personalizado.

**Dados de produção ficam no produto, não numa planilha.** Gramas e minutos por opção
alimentam o estoque estimado e a calculadora (RN-111, RN-112). Peso e medidas da embalagem
alimentam o frete. Origem e licença do modelo 3D ficam registradas para a conferência antes
de vender (decisão de 12/11).

---

## `categoria`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `slug` | text | não | `decoracao`, `personalizaveis`, `chaveiros`, `escritorio`, `gamer`, `utilidades` |
| `nome` | text | não | "Decoração" |
| `nome_curto` | text | não | Rótulo do menu ("Gamer") |
| `descricao` | text | não | Texto da seção na home e na página da categoria |
| `categoria_pai_id` | uuid | sim | FK → `categoria`. Subcategoria (Decoração → Porta, Mesa) |
| `ordem` | integer | não | Ordem no menu |
| `ativa` | boolean | não | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices:** `unique (slug) where excluido_em is null`

**Nota:** categoria nova é rara; o admin edita textos e ordem. A tela de categorias fica fora
do primeiro corte do módulo 5 e entra por seed.

---

## `produto`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `slug` | text | não | Único; não muda depois de publicado (RN-034) |
| `titulo` | text | não | "HTTP/1.1 200 OK" |
| `tipo_rotulo` | text | não | Mostrado no card: "Placa de porta", "Suporte de headset" |
| `tipo` | text | não | `PLACA`, `CHAVEIRO`, `ACESSORIO`. Decide a prévia da vitrine |
| `ilustracao` | text | sim | Só `ACESSORIO`: chave da ilustração (`headset`, `notebook`) até haver foto |
| `categoria_id` | uuid | não | FK → `categoria` (a categoria ou a subcategoria) |
| `descricao` | text | não | Texto da página do produto |
| `linhas_previa` | text[] | não | Linhas da prévia gerada (vazio para acessório) |
| `acabamento_id` | uuid | sim | FK → `acabamento`. Fixo do modelo (RN-036); nulo para acessório sem face visível |
| `paleta_padrao_id` | uuid | sim | FK → `paleta`. Obrigatório se o produto tem paletas |
| `selo` | text | sim | "Mais vendido", "Novo" |
| `status` | text | não | `RASCUNHO`, `ATIVO`, `INATIVO` (RN-030) |
| `visivel` | boolean | não | Aparece nas listas (RN-031) |
| `disponibilidade` | text | não | `DISPONIVEL`, `EM_BREVE` (RN-032) |
| `previsao_texto` | text | sim | "dezembro". Obrigatório com `EM_BREVE` |
| `dias_producao` | integer | não | Dias úteis de produção |
| `personalizacao_ativa` | boolean | não | Tem campo de texto do cliente |
| `personalizacao_rotulo` | text | sim | "Última linha (opcional)" |
| `personalizacao_exemplo` | text | sim | Placeholder |
| `personalizacao_obrigatoria` | boolean | não | |
| `personalizacao_modelo` | text | sim | Molde do texto (ex.: `{nome}@quarto:~$`) |
| `origem_modelo_3d` | text | sim | `PROPRIO`, `CRIAR`, `MAKERWORLD`, `MAKERWORLD_REMIX`. Só admin |
| `licenca_modelo_3d` | text | sim | Licença conferida (uso comercial, derivadas). Só admin |
| `url_modelo_3d` | text | sim | Link de origem. Só admin |
| `publicado_em` | timestamptz | sim | Primeira publicação: a partir daqui o slug trava |
| `ordem` | integer | não | Ordem dentro da categoria |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices**
- `unique (slug) where excluido_em is null`
- `index (categoria_id, status, visivel)`
- `gin (unaccent(titulo || ' ' || tipo_rotulo || ' ' || array_to_string(linhas_previa,' ')) gin_trgm_ops)` — busca

**`CHECK`s**
- `disponibilidade = 'EM_BREVE'` exige `previsao_texto`
- `tipo = 'ACESSORIO'` ou `ilustracao is null`

---

## `produto_opcao`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `produto_id` | uuid | não | FK → `produto` |
| `tipo` | text | não | `TAMANHO` ou `NIVEL` |
| `nivel` | text | sim | `ESSENCIAL`, `PADRAO`, `PREMIUM`. Obrigatório quando `tipo = NIVEL` (RN-035) |
| `nome` | text | não | "24 × 12 cm · porta", "Padrão" |
| `descricao` | text | sim | O que muda nesta opção |
| `medida_texto` | text | sim | "26 × 24 cm" (exibição) |
| `preco_centavos` | bigint | não | Preço desta opção, em PLA. `> 0` |
| `largura_mm` / `altura_mm` / `profundidade_mm` | integer | sim | Da peça |
| `peso_g` | integer | não | Peça pronta |
| `embalagem_largura_mm` / `embalagem_altura_mm` / `embalagem_profundidade_mm` | integer | não | Para o frete |
| `peso_embalado_g` | integer | não | Para o frete |
| `filamento_g` | integer | não | Gramas por peça, sem perda (RN-112) |
| `impressao_min` | integer | não | Minutos de impressão (calculadora) |
| `max_caracteres` | integer | sim | Limite do texto personalizado nesta opção |
| `recomendada` | boolean | não | "Mais escolhido". No máximo uma por produto |
| `ativa` | boolean | não | |
| `ordem` | integer | não | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices**
- `unique (produto_id, nivel) where nivel is not null and excluido_em is null`
- `unique (produto_id) where recomendada and excluido_em is null`

**Nota:** produto com `tipo = NIVEL` tem no máximo 3 opções, uma de cada nível (RN-035),
garantido pelo índice único.

---

## `produto_material`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `produto_id` | uuid | não | FK → `produto` |
| `material_id` | uuid | não | FK → `material` |
| `acrescimo_centavos` | bigint | não | Sobre o preço da opção (PETG +R$ 8,00). `>= 0` |
| `dica` | text | não | "Mais resistente a sol e umidade" |
| `padrao` | boolean | não | Vem selecionado. Exatamente um por produto |

**PK:** `(produto_id, material_id)`. Pelo menos um material por produto publicado (RN-033).

---

## `produto_paleta`, `produto_profissao`

Tabelas de ligação: `(produto_id, paleta_id, ordem)` e `(produto_id, profissao_id)`. A
paleta oferecida ainda passa pelo filtro de disponibilidade das cores (RN-038).

## `produto_especificacao`

Ficha técnica da página do produto: `id`, `produto_id`, `rotulo` ("Fixação"), `valor`
("fita dupla face 3M"), `ordem`.

## `produto_imagem`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `produto_id` | uuid | não | FK → `produto` |
| `arquivo_chave` | text | não | Chave no armazenamento |
| `texto_alternativo` | text | não | Obrigatório (acessibilidade) |
| `ordem` | integer | não | A primeira é a capa |
| `criado_em` / `excluido_em` | timestamptz | | |

Enquanto o produto não tem foto, a vitrine usa a prévia gerada (placa e chaveiro) ou a
ilustração (acessório).

---

## `profissao`

`id`, `slug` (`developer`), `nome` ("Desenvolvedor(a)"), `descricao`, `ordem`, `ativa`,
auditoria. A contagem de produtos da vitrine considera só produtos `ATIVO` e visíveis.

---

## `kit` e `kit_item`

| Campo (`kit`) | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `slug` | text | não | Único |
| `titulo` / `chamada` / `descricao` | text | não | "Setup do dev júnior" / "Primeiro emprego, primeira mesa." |
| `preco_centavos` | bigint | não | Preço do kit (RN-050) |
| `paleta_padrao_id` | uuid | não | FK → `paleta` |
| `dias_producao` | integer | não | O maior entre os itens, sugerido no cadastro |
| `status` / `visivel` | text / boolean | não | Mesma semântica do produto |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

| Campo (`kit_item`) | Tipo | Nulo | Descrição |
|---|---|---|---|
| `kit_id` | uuid | não | FK → `kit` |
| `produto_opcao_id` | uuid | não | FK → `produto_opcao` (a opção define o produto) |
| `quantidade` | integer | não | `>= 1` |
| `ordem` | integer | não | |

Paletas do kit: `kit_paleta (kit_id, paleta_id)`, só paletas permitidas em **todos** os
itens. A economia exibida (`preco_avulso_centavos − preco_centavos`) é derivada, nunca
gravada: muda quando o preço de um item muda.
