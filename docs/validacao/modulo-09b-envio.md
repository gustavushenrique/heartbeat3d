# Checklist — entrega 9.2: envio

Para conferir depois de `docker compose up -d --build` (com a migração 000015 aplicada:
`cd api && make migrar`), em `http://localhost:5173`, entrando com a conta de admin. Regras:
RN-077, RN-094, RN-162 a RN-164, RN-176 a RN-178.

**Antes de começar:**

- No `.env`, o `MELHORENVIO_TOKEN` do sandbox, com as permissões de carrinho, compra, geração,
  impressão e rastreio (conferidas em 22/11/2026). A variável `FRETE_CEP_ORIGEM` não é mais lida
  e pode sair do `.env`.
- Um pedido pago com entrega (PAC ou SEDEX) e um pago com retirada, feitos pelo checkout.
- A geração da etiqueta no sandbox é uma fila do Melhor Envio: levou de segundos a uns 3
  minutos nos testes.

---

## 1. Configuração da loja

- [ ] No menu, em Gestão, "Configurações da loja" abre `/admin/configuracao`, com o aviso de que
      sem o remetente completo a etiqueta não é gerada.
- [ ] Salvar com CPF inválido marca o campo; com tudo certo (CPF e CEP com ou sem pontuação),
      aparece "Remetente salvo" e o aviso some. Recarregar mantém os dados.
- [ ] Na auditoria, a mudança aparece em `configuracao_loja`
      (`SELECT * FROM evento_auditoria WHERE entidade = 'configuracao_loja' ORDER BY criado_em DESC LIMIT 1;`).
- [ ] O CEP do remetente vira a origem da cotação: no checkout, o frete continua aparecendo, e o
      log da API não acusa "nenhum serviço de frete atende o trecho".
- [ ] "Nova embalagem" cadastra a caixa (nome, medidas internas e peso vazia); a lista fica da
      menor para a maior. Nome repetido é recusado no campo. Editar e excluir funcionam.

## 2. Etiqueta (RN-162, RN-177)

- [ ] No pedido de entrega na fila, marcar todas as peças como impressas (RN-179, desde a 9.3); o
      botão "Gerar etiqueta…" aparece.
- [ ] O diálogo mostra a soma dos pesos cadastrados dos itens, a lista de caixas e a conta:
      conteúdo + caixa vazia = peso da etiqueta.
- [ ] Sem embalagem cadastrada, o diálogo manda para a configuração. Sem remetente, o erro aponta
      a configuração da loja.
- [ ] Gerar: em segundos, "Etiqueta gerada" e o pedido em "Aguardando postagem"; ou "Etiqueta
      paga" (202), e o painel diz que o Melhor Envio está gerando. Neste caso, em até 2 minutos
      depois da geração, o pedido muda sozinho (a tela consulta a cada 20 segundos).
- [ ] No painel de entrega: o código de rastreio com link, a caixa, o peso total, o custo e
      "Imprimir etiqueta", que abre o PDF numa aba.
- [ ] No painel do Melhor Envio (sandbox), a etiqueta aparece com o número do pedido na tag.
- [ ] Gerar de novo não é possível (o botão sumiu) e não compra outra etiqueta.

## 3. Sem saldo (RN-178)

O sandbox tem saldo, e a falta dele não pôde ser provocada (PT-070). O comportamento está nos
testes automáticos: o diálogo mostra "Sem saldo no Melhor Envio…", o pedido continua imprimindo,
e gerar de novo continua a compra. Conferir na conta de produção, perto do lançamento.

## 4. Rastreio (RN-163, RN-094)

- [ ] O cliente, em `/pedido/:id`, vê o código de rastreio com o link e "Etiqueta gerada".
- [ ] A postagem e a entrega não acontecem no sandbox: o pacote não existe. Elas estão nos testes
      automáticos (`TestRastreio`) e são conferidas com o primeiro envio real.
- [ ] O worker registra a rotina no log ao subir ("consultar o rastreio dos envios", de 3 em 3
      horas, e "terminar etiquetas pagas", a cada 2 minutos).

## 5. Retirada (RN-164)

- [ ] No pedido de retirada com todas as peças impressas, o botão é "Pronto para retirada", sem etiqueta.
- [ ] Clicar: aviso de que o cliente recebeu o e-mail, e no Mailpit o e-mail "está pronto para
      retirada" com o combinado pelo WhatsApp. O botão vira "Marcar como entregue".

## 6. Limpeza do sandbox

- [ ] As etiquetas de teste podem ser canceladas no painel do Melhor Envio (sandbox), para o
      saldo de teste voltar.

---

## Verificado automaticamente

- `go test ./...` em `api/`: remetente e embalagens com auditoria e nome único; cotação partindo
  do CEP do remetente; etiqueta sem remetente, sem saldo, com troca de caixa e peso (o envio
  antigo sai do carrinho), compra única e pedido em `AGUARDANDO_POSTAGEM`; etiqueta que demora,
  terminada pelo worker; rastreio com eventos, e-mail do código na postagem, entregue, sem
  duplicar; retirada com e-mail (`cmd/api/envio_test.go`, `internal/domain/envio_test.go`,
  `internal/frete/etiqueta_test.go`).
- Contrato do Melhor Envio conferido no sandbox em 22/11/2026 com
  `MELHORENVIO_SANDBOX=1 go test ./internal/frete/ -run TestEtiquetaNoSandbox` (compra, gera,
  lê o código e o PDF e cancela).
- `npm run test` em `app/`: etiqueta com caixa e peso, rastreio e PDF no detalhe, falta de saldo,
  retirada, configuração com remetente e embalagem, rastreio na página do cliente
  (`src/test/admin.test.tsx`, `src/test/pedido.test.tsx`); axe-core na configuração.
