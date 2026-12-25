package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

const (
	// Classe 08 do SQLSTATE: falha de conexão.
	classeFalhaDeConexao = "08"
	// SQLSTATE 23505: violação de unicidade.
	violacaoDeUnicidade = "23505"
)

// Índices únicos que viram erro de domínio. A chave é o nome do índice na migração.
var unicidades = map[string]error{
	// RN-082: dois cliques simultâneos em "pagar" esbarram na cobrança pendente do outro.
	"pagamento_pendente_uq": domain.ErrPagamentoJaIniciado,
	"usuario_email_uq":      domain.ErrEmailEmUso,
	"usuario_cpf_uq":        domain.ErrCPFEmUso,
	// RN-048: o slug nasce do nome; nome que gera slug repetido é recusado.
	"cor_filamento_slug_uq": domain.ErrSlugEmUso,
	"formato_slug_uq":       domain.ErrSlugEmUso,
	"acabamento_slug_uq":    domain.ErrSlugEmUso,
	"paleta_slug_uq":        domain.ErrSlugEmUso,
	"frase_pronta_slug_uq":  domain.ErrSlugEmUso,
	"profissao_slug_uq":     domain.ErrSlugEmUso,
	// RN-034: o slug do produto é editado à mão no rascunho, e o do kit nasce do título; o
	// serviço escolhe um livre, e o índice só pega a corrida entre duas gravações.
	"produto_slug_uq": domain.ErrSlugDoProdutoEmUso,
	"kit_slug_uq":     domain.ErrSlugDoKitEmUso,
	// RN-060: o código do cupom é único, sem diferenciar maiúscula.
	"cupom_codigo_uq": domain.ErrCodigoDeCupomEmUso,
	// RN-177: o admin escolhe a caixa pelo nome; dois nomes iguais confundiriam a escolha.
	"embalagem_nome_uq": domain.ErrNomeDeEmbalagemEmUso,
}

// traduzir é o único lugar onde erro do pgx vira erro de domínio. Sem a tradução, uma
// situação que é 404 ou 409 chega ao cliente como 500 (docs/api/conventions.md §4). Cada
// módulo acrescenta aqui as violações de unicidade e de chave das tabelas dele.
func traduzir(err error) error {
	if err == nil {
		return nil
	}
	// Cancelamento e prazo são do chamador, e não do banco: sobem como vieram.
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return err
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("%w: %w", domain.ErrRegistroNaoEncontrado, err)
	}

	var erroPg *pgconn.PgError
	if errors.As(err, &erroPg) {
		if len(erroPg.Code) >= 2 && erroPg.Code[:2] == classeFalhaDeConexao {
			return fmt.Errorf("%w: %w", domain.ErrServicoIndisponivel, err)
		}
		if erroPg.Code == violacaoDeUnicidade {
			if erroDeDominio, conhecido := unicidades[erroPg.ConstraintName]; conhecido {
				return fmt.Errorf("%w: %w", erroDeDominio, err)
			}
		}
		return err
	}

	// Erro de rede antes de o banco responder: a conexão caiu ou nem abriu.
	var erroConexao *pgconn.ConnectError
	if errors.As(err, &erroConexao) {
		return fmt.Errorf("%w: %w", domain.ErrServicoIndisponivel, err)
	}
	return err
}
