# Personalização: cores, materiais, formatos, acabamentos, paletas e montador

> **Regras:** RN-038, RN-040 a RN-049.
>
> **Telas:** `/admin/personalizacao` (abas Cores, Formatos, Acabamentos, Paletas e Montador),
> `/monte-sua-placa` e o seletor de paleta da página de produto.
>
> **Rotas:** `GET /paletas`, `/cores`, `/montador` e o grupo
> [`/admin/cores`, `/admin/formatos`, `/admin/acabamentos`, `/admin/paletas`, `/admin/montador`](../api/endpoints.md#admin-personalização).
> Módulos 3 e 4 do [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**A cor é o filamento que existe na bancada.** `cor_filamento` não é paleta de design: é o
rolo que o dono tem, em PLA, PETG ou nos dois (`cor_filamento_material`). Cor sem estoque é
marcada indisponível e some da loja (RN-040), sem apagar o histórico.

**O hex é aproximado.** Ele pinta a prévia; a cor real é a do filamento. A calibração é feita
no admin a partir de foto da peça.

**Paleta é combinação nomeada de cores**, usada nos produtos do catálogo (Dark Mode, Deep
Blue, Light Mode, Build Passing). O montador não usa paleta: o cliente escolhe cada cor.

**As cores chegam ao front como variáveis CSS** (`--fil-<slug>`), injetadas a partir de
`GET /cores`. Mudar o hex no admin muda a loja inteira sem deploy. `GET /cores` traz também as
indisponíveis, marcadas: elas somem do que se oferece, mas o hex ainda pinta pedidos já feitos.

**Paleta, cor, material, formato, acabamento e frase são identificados pelo slug** na API e no
item do carrinho (`"paleta": "deep"`, `"material": "petg"`). Produto, opção e kit, pelo id.

---

## `material`

`id`, `slug` (`pla`, `petg`), `nome` ("PLA"), `descricao`, `ativo`, auditoria. São dois
hoje; tabela em vez de enum porque o acréscimo e a dica variam por produto
(`produto_material`) e pelo montador (`montador_material`).

## `cor_filamento`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `slug` | text | não | `preto`, `verde` — vira a variável `--fil-preto` |
| `nome` | text | não | "Verde terminal" |
| `hex` | text | não | `#rrggbb` |
| `disponivel` | boolean | não | RN-040 |
| `ordem` | integer | não | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

`cor_filamento_material (cor_filamento_id, material_id)`: em quais materiais a cor existe.
A cor precisa existir em pelo menos um.

## `paleta`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `slug` | text | não | `dark`, `deep`, `light`, `build` |
| `nome` | text | não | "Deep Blue" |
| `cor_base_id` / `cor_texto_id` / `cor_destaque_id` / `cor_realce_id` | uuid | não | FK → `cor_filamento` |
| `permitida_em_porta` | boolean | não | Build Passing = false (RN-038) |
| `ordem` | integer | não | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

`disponivel` da paleta é **derivado**: todas as quatro cores disponíveis no material
pedido. O admin cria e edita paletas (RN-049); o texto precisa ser de outra cor que a base
(RN-042), e a paleta usada em produto ou kit não é excluída.

## `formato`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `slug` | text | não | `retangular`, `quadrado`, `circulo` |
| `nome` | text | não | |
| `largura_mm` / `altura_mm` | integer | não | |
| `arredondado` | boolean | não | Contorno circular ou elíptico |
| `max_linhas` / `max_caracteres_linha` | integer | não | Limite da frase (RN-044) |
| `acrescimo_centavos` | bigint | não | |
| `disponivel` | boolean | não | |
| `ordem` | integer | não | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

## `acabamento`

`id`, `slug` (`lisa`, `texturizada`, `fibra-de-carbono`, `diamante`), `nome` ("Efeito fibra
de carbono"), `dica`, `acrescimo_centavos` (só no montador), `disponivel`, `ordem`,
auditoria. Cada acabamento é uma placa de impressão PEI que o dono tem.

## `frase_pronta`

`id`, `slug` (`localhost`, identifica a frase no item do carrinho), `linhas` (text[], de 1 a 6),
`grupo` ("porta", "humor"), `ativa`, `ordem`, auditoria. As frases oferecidas no montador.

## `montador_configuracao`

Uma linha só, com os parâmetros do "Monte sua placa":

| Campo | Tipo | Descrição |
|---|---|---|
| `preco_base_centavos` | bigint | Preço da placa montada antes dos acréscimos (RN-046) |
| `dias_producao` | integer | |
| `frase_propria_max_linhas` | integer | 2 (RN-044) |
| `frase_propria_max_caracteres` | integer | 20 (RN-044) |
| `formato_padrao_id`, `acabamento_padrao_id`, `material_padrao_id` | uuid | Escolhas iniciais |
| `cor_base_padrao_id`, `cor_texto_padrao_id`, `cor_destaque_padrao_id` | uuid | |
| `frase_padrao_id` | uuid | Frase que abre selecionada |

A linha é única por `CHECK (id = 1)`. Padrão que ficou indisponível é trocado, na leitura, pelo
primeiro disponível; as cores são escolhidas dentro do material padrão, e o texto nunca fica
igual à base (RN-042).

`montador_material (material_id, rotulo, dica, acrescimo_centavos, ordem)`: materiais
oferecidos no montador e o acréscimo de cada um.

`formato.acrescimo_centavos` pode ser negativo: o quadrado e o círculo gastam menos que o
retangular, que é a referência do preço base.

**Nota:** a validação da placa montada (RN-042 a RN-045) é uma função pura em
`internal/domain`, usada na cotação de frete, no cálculo do carrinho e na criação do pedido.
O front tem a mesma regra em `app/src/features/builder/builder.ts` para avisar antes do
envio, e os testes dos dois lados usam os mesmos casos.

---

## Admin (módulo 4)

**Slug imutável (RN-048).** Cor, formato, acabamento, paleta e frase pronta ganham o slug na
criação, tirado do nome (ou do texto, na frase), e ele não muda mais: está em carrinho salvo,
link compartilhado do montador, pedido feito e na variável `--fil-<slug>`. Renomear muda só o
nome. Nome que gera um slug já usado é recusado com `ERR_SLUG_EM_USO`; a frase nova ganha `-2`,
`-3` no fim.

**Em uso não se exclui (RN-041, RN-049).** Cada item da lista do admin traz `uso`: as paletas
que usam a cor, os produtos e kits que usam o acabamento ou a paleta, e se é padrão do
montador. A exclusão de item em uso volta `ERR_EM_USO`, com a mensagem dizendo onde e o que
fazer. A tela avisa antes: "Excluir" abre um diálogo que, para item em uso, diz onde ele é usado
e oferece "Marcar como indisponível" no lugar da exclusão (paleta só explica); e avisa antes de
desativar o que está em uso. A exclusão é lógica (`excluido_em`),
salvo nas tabelas de ligação (`cor_filamento_material`, `montador_material`), que são
substituídas inteiras.

**Montador salvo inteiro.** `PUT /admin/montador` grava números, padrões, materiais e frases
numa transação, com a linha travada. Os padrões são conferidos contra o cadastro: formato e
acabamento disponíveis, material entre os oferecidos e as três cores disponíveis no material
padrão (RN-043). A frase sem `id` é nova; a que saiu da lista é excluída.

**Auditoria.** Toda escrita grava um evento em `evento_auditoria` na mesma transação, só com os
campos que mudaram (RN-140, RN-141). Salvar sem mudar nada não gera evento.

**A loja muda na hora.** A vitrine revalida sempre (`Cache-Control: public, no-cache` com
`ETag`), e a tela do admin invalida as consultas do catálogo ao salvar.
