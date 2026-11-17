# Clientes: dados, telefones e endereços

> **Regras:** RN-016, RN-020 a RN-025.
>
> **Telas:** `/conta/dados`, `/conta/enderecos` e o passo de endereço do checkout.
>
> **Rotas:** `GET`/`PUT /sessao` e `GET /ceps/:cep` em [`../api/endpoints.md`](../api/endpoints.md#sessão-e-dados-do-cliente).
> Módulo 2 do [cronograma](../cronograma-backend.md).

## Decisão de modelagem

**Telefone e endereço são tabelas, não colunas.** A tela já permite vários de cada, com um
principal e a marca de WhatsApp. Coluna `telefone_2`, `telefone_3` vira migração a cada
pedido de "mais um".

**O pedido não aponta para o endereço do cliente: copia.** Editar o endereço de casa depois
da compra não pode mudar para onde o pedido foi enviado (RN-075).

**A edição substitui a lista inteira.** A tela envia telefones e endereços completos num
`PUT /sessao`, como já faz com o mock. Linha que sumiu da lista é excluída (lógica); linha
sem `id` é criada; linha com `id` de outro usuário é recusada como 404 (RN-016), e nada da
requisição é gravado. As duas listas são **obrigatórias no corpo, mesmo vazias**: lista
esquecida não pode apagar tudo sem a pessoa pedir. Cada pessoa guarda até 5 de cada.

**O servidor corrige o principal** (RN-023): vale o primeiro marcado; sem nenhum, o primeiro da
lista. Dentro da transação, todos são desmarcados antes de gravar o novo, porque o índice único
não aceita dois principais nem por um instante.

**Números só com dígitos.** CPF, telefone e CEP trafegam e são gravados sem máscara. Número com
máscara no corpo é recusado: quem formata é a tela.

**CPF** fica em `usuario.cpf`, em texto (sem cifra na coluna, PT-028), é conferido pelo dígito
verificador e é **único entre contas** (RN-020), por índice único parcial. A violação do índice
vira `ERR_CPF_EM_USO`: a conferência fica no banco, e não numa consulta antes de gravar, porque
duas contas salvando o mesmo CPF ao mesmo tempo passariam pela consulta. Trocar ou apagar é livre
até o primeiro pedido pago; a trava entra no módulo 7.

---

## `telefone`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `usuario_id` | uuid | não | FK → `usuario` |
| `numero` | text | não | Só dígitos. Celular (11, com 9 depois do DDD) ou fixo (10, de 2 a 5 depois do DDD), conferido por `CHECK` (RN-021) |
| `rotulo` | text | não | "Celular", "Trabalho" |
| `whatsapp` | boolean | não | |
| `principal` | boolean | não | Exatamente um por usuário, se houver algum (RN-023) |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices**
- `unique (usuario_id) where principal and excluido_em is null`

---

## `endereco`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `usuario_id` | uuid | não | FK → `usuario` |
| `rotulo` | text | não | "Casa", "Trabalho" |
| `destinatario` | text | não | Quem recebe |
| `cep` | text | não | 8 dígitos |
| `logradouro` | text | não | |
| `numero` | text | não | Texto: "s/n", "120-A" |
| `complemento` | text | sim | |
| `bairro` | text | não | |
| `cidade` | text | não | |
| `uf` | text | não | Sigla, `CHECK` contra as 27 UFs |
| `principal` | boolean | não | Exatamente um por usuário, se houver algum (RN-023) |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices**
- `unique (usuario_id) where principal and excluido_em is null`

---

## Consulta de CEP (RN-025)

`GET /ceps/:cep` devolve rua, bairro, cidade e UF. **É ajuda de preenchimento, não
validação:** o endereço é validado pelos campos, como chegaram (RN-022), e salva mesmo que o
CEP não seja achado ou o serviço esteja fora do ar.

- **A consulta é do servidor, e não do navegador.** O front fala com um contrato só; o provedor
  (hoje o ViaCEP) fica atrás de uma interface em `internal/cep` e troca sem mexer em tela; a
  página não precisa liberar domínio de terceiro; e o CEP do visitante não vai direto para fora.
- **Cache em memória:** 24 horas para CEP achado, 1 hora para CEP desconhecido (CEP novo demora
  a aparecer no serviço). Falha do serviço não é guardada. Vale para uma instância (DT-01).
- **Prazo de 3 segundos.** Quem espera é uma pessoa preenchendo um formulário.
- **Rota pública, com teto de 30 consultas por minuto por IP** (`RATE_LIMIT_CEP_PER_MINUTE`).
- CEP único de cidade volta sem rua nem bairro: a tela preenche só o que veio, e nunca toca em
  número e complemento.
- Dizer se um CEP tem entrega é do frete (`ERR_CEP_INVALIDO`, módulo 6).
