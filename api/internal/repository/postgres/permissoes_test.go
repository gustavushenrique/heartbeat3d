package postgres

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// SQLSTATE 42501: o papel não tem permissão para a operação.
const semPermissao = "42501"

func exigeSemPermissao(t *testing.T, err error, operacao string) {
	t.Helper()
	var erroPg *pgconn.PgError
	require.Truef(t, errors.As(err, &erroPg), "%s deveria ser recusado pelo banco, e voltou: %v", operacao, err)
	assert.Equalf(t, semPermissao, erroPg.Code, "%s: %s", operacao, erroPg.Message)
}

// Tabelas que o worker limpa: as únicas em que a aplicação pode apagar linha
// (docs/base/stack.md). Tabela nova só entra aqui com o motivo escrito na migração.
var tabelasComDelete = map[string]bool{
	"email_saida":        true,
	"codigo_verificacao": true,
	"sessao":             true,
	// Listas trocadas inteiras pelo admin de personalização (migração 000006).
	"cor_filamento_material": true,
	"montador_material":      true,
	// Listas trocadas inteiras pelo cadastro de produtos e kits (migração 000007).
	"produto_material":      true,
	"produto_paleta":        true,
	"produto_profissao":     true,
	"produto_especificacao": true,
	"kit_item":              true,
	"kit_paleta":            true,
	// Escopo do cupom, trocado inteiro pelo admin (migração 000010).
	"cupom_produto":   true,
	"cupom_categoria": true,
	// Cotações vencidas, apagadas pelo worker (migração 000008).
	"cotacao_frete": true,
	// Imagens de banner que nenhum banner usa, apagadas pelo worker (migração 000012, RN-172).
	"imagem_de_banner": true,
}

// Tabelas de evento, só de inclusão: a aplicação não altera nem apaga (RN-142).
var tabelasSoDeInclusao = map[string]bool{
	"evento_auditoria": true,
	// A linha do tempo do pedido (migração 000009).
	"pedido_historico": true,
	// Os eventos do rastreio, que a consulta repetida não duplica (migração 000015, RN-163).
	"pedido_rastreio": true,
	// As contestações do cartão, fato do gateway (migração 000017, RN-089).
	"contestacao": true,
}

// PT-022: o teste falha se alguém conceder ao papel da aplicação mais do que o combinado.
func TestPermissoesDoPapelDaAplicacao(t *testing.T) {
	ctx := context.Background()

	linhas, err := banco.Dono.Query(ctx, `
		SELECT table_name, privilege_type
		FROM information_schema.role_table_grants
		WHERE grantee = 'hb3d_app' AND table_schema = 'public'`)
	require.NoError(t, err)
	defer linhas.Close()

	concedidas := map[string]map[string]bool{}
	for linhas.Next() {
		var tabela, permissao string
		require.NoError(t, linhas.Scan(&tabela, &permissao))
		if concedidas[tabela] == nil {
			concedidas[tabela] = map[string]bool{}
		}
		concedidas[tabela][permissao] = true
	}
	require.NoError(t, linhas.Err())
	require.NotEmpty(t, concedidas, "o papel da aplicação precisa enxergar as tabelas")

	assert.NotContains(t, concedidas, "schema_migrations", "o controle das migrações é só do dono")

	for tabela, permissoes := range concedidas {
		esperadas := map[string]bool{"SELECT": true, "INSERT": true, "UPDATE": true}
		if tabelasComDelete[tabela] {
			esperadas["DELETE"] = true
		}
		if tabelasSoDeInclusao[tabela] {
			delete(esperadas, "UPDATE")
		}
		assert.Equalf(t, esperadas, permissoes, "permissões de hb3d_app em %s", tabela)
	}
}

func TestPapelDaAplicacaoNaoFazDDL(t *testing.T) {
	ctx := context.Background()

	_, err := banco.App.Exec(ctx, `CREATE TABLE intrusa (id uuid PRIMARY KEY)`)
	exigeSemPermissao(t, err, "CREATE TABLE")

	// Só o dono da tabela altera ou remove: o banco recusa com "must be owner".
	_, err = banco.App.Exec(ctx, `ALTER TABLE email_saida ADD COLUMN extra text`)
	exigeSemPermissao(t, err, "ALTER TABLE")
	_, err = banco.App.Exec(ctx, `DROP TABLE evento_auditoria`)
	exigeSemPermissao(t, err, "DROP TABLE")
	_, err = banco.App.Exec(ctx, `TRUNCATE TABLE email_saida`)
	exigeSemPermissao(t, err, "TRUNCATE")
}

// RN-142: a trilha de auditoria é só de inclusão, e quem garante é o banco.
func TestTrilhaDeAuditoriaSoAceitaInclusao(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "evento_auditoria")
	id := domain.NovoID()

	_, err := banco.App.Exec(ctx, `
		INSERT INTO evento_auditoria (id, entidade, entidade_id, acao, alteracoes, origem, request_id, ip)
		VALUES ($1, 'cupom', $2, 'ALTERAR', '{"ativo": {"de": true, "para": false}}', 'ADMIN', 'req-1', '203.0.113.10')`,
		id, domain.NovoID())
	require.NoError(t, err, "a aplicação inclui evento")

	var acao string
	require.NoError(t, banco.App.QueryRow(ctx, `SELECT acao FROM evento_auditoria WHERE id = $1`, id).Scan(&acao))
	assert.Equal(t, "ALTERAR", acao)

	_, err = banco.App.Exec(ctx, `UPDATE evento_auditoria SET acao = 'CRIAR' WHERE id = $1`, id)
	exigeSemPermissao(t, err, "UPDATE em evento_auditoria")
	_, err = banco.App.Exec(ctx, `DELETE FROM evento_auditoria WHERE id = $1`, id)
	exigeSemPermissao(t, err, "DELETE em evento_auditoria")
}

func TestBancoTrabalhaEmUTCComAsExtensoes(t *testing.T) {
	ctx := context.Background()

	var fuso string
	require.NoError(t, banco.App.QueryRow(ctx, `SHOW timezone`).Scan(&fuso))
	assert.Contains(t, []string{"UTC", "Etc/UTC"}, fuso, "RN-152")

	var extensoes []string
	require.NoError(t, banco.App.QueryRow(ctx, `
		SELECT array_agg(extname::text ORDER BY extname)
		FROM pg_extension WHERE extname IN ('citext', 'pg_trgm', 'unaccent')`).Scan(&extensoes))
	assert.Equal(t, []string{"citext", "pg_trgm", "unaccent"}, extensoes)

	// O que as extensões entregam: busca sem acento e e-mail sem diferenciar maiúscula.
	var semAcento, mesmoEmail bool
	require.NoError(t, banco.App.QueryRow(ctx, `
		SELECT unaccent('Organização') = 'Organizacao', 'Ana@Exemplo.com.br'::citext = 'ana@exemplo.com.br'`).
		Scan(&semAcento, &mesmoEmail))
	assert.True(t, semAcento)
	assert.True(t, mesmoEmail)
}

func TestSaudeDoBanco(t *testing.T) {
	assert.NoError(t, NewSaude(banco.App).Verificar(context.Background()))

	cancelado, cancelar := context.WithCancel(context.Background())
	cancelar()
	assert.Error(t, NewSaude(banco.App).Verificar(cancelado))
}
