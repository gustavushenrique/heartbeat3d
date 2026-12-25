package email

import "strings"

// DescreverNavegador transforma o User-Agent em algo que a pessoa reconhece, como "Chrome no
// macOS". O texto bruto é ilegível para quem não é técnico e, no Chrome, ainda traz uma versão
// congelada do sistema, que engana. A leitura é aproximada de propósito: serve para lembrar
// do acesso, não para identificar o aparelho. Sem nada reconhecível, devolve vazio.
func DescreverNavegador(userAgent string) string {
	navegador := nomeDoNavegador(userAgent)
	sistema := nomeDoSistema(userAgent)
	switch {
	case navegador != "" && sistema != "":
		return navegador + " no " + sistema
	case navegador != "":
		return navegador
	case sistema != "":
		return "navegador no " + sistema
	default:
		return ""
	}
}

// nomeDoNavegador olha as marcas na ordem certa: Edge, Opera e Samsung também dizem "Chrome",
// e o Chrome também diz "Safari".
func nomeDoNavegador(ua string) string {
	marcas := []struct{ trecho, nome string }{
		{"Edg", "Edge"},
		{"OPR/", "Opera"},
		{"SamsungBrowser/", "Samsung Internet"},
		{"Firefox/", "Firefox"},
		{"FxiOS/", "Firefox"},
		{"CriOS/", "Chrome"},
		{"Chrome/", "Chrome"},
		{"Safari/", "Safari"},
	}
	for _, m := range marcas {
		if strings.Contains(ua, m.trecho) {
			return m.nome
		}
	}
	return ""
}

// nomeDoSistema olha iPhone, iPad e Android antes de Mac e Linux, que aparecem no texto deles.
func nomeDoSistema(ua string) string {
	sistemas := []struct{ trecho, nome string }{
		{"iPhone", "iPhone"},
		{"iPad", "iPad"},
		{"Android", "Android"},
		{"CrOS", "ChromeOS"},
		{"Windows", "Windows"},
		{"Macintosh", "macOS"},
		{"Linux", "Linux"},
	}
	for _, s := range sistemas {
		if strings.Contains(ua, s.trecho) {
			return s.nome
		}
	}
	return ""
}
