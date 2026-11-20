# Checklist — módulo 6: carrinho calculado no servidor e frete

Para conferir depois de `docker compose up -d` (com a migração 000008 aplicada e o seed rodado:
`cd api && make migrar && make seed`), em `http://localhost:5173`. Regras: RN-070 a RN-072,
RN-074, RN-159 a RN-161.

> **Pré-requisitos:**
> - No `.env` da raiz: `MELHORENVIO_TOKEN` (token do sandbox, escopo `shipping-calculate`) e
>   `MELHORENVIO_USER_AGENT` (`Heartbeat 3D (<e-mail de contato técnico>)`). Depois:
>   `docker compose up -d api`.
> - As cores do cadastro disponíveis (`/admin/cores`): sem cor disponível, nenhuma paleta é
>   oferecida e nada vende.
> - DevTools aberto na aba Rede, para ver as chamadas a `/api/v1/carrinho/calcular` e
>   `/api/v1/frete/cotacao`.

---

## 1. Carrinho com o preço do servidor (RN-070)

- [ ] Ponha no carrinho a "HTTP/1.1 200 OK" em PLA e um kit. Em `/carrinho`, a Rede mostra
      `POST /api/v1/carrinho/calcular` com os itens e **sem preço nenhum** no corpo.
- [ ] O preço de cada linha, o subtotal e o prazo de produção são os da resposta.
- [ ] Aumente a quantidade: sai um novo cálculo, e o subtotal acompanha.
- [ ] No admin, mude o preço da opção de 24 × 12 cm. Volte ao carrinho: o preço novo aparece
      sem limpar o carrinho.

## 2. Item que não pode ser vendido (RN-071)

- [ ] No admin, marque a "HTTP/1.1 200 OK" como "em breve". No carrinho, a linha continua, com o
      aviso "… ainda não está à venda. Fora do total.", um traço no preço, e o subtotal sem ela.
- [ ] Desfaça no admin: a linha volta ao total.
- [ ] Tire de estoque uma cor da paleta escolhida: a linha avisa que a paleta não está
      disponível.

## 3. Cotação no carrinho (RN-159 a RN-161)

- [ ] Digite um CEP de São Paulo (`01310-100`) e clique em OK. A Rede mostra
      `POST /api/v1/frete/cotacao`, e o resumo mostra "a partir de R$ …" com o PAC do sandbox.
- [ ] Abaixo do resumo aparece "Faltam R$ … para o frete grátis."
- [ ] Mude a quantidade: a cotação some ("informe o CEP"), porque valia para os itens de antes.
- [ ] Com o subtotal a partir de R$ 300,00 (4 placas de porta), cote de novo: o frete aparece
      como "grátis", e a frase do "faltam" some.
- [ ] CEP inexistente (`99999-999`): o campo marca o erro e o aviso diz "CEP não encontrado". O
      Melhor Envio cotaria esse CEP; quem recusa é a consulta de CEP, antes de cotar (RN-160).

## 4. Checkout

- [ ] Em `/checkout`, "Calcular frete" mostra PAC, SEDEX e Jadlog .Package (os que atendem o
      trecho no sandbox), da mais barata para a mais cara, cada uma com o prazo "após a
      produção", e "Retirar em Uberlândia/MG" por último, grátis.
- [ ] Acima de R$ 300,00, a mais barata diz "frete grátis (era R$ …)", e as outras continuam
      cobradas.
- [ ] Escolher a retirada esconde o endereço; escolher uma entrega mostra.
- [ ] Marque "É presente" e "Embrulho de presente": o valor do embrulho (R$ 5,00, provisório)
      vem da API e entra no total.
- [ ] Finalize com a retirada: o pedido (ainda mock) mostra o frete escolhido.
- [ ] Cote, espere 30 minutos (ou mude `expira_em` no banco) e finalize: o campo de frete diz
      "A cotação de frete venceu. Calcule o frete de novo."

## 5. Sem token

- [ ] Apague `MELHORENVIO_TOKEN` do `.env` e reinicie a API: ela sobe, o log avisa, e cotar
      responde "Serviço indisponível no momento", sem derrubar o carrinho.

## 6. Banco e worker

- [ ] `SELECT cep, subtotal_centavos, jsonb_array_length(opcoes), expira_em - criado_em FROM
      cotacao_frete ORDER BY criado_em DESC LIMIT 3;` mostra as cotações, com 30 minutos de
      validade.
- [ ] O log do worker lista a rotina "limpar cotações de frete vencidas" na subida.

## Verificado automaticamente

- `go test ./...` em `api/`: preço de produto, kit e placa montada pela cadeia inteira contra o
  seed real; item fora de venda, em breve, paleta proibida em porta, texto longo, emoji e opção
  inexistente marcados com o código certo; placa com texto igual à base, frase que não cabe e
  formato inexistente; corpo inválido com o caminho do campo; cotação ordenada, frete grátis a
  partir de R$ 300,00 só na mais barata, retirada sempre por último, embalagem e valor declarado
  de cada peça (o kit vezes a quantidade); cotação vencida e inexistente; CEP recusado, Melhor
  Envio fora do ar e embalagem sem cadastro; o seed completando a embalagem vazia sem
  sobrescrever o admin; permissão de `DELETE` só na `cotacao_frete`; o cliente do Melhor Envio
  contra um servidor `httptest` (formato do pedido, centímetros arredondados para cima, preço
  sem float, serviço sem atendimento deixado de fora, 401 e 422).
- `npm run test` em `app/`: preço do servidor no lugar da estimativa, item fora de venda fora do
  total, "a partir de" e "faltam … para o frete grátis", frete grátis acima de R$ 300,00,
  cotação que some quando o carrinho muda e cotação vencida recusada no checkout.
