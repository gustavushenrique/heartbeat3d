# Checklist — módulo 7.1: pedido

Para conferir depois de `docker compose up -d` (com a migração 000009 aplicada: `cd api && make
migrar`), em `http://localhost:5173`, com o Mailpit em `http://localhost:8025`. Regras: RN-070 a
RN-079, RN-165, RN-020, PN-032.

> **Pré-requisitos:** o token do Melhor Envio no `.env` (módulo 6) e as cores do cadastro
> disponíveis. DevTools aberto na aba Rede.

---

## 1. Compra sem login (RN-073)

- [ ] Sem entrar, ponha a "HTTP/1.1 200 OK" no carrinho, com texto "Location: /quarto", e vá ao
      checkout. Preencha os dados com um e-mail novo, calcule o frete e escolha o PAC.
- [ ] Antes de "Finalizar compra", o bloco "Confira o texto da sua placa" mostra
      `Location: /quarto`. Finalizar sem marcar a caixa mostra "Marque que conferiu o texto para
      finalizar." (RN-165).
- [ ] Marque a caixa e finalize. A Rede mostra `POST /api/v1/pedidos` com o cabeçalho
      `Idempotency-Key` e **sem preço** no corpo. A tela abre `/pedido/<id>?token=…` com o número
      (`#0001` no banco novo), o status "Aguardando pagamento" e "Criar senha".
- [ ] O Mailpit tem "Pedido #0001 recebido", com os itens, o texto para conferir e o link. O link
      abre o pedido numa janela anônima; sem o `?token=`, a página é o 404.
- [ ] No banco: `SELECT origem, senha_hash IS NULL, cpf FROM usuario WHERE email = '<e-mail>';`
      mostra `CHECKOUT`, sem senha, com o CPF. A conta ganhou o WhatsApp e o endereço da compra.

## 2. Nada de pedido duplicado (RN-079)

- [ ] No DevTools, ponha a rede em "Slow 3G" e clique várias vezes em "Finalizar compra": o botão
      fica desabilitado, e sai um pedido só.
- [ ] Repita o mesmo `POST` pelo "Copy as cURL" da Rede, com a mesma chave: a resposta é o
      **mesmo** pedido (mesmo id e número). Com outra chave e a mesma cotação:
      `ERR_PEDIDO_DUPLICADO`, com o `pedido_id`.
- [ ] Abra o checkout em duas abas com o mesmo carrinho e a mesma cotação e finalize nas duas: a
      segunda mostra "Este pedido já foi feito".

## 3. Cotação e itens conferidos no servidor

- [ ] Cote, espere 30 minutos (ou mude `expira_em` no banco) e finalize: o frete pede nova
      cotação, e a chave é trocada.
- [ ] Com o carrinho cotado, marque o produto como inativo no admin e finalize: a tela diz que há
      itens que não podem ser vendidos.
- [ ] Retirada: finalize sem endereço; o pedido mostra "Retirar em Uberlândia/MG", frete grátis.

## 4. Correção do texto (RN-075)

- [ ] Na página do pedido, "Corrigir" abre o campo com o limite de caracteres. Salve um texto novo:
      a página mostra o texto corrigido, e `pedido_historico` ganha "Texto corrigido em …".
- [ ] Texto acima do limite é recusado no campo.
- [ ] `UPDATE pedido SET status = 'IMPRIMINDO' WHERE numero = 1;` e recarregue: o botão some, e a
      linha do tempo marca "Imprimindo".

## 5. Logado, "meus pedidos" e CPF (RN-016, RN-020, PN-032)

- [ ] Logado, finalize uma compra: o pedido aparece em `/conta` ("Meus pedidos") e em "É sobre qual
      pedido?" do suporte. Outro cliente logado não abre o link sem token (404).
- [ ] Finalize logado com o CPF de outra conta: o pedido fica na sua conta, e
      `SELECT cpf_em_outra_conta FROM pedido ORDER BY criado_em DESC LIMIT 1;` é `true`. A tela não
      diz nada.
- [ ] `UPDATE pedido SET status = 'PAGO' WHERE numero = <seu pedido>;` e tente trocar o CPF em "Meus
      dados": "O CPF não muda depois do primeiro pedido pago. Fale com o suporte".

## Verificado automaticamente

- `go test ./...` em `api/`: compra sem login com conta, contato e e-mail; dez cliques simultâneos
  com a mesma chave viram um pedido e um e-mail; chave com outro conteúdo, mesma cotação com outra
  chave; cotação vencida, de outros itens e de outro CEP; retirada sem endereço e frete grátis
  recalculado; conferência do texto e item fora de venda; correção pelo token, com a regra da
  compra, travada em impressão; pedido logado na conta da sessão, "meus pedidos" de cada um, marca
  de CPF em outra conta e CPF travado depois do pago; permissões do histórico (só inclusão).
- `npm run test` em `app/`: compra até a confirmação com a conferência, frase própria conferida,
  correção do texto pelo link, correção que some em impressão, 404 sem token, clique duplo que
  vira um pedido, cotação vencida no checkout e axe-core na página do pedido.
