# Checklists de validação

Um arquivo por módulo, conferido **no navegador**, com front, API e banco locais
(`docker compose up -d`), antes de dar o módulo por concluído. É o roteiro manual que os
testes automáticos não substituem: e-mail chegando no Mailpit, cookie no navegador, a tela
mostrando a mensagem certa.

Padrão trazido do adois.

## Como usar

- Marque o que estiver certo. O que falhar vira item em
  [`../bugs-encontrados.md`](../bugs-encontrados.md) (se é defeito de outro módulo) ou é
  corrigido no próprio módulo antes de fechar.
- Item que depende de decisão do dono não é marcado nem corrigido por conta própria: vira
  `PN-xxx` em [`../pendencias/negocio.md`](../pendencias/negocio.md).
- Cada checklist termina com **"Verificado automaticamente"**: o que os testes e o build já
  garantem, para ninguém conferir à mão.
- O checklist é escrito **junto com o módulo**, a partir das regras (RN) e das telas. Não se
  escreve checklist de módulo que ainda não começou.

## Arquivos

| Módulo | Checklist |
|---|---|
| 0 Fundação | [`modulo-00-fundacao.md`](./modulo-00-fundacao.md) |
| 1 Acesso | [`modulo-01-acesso.md`](./modulo-01-acesso.md) |
| 2 Dados do cliente | [`modulo-02-clientes.md`](./modulo-02-clientes.md) |
| 3 Catálogo | [`modulo-03-catalogo.md`](./modulo-03-catalogo.md) |
| 4 Admin: personalização | [`modulo-04-personalizacao.md`](./modulo-04-personalizacao.md) |
| 5 Admin: produtos, kits e profissões | [`modulo-05-produtos.md`](./modulo-05-produtos.md) |
| 6 Carrinho e frete | [`modulo-06-carrinho-frete.md`](./modulo-06-carrinho-frete.md) |
| 7.1 Pedido | [`modulo-07a-pedidos.md`](./modulo-07a-pedidos.md) |
| 7.2 Cupons | [`modulo-07b-cupons.md`](./modulo-07b-cupons.md) |
| 7.3 Banners da home | [`modulo-07c-banners.md`](./modulo-07c-banners.md) |
| 8 Pagamento | [`modulo-08-pagamento.md`](./modulo-08-pagamento.md) |
| 9.1 Pedidos no admin | [`modulo-09a-pedidos-admin.md`](./modulo-09a-pedidos-admin.md) |
| 9.2 Envio | [`modulo-09b-envio.md`](./modulo-09b-envio.md) |
| 9.3 Produção | [`modulo-09c-producao.md`](./modulo-09c-producao.md) |
