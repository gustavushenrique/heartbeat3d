package domain

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// RN-002: tamanho da senha, em caracteres.
const (
	TamanhoMinimoSenha = 8
	TamanhoMaximoSenha = 128
)

// ErroSenhaFraca diz tudo o que falta na senha, e não só o primeiro item (RN-002). A lista
// vem na ordem em que o formulário mostra os requisitos.
type ErroSenhaFraca struct {
	Faltas []string
}

func (e *ErroSenhaFraca) Error() string {
	return "weak password: " + strings.Join(e.Faltas, ", ")
}

// Mensagem é o texto do campo no formulário: "Falta: letra maiúscula, caractere especial".
func (e *ErroSenhaFraca) Mensagem() string {
	return "Falta: " + strings.Join(e.Faltas, ", ")
}

// ValidarSenha aplica a política de RN-002, a mesma no cadastro, na redefinição e na troca.
// Devolve nil quando a senha passa, ou *ErroSenhaFraca com a lista do que falta. A lista de
// requisitos do front espelha exatamente estes itens.
func ValidarSenha(senha string) error {
	var faltas []string

	tamanho := utf8.RuneCountInString(senha)
	if tamanho < TamanhoMinimoSenha {
		faltas = append(faltas, "pelo menos 8 caracteres")
	}
	if tamanho > TamanhoMaximoSenha {
		faltas = append(faltas, "no máximo 128 caracteres")
	}

	var maiuscula, minuscula, numero, especial bool
	for _, caractere := range senha {
		switch {
		case unicode.IsUpper(caractere):
			maiuscula = true
		case unicode.IsLower(caractere):
			minuscula = true
		case unicode.IsDigit(caractere):
			numero = true
		case !unicode.IsLetter(caractere):
			// RN-002: especial é qualquer caractere que não seja letra nem número.
			especial = true
		}
	}
	if !maiuscula {
		faltas = append(faltas, "letra maiúscula")
	}
	if !minuscula {
		faltas = append(faltas, "letra minúscula")
	}
	if !numero {
		faltas = append(faltas, "número")
	}
	if !especial {
		faltas = append(faltas, "caractere especial")
	}

	if len(faltas) == 0 {
		return nil
	}
	return &ErroSenhaFraca{Faltas: faltas}
}
