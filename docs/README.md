# Documentação

Loja de placas, chaveiros e acessórios nerd impressos em 3D. Front em React (`app/`), API em
Go (`api/`), PostgreSQL. Hoje o front roda inteiro sobre mock; a API é construída módulo a
módulo, na ordem do [cronograma](./cronograma-backend.md).

## Como está dividida

| Pasta | O que é | Quem lê |
|---|---|---|
| `base/` | O que toda feature herda: modelo de dados, stack, padrões de código, commits, diagrama | Todo mundo, uma vez |
| `features/` | Uma por área: entidades, campos, decisões de modelagem | Quem implementa a área |
| `regras/` | Catálogo único de regras de negócio, numerado (RN) | Quem implementa e quem testa |
| `api/` | Contrato HTTP v1 e o contrato antigo do mock | Quem consome e quem serve |
| `front/` | Orientações do front e a troca do mock pela API | Quem mexe no `app/` |
| `infra/` | Onde e como roda (`infraestrutura.md`) e as proteções do Cloudflare (`cloudflare.md`) | Quem sobe o ambiente |
| `negocio/` | Briefing, decisões do dono, catálogo de produtos, cronograma de produtos | Todo mundo |
| `pendencias/` | O que falta, separado em **técnico** e **de negócio** | Quem prioriza |
| `contexto-do-projeto.md` | **Comece aqui numa conversa nova:** onde estamos, decisões que pesam, armadilhas resolvidas | Quem retoma o trabalho |
| `cronograma-geral.md` | **Todas as etapas até o lançamento, em ordem:** sistema, acabamento, infra, marca, lançamento | Quem planeja |
| `cronograma-backend.md` | Ordem dos módulos do back-end e o que é "pronto" em cada um | Quem planeja |
| `validacao/` | Checklist manual de cada módulo, conferido no navegador | Quem fecha um módulo |
| `bugs-encontrados.md` | Defeito achado fora da tarefa em andamento | Quem prioriza |
| `historico/` | Pacote de handoff original e listas antigas. Não se atualiza | Consulta |

## base

| Arquivo | Conteúdo |
|---|---|
| [`base/conventions.md`](./base/conventions.md) | Escopo (sem multi-tenancy), nomenclatura, tipos, centavos, exclusão lógica, enums, cópia histórica, fuso |
| [`base/stack.md`](./base/stack.md) | Versões, banco, back-end, worker, testes, layout do repositório, front-end, **o que não usamos** |
| [`base/padroes-de-codigo.md`](./base/padroes-de-codigo.md) | Idioma, comentário, Go, front-end |
| [`base/commits.md`](./base/commits.md) | Formato, gitmojis, corpo obrigatório, granularidade |
| [`base/diagrama-er.md`](./base/diagrama-er.md) | Entidades e cardinalidades |

## features

| Arquivo | Entidades | Módulo |
|---|---|---|
| [`acesso.md`](./features/acesso.md) | `usuario`, `codigo_verificacao`, `sessao` | 1 |
| [`clientes.md`](./features/clientes.md) | `telefone`, `endereco` | 2 |
| [`catalogo-e-produtos.md`](./features/catalogo-e-produtos.md) | `categoria`, `produto`, `produto_opcao`, `produto_material`, `produto_paleta`, `produto_profissao`, `produto_especificacao`, `produto_imagem`, `profissao`, `kit`, `kit_item` | 3, 5 |
| [`personalizacao.md`](./features/personalizacao.md) | `material`, `cor_filamento`, `paleta`, `formato`, `acabamento`, `frase_pronta`, `montador_configuracao` | 3, 4 |
| [`cupons.md`](./features/cupons.md) | `cupom`, `cupom_produto`, `cupom_categoria`, `cupom_uso` | 7 |
| [`pedidos.md`](./features/pedidos.md) | `cotacao_frete`, `pedido`, `pedido_item`, `pedido_historico` | 6, 7 |
| [`pagamentos.md`](./features/pagamentos.md) | `pagamento`, `estorno`, `evento_pagamento` | 8 |
| [`producao.md`](./features/producao.md) | `arquivo_impressao`, `producao_configuracao` | 9 |
| [`suporte.md`](./features/suporte.md) | `chamado`, `chamado_mensagem`, `chamado_anexo` | 10 |
| [`financeiro.md`](./features/financeiro.md) | `compra_filamento`, `pesagem_filamento`, `custo_configuracao` | 11 |
| [`comunidade.md`](./features/comunidade.md) | `aviso_disponibilidade`, `inscricao_newsletter`, `versao_changelog` | 12 |
| [`orcamentos.md`](./features/orcamentos.md) | `orcamento` | 13 |
| [`auditoria.md`](./features/auditoria.md) | `evento_auditoria` | 0 em diante |
| [`emails.md`](./features/emails.md) | `email_saida` | 0 e 1 |

## regras

[`regras/regras-de-negocio.md`](./regras/regras-de-negocio.md) é a **fonte única**. Cada
feature lista os números que a governam, sem repetir o texto. Regra nova ganha número antes
de virar código; número removido não é reaproveitado.

| Bloco | Assunto |
|---|---|
| RN-00x | Cadastro, login e senha |
| RN-01x | Sessão e papéis |
| RN-02x | Dados do cliente |
| RN-03x | Catálogo e cadastro de produtos |
| RN-04x | Personalização e montador |
| RN-05x | Kits e profissões |
| RN-06x | Cupons de desconto |
| RN-07x | Pedido e checkout |
| RN-08x | Pagamento |
| RN-09x | Produção e fila |
| RN-10x | Suporte |
| RN-11x | Financeiro e estoque |
| RN-12x | Comunidade |
| RN-13x | Pedidos para empresas |
| RN-14x | Auditoria |
| RN-15x | Transversais |

## api

| Arquivo | Conteúdo |
|---|---|
| [`api/conventions.md`](./api/conventions.md) | Envelope, tipos no payload, códigos `ERR_*`, validação, autorização, valores derivados, paginação, log, checklist |
| [`api/endpoints.md`](./api/endpoints.md) | Rotas v1 por módulo, com a rota do mock equivalente |
| [`api/contrato-mock.md`](./api/contrato-mock.md) | Contrato que o MSW segue hoje (v0.1 a v0.9). Sai de uso módulo a módulo |

Quando o código divergir do contrato, o código está errado, até alguém mudar o documento de
propósito.

Cinco restrições moldam todo endpoint:

- **O servidor decide tudo**: preço, desconto, cupom, estoque, permissão, status (RN-150).
  O front valida para responder rápido, nunca para decidir.
- **Dinheiro em centavos inteiros**; percentual em string decimal (RN-151).
- **Documentos e CEP só com dígitos**; datas de calendário `AAAA-MM-DD`; momentos em UTC.
- **Recurso de outro cliente é 404**, nunca 403.
- **Excluído não aparece** (RN-153).

## pendencias

| Arquivo | O que entra |
|---|---|
| [`pendencias/tecnicas.md`](./pendencias/tecnicas.md) | `PT-xxx`: infraestrutura, segurança, back-end, front-end, integrações |
| [`pendencias/negocio.md`](./pendencias/negocio.md) | `PN-xxx`: preços, fichas dos produtos (nome, descrição, peso, medidas, material, cores), regras comerciais, textos, políticas |

Onde uma regra ainda depende do dono, o texto diz `[DEFINIR · PN-xxx]`.
