# Checklist — entrega 7.3: banners da home

Para conferir depois de `docker compose up -d` (com a migração 000011 e o seed aplicados: `cd api
&& make migrar && make seed`), em `http://localhost:5173`, logado como admin numa aba e como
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

## 3. Banner que sai do ar sozinho

- [ ] Inativar o produto do banner (em `/admin/produtos`): o banner some da home e fica "Fora da
      vitrine" no admin, com o aviso no editor.
- [ ] Desativar o cupom anunciado: o banner some da home.
- [ ] Banner com início amanhã fica "Agendado" e não aparece hoje.

## 4. Testes automáticos

- `go test ./...` em `api/`: hero do seed, destino fora da lista e fora da vitrine recusados, cupom
  automático recusado, banner saindo do ar com produto e cupom, limite de 6 com duas criações
  simultâneas, ordem parcial recusada e exclusão com auditoria.
- `npm run test` em `app/`: o carrossel (passagem, sem botão de pausa, foco, mouse congelando e retomando o tempo, troca
  recomeçando o tempo, movimento reduzido, setas e tracinhos), a home
  com o hero e com a faixa, o cadastro com a prévia e a ordem, e o axe-core nas duas telas.
