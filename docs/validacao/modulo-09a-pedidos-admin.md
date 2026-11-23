# Checklist — entrega 9.1: pedidos no admin

Para conferir depois de `docker compose up -d --build` (com a migração 000014 aplicada:
`cd api && make migrar`), em `http://localhost:5173`, entrando com a conta de admin. Regras:
RN-077, RN-083, RN-087, RN-088.

**Antes de começar:** ter pelo menos um pedido pago (na fila) e um aguardando pagamento, feitos
pelo checkout do módulo 8. Para pagar sem esperar o aviso do gateway, o túnel do checklist do
[módulo 8](./modulo-08-pagamento.md) ou a rede de segurança do worker (2 a 3 minutos).

---

## 1. Menu e lista

- [ ] Ao lado de "Pedidos", no menu, um número verde com os pedidos a produzir (pagos e na fila);
      com pedido atrasado, um segundo número, vermelho. Com o menu recolhido, o número fica no
      canto do ícone. Ele se atualiza sozinho em até um minuto depois de um pagamento.
- [ ] `/admin/pedidos` lista os pedidos de verdade, do mais novo ao mais antigo, com o número, a
      data, o cliente, o primeiro item com as cores, o status, o envio previsto e o total com a
      forma de pagamento. Os pedidos de exemplo do mock (`#0001`…) não aparecem.
- [ ] Os indicadores do topo (A produzir, Imprimindo, Atrasados, Enviados) batem com os chips.
- [ ] Os chips filtram pelo status e mostram só os status que têm pedido; "Atrasados" filtra os
      atrasados. O filtro fica na URL: recarregar a página mantém a lista.
- [ ] A busca acha pelo número (`13` ou `#0013`), pelo nome, pelo e-mail e pelo texto da placa.
- [ ] Sem resultado, "404: nenhum pedido com esses filtros" e "Limpar filtros".

## 2. Detalhe

- [ ] Clicar no número abre `/admin/pedidos/:id` com os itens (miniatura, texto da placa, peças do
      kit), o cliente com CPF e WhatsApp (o link abre a conversa), a entrega, o pagamento com a
      taxa e o líquido do gateway, e o histórico, do mais novo ao mais antigo.
- [ ] "← Pedidos" volta para a lista com os mesmos filtros e a mesma busca.
- [ ] Um id que não existe mostra "Pedido não encontrado."

## 3. Status (RN-077)

- [ ] Pedido na fila: botões "Iniciar impressão" e "Cancelar pedido…". "Iniciar impressão" muda o
      status para Imprimindo, entra no histórico e o botão some. Na página do cliente, o pedido
      aparece imprimindo e a correção do texto some.
- [ ] Pedido imprimindo: nenhum botão de status (o envio é da entrega 9.2).
- [ ] Pedido aguardando pagamento: nenhum botão de status.
- [ ] Na auditoria (`SELECT * FROM evento_auditoria WHERE entidade = 'pedido' ORDER BY criado_em DESC
      LIMIT 3;`), a mudança aparece com o admin como autor.

## 4. Cancelamento pela loja (RN-087, RN-088)

- [ ] Num pedido pago, "Cancelar pedido…" abre a confirmação com o valor que volta. Com um motivo,
      confirmar: pedido cancelado, estorno no painel do Mercado Pago, e no Mailpit o e-mail
      "Precisamos cancelar…" com o motivo.
- [ ] Com cupom no pedido, o cupom volta a valer depois do cancelamento.

## 5. Atraso e nova previsão (RN-077, PN-056)

- [ ] Para atrasar um pedido: `UPDATE pedido SET envio_previsto_em = current_date - 1 WHERE
      numero = N;`. Na lista, ele ganha "Atrasado" e conta no chip e no menu.
- [ ] Na página do cliente (`/pedido/:id`), abaixo da produção: "Atrasado" e "Envio previsto até …".
- [ ] No detalhe do admin, "Nova previsão" abre o diálogo; datas antes de hoje não são aceitas.
      Salvar com um motivo: o "Atrasado" some, o histórico ganha "Nova previsão de envio: dd/mm/aaaa
      (motivo)", e no Mailpit chega o e-mail com a nova data e o motivo.
- [ ] Na página do cliente, "Nova previsão de envio: dd/mm/aaaa", sem o "Atrasado".

## 6. Estorno (RN-083)

- [ ] No detalhe de um pedido pago, "Estornar…" abre o diálogo com "Ainda cabe devolver R$ …" e as
      sugestões (tudo e cada item pelo valor pago).
- [ ] Um valor acima do que resta é recusado, dizendo quanto ainda cabe.
- [ ] Um estorno parcial com motivo: aparece em "Estornos", o pedido continua no mesmo status, chega
      o e-mail de devolução e o valor no painel do Mercado Pago.
- [ ] "Já devolvi por fora" pede como foi devolvido e registra o estorno manual, sem chamar o
      gateway.
- [ ] Devolvido tudo, o botão "Estornar…" some.

---

## Verificado automaticamente

- `go test ./...` em `api/`: lista com filtros, busca e contagens; detalhe só para admin;
  transições permitidas e recusadas (`ERR_TRANSICAO_INVALIDA`); cancelamento pela loja com estorno
  e e-mail; atraso por dias úteis e nova previsão com histórico, auditoria e e-mail
  (`cmd/api/pedidos_admin_test.go`, `internal/domain/pedido_admin_test.go`).
- `npm run test` em `app/`: lista, filtro de atrasados pela URL, contadores do menu, detalhe com a
  ação e o voltar com os filtros, cancelamento, nova previsão, estorno acima do pago e o atraso na
  página do cliente (`src/test/admin.test.tsx`, `src/test/pedido.test.tsx`); axe-core na lista e no
  detalhe.
