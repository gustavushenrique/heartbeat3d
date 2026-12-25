# Checklist — módulo 8: pagamento (Mercado Pago)

Para conferir depois de `docker compose up -d --build` (com a migração 000013 aplicada:
`cd api && make migrar`), em `http://localhost:5173`. Regras: RN-080 a RN-089.

**Antes de começar:**

- No `.env`, as quatro variáveis `MERCADOPAGO_*` preenchidas com as credenciais de teste, e o
  `MELHORENVIO_TOKEN` (sem frete não há pedido).
- Na conta Vendedor de teste do Mercado Pago, o parcelado vendedor em "Até 3x" (2x a partir de
  R$ 100, 3x a partir de R$ 150).
- Para o aviso do gateway chegar à máquina: `brew install cloudflared`, depois
  `cloudflared tunnel --url http://localhost:8080`, e o endereço que ele mostrar, com
  `/api/v1/webhooks/pagamentos` no fim, em **Webhooks → URL de teste** no painel do Mercado Pago
  (eventos "Order (Mercado Pago)" e "Contestações"). O endereço muda a cada vez que o túnel abre.
- Cartões de teste: Mastercard `5480 8328 0103 3311`, CVV `123`, validade `11/30`, CPF
  `12345678909`. O nome do titular decide: `APRO` aprova, `OTHE` recusa, `FUND` recusa por limite,
  `CONT` fica em análise.

---

## 1. Vitrine e carrinho

- [ ] Na página do produto, abaixo do preço: "R$ … no Pix" e "ou até Nx sem juros no cartão", com o
      N mudando ao trocar de tamanho (abaixo de R$ 100 diz só "ou no cartão"). Nenhum `[N]` ou `[X]`.
- [ ] Trocando para um material com acréscimo, a linha passa a dizer "Desconto no Pix".
- [ ] No carrinho, abaixo do resumo: "No Pix, R$ … a menos nos itens". Com cupom, o valor do Pix
      já conta o desconto do cupom.

## 2. Checkout

- [ ] Antes de calcular o frete e escolher a entrega, a seção "Pagamento" diz só "Calcule o frete e
      escolha a entrega para ver as formas de pagamento"; escolhida a entrega, as formas aparecem.
- [ ] Só duas formas: Pix ("3% de desconto · R$ …") e Cartão de crédito ("Até Nx sem juros · até
      5x", ou "À vista · até 5x com juros" abaixo de R$ 100). Sem boleto.
- [ ] Escolhido o Pix, o resumo ganha a linha "Desconto do Pix" e o total cai; no cartão, a linha
      some. O frete e o embrulho não entram no desconto.
- [ ] "Finalizar compra" leva à página do pedido.

## 3. Pagar com Pix

- [ ] A página do pedido mostra o bloco "Pague com Pix" com o QR, o copia e cola, o botão "Copiar
      código" (aviso "Código Pix copiado") e a contagem regressiva a partir de ~15:00.
- [ ] Recarregar a página mostra o mesmo Pix, não outro.
- [ ] A linha "Desconto do Pix" aparece nos totais do pedido.
- [ ] O sandbox não deixa pagar o Pix de verdade: confira só que a contagem chega a "Prazo vencido"
      e que, em até um minuto, o worker cancela o pedido (o topo vira "Pedido cancelado" e chega o
      e-mail "o prazo para pagar venceu" no Mailpit, `http://localhost:8025`). Para não esperar 15
      minutos: `UPDATE pedido SET pagamento_expira_em = now() WHERE numero = N;`

## 4. Pagar com cartão

- [ ] No checkout, marcando "Cartão de crédito", o formulário aparece logo abaixo em três linhas:
      número, validade e CVV; nome impresso e documento (CPF ou CNPJ, sem a seta encavalada);
      parcelas. Nos dois temas, o texto digitado nos campos do Mercado Pago tem a cor da loja.
- [ ] Ao digitar os primeiros dígitos do cartão, o ícone genérico vira o da bandeira
      (Mastercard no cartão de teste); apagando, volta o genérico.
- [ ] À esquerda dos campos, a prévia do cartão: mostra só os 8 primeiros dígitos, a bandeira, o
      nome em maiúsculas e um ✓ na validade quando ela fica válida (o valor não aparece: é do
      Mercado Pago). Abaixo, o resumo: "Você paga" só com 2x ou mais, com a parcela e o total (com
      juros, diz quanto é de juros); no 1x não repete o total do pedido. Depois, numa linha só, "No
      Pix sai por R$ … (…% de desconto) · Pagar com Pix", e o link troca a forma de pagamento; por
      fim, o ✓ e a garantia de devolução até a impressão, na mesma linha. Na página do pedido, o
      resumo não traz o Pix.
- [ ] Em tela estreita (menos de 720 px), a prévia some e o resumo vai para baixo dos campos.
- [ ] As parcelas aparecem depois do número, em dois cartões, começando no 1x do grupo sem juros:
      num pedido de R$ 120, "Até 2x sem juros" (lista 1x e 2x) e "3x a 5x" com juros; num de R$ 200,
      "Até 3x sem juros" (1x, 2x e 3x) e "4x a 5x"; abaixo de R$ 100, "1x à vista" e "2x a 5x".
      Escolhendo o com juros, abre a lista com o total de cada uma e a frase "Você paga … em vez
      de …". Nunca mais de 5x.
- [ ] Campo do cartão em branco ou errado: "Finalizar compra" marca o campo e diz "Confira os dados
      do cartão", e nenhum pedido é criado.
- [ ] Titular `OTHE` ou `FUND`: o checkout continua na tela, com o motivo acima do formulário, que
      volta limpo. Outra tentativa com `APRO` paga o mesmo pedido, sem criar outro.
- [ ] Titular `APRO`: vai para a página do pedido, com "Pagamento aprovado. Confirmando com o
      Mercado Pago…" e sem a contagem do prazo. **Com o túnel ligado**, em poucos segundos a página
      vira "Na fila" sozinha, e chega o e-mail de pagamento confirmado. Sem o túnel, o pedido fica
      aguardando: só o aviso do gateway muda o pedido (RN-081).
- [ ] Pelo link do e-mail de um pedido no cartão ainda não pago, a página do pedido mostra o mesmo
      formulário, com o botão de pagar dele.
- [ ] No painel do Mercado Pago (conta Vendedor de teste), a venda aparece com o mesmo valor.

## 5. Cancelamento pelo cliente

- [ ] Em pedido aguardando pagamento, "Cancelar pedido" abre a confirmação "Nada foi cobrado ainda";
      confirmado, o topo vira "Pedido cancelado" e o botão some.
- [ ] Em pedido pago (na fila), a confirmação diz quanto volta e por onde ("no cartão" ou "para a
      conta que pagou o Pix"), frete inclusive. Confirmado: pedido cancelado, e-mail de cancelamento
      no Mailpit, e o estorno aparece no painel do Mercado Pago.
- [ ] Com cupom no pedido, depois de cancelar, o mesmo cupom volta a valer num pedido novo.
- [ ] Em pedido imprimindo (`UPDATE pedido SET status = 'IMPRIMINDO' WHERE numero = N;`), o botão
      não aparece.

## 6. Estorno pelo admin pela API

Desde a entrega 9.1, o estorno tem tela no detalhe do pedido do admin, conferida no
[checklist da 9.1](./modulo-09a-pedidos-admin.md). Pela API, com o token de admin:

- [ ] `GET /api/v1/admin/pedidos/:id/pagamentos` mostra a cobrança com a taxa e o líquido, quanto
      ainda pode voltar e o valor pago por item.
- [ ] `POST /api/v1/admin/pedidos/:id/estornos` com `{ "valor_centavos": 1000, "motivo": "…" }` e o
      cabeçalho `Idempotency-Key`: estorno concluído, o pedido continua na fila, e-mail de devolução.
      Um valor acima do que resta é recusado dizendo quanto ainda cabe.

## 7. Produção (perto do lançamento)

- [ ] Pagamento de teste em homologação com o Bot Fight Mode ligado no Cloudflare: o aviso chega
      (docs/infra/cloudflare.md §7).
- [ ] O primeiro Pix de produção estornado confirma se a taxa volta e o prazo (PT-065).
