package postgres

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

func usuarioDeTeste(email string) domain.Usuario {
	return domain.Usuario{
		ID: domain.NovoID(), Nome: "Ana Souza", Email: email,
		Papel: domain.PapelCliente, Status: domain.UsuarioPendente, Origem: domain.OrigemCadastro,
	}
}

// RN-001: e-mail único sem diferenciar maiúscula, só entre os não excluídos.
func TestEmailDeUsuarioEhUnico(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "usuario")
	repo := NewAcessoRepo(banco.App)

	require.NoError(t, repo.CriarUsuario(ctx, usuarioDeTeste("ana@exemplo.com")))
	err := repo.CriarUsuario(ctx, usuarioDeTeste("ANA@Exemplo.com"))
	assert.ErrorIs(t, err, domain.ErrEmailEmUso)

	achado, err := repo.BuscarUsuarioPorEmail(ctx, "Ana@EXEMPLO.com")
	require.NoError(t, err)
	assert.Equal(t, "ana@exemplo.com", achado.Email)
	assert.False(t, achado.TemSenha())

	// Excluído logicamente não aparece nem segura o e-mail (RN-153).
	_, err = banco.Dono.Exec(ctx, `UPDATE usuario SET excluido_em = now()`)
	require.NoError(t, err)
	_, err = repo.BuscarUsuarioPorEmail(ctx, "ana@exemplo.com")
	assert.ErrorIs(t, err, domain.ErrRegistroNaoEncontrado)
	assert.NoError(t, repo.CriarUsuario(ctx, usuarioDeTeste("ana@exemplo.com")))
}

// A aplicação não apaga usuário: o cadastro pendente vencido sai pela função do banco, que só
// apaga esse caso.
func TestAplicacaoNaoApagaUsuario(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "usuario")
	repo := NewAcessoRepo(banco.App)
	require.NoError(t, repo.CriarUsuario(ctx, usuarioDeTeste("ana@exemplo.com")))

	_, err := banco.App.Exec(ctx, `DELETE FROM usuario`)
	exigeSemPermissao(t, err, "DELETE em usuario")

	// Pendente de hoje fica. Ativo antigo também: a função não é um atalho para apagar conta.
	ativo := usuarioDeTeste("lucas@exemplo.com")
	ativo.Status = domain.UsuarioAtivo
	require.NoError(t, repo.CriarUsuario(ctx, ativo))
	_, err = banco.Dono.Exec(ctx, `UPDATE usuario SET criado_em = now() - interval '30 days' WHERE email = 'lucas@exemplo.com'`)
	require.NoError(t, err)

	apagados, err := repo.ApagarCadastrosPendentesVencidos(ctx)
	require.NoError(t, err)
	assert.Zero(t, apagados)

	_, err = banco.Dono.Exec(ctx, `UPDATE usuario SET criado_em = now() - interval '7 days 1 minute' WHERE email = 'ana@exemplo.com'`)
	require.NoError(t, err)
	apagados, err = repo.ApagarCadastrosPendentesVencidos(ctx)
	require.NoError(t, err)
	assert.EqualValues(t, 1, apagados)
}

// docs/base/conventions.md: o CHECK de cada enum e as constantes do domínio mudam juntos.
func TestEnumsDoAcessoBatemComOBanco(t *testing.T) {
	ctx := context.Background()
	casos := map[string][]string{
		"usuario_papel_check":                 {string(domain.PapelCliente), string(domain.PapelAdmin)},
		"usuario_status_check":                {string(domain.UsuarioPendente), string(domain.UsuarioAtivo), string(domain.UsuarioBloqueado)},
		"usuario_origem_check":                {string(domain.OrigemCadastro), string(domain.OrigemCheckout)},
		"codigo_verificacao_finalidade_check": {string(domain.CodigoCadastro), string(domain.CodigoAcesso), string(domain.CodigoTrocaEmail)},
		"endereco_uf_check":                   domain.UFs(),
		"sessao_motivo_revogacao_check": {
			string(domain.RevogadaPorLogout), string(domain.RevogadaPorSenhaAlterada), string(domain.RevogadaPorSenhaRedefinida),
			string(domain.RevogadaPorReusoDeRefresh), string(domain.RevogadaPeloAdmin),
		},
	}
	for restricao, constantes := range casos {
		var valores []string
		err := banco.Dono.QueryRow(ctx, `
			SELECT array_agg(m[1] ORDER BY m[1])
			FROM pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([A-Z_]+)''', 'g') AS m
			WHERE c.conname = $1`, restricao).Scan(&valores)
		require.NoError(t, err, restricao)
		assert.ElementsMatch(t, constantes, valores, restricao)
	}

	// O tipo de e-mail novo deste módulo entrou no CHECK da fila.
	var aceita bool
	require.NoError(t, banco.Dono.QueryRow(ctx, `
		SELECT pg_get_constraintdef(oid) LIKE '%' || $1 || '%' FROM pg_constraint WHERE conname = 'email_saida_tipo_check'`,
		string(domain.EmailContaExistente)).Scan(&aceita))
	assert.True(t, aceita)
}
