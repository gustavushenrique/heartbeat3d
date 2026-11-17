# Checklist — módulo 3: catálogo (vitrine)

Para conferir depois de `docker compose up -d`, em `http://localhost:5173`. Não precisa de
login. Regras: RN-030 a RN-038, RN-040, RN-050 a RN-054.

> **Pré-requisitos:** o banco com o seed. O serviço `seed` roda sozinho na subida; para conferir,
> `docker compose logs seed` mostra "seed aplicado". Para as mudanças de catálogo das seções 7 e
> 8 (o admin de produtos é o módulo 5), use o banco como dono:
> `docker compose exec postgres psql -U hb3d -d hb3d`.
>
> **Antes de começar:** abra o DevTools → Network e marque "Disable cache" só quando o item pedir.
> Um carrinho salvo antes do módulo 3 é descartado ao abrir a loja: é esperado.

---

## 1. Home e menu

- [ ] A home mostra as seis categorias nos atalhos, cada uma com o número de itens: Decoração 12,
      Personalizáveis 3, Chaveiros 7, Escritório 11, Gamer 5, Utilidades 4.
- [ ] Cada seção tem o comando, o título e a descrição de antes (ex.: `cd ./decoracao`, "Placas
      decorativas").
- [ ] Em Decoração, "Para a porta · 5" e "Para a mesa · 7".
- [ ] A seção de kits mostra três kits, cada um com o preço, a soma avulsa riscada e "economize".
- [ ] O mega menu abre em Decoração com "Ver todos (12)" e os atalhos de porta e mesa; Esc fecha.
- [ ] "Profissões" no menu mostra as quatro profissões, com o número de produtos de cada uma.

## 2. Catálogo e busca

- [ ] `/catalogo` mostra 42 produtos; os chips de categoria levam a cada uma.
- [ ] `/categoria/decoracao` mostra os chips "Porta" e "Mesa"; o chip filtra sem recarregar.
- [ ] `/categoria/personalizaveis` também tem "Porta" e "Mesa" (terminal com nome, nome em JSON,
      placa de mesa com nome).
- [ ] `/categoria/nao-existe` mostra a página 404.
- [ ] Buscar "reuniao" (sem acento) acha "Em reunião · 503". Buscar "REUNIÃO" também.
- [ ] Buscar "keep-alive" acha a placa HTTP/1.1 200 OK (busca nas linhas da prévia).
- [ ] Buscar só uma letra mostra "Digite de 2 a 60 caracteres", e não o aviso de falha.
- [ ] Cards de acessório mostram "a partir de" e "3 opções".

## 3. Página do produto

- [ ] `/produto/http-200-ok`: tamanhos "24 × 12 cm · porta" e "18 × 9 cm · quarto"; trocar o
      tamanho e o material muda o preço na hora (R$ 99,90 → R$ 79,90 em PLA; PETG soma R$ 10,00).
- [ ] Placa de porta não oferece a Build Passing.
- [ ] `/produto/suporte-de-notebook`: abre na opção Padrão, com "Mais escolhido"; o preço de cada
      opção soma o acréscimo do material escolhido.
- [ ] `/produto/abridor-de-garrafa-e-lata`: só PETG.
- [ ] `/produto/terminal-com-nome`: o texto entra na primeira linha da prévia; letra maiúscula
      mostra o erro do caractere não aceito.
- [ ] `/produto/tampa-de-webcam` (em breve): sem "Adicionar ao carrinho", com "Me avise quando
      sair" e a previsão "dezembro".
- [ ] `/produto/nao-existe` mostra a página 404.

## 4. Montador (`/monte-sua-placa`)

- [ ] Abre em retangular, texturizada, PLA, base azul-marinho, texto branco, destaque verde,
      frase "Home sweet localhost".
- [ ] As cores oferecidas são as do material escolhido; a vermelha, sem estoque no seed, não
      aparece em nenhum (RN-040, RN-043).
- [ ] Quadrado e círculo descontam R$ 10,00; fibra de carbono soma R$ 10,00; PETG soma R$ 8,00.
- [ ] Frase que não cabe no formato fica desabilitada; frase própria com mais de 20 caracteres
      bloqueia.
- [ ] "Compartilhar esta placa" gera um link que abre o montador com as mesmas escolhas.

## 5. Kits

- [ ] `/kits` lista os três kits; `/kit/home-office-em-paz` mostra as peças com "opção Padrão" e
      "opção Essencial" e as paletas do kit (Dark Mode, Deep Blue e Light Mode), uma para o kit
      inteiro.
- [ ] "Adicionar o kit ao carrinho" põe uma linha só, com o preço do kit.

## 6. Carrinho e checkout (mock até os módulos 6 e 7)

- [ ] Um produto, uma placa montada e um kit no carrinho, com os preços da tela de cada um.
- [ ] O checkout fecha o pedido (Pix) e a página do pedido mostra os itens com as prévias certas.
      O mock de pedidos confere cada item na API: o total é o mesmo do carrinho.

## 7. O servidor decide o que aparece

Com o banco como dono (a API revalida sempre; numa aba já aberta, a tela pode levar até um
minuto para buscar de novo, ou recarregue a página):

- [ ] `UPDATE produto SET visivel = false WHERE slug = 'modo-foco';` → some da categoria, da busca e
      do menu, mas `/produto/modo-foco` continua abrindo e vendendo (PN-020).
- [ ] `UPDATE produto SET status = 'INATIVO' WHERE slug = 'cafe-loop';` → some de tudo e o link
      mostra 404.
- [ ] `UPDATE cor_filamento SET disponivel = false WHERE slug = 'marinho';` → a Deep Blue some das
      páginas de produto e dos kits, as placas que abriam nela abrem na primeira paleta oferecida,
      e o montador abre com outra base.
- [ ] `UPDATE produto SET disponibilidade = 'EM_BREVE', previsao_texto = 'janeiro' WHERE slug = 'porta-copos-nerd';`
      → os dois kits que levam o porta-copos somem de `/kits`, e `/kit/setup-do-dev-junior`
      mostra 404.
- [ ] Desfazer: `docker compose down -v && docker compose up -d` recria o banco com o seed (apaga
      também contas e dados do cliente), ou desfaça cada `UPDATE` à mão.

## 8. Cache

- [ ] Sem "Disable cache", recarregar a home: no Network, as rotas `/api/v1/...` do catálogo
      aparecem como vindas do cache ou com 304.
- [ ] `curl -i localhost:5173/api/v1/categorias` traz `ETag` e
      `Cache-Control: public, no-cache` (desde o módulo 4).

---

## Verificado automaticamente (não precisa conferir à mão)

- `go test ./...` com Postgres real e o seed de verdade: o seed cria tudo uma vez e não
  sobrescreve o que foi editado; rascunho, inativo e inexistente dão 404, o oculto abre pelo link
  e some das listas e das contagens; filtros por categoria (com subcategorias), subcategoria nas
  duas raízes e profissão; busca sem acento, nas linhas da prévia e com `%` ao pé da letra;
  "a partir de" com o material mais barato e sem a opção desativada (RN-054); paleta por material,
  paleta padrão trocada quando sai de oferta e Build Passing fora da porta mesmo se ligada por
  engano; kits com soma avulsa que acompanha o preço das peças, fora da vitrine com peça em breve,
  oculto só pelo link; montador com padrões trocados quando ficam indisponíveis; ETag, 304 e erro
  sem cache. Regras puras em `internal/domain/catalogo_test.go`.
- `npm run test`: telas contra o simulador do catálogo, que lê o seed da API (busca recusada pelo
  servidor, busca sem acento, paleta que some quando a cor sai de estoque, produto inativo em 404,
  kit no carrinho com o preço de kit, mega menu, montador, checkout) e o descarte do carrinho
  antigo; axe-core nas rotas.
- Conferido por `curl` em 17/11/2026, pelo proxy do front: categorias com cache e ETag, 304 com
  `If-None-Match`, busca curta com `ERR_VALIDACAO`, kit com economia e opções.
