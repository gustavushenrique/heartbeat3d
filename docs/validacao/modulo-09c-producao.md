# Checklist — entrega 9.3: produção

Para conferir depois de `docker compose up -d --build` (com a migração 000017 aplicada:
`cd api && make migrar`), em `http://localhost:5173`, entrando com a conta de admin. Regras:
RN-077, RN-089 a RN-092, RN-179.

**Antes de começar:**

- Três pedidos pagos pelo checkout: dois com a mesma paleta, o mesmo acabamento e o mesmo
  material (um deles com 2 unidades do item), e um com outra paleta ou outro material. Um dos
  três com retirada.
- O remetente e uma embalagem cadastrados (entrega 9.2), para a etiqueta no fim.

---

## 1. Fila de impressão (RN-090)

- [ ] No menu, em Vendas, "Fila de impressão" está ativa (sem "em breve") e abre `/admin/producao`.
- [ ] Na lista de pedidos, "Próximo lote" leva à mesma tela.
- [ ] Os itens dos dois pedidos de mesmas cores, acabamento e material estão num lote só; o outro,
      num lote à parte. A contagem de peças soma as quantidades (o item com 2 unidades conta 2).
- [ ] O primeiro lote, "Próximo lote", é o do pagamento mais antigo. Cada linha mostra o número
      do pedido (com link), a opção, o texto que vai na placa e o status do pedido.
- [ ] Um kit aparece como um item só.
- [ ] "Impressa" num item: aviso "Peça impressa" com quantas faltam no pedido, e o item sai do
      lote. O pedido passa a "Imprimindo".

## 2. Andamento no pedido (RN-179)

- [ ] No detalhe de um pedido na fila: só o botão "Cancelar pedido…" (não existe mais "Iniciar
      impressão"), "faltam N peças" ao lado de "Itens" e uma caixa "Impressa" em cada item.
- [ ] Marcar a primeira peça: o pedido vai para "Imprimindo", com "A primeira peça saiu da
      impressora" no histórico, e o cancelamento some. Na página do cliente, o pedido aparece
      imprimindo e a correção do texto some.
- [ ] Com peça por imprimir, nenhum botão de status, e o aviso diz que a etiqueta (ou a retirada)
      espera todas as peças.
- [ ] Desmarcar uma peça enquanto imprime funciona; desmarcar todas não volta o pedido para a fila.
- [ ] Com tudo impresso: "tudo impresso", e aparece "Gerar etiqueta…" (entrega) ou "Pronto para
      retirada" (retirada).
- [ ] Depois da etiqueta, as caixas somem e cada item mostra "Impressa em …".
- [ ] Na auditoria, marcar e desmarcar aparecem em `pedido_item`
      (`SELECT * FROM evento_auditoria WHERE entidade = 'pedido_item' ORDER BY criado_em DESC LIMIT 3;`).

## 3. Capacidade e prazo (RN-091)

- [ ] Em "Configurações da loja", o bloco "Produção" vem com 6 peças por dia e 3 dias úteis.
- [ ] 900 peças por dia é recusado no campo ("De 1 a 500 peças por dia"); 0 dias também.
- [ ] Salvar 8 e 4: aviso "Produção salva". A auditoria registra em `configuracao_loja`.
- [ ] A home passa a dizer "Produção em 4 dias úteis…" no terceiro diferencial.

## 4. Fila pública (RN-092)

- [ ] Na home, a faixa "Na fila agora" mostra o item imprimindo (tipo da peça, cores e cidade/UF,
      nunca nome ou título), as peças na fila e o prazo atual: o prazo base mais as peças divididas
      pela capacidade, para cima.
- [ ] Na retirada imprimindo, a cidade é a do remetente da loja.
- [ ] A página de produto mostra a linha "Prazo atual de produção".
- [ ] Sem pedido imprimindo, a faixa diz "impressora livre neste momento".
- [ ] `curl -i localhost:5173/api/v1/fila` responde com `Cache-Control: public, max-age=60` e sem
      dado pessoal.

## 5. Contestação (RN-089)

O sandbox do Mercado Pago não abre chargeback. O comportamento está nos testes automáticos
(`TestContestacaoNoPedido`): o aviso grava uma contestação só, o histórico registra uma vez e o
detalhe do pedido mostra o alerta "Pagamento contestado no gateway" com o id e a data. Conferir
com o primeiro chargeback real.

---

## Verificado automaticamente

- `go test ./...` em `api/`: lotes por cores, acabamento e material, com kit como um item e
  quantidade como peças; a primeira peça leva a `IMPRIMINDO`; marcar é idempotente; desmarcar só
  imprimindo e sem etiqueta; etiqueta e retirada recusadas com peça por imprimir; configuração com
  limites e auditoria; fila pública sem dado pessoal, com o prazo calculado e o cache de 60
  segundos; contestação gravada uma vez e mostrada no pedido (`cmd/api/producao_test.go`,
  `internal/domain/producao_test.go`).
- `npm run test` em `app/`: fila de impressão com lotes e peça impressa saindo da fila; andamento
  no detalhe, com a etiqueta esperando tudo impresso; contestação em destaque; capacidade e prazo
  salvos e recusados fora dos limites; faixa "Na fila agora" e prazo base na home
  (`src/test/admin.test.tsx`, `src/test/personalidade.test.tsx`); axe-core na fila de impressão.
