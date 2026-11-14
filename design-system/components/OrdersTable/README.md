# OrdersTable

Tabela do admin de pedidos e produção, só para desktop: ID, cliente, produto, paleta, texto personalizado, status, prazo e ação.

- Pedidos pagos ou na fila mostram a ação "Gerar SVG", que no futuro chama o gerador Python. No MVP a ação pode só abrir os parâmetros do pedido.
- Um prazo atrasado fica em `danger`, com texto e badge, para não depender só da cor.
- Em telas estreitas a tabela rola dentro da própria caixa.
