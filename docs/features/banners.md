# Banners da home

> **Regras:** RN-170 a RN-175.
>
> **Telas da loja:** o carrossel no topo da home, desde a entrega 7.3 (21/11/2026).
>
> **Telas do admin:** `/admin/banners` (lista com ordem, criar, editar, ativar e desativar,
> excluir) e o editor com a prévia do slide.
>
> **Rotas:** `GET /banners` e o grupo [`/admin/banners`](../api/endpoints.md#admin-banners).
> Entrega 7.3 do [cronograma](../cronograma-backend.md).

## O que o cadastro precisa permitir

Pedido do dono: um carrossel no topo da home para promoções (Black Friday), temas do momento,
produtos e cupons, com banners que levam o cliente até o produto. O primeiro slide é o hero de
sempre, também editável.

| Quero... | Configuro |
|---|---|
| A Black Friday de 27/11 a 30/11, levando ao catálogo | Período, fundo escuro, botão "Ver catálogo" |
| Anunciar um cupom | Cupom por código no banner: o código e o desconto vêm do cadastro (RN-173) |
| Destacar um produto | Produto no visual, com linhas próprias; botão para a página dele |
| Um tema do momento | Título e texto próprios, botão para a categoria ou o kit |
| Tirar um banner do ar | Desativo, ou encerro o período |

**Imagem de fundo** (desde 21/11/2026, RN-172). O fundo `IMAGEM` cobre o slide com uma imagem
enviada no admin, sozinha ou com a prévia do produto por cima. As imagens do dono são geradas
(SVG ou PNG de IA) e sobem exportadas em PNG, JPEG ou WebP.

**Sem marca de terceiros.** Tema do momento usa arte e nome próprios ("cidade neon", "o
lançamento do ano"), nunca nome, logo ou personagem de jogo, filme ou empresa (CLAUDE.md). O
servidor não tem como conferir isso; é orientação para quem escreve o banner.

## Decisões de modelagem

**Destino como tipo e referência, não como URL.** O botão guarda `CATALOGO`, `CATEGORIA`,
`PRODUTO`, `KITS`, `KIT` ou `MONTADOR`, mais o slug quando o tipo pede um. A API monta o
caminho. Com URL livre, bastaria um erro de digitação ou um link colado para mandar o cliente
para fora da loja (RN-171).

**O servidor resolve o banner inteiro.** A rota pública devolve só os banners no ar, com o
produto do visual já resumido (preço "a partir de" incluído) e o cupom já conferido. Banner
cujo produto, destino ou cupom deixou de valer some da resposta: a home nunca mostra preço
velho nem leva a uma página 404.

**O limite de 6 ativos é conferido com trava.** Duas abas ativando banners ao mesmo tempo
passariam do limite; a conferência roda numa transação com trava própria do cadastro de
banners.

**Imagem enviada antes, associada depois.** O banner novo ainda não tem id quando o admin escolhe a
imagem. O upload é uma rota própria, que confere o arquivo, grava no armazenamento e devolve o id;
o formulário manda `imagem_id` ao salvar, como faz com `produto_id`. Imagem que nunca foi
associada, ou que foi trocada, fica órfã e é apagada pelo worker depois de 24 horas. A de banner
excluído fica, para a auditoria.

**O armazenamento continua privado.** Nada do bucket é público: a API lê o arquivo e entrega. A
rota pública só entrega imagem de banner no ar, com cache longo (o id muda a cada envio, então o
conteúdo de um id nunca muda). O editor do admin lê pela rota autenticada, para mostrar também a
imagem de banner agendado ou inativo.

**O hero entra pelo seed.** O banner "Seu quarto, versão 2.0." é criado pelo `seed` (como o
catálogo inicial), só quando a tabela ainda não tem banner nenhum, nem excluído. O que o admin
editar ou apagar nunca volta.

---

## `banner`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `titulo` | text | não | 1 a 80. Quebra de linha permitida ("Seu quarto,\nversão 2.0.") |
| `chamada` | text | sim | Linha pequena acima do título ("Impressos em 3D sob demanda"), até 60 |
| `texto` | text | sim | Até 240 |
| `fundo` | text | não | `CLARO`, `MARINHO`, `VERDE`, `ESCURO` (tokens da marca) ou `IMAGEM` |
| `imagem_id` | uuid | sim | Imagem de fundo (RN-172); presente exatamente quando o fundo é `IMAGEM` |
| `botao_rotulo` / `botao_destino` / `botao_ref` | text | não / não / sim | Botão principal (RN-171) |
| `botao2_rotulo` / `botao2_destino` / `botao2_ref` | text | sim | Botão secundário, opcional; os três juntos |
| `produto_id` | uuid | sim | Produto do visual (RN-172) |
| `linhas_previa` | text[] | sim | Linhas próprias da prévia; nulo usa as do produto. Até 6 |
| `legenda` | text | sim | Abaixo da prévia, até 120 |
| `cupom_id` | uuid | sim | Cupom anunciado (RN-173) |
| `valido_de` / `valido_ate` | date | não / sim | Dias inteiros em `America/Sao_Paulo` |
| `ativo` | boolean | não | |
| `ordem` | integer | não | Posição no carrossel; o novo entra no fim |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**`CHECK`s**
- `fundo` e os destinos na lista; `ref` presente exatamente quando o destino pede slug.
- O segundo botão tem rótulo e destino juntos, ou nenhum dos dois.
- `valido_ate is null or valido_ate >= valido_de`.
- `(fundo = 'IMAGEM') = (imagem_id is not null)`.

**Índice:** `(ativo, ordem) where excluido_em is null`.

## `imagem_de_banner`

O arquivo enviado no admin (RN-172). O conteúdo fica no armazenamento S3, privado; a tabela guarda
o que a API precisa para entregar e para limpar.

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK; também compõe a chave no armazenamento |
| `chave` | text | não | Caminho no armazenamento (`banners/<id>.<ext>`) |
| `tipo` | text | não | `image/jpeg`, `image/png` ou `image/webp`, conferido no conteúdo |
| `largura` / `altura` | integer | não | Em pixels; no mínimo 1600×600 |
| `tamanho_bytes` | integer | não | Até 2 MB |
| `criado_em` | timestamptz | não | A faxina apaga a órfã com mais de 24 horas |

## Erros

| Código | Quando |
|---|---|
| `ERR_BANNER_NAO_ENCONTRADO` | id inexistente ou excluído |
| `ERR_LIMITE_DE_BANNERS` | o sétimo banner ativo (RN-170) |
| `ERR_VALIDACAO` | destino fora da vitrine, cupom automático ou inexistente, produto fora da vitrine, ordem que não cita todos os banners; no upload, em `campos.arquivo`: tipo, tamanho ou dimensão fora da RN-172; fundo `IMAGEM` sem imagem, em `campos.imagem_id` |
| `ERR_IMAGEM_NAO_ENCONTRADA` | imagem inexistente, ou de banner fora do ar na rota pública |
