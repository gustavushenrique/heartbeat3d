# E-mails: fila de saída (outbox)

> **Regras:** RN-156, RN-157.
>
> **Telas:** nenhuma da loja. No admin, uma lista dos e-mails que falharam entra quando
> houver necessidade.
>
> **Módulo:** 0 (a fila) e 1 (primeiro uso: código do cadastro). Padrão trazido do projeto
> adois, onde as notificações push seguem o mesmo desenho.

## Decisão de modelagem

**O e-mail é gravado na transação; o envio acontece depois.** Mandar o e-mail de dentro da
requisição tem dois defeitos: se o SMTP demora, o cliente espera; se o SMTP falha depois do
commit, o pedido existe e o e-mail some sem rastro. Mandar numa goroutine solta (como no
AGIIT) resolve a espera, mas não a perda: o processo reinicia e a goroutine morre com o
e-mail.

Com a fila na mesma transação, ou existem os dois (o pedido e o e-mail a enviar), ou nenhum.
O worker envia, e o que falhar é tentado de novo.

**Claim-then-send.** O worker **reserva** um lote numa transação curta
(`UPDATE … SET situacao = 'ENVIANDO' WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED LIMIT 20)`),
faz o commit, e só então envia, **fora** da transação. Segurar trava de linha durante I/O de
rede bloquearia a tabela enquanto o SMTP responde. O `SKIP LOCKED` permite mais de um worker
sem enviar o mesmo e-mail duas vezes.

**E-mail preso em `ENVIANDO`** (o worker morreu no meio) volta para `PENDENTE` depois de 10
minutos. O efeito colateral possível é um e-mail duplicado, que é aceito: um código enviado
duas vezes é melhor que nenhum.

**O texto é montado na hora de enfileirar**, a partir de modelos em `internal/email`, e
gravado pronto. Assim o e-mail reflete o pedido como ele era naquele momento, e o worker não
precisa ler o domínio.

---

## `email_saida`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `tipo` | text | não | `CODIGO_CADASTRO`, `CODIGO_ACESSO`, `CONTA_EXISTENTE` (cadastro com e-mail que já tem conta, RN-006), `SESSAO_SUSPEITA`, `PEDIDO_CONFIRMADO`, `PEDIDO_ENVIADO` (na postagem, com o rastreio, RN-094), `PEDIDO_PRONTO_PARA_RETIRADA` (RN-164), `PAGAMENTO_EXPIRADO`, `CHAMADO_RESPONDIDO`, `PRODUTO_DISPONIVEL`, `ORCAMENTO_NOVO`, `ORCAMENTO_RECEBIDO` |
| `destinatario` | citext | não | |
| `assunto` | text | não | |
| `corpo_texto` | text | não | Versão texto puro |
| `corpo_html` | text | não | |
| `referencia_tipo` / `referencia_id` | text / uuid | sim | O que originou (`pedido`, `chamado`) |
| `situacao` | text | não | `PENDENTE`, `ENVIANDO`, `ENVIADO`, `FALHOU` |
| `tentativas` | integer | não | Até 5 (RN-156) |
| `proxima_tentativa_em` | timestamptz | não | Espera crescente: 1, 5, 15, 60 min |
| `ultimo_erro` | text | sim | Sem dado pessoal |
| `enviado_em` | timestamptz | sim | |
| `criado_em` / `atualizado_em` | timestamptz | | |

**Índices:** `index (situacao, proxima_tentativa_em) where situacao in ('PENDENTE','ENVIANDO')`

**Notas**
- O e-mail com código carrega o código em claro no corpo, porque é para a pessoa ler. Por
  isso a linha é **apagada** pelo worker 1 dia depois de enviada, e o código no banco
  continua só como hash (RN-005). Os demais e-mails ficam 90 dias.
- Em desenvolvimento, tudo chega ao Mailpit (`http://localhost:8025`).
