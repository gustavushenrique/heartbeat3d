# ProductCard

Card da grade do catálogo, com prévia da placa, categoria em mono, nome, preço e as paletas disponíveis (ou um badge).

- O card inteiro é um link para a página de produto.
- O preço fica `[PREÇO]` até a precificação estar definida.
- No desktop são 4 por linha em 1200px, com gap `space-6`.
- Em repouso usa `shadow-card`. No hover ou no foco do teclado, o card sobe 6px, ganha `shadow-card-hover`, e a placa cresce 4% com uma leve inclinação de -1°, em 200ms. Com "reduzir movimento" ativado no sistema, só a sombra muda.
