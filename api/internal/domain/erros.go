// Package domain guarda as entidades, as regras puras e os erros do negócio. Não importa
// nenhum outro pacote do projeto: tudo o que está aqui roda igual na API e no worker.
package domain

import "errors"

// Erros de domínio. O texto é técnico e em inglês, para log. A mensagem para a pessoa e o
// código ERR_* saem do tradutor do handler (docs/api/conventions.md §3 e §4).
var (
	ErrRegistroNaoEncontrado = errors.New("record not found")
	ErrServicoIndisponivel   = errors.New("dependency unavailable")
)
