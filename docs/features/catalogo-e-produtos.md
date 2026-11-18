# Catálogo e cadastro de produtos

> **Regras:** RN-030 a RN-039 (produto) · RN-050 a RN-053 (kits e profissões) · RN-120
> (em breve).
>
> **Telas da loja:** home, `/catalogo`, `/categoria/:slug`, `/profissoes`,
> `/profissao/:slug`, `/produto/:slug`, `/kits`, `/kit/:slug`, mega menu e o terminal
> (Ctrl+K), que usa a mesma busca.
>
> **Telas do admin:** `/admin/produtos` (lista e criação), `/admin/produtos/:id` (editor),
> `/admin/kits[/:id]`, `/admin/profissoes`, desenhadas em
> `telas-referencia/admin-produtos-referencia.zip` (com as 20 decisões de interface).
>
> **Migrações:** `api/db/migrations/000005_catalogo.up.sql` e `000007_admin_produtos.up.sql`
> (rascunho incompleto, opção sem preço no rascunho, `DELETE` nas listas) · **Seed:** `api/db/seed/*.json`
> (`cmd/seed`, PT-020) · **Regra do "a partir de":** RN-054.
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
| `nome` | text | não | Por extenso ("Setup gamer") |
| `nome_curto` | text | não | Rótulo do menu e dos chips ("Gamer") |
| `titulo` | text | raiz: não | Título da seção na home ("Placas decorativas") |
| `comando` | text | raiz: não | Comando decorativo do cabeçalho ("cd ./decoracao") |
| `descricao` | text | raiz: não | Texto da seção na home e na página da categoria |
| `categoria_pai_id` | uuid | sim | FK → `categoria`. Subcategoria (Decoração → Porta, Mesa) |
| `ordem` | integer | não | Ordem no menu |
| `ativa` | boolean | não | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices:** `unique (slug) where categoria_pai_id is null and excluido_em is null` ·
`unique (categoria_pai_id, slug) where categoria_pai_id is not null and excluido_em is null`

**A subcategoria é única dentro da raiz, e não no catálogo inteiro.** Porta e mesa existem em
Decoração e em Personalizáveis (há placa de porta decorativa e personalizável). O filtro
`?subcategoria=porta` sem categoria traz as duas, e a restrição de paleta da placa de porta
(RN-038) vale nas duas.

**Nota:** categoria nova é rara; o admin edita textos e ordem. A tela de categorias fica fora
do primeiro corte do módulo 5 e entra por seed. Os textos que antes ficavam fixos no front
(`lib/labels.ts`) vieram para o seed.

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
| `personalizacao_modelo` | text | sim | Molde do texto (ex.: `{texto}@quarto:~$`) |
| `personalizacao_padrao` | text | sim | Expressão regular dos caracteres aceitos, quando o produto restringe mais que RN-044 (`^[a-z0-9._-]+$`) |
| `personalizacao_max_caracteres` | integer | sim | Limite do texto quando a opção não define o próprio. Obrigatório com a personalização ligada |
| `origem_modelo_3d` | text | sim | `PROPRIO`, `CRIAR`, `MAKERWORLD`, `MAKERWORLD_REMIX`. Só admin |
| `licenca_modelo_3d` | text | sim | Licença conferida (uso comercial, derivadas). Só admin |
| `url_modelo_3d` | text | sim | Link de origem. Só admin |
| `publicado_em` | timestamptz | sim | Primeira publicação: a partir daqui o slug trava |
| `ordem` | integer | não | Ordem dentro da categoria |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices**
- `unique (slug) where excluido_em is null`
- `index (categoria_id, ordem) where status = 'ATIVO' and visivel and excluido_em is null` — vitrine
- `gin (texto_de_busca(titulo, tipo_rotulo, linhas_previa) gin_trgm_ops)` com o mesmo filtro — busca

**Busca sem acento.** `sem_acento(texto)` é `lower(unaccent(...))` com o dicionário fixo, e por
isso pode ser `IMMUTABLE` e entrar em índice; `texto_de_busca` junta título, tipo e linhas da
prévia. O termo digitado passa pela mesma `sem_acento`, e `%` e `_` são escapados no serviço.

**`CHECK`s**
- `disponibilidade = 'EM_BREVE'` exige `previsao_texto`
- `tipo = 'ACESSORIO'` ou `ilustracao is null`
- personalização ligada exige rótulo e limite; desligada não é obrigatória
- `status <> 'RASCUNHO'` exige `publicado_em` (é ela que trava o slug, RN-034)
- slug no formato de RN-034, em toda tabela do catálogo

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
| `peso_g` | integer | sim | Peça pronta |
| `embalagem_largura_mm` / `embalagem_altura_mm` / `embalagem_profundidade_mm` | integer | sim | Para o frete |
| `peso_embalado_g` | integer | sim | Para o frete |
| `filamento_g` | integer | sim | Gramas por peça, sem perda (RN-112) |
| `impressao_min` | integer | sim | Minutos de impressão (calculadora) |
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

**Dados de produção opcionais por enquanto** (peso, embalagem, filamento, impressão): os mocks
não tinham esses valores, e eles não se inventam (PN-025). Desde o módulo 5, publicar exige o
peso e as medidas da embalagem de cada opção ativa (RN-033), também ao salvar um produto já
publicado: os 42 produtos do seed só voltam a ser salvos no editor depois de preenchidos. Gramas
de filamento e minutos de impressão continuam opcionais (só admin). O frete (módulo 6) depende da
embalagem.

**Opção no editor.** O `PUT` atualiza a opção pelo `id`, porque o carrinho e o kit apontam para
ela; a que sai da lista é excluída logicamente, e a que está em kit não sai (409). Trocar tamanho
por nível deixa as opções antigas inativas, e o rascunho guarda opção sem preço (RN-033 cobra na
publicação).

---

## `produto_material`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `produto_id` | uuid | não | FK → `produto` |
| `material_id` | uuid | não | FK → `material` |
| `rotulo` | text | não | Como aparece no produto ("PETG · área externa") |
| `acrescimo_centavos` | bigint | não | Sobre o preço da opção (PETG +R$ 8,00). `>= 0` |
| `dica` | text | não | "Mais resistente a sol e umidade" |
| `padrao` | boolean | não | Vem selecionado. No máximo um por produto (índice único parcial) |
| `ordem` | integer | não | |

**PK:** `(produto_id, material_id)`. Pelo menos um material por produto publicado (RN-033).

---

## `produto_paleta`, `produto_profissao`

Tabelas de ligação: `(produto_id, paleta_id, ordem)` e `(produto_id, profissao_id)`. A
paleta oferecida ainda passa pelo filtro de disponibilidade das cores (RN-038): o detalhe do
produto traz, em `paletas_oferecidas`, os materiais do produto em que cada paleta pode ser
escolhida, e a paleta padrão que saiu de oferta é trocada pela primeira oferecida.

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
ilustração (acessório). A tabela existe desde o módulo 3, mas a vitrine ainda não entrega
imagens: o link do arquivo depende do endereço público do armazenamento (PT-026), e o cadastro
das imagens (texto alternativo obrigatório, ordem, capa) entra junto com ele, fora do módulo 5.

---

## `profissao`

`id`, `slug` (`developer`), `nome` ("Desenvolvedor(a)"), `descricao` (opcional), `ordem`,
`ativa`, auditoria. A contagem de produtos da vitrine considera só produtos `ATIVO` e visíveis,
e a lista pública mostra só as profissões com produto.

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
| `status` / `visivel` | text / boolean | não | Mesma semântica do produto: a lista exige visível, o link direto não |
| `ordem` | integer | não | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

| Campo (`kit_item`) | Tipo | Nulo | Descrição |
|---|---|---|---|
| `kit_id` | uuid | não | FK → `kit` |
| `produto_opcao_id` | uuid | não | FK → `produto_opcao` (a opção define o produto) |
| `quantidade` | integer | não | `>= 1` |
| `ordem` | integer | não | |

Paletas do kit: `kit_paleta (kit_id, paleta_id, ordem)`, só paletas permitidas em **todos** os
itens. A vitrine confere de novo a cada leitura: a paleta precisa estar disponível no material
padrão de cada peça, e uma placa de porta tira do kit as não permitidas em porta.

A soma avulsa é cada peça no material mais barato (RN-054), vezes a quantidade. A economia
(`preco_avulso_centavos − preco_centavos`) é derivada, nunca gravada, e nunca sai negativa: muda
quando o preço de um item muda. Kit com peça inativa, oculta, em breve ou com a opção
desativada sai da vitrine e responde 404 no link (RN-051).
