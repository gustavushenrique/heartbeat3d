// Package credencial cuida de tudo o que é segredo guardado: o hash da senha (Argon2id com
// pepper) e o resumo de códigos, refresh tokens e fingerprints (HMAC com o mesmo pepper).
// Nada disso existe em claro no banco (docs/features/acesso.md).
package credencial

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"golang.org/x/crypto/argon2"
)

// Parametros do Argon2id. Os valores de ParametrosAtuais são o mínimo de RN-003.
type Parametros struct {
	MemoriaKiB  uint32
	Iteracoes   uint32
	Paralelismo uint8
	TamanhoSalt uint32
	TamanhoHash uint32
}

// ParametrosAtuais: 64 MiB, 3 iterações, paralelismo 2, salt de 16 bytes, hash de 32 (RN-003).
// Subir um valor aqui faz os hashes antigos serem refeitos no próximo login de cada pessoa.
var ParametrosAtuais = Parametros{MemoriaKiB: 64 * 1024, Iteracoes: 3, Paralelismo: 2, TamanhoSalt: 16, TamanhoHash: 32}

// ErrHashInvalido é um hash guardado que não está no formato PHC do Argon2id.
var ErrHashInvalido = errors.New("credencial: hash de senha em formato desconhecido")

// Cofre faz e confere os segredos com o pepper do servidor.
type Cofre struct {
	pepper     []byte
	parametros Parametros
}

// NewCofre recebe o pepper já validado pela configuração.
func NewCofre(pepper string) *Cofre {
	return &Cofre{pepper: []byte(pepper), parametros: ParametrosAtuais}
}

// ComParametros devolve um cofre com outros parâmetros de Argon2id. Existe para os testes,
// que não precisam gastar 64 MiB por senha.
func (c *Cofre) ComParametros(p Parametros) *Cofre {
	return &Cofre{pepper: c.pepper, parametros: p}
}

// HashSenha devolve o hash no formato PHC: Argon2id sobre o HMAC-SHA256 da senha com o pepper
// (RN-003). Com o pepper fora do banco, um dump das senhas não basta para o ataque offline.
func (c *Cofre) HashSenha(senha string) (string, error) {
	salt := make([]byte, c.parametros.TamanhoSalt)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("gerar o salt da senha: %w", err)
	}
	p := c.parametros
	hash := argon2.IDKey(c.apimentar(senha), salt, p.Iteracoes, p.MemoriaKiB, p.Paralelismo, p.TamanhoHash)
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version, p.MemoriaKiB, p.Iteracoes, p.Paralelismo,
		base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(hash)), nil
}

// ConferirSenha compara a senha com o hash guardado. `refazer` avisa que o hash foi feito com
// parâmetros abaixo dos atuais e deve ser trocado agora, que a senha em claro está à mão.
func (c *Cofre) ConferirSenha(hashGuardado, senha string) (confere, refazer bool, err error) {
	p, salt, esperado, err := lerPHC(hashGuardado)
	if err != nil {
		return false, false, err
	}
	calculado := argon2.IDKey(c.apimentar(senha), salt, p.Iteracoes, p.MemoriaKiB, p.Paralelismo, uint32(len(esperado)))
	if subtle.ConstantTimeCompare(calculado, esperado) != 1 {
		return false, false, nil
	}
	atual := c.parametros
	refazer = p.MemoriaKiB < atual.MemoriaKiB || p.Iteracoes < atual.Iteracoes || p.Paralelismo < atual.Paralelismo ||
		uint32(len(salt)) < atual.TamanhoSalt || uint32(len(esperado)) < atual.TamanhoHash
	return true, refazer, nil
}

// Resumo é o HMAC-SHA256 do valor com o pepper, em hexadecimal. É como ficam guardados o
// código de verificação, o refresh token e o fingerprint. Seis dígitos sem segredo se quebram
// em segundos a partir de um dump (RN-005).
func (c *Cofre) Resumo(valor string) string {
	return hex.EncodeToString(c.apimentar(valor))
}

// ResumoConfere compara, em tempo constante, o valor recebido com o resumo guardado.
func (c *Cofre) ResumoConfere(resumoGuardado, valor string) bool {
	return subtle.ConstantTimeCompare([]byte(resumoGuardado), []byte(c.Resumo(valor))) == 1
}

func (c *Cofre) apimentar(valor string) []byte {
	mac := hmac.New(sha256.New, c.pepper)
	mac.Write([]byte(valor))
	return mac.Sum(nil)
}

// NovoCodigo sorteia um código numérico com a fonte criptográfica do sistema (RN-005). Os
// zeros à esquerda fazem parte dele.
func NovoCodigo(digitos int) (string, error) {
	teto := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(digitos)), nil)
	numero, err := rand.Int(rand.Reader, teto)
	if err != nil {
		return "", fmt.Errorf("sortear o código: %w", err)
	}
	return fmt.Sprintf("%0*d", digitos, numero), nil
}

// NovoSegredo gera 32 bytes aleatórios em base64 de URL. É o valor do refresh token e do
// fingerprint que vão nos cookies.
func NovoSegredo() (string, error) {
	bytes := make([]byte, 32)
	if _, err := rand.Read(bytes); err != nil {
		return "", fmt.Errorf("gerar o segredo: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(bytes), nil
}

// lerPHC desmonta "$argon2id$v=19$m=65536,t=3,p=2$<salt>$<hash>".
func lerPHC(texto string) (Parametros, []byte, []byte, error) {
	partes := strings.Split(texto, "$")
	if len(partes) != 6 || partes[1] != "argon2id" {
		return Parametros{}, nil, nil, ErrHashInvalido
	}
	var versao int
	if _, err := fmt.Sscanf(partes[2], "v=%d", &versao); err != nil || versao != argon2.Version {
		return Parametros{}, nil, nil, ErrHashInvalido
	}
	var p Parametros
	if _, err := fmt.Sscanf(partes[3], "m=%d,t=%d,p=%d", &p.MemoriaKiB, &p.Iteracoes, &p.Paralelismo); err != nil {
		return Parametros{}, nil, nil, ErrHashInvalido
	}
	salt, err := base64.RawStdEncoding.DecodeString(partes[4])
	if err != nil || len(salt) == 0 {
		return Parametros{}, nil, nil, ErrHashInvalido
	}
	hash, err := base64.RawStdEncoding.DecodeString(partes[5])
	if err != nil || len(hash) == 0 {
		return Parametros{}, nil, nil, ErrHashInvalido
	}
	// Parâmetros zerados fariam a biblioteca entrar em pânico.
	if p.MemoriaKiB == 0 || p.Iteracoes == 0 || p.Paralelismo == 0 {
		return Parametros{}, nil, nil, ErrHashInvalido
	}
	return p, salt, hash, nil
}
