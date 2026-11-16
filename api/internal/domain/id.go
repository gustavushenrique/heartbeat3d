package domain

import "github.com/google/uuid"

// NovoID gera o identificador na aplicação, antes do INSERT: ele compõe chave estrangeira na
// mesma transação, entra no log e volta na resposta sem nova ida ao banco. UUIDv7 é ordenado
// pelo tempo, o que mantém os índices compactos.
func NovoID() uuid.UUID {
	return uuid.Must(uuid.NewV7())
}
