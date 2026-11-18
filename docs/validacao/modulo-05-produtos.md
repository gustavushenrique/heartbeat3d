# Checklist — módulo 5: admin de produtos, kits e profissões

Para conferir depois de `docker compose up -d` (com a migração 000007 aplicada: `cd api && make
migrar`), em `http://localhost:5173`, logado como admin. Regras: RN-030 a RN-039, RN-048,
RN-050 a RN-054, RN-140, RN-141. Telas desenhadas em
`telas-referencia/admin-produtos-referencia.zip`.

> **Pré-requisitos:** uma conta de admin (`cd api && make admin email=<seu e-mail>`). Deixe a loja
> aberta numa segunda aba e **recarregue** para ver cada mudança.
>
> **Para desfazer tudo no fim:** `docker compose down -v && docker compose up -d` recria o banco
> com o seed (apaga também contas e dados do cliente).

---

## 1. Lista (`/admin/produtos`)

- [ ] O menu lateral tem Produtos, Kits e Profissões. A lista mostra os 42 produtos do seed, com
      prévia, "tipo · categoria", "a partir de", selos de estado, a frase "Na loja" e a data.
- [ ] Os chips de status mostram a contagem (Todos 42, Ativo 42). Clicar em "Rascunho" põe
      `?status=RASCUNHO` na URL e mostra "404: nenhum produto com esses filtros" com "Limpar
      filtros"; o botão voltar do navegador desfaz o filtro.
- [ ] A busca "quarto nao" acha "404: quarto não encontrado" (sem acento e sem maiúscula). Com
      uma letra só, a lista espera a segunda.
- [ ] Filtros de tipo, categoria, visibilidade e disponibilidade viram chips com × em "Filtros
      ativos"; o × tira o filtro.
- [ ] "⋯" numa linha abre o menu, navegável com as setas e fechado com Esc. "Ocultar das listas":
      o selo "Oculto" aparece e a frase vira "Só pelo link, à venda". Na loja, o produto some da
      categoria e o link direto ainda abre (RN-031). Mostre de novo.
- [ ] "Marcar como em breve…" pede a previsão; vazio, mostra o erro no campo. Com "dezembro": selo
      "Em breve · dezembro" e frase "Nas listas, sem compra"; na loja, aparece sem comprar
      (RN-032). "Marcar como disponível" desfaz.

## 2. Lançar um chaveiro do zero (pronto quando do módulo)

- [ ] "Novo produto" abre o diálogo. Título "Commit sem mensagem", tipo Chaveiro, categoria
      Chaveiros → "Rascunho criado" e o editor abre, com o selo "Rascunho".
- [ ] O slug acompanha o título enquanto não foi editado à mão (`commit-sem-mensagem`).
- [ ] O índice lateral conta as pendências por seção, e "Para publicar · N/8" lista o que falta;
      cada item leva ao campo e põe o foco nele.
- [ ] "Publicar" sem preencher: aviso vermelho "Não deu para publicar: faltam N campos. O rascunho
      foi salvo…", com um link por campo; cada campo com borda vermelha e a mensagem embaixo.
- [ ] Preencha: descrição, dias de produção 3, uma opção (nome, preço, embalagem 100 × 60 × 20 mm
      e 30 g), material PLA (padrão), paletas Dark Mode e Deep Blue. O checklist chega a 8/8.
- [ ] A prévia ao lado muda ao vivo com o título, as linhas da prévia e a paleta escolhida.
- [ ] "Publicar" → aviso "Publicado" com "Ver na loja". O produto aparece em `/catalogo` e na
      página dele (RN-030). O slug fica só leitura, com cadeado e "Travado depois da publicação"
      (RN-034).
- [ ] Agora publicado, o primário da barra é "Salvar alterações". Apagar a descrição e salvar é
      recusado com o campo marcado (RN-033 vale também na edição).
- [ ] Mudar um campo e clicar em "Produtos" no menu: o diálogo "Sair sem salvar?" aparece; fechar
      a aba também avisa.

## 3. Opções, materiais e paletas

- [ ] Num produto do seed com tamanhos, trocar para "Nível" pede confirmação. Confirmado:
      Essencial, Padrão e Premium com o nome travado e a Padrão recomendada; os tamanhos somem da
      tela (ficam inativos, não apagados). Saia sem salvar.
- [ ] "Recomendada" é um grupo de rádio: marcar outra desmarca a anterior.
- [ ] As setas sobem e descem tamanhos e paletas, só pelo teclado também.
- [ ] Numa placa de porta (ex.: HTTP/1.1 200 OK), Build Passing fica desabilitada com "Não vale
      em placa de porta" (RN-038). Com PETG marcado, a paleta sem a cor em PETG leva o selo "Só
      em PLA".
- [ ] Salvar qualquer produto do seed hoje é recusado: eles não têm embalagem (PN-025), e o aviso
      lista os campos de cada opção.

## 4. Duplicar, inativar e excluir

- [ ] "Duplicar" (na linha ou no editor) abre o editor da cópia: "… (cópia)", slug `-copia`,
      rascunho, mesmas opções, materiais, paletas, profissões e ficha.
- [ ] "Excluir…" na cópia: diálogo "Excluir … ?" com "Excluir de vez" contornado em vermelho;
      excluir volta para a lista, e ela some.
- [ ] "Excluir…" no Porta-copos nerd: o diálogo diz em quais kits ele está e que eles saem da loja
      (RN-051), e oferece "Inativar em vez disso". Cancele.
- [ ] "Inativar…" num produto ativo: some da loja (o link responde 404) e fica com o selo
      "Inativo". "Publicar" no editor dele o devolve.

## 5. Kits (`/admin/kits`)

- [ ] A lista mostra os 3 kits do seed. Abrir "Setup do dev júnior": itens com o preço avulso de
      cada um, soma avulsa, preço do kit e a economia calculada pelo servidor.
- [ ] Preço do kit maior ou igual à soma: o campo fica vermelho e não salva. Um preço menor salva
      ("Kit salvo"), e a loja mostra o preço novo em `/kits` (RN-050).
- [ ] Paletas que não valem em algum item ficam desabilitadas com "Não vale para: …" (RN-038).
- [ ] "Adicionar item": buscar o produto, escolher a opção e adicionar; o stepper muda a
      quantidade; mais de 6 itens não aparece a opção de adicionar.
- [ ] Marcar um item do kit como "em breve" (na lista de produtos) e voltar ao kit: aviso "Este kit
      está fora da loja", o item destacado e o selo "Fora da loja" na lista; a loja não mostra o
      kit (RN-051). Desfaça.
- [ ] "Novo kit" com um item só: recusado com "O kit tem de 2 a 6 itens". Com dois itens, o slug
      sai do título.

## 6. Profissões (`/admin/profissoes`)

- [ ] A grade mostra as profissões com a contagem de produtos; a sem produto avisa que a página
      não aparece na loja.
- [ ] "Excluir" numa profissão com produto: o diálogo explica e não oferece excluir.
- [ ] "Adicionar profissão" com "Designer de interação": ganha `/profissao/designer-de-interacao`;
      renomear não muda o slug (RN-048). "DevOps" de novo é recusado no nome.
- [ ] No editor de um produto, marcar a profissão nova e salvar (num produto completo): a contagem
      sobe.

## 7. Tema, teclado e telas estreitas

- [ ] As quatro telas no tema escuro: tudo legível, sem cor fixa.
- [ ] Em 768 px, o editor empilha índice, formulário e prévia; a tabela da lista rola na
      horizontal dentro da caixa.
- [ ] O fluxo inteiro do item 2 funciona só com teclado (Tab, Enter, espaço, setas e Esc).

---

## Verificado automaticamente

- `go test ./...` em `api/`: RN-030 a RN-034 pela cadeia inteira (criar, publicar com e sem o que
  falta, slug travado, oculto, em breve, inativo, contagem por status, busca), opções (nível,
  recomendada única, opção de outro produto, opção em kit), duplicar, excluir produto em kit,
  kits (soma avulsa, preço, paletas, 2 a 6 itens), profissões (em uso, slug), auditoria e papel
  ADMIN; o contrato confere com o `openapi.yaml`; o papel da aplicação só apaga nas listas
  trocadas inteiras.
- `npm run test` em `app/`: as regras do editor (`pendenciasParaPublicar`, `resumoNaLoja`, troca
  de tipo, recomendada, kits, erros do servidor) e as telas (filtros na URL, menu da linha,
  criação, erro de publicação no campo, slug travado, troca para nível, produto vendido, kit com
  preço alto, profissões), mais o axe-core nas quatro telas.
