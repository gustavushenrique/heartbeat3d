# MarbleBackground

Veios de mármore em SVG vetorial, desenhados atrás do conteúdo nas telas da loja: home, produto e checkout. O admin não usa.

- Coloque como primeiro filho do contêiner da página e dê ao contêiner `position: relative; z-index: 0`. Assim os veios ficam atrás do conteúdo e na frente da cor `bg`.
- O padrão é `fixed`: os veios ficam parados enquanto a página rola. `fixed={false}` prende os veios a um bloco específico.
- As cores vêm de `marble-halo`, `marble-vein` e `marble-fine` e mudam sozinhas no tema escuro. O traço tem espessura constante em qualquer tamanho de tela.
- É decorativo (`aria-hidden`). Texto não deve ficar direto sobre os veios: cards, header e painéis continuam em `surface` opaco.
