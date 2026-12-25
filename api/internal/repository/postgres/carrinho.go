package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// CarrinhoRepo lê o que o carrinho e o frete precisam além da vitrine (caminho da opção até o
// produto e embalagens) e guarda a cotação de frete (RN-160).
type CarrinhoRepo struct {
	q *sqlc.Queries
}

// NewCarrinhoRepo recebe o pool ou uma transação.
func NewCarrinhoRepo(db sqlc.DBTX) *CarrinhoRepo {
	return &CarrinhoRepo{q: sqlc.New(db)}
}

// ProdutosDasOpcoes liga cada opção ao slug do produto. Opção inexistente não volta.
func (r *CarrinhoRepo) ProdutosDasOpcoes(ctx context.Context, opcaoIDs []uuid.UUID) (map[uuid.UUID]string, error) {
	linhas, err := r.q.ListarProdutosDasOpcoes(ctx, opcaoIDs)
	if err != nil {
		return nil, fmt.Errorf("listar produtos das opções: %w", traduzir(err))
	}
	slugs := make(map[uuid.UUID]string, len(linhas))
	for _, l := range linhas {
		slugs[l.OpcaoID] = l.ProdutoSlug
	}
	return slugs, nil
}

// EmbalagensDasOpcoes devolve a embalagem de cada opção. Campo vazio vira zero, e a embalagem
// sai incompleta: quem decide o que fazer é o serviço.
func (r *CarrinhoRepo) EmbalagensDasOpcoes(ctx context.Context, opcaoIDs []uuid.UUID) (map[uuid.UUID]domain.Embalagem, error) {
	linhas, err := r.q.ListarEmbalagensDasOpcoes(ctx, opcaoIDs)
	if err != nil {
		return nil, fmt.Errorf("listar embalagens das opções: %w", traduzir(err))
	}
	embalagens := make(map[uuid.UUID]domain.Embalagem, len(linhas))
	for _, l := range linhas {
		embalagens[l.ID] = embalagem(l.EmbalagemLarguraMm, l.EmbalagemAlturaMm, l.EmbalagemProfundidadeMm, l.PesoEmbaladoG)
	}
	return embalagens, nil
}

// EmbalagensDosFormatos devolve a embalagem de cada formato do montador, pelo slug.
func (r *CarrinhoRepo) EmbalagensDosFormatos(ctx context.Context, slugs []string) (map[string]domain.Embalagem, error) {
	linhas, err := r.q.ListarEmbalagensDosFormatos(ctx, slugs)
	if err != nil {
		return nil, fmt.Errorf("listar embalagens dos formatos: %w", traduzir(err))
	}
	embalagens := make(map[string]domain.Embalagem, len(linhas))
	for _, l := range linhas {
		embalagens[l.Slug] = embalagem(l.EmbalagemLarguraMm, l.EmbalagemAlturaMm, l.EmbalagemProfundidadeMm, l.PesoEmbaladoG)
	}
	return embalagens, nil
}

func embalagem(largura, altura, profundidade, peso pgtype.Int4) domain.Embalagem {
	return domain.Embalagem{LarguraMm: largura.Int32, AlturaMm: altura.Int32, ProfundidadeMm: profundidade.Int32, PesoG: peso.Int32}
}

// opcaoGravada é a opção de frete como fica no jsonb da cotação. Os nomes são os do contrato,
// para quem ler a coluna à mão reconhecer o que a tela mostrou.
type opcaoGravada struct {
	ID                    string `json:"id"`
	Servico               string `json:"servico"`
	Transportadora        string `json:"transportadora"`
	Nome                  string `json:"nome"`
	PrazoDias             *int32 `json:"prazo_dias"`
	ValorCentavos         int64  `json:"valor_centavos"`
	ValorOriginalCentavos int64  `json:"valor_original_centavos"`
	Gratis                bool   `json:"gratis"`
}

// SalvarCotacao grava a cotação inteira.
func (r *CarrinhoRepo) SalvarCotacao(ctx context.Context, c domain.Cotacao) error {
	gravadas := make([]opcaoGravada, 0, len(c.Opcoes))
	for _, o := range c.Opcoes {
		gravadas = append(gravadas, opcaoGravada(o))
	}
	opcoes, err := json.Marshal(gravadas)
	if err != nil {
		return fmt.Errorf("serializar as opções da cotação: %w", err)
	}
	if err := r.q.CriarCotacaoFrete(ctx, sqlc.CriarCotacaoFreteParams{
		ID: c.ID, Cep: c.CEP, ItensHash: c.ItensHash, SubtotalCentavos: c.SubtotalCentavos,
		Opcoes: opcoes, ExpiraEm: c.ExpiraEm, CriadoEm: c.CriadoEm,
	}); err != nil {
		return fmt.Errorf("gravar a cotação: %w", traduzir(err))
	}
	return nil
}

// BuscarCotacao lê a cotação pelo id, vencida ou não: quem confere a validade é o serviço.
func (r *CarrinhoRepo) BuscarCotacao(ctx context.Context, id uuid.UUID) (domain.Cotacao, error) {
	l, err := r.q.BuscarCotacaoFrete(ctx, id)
	if err != nil {
		err = traduzir(err)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return domain.Cotacao{}, fmt.Errorf("buscar a cotação: %w", domain.ErrCotacaoNaoEncontrada)
		}
		return domain.Cotacao{}, fmt.Errorf("buscar a cotação: %w", err)
	}
	var gravadas []opcaoGravada
	if err := json.Unmarshal(l.Opcoes, &gravadas); err != nil {
		return domain.Cotacao{}, fmt.Errorf("ler as opções da cotação: %w", err)
	}
	opcoes := make([]domain.OpcaoDeFrete, 0, len(gravadas))
	for _, o := range gravadas {
		opcoes = append(opcoes, domain.OpcaoDeFrete(o))
	}
	return domain.Cotacao{
		ID: l.ID, CEP: l.Cep, ItensHash: l.ItensHash, SubtotalCentavos: l.SubtotalCentavos,
		Opcoes: opcoes, ExpiraEm: l.ExpiraEm, CriadoEm: l.CriadoEm,
	}, nil
}

// ApagarCotacoesVencidas apaga as cotações que venceram antes do instante dado.
func (r *CarrinhoRepo) ApagarCotacoesVencidas(ctx context.Context, antesDe time.Time) (int64, error) {
	quantas, err := r.q.ApagarCotacoesVencidas(ctx, antesDe)
	if err != nil {
		return 0, fmt.Errorf("apagar cotações vencidas: %w", traduzir(err))
	}
	return quantas, nil
}

// CPFDoUsuario devolve o CPF da conta, vazio quando ela não tem (RN-064).
func (r *CarrinhoRepo) CPFDoUsuario(ctx context.Context, id uuid.UUID) (string, error) {
	u, err := r.q.BuscarUsuarioPorID(ctx, id)
	if err != nil {
		return "", fmt.Errorf("buscar cpf da conta: %w", traduzir(err))
	}
	return u.Cpf.String, nil
}

// RemetenteDaLoja lê o remetente da configuração, de onde a cotação parte (RN-176).
func (r *CarrinhoRepo) RemetenteDaLoja(ctx context.Context) (domain.RemetenteDaLoja, error) {
	return remetenteDaLoja(ctx, r.q)
}
