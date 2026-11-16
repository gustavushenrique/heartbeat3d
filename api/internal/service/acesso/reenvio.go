package acesso

import (
	"sync"
	"time"
)

// janelaDeReenvio lembra quando cada e-mail pediu código pela última vez (RN-005: reenvio só
// depois de 60 segundos).
//
// A contagem não usa codigo_verificacao.criado_em porque ela precisa valer também para o
// e-mail que não tem conta: se só o e-mail cadastrado recebesse "cedo demais", a resposta
// contaria quem tem conta (RN-006). A memória é do processo, como a do limite por IP: com
// mais de uma instância da API cada uma conta a sua (docs/pendencias/tecnicas.md, DT-01).
type janelaDeReenvio struct {
	mu      sync.Mutex
	espera  time.Duration
	pedidos map[string]time.Time
}

func novaJanelaDeReenvio(espera time.Duration) *janelaDeReenvio {
	return &janelaDeReenvio{espera: espera, pedidos: make(map[string]time.Time)}
}

// reservar registra o pedido e devolve zero, ou devolve quanto falta para o próximo ser
// aceito. A chave já chega como resumo: o e-mail em claro não fica na memória.
func (j *janelaDeReenvio) reservar(chave string, agora time.Time) time.Duration {
	j.mu.Lock()
	defer j.mu.Unlock()

	// A limpeza acontece aqui mesmo: o mapa só guarda quem pediu no último minuto.
	for outra, quando := range j.pedidos {
		if agora.Sub(quando) >= j.espera {
			delete(j.pedidos, outra)
		}
	}
	if quando, existe := j.pedidos[chave]; existe {
		return j.espera - agora.Sub(quando)
	}
	j.pedidos[chave] = agora
	return 0
}

// liberar desfaz a reserva de um pedido que falhou antes de mandar o código.
func (j *janelaDeReenvio) liberar(chave string) {
	j.mu.Lock()
	defer j.mu.Unlock()
	delete(j.pedidos, chave)
}
