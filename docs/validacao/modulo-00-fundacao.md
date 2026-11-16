# Checklist — módulo 0: fundação

Para conferir depois de `docker compose up -d`, na raiz do repositório. O módulo não muda
nenhuma tela: o que se confere é que tudo sobe junto e que a loja continua igual.

> **Pré-requisito:** Docker rodando. Para começar do zero:
> `docker compose down -v && docker compose up -d`. A primeira subida compila a API e instala
> as dependências do front, e leva alguns minutos.

---

## 1. Ambiente

- [ ] `docker compose ps` mostra `postgres`, `armazenamento`, `mailpit` e `api` como
      *healthy*, `worker` e `app` rodando, e `migracoes` encerrado sem erro.
- [ ] `http://localhost:8080/health` responde o envelope com `"success": true`.
- [ ] `http://localhost:8080/ready` responde o envelope com `"success": true`.
- [ ] `http://localhost:5173/health` responde a mesma coisa: é a API, pelo proxy do front.
- [ ] `http://localhost:8025` abre o Mailpit.

## 2. A loja continua igual

- [ ] `http://localhost:5173` abre a loja com os produtos (dados do mock).
- [ ] Navegar por catálogo, produto, montador e carrinho funciona como antes.
- [ ] Entrar com `ana@exemplo.com` · `senha123` funciona como antes.
- [ ] `/admin` abre com pedidos, personalização, estoque e faturamento.
- [ ] DevTools → Network: as chamadas da loja continuam em `/api/...` (sem `v1`), respondidas
      pelo service worker. Nenhuma chamada da loja vai para `/api/v1`.

## 3. Fila de e-mails

- [ ] Enfileirar um e-mail de teste pelo banco:

      ```bash
      docker compose exec postgres psql -U hb3d_app -d hb3d -c "INSERT INTO email_saida (id, tipo, destinatario, assunto, corpo_texto, corpo_html) VALUES (gen_random_uuid(), 'CODIGO_CADASTRO', 'ana@exemplo.com.br', 'Teste da fila', 'Seu código é 123456.', '<p>Seu código é <b>123456</b>.</p>')"
      ```

- [ ] Em até 10 segundos o e-mail aparece no Mailpit, com assunto, texto e HTML.
- [ ] Parar o Mailpit (`docker compose stop mailpit`), enfileirar outro e-mail e conferir no
      log (`docker compose logs worker`) que o envio falhou e será tentado de novo. Subir o
      Mailpit de volta: o e-mail chega na tentativa seguinte (1 minuto).

## 4. Dependência fora do ar

- [ ] `docker compose stop armazenamento` → `/ready` responde 503 com
      `ERR_SERVICO_INDISPONIVEL`, e `/health` continua 200. Subir de volta e o `/ready` volta.

---

## Verificado automaticamente

Não precisa conferir à mão; `go test ./...` e `npm run test` garantem:

- envelope com as quatro chaves em toda resposta, inclusive rota inexistente e pânico;
- `data.campos` com nome público e caminho completo (`itens[1].quantidade`), em português;
- limite por IP: 429 com `Retry-After`, só para quem passou do teto, com o IP real atrás de
  proxy confiável e o cabeçalho exposto ao navegador;
- corpo acima de 1 MB recusado com 413;
- log de requisição sem corpo, cabeçalho, parâmetro de consulta nem valor de caminho;
- permissões do `hb3d_app`: sem DDL, sem `DELETE` fora da fila de e-mails, auditoria só de
  inclusão (PT-022);
- fila de e-mails: reserva sem duplicar entre workers, 5 tentativas com espera de 1, 5, 15 e
  60 minutos, e-mail preso devolvido, código apagado um dia depois de enviado;
- envio SMTP de verdade (Mailpit) e armazenamento S3 de verdade (Versity Gateway);
- toda rota registrada está no `openapi.yaml`, e o arquivo é válido;
- cliente HTTP do front com os dois formatos de resposta; os testes de tela que já existiam.
