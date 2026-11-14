# Diagrama entidade-relacionamento

Campos e índices de cada entidade estão na feature dela, em [`../features/`](../features/).
Tabelas de configuração com uma linha só (`montador_configuracao`, `custo_configuracao`,
`producao_configuracao`) e a trilha `evento_auditoria`, que aponta para qualquer entidade,
ficam fora do desenho.

```mermaid
erDiagram
    usuario ||--o{ sessao : "mantém"
    usuario ||--o{ codigo_verificacao : "recebe"
    usuario ||--o{ telefone : "tem"
    usuario ||--o{ endereco : "tem"
    usuario ||--o{ pedido : "faz"
    usuario ||--o{ chamado : "abre"

    categoria ||--o{ categoria : "subcategoria"
    categoria ||--o{ produto : "classifica"
    produto ||--|{ produto_opcao : "tem"
    produto ||--|{ produto_material : "em"
    material ||--o{ produto_material : ""
    produto ||--o{ produto_paleta : "aceita"
    paleta ||--o{ produto_paleta : ""
    produto ||--o{ produto_profissao : ""
    profissao ||--o{ produto_profissao : ""
    produto ||--o{ produto_especificacao : "descreve"
    produto ||--o{ produto_imagem : "mostra"
    acabamento |o--o{ produto : "fixo em"

    cor_filamento ||--o{ cor_filamento_material : "existe em"
    material ||--o{ cor_filamento_material : ""
    cor_filamento ||--o{ paleta : "compõe (4 cores)"

    kit ||--|{ kit_item : "contém"
    produto_opcao ||--o{ kit_item : ""
    kit ||--o{ kit_paleta : ""

    cupom ||--o{ cupom_produto : "escopo"
    cupom ||--o{ cupom_categoria : "escopo"
    cupom ||--o{ cupom_uso : "usado em"
    pedido |o--o| cupom_uso : ""

    pedido ||--|{ pedido_item : "contém"
    pedido ||--o{ pedido_historico : "linha do tempo"
    pedido ||--o{ pagamento : "cobrado por"
    pagamento ||--o{ estorno : ""
    pedido ||--o{ arquivo_impressao : "gera"
    produto_opcao |o--o{ pedido_item : "referência"
    kit |o--o{ pedido_item : "referência"

    chamado ||--|{ chamado_mensagem : ""
    chamado ||--o{ chamado_anexo : ""
    pedido |o--o{ chamado : "sobre"

    cor_filamento ||--o{ compra_filamento : ""
    cor_filamento ||--o{ pesagem_filamento : ""

    produto ||--o{ aviso_disponibilidade : "me avise"
```

Sem ligação com as demais: `cotacao_frete`, `evento_pagamento`, `inscricao_newsletter`,
`versao_changelog`, `orcamento`, `frase_pronta`, `formato`.

## Cardinalidades que pedem atenção

| Relação | Regra | Por quê |
|---|---|---|
| `produto` → `produto_opcao` | 1..3 quando `NIVEL` | RN-035, garantido por índice único em `(produto_id, nivel)` |
| `pedido` → `cupom_uso` | 0..1 | Um cupom por pedido (RN-066), `unique (pedido_id)` |
| `pedido_item` → `produto_opcao` | referência, não fonte | A tela lê a cópia no item (RN-075) |
| `paleta` → `cor_filamento` | 4 FKs | Base, texto, destaque e realce |
| `usuario` → `sessao` | 0..N | Várias sessões por pessoa (RN-013) |
