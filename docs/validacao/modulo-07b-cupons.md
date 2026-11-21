# Checklist — módulo 7.2: cupons

Para conferir depois de `docker compose up -d` (com a migração 000010 aplicada: `cd api && make
migrar`), em `http://localhost:5173`, logado como admin numa aba e como cliente (ou visitante)
em outra. Regras: RN-060 a RN-069.

> **Pré-requisitos:** os do módulo 7.1 (token do Melhor Envio, cores disponíveis).

---

## 1. Cadastro (`/admin/cupons`)

- [ ] "Cupons" aparece no menu lateral do admin. A lista vazia diz como criar o primeiro.
- [ ] "Novo cupom" abre o diálogo com "Em branco" e os quatro modelos. Um modelo abre o editor já
      preenchido, e voltar sem salvar não cria cupom nenhum.
- [ ] "Em branco": código `natal15`, descrição, Percentual 15 → salvo como `NATAL15`. Em
      "Voltar para os cupons", a tabela mostra "15%", "0 usos", "Vigente" e "desde" a data de hoje.
- [ ] Outro cupom com `Natal15`: o campo do código diz "Outro cupom já usa este código".
- [ ] Os filtros (busca, aplicação, tipo, vale para) e os chips de situação ficam no endereço; a
      contagem dos chips bate com a tabela; abrir um cupom e voltar mantém o filtro.
- [ ] O "⋯" da linha abre inteiro mesmo com uma linha só na tabela, e abre para cima quando a
      linha está no fim da tela.
- [ ] "Automático na primeira compra" liga "Só na primeira compra" e trava o anúncio no produto.
- [ ] "Categorias escolhidas" mostra as categorias com as subcategorias; marcar a raiz trava as
      subcategorias dela (já incluídas). "Produtos escolhidos" busca e marca produtos.
- [ ] "Anunciar na página dos produtos" pede a frase; sem ela, o campo avisa.
- [ ] "Desativar" deixa o cupom "Inativo"; "Excluir" (só sem uso) pede confirmação e tira da lista.

## 2. Carrinho (RN-062, RN-066)

- [ ] Com a "HTTP/1.1 200 OK" no carrinho, digite `natal15` e clique em "Aplicar": "Cupom NATAL15
      aplicado · − R$ …", a linha "Desconto (NATAL15)" no resumo e o total com o desconto.
- [ ] "Remover" volta o campo vazio e tira o desconto.
- [ ] Código inexistente: "Cupom não encontrado. Confira o código". Cupom com mínimo acima do
      carrinho: "Faltam R$ … para usar este cupom". Fora da validade: "Este cupom está fora da
      validade".
- [ ] Cupom só para "Decoração": num carrinho só com chaveiro, "Nenhum item do carrinho vale para
      este cupom".

## 3. Primeira compra automática (RN-064, RN-066)

- [ ] Crie o automático `PRIMEIRA` de 20%. Visitante: o carrinho diz "Primeira compra? O desconto
      aparece no checkout, ao informar o CPF."
- [ ] No checkout, ao completar um CPF válido, aparece "Desconto de primeira compra aplicado".
- [ ] Com `natal15` digitado e a primeira compra valendo, vence o maior; o menor mostra "Outro
      desconto é maior e foi aplicado no lugar".
- [ ] Finalize: o pedido tem o desconto e `cupom_codigo`. Em `/admin/cupons`, o uso aparece como
      "Reservado". Marque o pedido como pago no banco
      (`UPDATE pedido SET status = 'PAGO' WHERE numero = …;`): o mesmo CPF não tem mais o desconto.

## 4. Limites e frete (RN-060, RN-063, RN-069)

- [ ] Cupom com "Usos por pessoa" 1: depois de um pedido com ele, o mesmo CPF recebe "Você já usou
      este cupom o máximo de vezes".
- [ ] Cupom com "Limite total" 1: o segundo pedido de outra pessoa é recusado no checkout com "Este
      cupom já foi usado o máximo de vezes. Remova o cupom ou troque por outro para finalizar."
- [ ] Cupom de frete grátis: com o PAC, o frete do pedido sai zero; com o SEDEX, continua cobrado.
- [ ] Com uso confirmado, mudar o percentual responde "Este cupom já foi usado: código, tipo e
      valor não mudam…"; a descrição e a validade mudam.

## 5. Destaque no produto (RN-065)

- [ ] Cupom por código, ativo, com anúncio: a página do produto do escopo mostra a etiqueta com a
      frase e o código; fora do escopo, ou desativado, não mostra.

## Verificado automaticamente

- `go test ./...` em `api/`: percentual por item para baixo e com teto, valor fixo repartido sem
  passar do subtotal, frete grátis, escopo por produto, categoria (com subcategorias), kit e
  placa, validade no fuso de São Paulo, mínimo com o que falta, limites total e por pessoa,
  primeira compra pela conta e pelo CPF, maior desconto e empate; o cadastro com código único sem
  diferenciar maiúscula, automático só de primeira compra, categoria inexistente, travas do cupom
  usado e os usos; "as 3 primeiras" com seis pedidos simultâneos (três levam, três são
  recusados); frete grátis só na entrega mais barata; destaque no produto; código inválido
  recusando o pedido.
- `npm run test` em `app/`: aplicar e remover o cupom no carrinho, motivo da recusa, aviso e
  desconto de primeira compra no checkout com o CPF, destaque no produto, criação no admin com o
  automático e o código repetido, e o axe-core no editor.
