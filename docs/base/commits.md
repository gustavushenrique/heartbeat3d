# Convenções de commit

> **Para quem a mensagem é escrita:** quem vai ler o histórico depois, a começar por mim
> mesmo daqui a alguns meses. O revisor do pull request, alguém investigando um bug, alguém
> que nunca viu esta parte do código.
>
> **Em primeira pessoa, como eu falaria.** A mensagem conta o que eu fiz e por quê, com as
> minhas palavras: "adicionei", "mudei", "eu não tinha como…". Nada de terceira pessoa
> impessoal ("foi adicionado", "passa a"). Assim, quando eu reler, reconheço o que fiz.

---

## Assunto

```
:gitmoji: escopo — assunto em português
```

Até ~70 caracteres, verbo no pretérito, em primeira pessoa, linha em branco depois.

```
:sparkles: cupons — Apliquei o cupom de primeira compra no checkout
:bug: app — Corrigi o total do carrinho com kit e embrulho de presente
:memo: docs — Reorganizei a documentação em base, features, regras e api
```

### Escopos

Conjunto fechado. Introduzir um novo exige atualizar esta lista no mesmo commit.

| Escopo | O que cobre |
|---|---|
| `app` | Frontend em `app/` |
| `api` | Backend em `api/` |
| `ds` | Design system e o porte dele |
| `docs` | Documentação |
| `infra` | Docker, CI, scripts, tooling |

Quando o escopo é uma área do domínio e não uma pasta, use o nome dela: `acesso`,
`clientes`, `catalogo`, `produtos`, `personalizacao`, `cupons`, `pedidos`, `pagamentos`,
`producao`, `suporte`, `financeiro`, `comunidade`, `orcamentos`, `auditoria` (as mesmas de
[`../features/`](../features/)).

### Gitmojis

| Emoji | Quando usar |
|---|---|
| `:sparkles:` | Funcionalidade nova |
| `:bug:` | Correção de comportamento errado |
| `:memo:` | Documentação |
| `:art:` | Estrutura ou padronização visual, sem mudar comportamento |
| `:lipstick:` | Polimento visual pontual — espaçamento, cor, tipografia |
| `:hammer:` | Refactor amplo, que atravessa camadas |
| `:lock:` | Segurança — auth, CORS, rate limiting, criptografia |
| `:wrench:` | Tooling e configuração |
| `:whale:` | Docker e imagens |
| `:bricks:` | Infraestrutura e deploy |
| `:seedling:` | Seeds e dados de desenvolvimento |
| `:fire:` | Remoção de código ou documentação |
| `:pencil2:` | Correção de digitação |
| `:tada:` | Início do projeto |

Introduzir um gitmoji novo exige atualizar esta tabela no mesmo commit.

---

## Corpo

**Obrigatório**, com três exceções fechadas: correção de digitação, formatação que não
muda comportamento, e bump de versão de dependência. Fora dessas, tem corpo.

A estrutura é esta, nesta ordem:

**Parágrafo de abertura.** O problema ou a necessidade, em linguagem comum: o que
acontecia antes, como isso aparecia para quem usa, e por que o assunto surgiu agora. Sem
nome de classe, método ou coluna.

**Três seções**, com estes títulos exatos, cada uma em texto corrido seguido de bullets:
`O que eu adicionei`, `O que eu mudei`, `Como deve funcionar`. **Omita a seção que não
tiver conteúdo real** — não invente item para preencher.

- Em *O que eu mudei*, diga também **o que o comportamento anterior causava**. A mudança
  sozinha não explica por que ela era necessária.
- Em *Como deve funcionar*, inclua explicitamente **o que não muda**, quando houver risco
  de alguém supor que mudou.

**Fecho operacional.** Se precisa de migração, script de banco, deploy acoplado ou ordem de
subida, diga em uma linha. **Se não precisa, diga que não precisa** — o silêncio aqui faz
quem sobe a versão ir procurar. Aponte o documento com o detalhe técnico, se existir.

Consequência conhecida e não resolvida vai em uma linha, em vez de ser omitida.

### Exemplo

```
:sparkles: cupons — Apliquei o cupom de primeira compra no checkout

Quem comprava pela primeira vez não recebia desconto nenhum, e o único jeito de eu dar um incentivo era criar um código e divulgar por fora. O cliente precisava saber que o código existia, e quem não sabia pagava o preço cheio.

O que eu adicionei

- O cadastro de cupom com aplicação automática na primeira compra, conferida pela conta e pelo CPF do pedido.
- A linha do desconto no resumo do checkout, com o nome do cupom aplicado.

O que eu mudei

- O checkout agora pede ao servidor o cálculo do desconto quando troco de item ou de CEP. Antes o resumo só mostrava o desconto do Pix, e o total da tela podia ser diferente do total cobrado.

Como deve funcionar

- Com um código digitado e um cupom automático válido, vale o de maior desconto, e a tela diz qual foi.
- O desconto não vale para o frete nem para o embrulho de presente.
- Nada muda para quem já tem pedido pago.

Precisa de uma migração, que cria as tabelas de cupom e de uso de cupom. As regras completas estão em docs/regras/regras-de-negocio.md, no bloco RN-06x.
```

---

## O que não incluir

- Percentual de cobertura, contagem de arquivos, lista de arquivos tocados.
- Narração do processo de desenvolvimento.
- Venda da mudança: "melhoria significativa", "robusto", "agora tudo funciona".
- Nome de classe, método, tabela ou coluna quando houver forma precisa de dizer pelo
  papel — *"a busca de cupom pelo código"*, não `FindCupomByCodigo`.
- **`Co-Authored-By`, assinatura ou link de ferramenta.** Nunca, mesmo que a ferramenta
  insira por padrão.

---

## Quebra de linha

**Não quebre linha manualmente** em 72, 80 ou 90 colunas. Cada parágrafo e cada bullet é
uma linha contínua, por mais longa que fique.

Quem lê usa ferramenta que quebra sozinha. Texto pré-quebrado fica ilegível em tela
estreita e impossível de reformatar. As únicas quebras são as que separam parágrafos,
bullets e seções.

---

## Granularidade

Um commit é uma unidade coerente de trabalho.

- **Não separar por camada.** Repositório num commit e serviço em outro produz dois
  commits que não funcionam sozinhos.
- **Não misturar** correção de bug não relacionada dentro de um commit de funcionalidade.
- **Documentação de uma entrega** costuma vir em commit próprio. Documentação que é a
  entrega em si, também.

A unidade natural é a **fatia vertical**: backend e frontend da mesma funcionalidade,
funcionando ponta a ponta, no mesmo commit.
