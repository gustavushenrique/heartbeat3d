# PalettePicker

Seletor das 4 paletas de produto (Dark Mode, Light Mode, Build Passing e Deep Blue), cada uma mostrada com suas três cores e o nome.

- Funciona como grupo de rádio: só uma paleta por vez. A selecionada ganha borda `ink` de 2px e fundo `surface-sunken`, nunca verde.
- Ao trocar a paleta, o `PlatePreview` da página atualiza na hora.
- Por enquanto vale só para as 4 cores de filamento disponíveis. Cor nova entra como token `fil-*` antes de virar paleta.
