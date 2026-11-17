package main

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/cep"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// cepFalso faz o papel do serviço de CEP. O cliente de verdade e o cache têm os testes deles
// em internal/cep.
type cepFalso struct {
	erro     error
	chamadas int
}

func (c *cepFalso) Buscar(_ context.Context, numero string) (cep.Endereco, error) {
	c.chamadas++
	if c.erro != nil {
		return cep.Endereco{}, c.erro
	}
	if numero != "38400000" {
		return cep.Endereco{}, domain.ErrCEPNaoEncontrado
	}
	return cep.Endereco{CEP: numero, Logradouro: "Rua dos Testes", Bairro: "Centro", Cidade: "Uberlândia", UF: "MG"}, nil
}

type telefoneRecebido struct {
	ID        string `json:"id"`
	Numero    string `json:"numero"`
	Rotulo    string `json:"rotulo"`
	WhatsApp  bool   `json:"whatsapp"`
	Principal bool   `json:"principal"`
}

type enderecoRecebido struct {
	ID           string  `json:"id"`
	Rotulo       string  `json:"rotulo"`
	Destinatario string  `json:"destinatario"`
	CEP          string  `json:"cep"`
	Logradouro   string  `json:"logradouro"`
	Numero       string  `json:"numero"`
	Complemento  *string `json:"complemento"`
	Bairro       string  `json:"bairro"`
	Cidade       string  `json:"cidade"`
	UF           string  `json:"uf"`
	Principal    bool    `json:"principal"`
}

type perfilRecebido struct {
	ID        string             `json:"id"`
	Nome      string             `json:"nome"`
	Email     string             `json:"email"`
	Papel     string             `json:"papel"`
	TemSenha  bool               `json:"tem_senha"`
	CPF       *string            `json:"cpf"`
	Telefones []telefoneRecebido `json:"telefones"`
	Enderecos []enderecoRecebido `json:"enderecos"`
}

func (r resposta) perfil(t *testing.T) perfilRecebido {
	t.Helper()
	require.Equal(t, http.StatusOK, r.status, "%s %s", r.Message, string(r.Data))
	var p perfilRecebido
	require.NoError(t, json.Unmarshal(r.Data, &p))
	return p
}

func enderecoDeCasa() gin.H {
	return gin.H{
		"rotulo": "Casa", "destinatario": "Ana Souza", "cep": "38400000", "logradouro": "Rua dos Testes",
		"numero": "42", "bairro": "Centro", "cidade": "Uberlândia", "uf": "MG", "principal": true,
	}
}

func celular(numero string) gin.H {
	return gin.H{"numero": numero, "rotulo": "Celular", "whatsapp": true}
}

func perfilDeTeste(telefones, enderecos []gin.H) gin.H {
	if telefones == nil {
		telefones = []gin.H{}
	}
	if enderecos == nil {
		enderecos = []gin.H{}
	}
	return gin.H{"nome": "Ana Souza", "telefones": telefones, "enderecos": enderecos}
}

// Conta nova começa sem CPF, sem telefone e sem endereço, e as listas vêm como [].
func TestPerfilDeContaNova(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	r := n.pedir(http.MethodGet, "/api/v1/sessao", nil)
	p := r.perfil(t)
	assert.Equal(t, "Ana Souza", p.Nome)
	assert.Equal(t, "ana@exemplo.com", p.Email)
	assert.True(t, p.TemSenha)
	assert.Nil(t, p.CPF)
	assert.Contains(t, string(r.Data), `"telefones":[]`)
	assert.Contains(t, string(r.Data), `"enderecos":[]`)

	assert.Equal(t, "ERR_NAO_AUTENTICADO", l.navegador().pedir(http.MethodGet, "/api/v1/sessao", nil).codigo())
	assert.Equal(t, "ERR_NAO_AUTENTICADO", l.navegador().pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(nil, nil)).codigo())
}

// RN-020 a RN-023: nome, CPF, telefones e endereços gravados e lidos de volta.
func TestEditarPerfil(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	corpo := perfilDeTeste(
		[]gin.H{celular("34991234567"), {"numero": "3432110000", "rotulo": "Trabalho", "principal": true}},
		[]gin.H{enderecoDeCasa(), {
			"rotulo": "Trabalho", "destinatario": "  Ana   Souza ", "cep": "38408100", "logradouro": "Av. Exemplo",
			"numero": "s/n", "complemento": "Sala 3", "bairro": "Santa Mônica", "cidade": "Uberlândia", "uf": "mg",
		}},
	)
	corpo["nome"] = "  Ana   Souza Lima "
	corpo["cpf"] = "52998224725"

	p := n.pedir(http.MethodPut, "/api/v1/sessao", corpo).perfil(t)
	assert.Equal(t, "Ana Souza Lima", p.Nome)
	require.NotNil(t, p.CPF)
	assert.Equal(t, "52998224725", *p.CPF)

	require.Len(t, p.Telefones, 2)
	assert.Equal(t, "34991234567", p.Telefones[0].Numero)
	assert.True(t, p.Telefones[0].WhatsApp)
	assert.False(t, p.Telefones[0].Principal)
	assert.True(t, p.Telefones[1].Principal, "o principal é o que a pessoa marcou")
	assert.NotEmpty(t, p.Telefones[0].ID)

	require.Len(t, p.Enderecos, 2)
	assert.True(t, p.Enderecos[0].Principal)
	assert.Nil(t, p.Enderecos[0].Complemento)
	assert.Equal(t, "Ana Souza", p.Enderecos[1].Destinatario)
	assert.Equal(t, "MG", p.Enderecos[1].UF)
	assert.Equal(t, "s/n", p.Enderecos[1].Numero)
	require.NotNil(t, p.Enderecos[1].Complemento)
	assert.Equal(t, "Sala 3", *p.Enderecos[1].Complemento)

	// O GET devolve o mesmo que o PUT gravou.
	assert.Equal(t, p, n.pedir(http.MethodGet, "/api/v1/sessao", nil).perfil(t))

	// O nome novo aparece na sessão seguinte.
	assert.Equal(t, "Ana Souza Lima", n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).sessao(t).Usuario.Nome)
}

// docs/features/clientes.md: a edição substitui a lista. Com id, atualiza; sem id, cria; o que
// sumiu é excluído, e a exclusão é lógica (RN-153).
func TestListasSaoSubstituidas(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	p := n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(
		[]gin.H{celular("34991234567"), celular("34988887777")}, []gin.H{enderecoDeCasa()})).perfil(t)
	primeiro, segundo := p.Telefones[0], p.Telefones[1]

	// Mantém o segundo com outro rótulo, tira o primeiro e acrescenta um.
	p = n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(
		[]gin.H{
			{"id": segundo.ID, "numero": segundo.Numero, "rotulo": "Casa"},
			celular("11987654321"),
		}, nil)).perfil(t)

	require.Len(t, p.Telefones, 2)
	assert.Equal(t, segundo.ID, p.Telefones[0].ID, "o id do que ficou não muda")
	assert.Equal(t, "Casa", p.Telefones[0].Rotulo)
	assert.Equal(t, "11987654321", p.Telefones[1].Numero)
	assert.NotEqual(t, primeiro.ID, p.Telefones[1].ID)
	assert.Empty(t, p.Enderecos, "lista vazia apaga os endereços")

	// RN-023: removido o principal, o primeiro restante assume.
	assert.True(t, p.Telefones[0].Principal)

	var excluidos, total int
	require.NoError(t, l.consultar(`SELECT count(*) FILTER (WHERE excluido_em IS NOT NULL), count(*) FROM telefone`).Scan(&excluidos, &total))
	assert.Equal(t, 1, excluidos)
	assert.Equal(t, 3, total, "a linha excluída continua no banco")
	require.NoError(t, l.consultar(`SELECT count(*) FILTER (WHERE excluido_em IS NOT NULL), count(*) FROM endereco`).Scan(&excluidos, &total))
	assert.Equal(t, 1, excluidos)
	assert.Equal(t, 1, total)
}

// RN-023: exatamente um principal. O servidor corrige em vez de recusar.
func TestPrincipalEhCorrigidoPeloServidor(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	marcas := func(p perfilRecebido) (telefones, enderecos []bool) {
		for _, tel := range p.Telefones {
			telefones = append(telefones, tel.Principal)
		}
		for _, end := range p.Enderecos {
			enderecos = append(enderecos, end.Principal)
		}
		return
	}
	semPrincipal := func() gin.H {
		e := enderecoDeCasa()
		delete(e, "principal")
		return e
	}

	// Nenhum marcado: o primeiro assume.
	p := n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(
		[]gin.H{celular("34991234567"), celular("34988887777")},
		[]gin.H{semPrincipal(), semPrincipal()})).perfil(t)
	telefones, enderecos := marcas(p)
	assert.Equal(t, []bool{true, false}, telefones)
	assert.Equal(t, []bool{true, false}, enderecos)

	// Dois marcados: vale o primeiro marcado. E trocar o principal de uma linha para outra,
	// na mesma edição, não esbarra no índice único.
	p = n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(
		[]gin.H{
			{"id": p.Telefones[0].ID, "numero": "34991234567", "rotulo": "Celular"},
			{"id": p.Telefones[1].ID, "numero": "34988887777", "rotulo": "Celular", "principal": true},
			{"numero": "11987654321", "rotulo": "Celular", "principal": true},
		}, nil)).perfil(t)
	telefones, _ = marcas(p)
	assert.Equal(t, []bool{false, true, false}, telefones)
}

// RN-016: o que é de outro usuário responde 404, e nada da requisição é gravado.
func TestUmClienteNaoAlcancaOsDadosDoOutro(t *testing.T) {
	l := novaLoja(t)
	ana := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	lucas := l.cadastrar("Lucas Lima", "lucas@exemplo.com", senhaBoa)
	daAna := ana.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste([]gin.H{celular("34991234567")}, []gin.H{enderecoDeCasa()})).perfil(t)

	// O Lucas não vê nada da Ana.
	doLucas := lucas.pedir(http.MethodGet, "/api/v1/sessao", nil).perfil(t)
	assert.Equal(t, "Lucas Lima", doLucas.Nome)
	assert.Empty(t, doLucas.Telefones)
	assert.Empty(t, doLucas.Enderecos)

	// O Lucas manda o id do telefone da Ana, com outro número e outro nome para a conta.
	corpo := perfilDeTeste([]gin.H{{"id": daAna.Telefones[0].ID, "numero": "11987654321", "rotulo": "Meu agora"}}, nil)
	corpo["nome"] = "Lucas Invasor"
	r := lucas.pedir(http.MethodPut, "/api/v1/sessao", corpo)
	assert.Equal(t, http.StatusNotFound, r.status)
	assert.Equal(t, "ERR_REGISTRO_NAO_ENCONTRADO", r.codigo())

	// O mesmo com o endereço.
	endereco := enderecoDeCasa()
	endereco["id"] = daAna.Enderecos[0].ID
	endereco["logradouro"] = "Rua do Invasor"
	r = lucas.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(nil, []gin.H{endereco}))
	assert.Equal(t, http.StatusNotFound, r.status)

	// Nada mudou: nem os dados da Ana, nem o nome do Lucas (a transação desfez tudo).
	assert.Equal(t, daAna, ana.pedir(http.MethodGet, "/api/v1/sessao", nil).perfil(t))
	assert.Equal(t, "Lucas Lima", lucas.pedir(http.MethodGet, "/api/v1/sessao", nil).perfil(t).Nome)

	// Id de outro usuário no corpo não muda de quem é o perfil.
	corpo = perfilDeTeste(nil, nil)
	corpo["id"] = daAna.ID
	corpo["usuario_id"] = daAna.ID
	corpo["papel"] = "ADMIN"
	doLucas = lucas.pedir(http.MethodPut, "/api/v1/sessao", corpo).perfil(t)
	assert.Equal(t, "lucas@exemplo.com", doLucas.Email)
	assert.Equal(t, "CLIENTE", doLucas.Papel, "campo que o cliente não pode mandar não existe no DTO")
}

// RN-020 a RN-022: o servidor valida tudo e devolve todos os campos de uma vez, com o caminho
// completo.
func TestValidacaoDoPerfil(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	ruim := enderecoDeCasa()
	ruim["cep"] = "38400-00"
	ruim["uf"] = "XX"
	ruim["bairro"] = "   "
	corpo := perfilDeTeste(
		[]gin.H{celular("34991234567"), celular("34891234567"), {"numero": "3462110000", "rotulo": "Fixo"}},
		[]gin.H{enderecoDeCasa(), ruim})
	corpo["nome"] = "Ana"

	r := n.pedir(http.MethodPut, "/api/v1/sessao", corpo)
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	campos := r.campos(t)
	assert.Equal(t, "Informe nome e sobrenome", campos["nome"])
	assert.Contains(t, campos["telefones[1].numero"], "Telefone inválido", "RN-021: celular começa com 9")
	assert.Contains(t, campos["telefones[2].numero"], "Telefone inválido", "RN-021: fixo começa de 2 a 5")
	assert.NotContains(t, campos, "telefones[0].numero")
	assert.Equal(t, "CEP inválido", campos["enderecos[1].cep"])
	assert.Equal(t, "UF inválida", campos["enderecos[1].uf"])
	assert.Equal(t, "Campo obrigatório", campos["enderecos[1].bairro"])

	// Campo obrigatório ausente é pego no binding, com o mesmo formato de caminho.
	semRua := enderecoDeCasa()
	delete(semRua, "logradouro")
	r = n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(nil, []gin.H{semRua}))
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Equal(t, "Campo obrigatório", r.campos(t)["enderecos[0].logradouro"])

	// Lista esquecida no corpo não apaga nada: é erro.
	r = n.pedir(http.MethodPut, "/api/v1/sessao", gin.H{"nome": "Ana Souza", "telefones": []gin.H{}})
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Equal(t, "Campo obrigatório", r.campos(t)["enderecos"])

	// Número com máscara não é consertado pelo servidor.
	r = n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste([]gin.H{celular("(34) 99123-4567")}, nil))
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())

	// Id repetido na mesma lista.
	p := n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste([]gin.H{celular("34991234567")}, nil)).perfil(t)
	repetido := gin.H{"id": p.Telefones[0].ID, "numero": "34991234567", "rotulo": "Celular"}
	r = n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste([]gin.H{repetido, repetido}, nil))
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.NotEmpty(t, r.campos(t)["telefones[1].id"])
}

// RN-020: um CPF por conta. O índice único do banco decide, e a transação desfaz o resto do
// perfil enviado junto; quem apaga o CPF libera o número para outra conta.
func TestCPFUnicoEntreContas(t *testing.T) {
	l := novaLoja(t)
	ana := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	lucas := l.cadastrar("Lucas Lima", "lucas@exemplo.com", senhaBoa)
	comCPF := func(nome string, cpf any) gin.H {
		corpo := perfilDeTeste([]gin.H{celular("34991234567")}, nil)
		corpo["nome"] = nome
		corpo["cpf"] = cpf
		return corpo
	}

	ana.pedir(http.MethodPut, "/api/v1/sessao", comCPF("Ana Souza", "52998224725")).perfil(t)
	// Regravar o próprio CPF não conflita com ele mesmo.
	ana.pedir(http.MethodPut, "/api/v1/sessao", comCPF("Ana Souza Lima", "52998224725")).perfil(t)

	r := lucas.pedir(http.MethodPut, "/api/v1/sessao", comCPF("Lucas Lima Souza", "52998224725"))
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_CPF_EM_USO", r.codigo())
	assert.Equal(t, "Este CPF já está em outra conta. Fale com o suporte", r.campos(t)["cpf"])

	// Nada do que o Lucas mandou junto foi gravado.
	doLucas := lucas.pedir(http.MethodGet, "/api/v1/sessao", nil).perfil(t)
	assert.Equal(t, "Lucas Lima", doLucas.Nome)
	assert.Nil(t, doLucas.CPF)
	assert.Empty(t, doLucas.Telefones)

	// A Ana apaga o CPF, e ele fica livre para o Lucas.
	ana.pedir(http.MethodPut, "/api/v1/sessao", comCPF("Ana Souza Lima", nil)).perfil(t)
	p := lucas.pedir(http.MethodPut, "/api/v1/sessao", comCPF("Lucas Lima", "52998224725")).perfil(t)
	require.NotNil(t, p.CPF)
	assert.Equal(t, "52998224725", *p.CPF)
}

// RN-020: CPF conferido pelo dígito verificador. Trocar e apagar são livres até o primeiro
// pedido pago; a trava entra com os pedidos (módulo 7).
func TestCPFDoPerfil(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	comCPF := func(cpf any) gin.H {
		corpo := perfilDeTeste(nil, nil)
		corpo["cpf"] = cpf
		return corpo
	}

	for _, invalido := range []string{"52998224724", "11111111111", "5299822472"} {
		r := n.pedir(http.MethodPut, "/api/v1/sessao", comCPF(invalido))
		assert.Equal(t, http.StatusUnprocessableEntity, r.status, invalido)
		assert.Equal(t, "ERR_DOCUMENTO_INVALIDO", r.codigo(), invalido)
		assert.NotEmpty(t, r.campos(t)["cpf"], invalido)
	}
	// Com máscara passa do tamanho e nem chega à conta do dígito.
	assert.Equal(t, "ERR_VALIDACAO", n.pedir(http.MethodPut, "/api/v1/sessao", comCPF("529.982.247-25")).codigo())

	p := n.pedir(http.MethodPut, "/api/v1/sessao", comCPF("52998224725")).perfil(t)
	require.NotNil(t, p.CPF)

	p = n.pedir(http.MethodPut, "/api/v1/sessao", comCPF("11144477735")).perfil(t)
	assert.Equal(t, "11144477735", *p.CPF, "trocar é livre antes do primeiro pedido pago")

	p = n.pedir(http.MethodPut, "/api/v1/sessao", comCPF(nil)).perfil(t)
	assert.Nil(t, p.CPF, "null apaga o CPF")
}

// RN-021 e RN-022: até 5 telefones e 5 endereços por pessoa.
func TestTetoDeTelefonesEEnderecos(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	telefones := func(quantos int) []gin.H {
		lista := make([]gin.H, quantos)
		for i := range lista {
			lista[i] = celular("3499123456" + string(rune('0'+i)))
		}
		return lista
	}
	enderecos := func(quantos int) []gin.H {
		lista := make([]gin.H, quantos)
		for i := range lista {
			lista[i] = enderecoDeCasa()
		}
		return lista
	}

	p := n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(telefones(5), enderecos(5))).perfil(t)
	assert.Len(t, p.Telefones, 5)
	assert.Len(t, p.Enderecos, 5)

	r := n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(telefones(6), nil))
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Equal(t, "Máximo 5 itens", r.campos(t)["telefones"])

	r = n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(nil, enderecos(6)))
	assert.Equal(t, "Máximo 5 itens", r.campos(t)["enderecos"])
}

// RN-025: a consulta de CEP é pública e é só ajuda de preenchimento.
func TestConsultaDeCEP(t *testing.T) {
	l := novaLoja(t)
	visitante := l.navegador()

	r := visitante.pedir(http.MethodGet, "/api/v1/ceps/38400000", nil)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.JSONEq(t, `{"cep":"38400000","logradouro":"Rua dos Testes","bairro":"Centro","cidade":"Uberlândia","uf":"MG"}`, string(r.Data))
	assert.Equal(t, "public, max-age=86400", r.cabecalho.Get("Cache-Control"))

	r = visitante.pedir(http.MethodGet, "/api/v1/ceps/99999999", nil)
	assert.Equal(t, http.StatusNotFound, r.status)
	assert.Equal(t, "ERR_CEP_NAO_ENCONTRADO", r.codigo())

	// Formato errado nem sai para o serviço.
	antes := l.cep.chamadas
	for _, ruim := range []string{"38400-000", "3840000", "abcdefgh"} {
		r = visitante.pedir(http.MethodGet, "/api/v1/ceps/"+ruim, nil)
		assert.Equal(t, http.StatusUnprocessableEntity, r.status, ruim)
		assert.Equal(t, "ERR_VALIDACAO", r.codigo(), ruim)
		assert.NotEmpty(t, r.campos(t)["cep"], ruim)
	}
	assert.Equal(t, antes, l.cep.chamadas)

	l.cep.erro = domain.ErrServicoIndisponivel
	r = visitante.pedir(http.MethodGet, "/api/v1/ceps/38400000", nil)
	assert.Equal(t, http.StatusServiceUnavailable, r.status)
	assert.Equal(t, "ERR_SERVICO_INDISPONIVEL", r.codigo())
}

// RN-025: o serviço de CEP fora do ar, ou sem conhecer o CEP, não impede salvar o endereço.
func TestEnderecoSalvaSemOServicoDeCEP(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	l.cep.erro = domain.ErrServicoIndisponivel

	desconhecido := enderecoDeCasa()
	desconhecido["cep"] = "99999999"
	p := n.pedir(http.MethodPut, "/api/v1/sessao", perfilDeTeste(nil, []gin.H{desconhecido})).perfil(t)
	require.Len(t, p.Enderecos, 1)
	assert.Equal(t, "99999999", p.Enderecos[0].CEP)
	assert.Zero(t, l.cep.chamadas, "salvar endereço não consulta o serviço")
}

// RN-154: a consulta de CEP tem teto próprio.
func TestLimiteDaConsultaDeCEP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cfg := configDeTeste()
	cfg.LimitePorMinuto = 100000
	cfg.LimiteCEPPorMinuto = 2
	l := novaLojaComConfig(t, cfg)
	n := l.navegador()

	for i := 0; i < 2; i++ {
		assert.Equal(t, http.StatusOK, n.pedir(http.MethodGet, "/api/v1/ceps/38400000", nil).status)
	}
	r := n.pedir(http.MethodGet, "/api/v1/ceps/38400000", nil)
	assert.Equal(t, http.StatusTooManyRequests, r.status)
	assert.Equal(t, "ERR_LIMITE_DE_REQUISICOES", r.codigo())
}
