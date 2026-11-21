package domain

import "fmt"

// Reais escreve centavos como o brasileiro lê: "R$ 1.234,56". É para mensagem e e-mail; o
// valor em si trafega sempre em centavos inteiros (docs/base/conventions.md).
func Reais(centavos int64) string {
	sinal := ""
	if centavos < 0 {
		sinal, centavos = "-", -centavos
	}
	inteiro := fmt.Sprintf("%d", centavos/100)
	for i := len(inteiro) - 3; i > 0; i -= 3 {
		inteiro = inteiro[:i] + "." + inteiro[i:]
	}
	return fmt.Sprintf("%sR$ %s,%02d", sinal, inteiro, centavos%100)
}
