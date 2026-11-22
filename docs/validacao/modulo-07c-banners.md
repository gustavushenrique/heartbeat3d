# Checklist — entrega 7.3: banners da home

Para conferir depois de `docker compose up -d` (com as migrações 000011 e 000012 e o seed aplicados:
`cd api && make migrar && make seed`), em `http://localhost:5173`, logado como admin numa aba e como
visitante em outra. Regras: RN-170 a RN-175.

---

## 1. Home

- [ ] A home abre com "Seu quarto, versão 2.0.", os dois botões e a placa, como antes, agora com o
      preço "a partir de" na legenda. Com um banner só, não há setas nem tracinhos.
- [ ] Com dois ou mais banners no ar: o carrossel passa sozinho a cada 6 segundos, e o tracinho do
      slide atual enche nesse tempo. Não há botão de pausa.
- [ ] Mouse em cima ou Tab para dentro: o tracinho congela; ao sair, continua de onde parou.
- [ ] Setas nas laterais, numa faixa livre de texto (nunca em cima do título ou do texto), legíveis em todos os fundos (claro, marinho, verde,
      escuro) e nos dois temas. Os tracinhos ficam no centro de baixo, dentro do banner, com contraste
      no fundo de cada slide. Setas e tracinhos levam ao slide; no celular, arrastar troca o slide.
- [ ] Com "Reduzir movimento" ligado no sistema, o carrossel abre parado e o tracinho atual aparece
      cheio.
- [ ] Desativando todos os banners, a home mostra a faixa com "Heartbeat 3D" e "Ver catálogo".

## 2. Cadastro (`/admin/banners`)

- [ ] "Banners da home" aparece no menu do admin; a lista mostra o hero, "No ar" e "1 de 6 ativos".
- [ ] "Novo banner": a prévia acompanha a digitação (título com Enter quebrando a linha, chamada,
      texto, fundo claro, marinho, verde e escuro).
- [ ] O botão leva só a páginas da loja; "Um produto", "Uma categoria" e "Um kit" pedem a escolha.
- [ ] Produto na prévia mostra a placa ou a ilustração e o preço do produto; linhas próprias
      substituem as do produto.
- [ ] Cupom anunciado lista só cupons por código e mostra "15% off com o cupom BLACK15" na prévia.
- [ ] Salvo, o banner aparece na home na posição da lista; "↑" e "↓" mudam a ordem do carrossel.
- [ ] O sétimo banner ativo é recusado com "Já há 6 banners ativos".
- [ ] "⋯ → Desativar" tira da home sem abrir o editor; "Excluir…" pede confirmação.

## 3. Imagem de fundo (RN-172)

Para os testes, uma imagem PNG de pelo menos 1600×600 (pode ser um SVG exportado em PNG) e uma
menor que isso.

- [ ] No editor, "Imagem" no fundo abre o campo "Imagem de fundo"; escolher o arquivo já envia, e
      a miniatura e a prévia mostram a imagem com o véu escuro e o texto branco legível.
- [ ] A imagem pequena é recusada com "A imagem precisa ter pelo menos 1600×600 pixels"; um SVG,
      antes de enviar, com o aviso para exportar em PNG; um arquivo acima de 2 MB, com o aviso de
      compressão.
- [ ] Salvar com fundo "Imagem" sem imagem é recusado no campo da imagem.
- [ ] Banner só com a imagem (sem produto) e banner com imagem e produto: os dois aparecem na home,
      com a prévia do produto por cima da imagem no segundo. No celular (empilhado), o véu cobre o
      painel inteiro.
- [ ] Os tracinhos ficam brancos no slide com imagem.
- [ ] Abrir de novo o banner salvo: a miniatura e a prévia carregam a imagem (rota do admin).
- [ ] "Trocar imagem" e "Remover" funcionam; trocar o fundo para uma cor e voltar para "Imagem"
      mantém a imagem escolhida.
- [ ] Desativado o banner, o endereço da imagem na home (`/api/v1/banners/imagens/…`, pelas
      ferramentas do navegador) responde 404 em aba anônima.

## 4. Banner que sai do ar sozinho

- [ ] Inativar o produto do banner (em `/admin/produtos`): o banner some da home e fica "Fora da
      vitrine" no admin, com o aviso no editor.
- [ ] Desativar o cupom anunciado: o banner some da home.
- [ ] Banner com início amanhã fica "Agendado" e não aparece hoje.

## 5. Testes automáticos

- `go test ./...` em `api/`: hero do seed, destino fora da lista e fora da vitrine recusados, cupom
  automático recusado, banner saindo do ar com produto e cupom, limite de 6 com duas criações
  simultâneas, ordem parcial recusada e exclusão com auditoria.
- `go test ./...` em `api/`, imagem de fundo: tipos e dimensões conferidos no conteúdo (SVG, HTML
  com nome de imagem e PNG quebrado recusados), acima de 2 MB recusado, só admin envia, fundo
  "Imagem" sem imagem recusado, entrega pública só com banner no ar (com `nosniff` e cache imutável),
  rota do admin para banner inativo, a faxina apagando só a órfã depois de um dia, e o `Abrir` do
  armazenamento contra um servidor S3 real.
- `npm run test` em `app/`: o envio da imagem no editor (recusa no campo, prévia, home com a
  imagem decorativa da API) e o SVG recusado antes de enviar.
- `npm run test` em `app/`: o carrossel (passagem, sem botão de pausa, foco, mouse congelando e retomando o tempo, troca
  recomeçando o tempo, movimento reduzido, setas e tracinhos), a home
  com o hero e com a faixa, o cadastro com a prévia e a ordem, e o axe-core nas duas telas.
