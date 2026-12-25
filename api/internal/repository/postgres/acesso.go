package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// AcessoRepo guarda usuários, códigos de verificação e sessões (docs/features/acesso.md). O
// e-mail da fila e o evento de auditoria entram por ele para ficarem na mesma transação da
// operação que os origina (RN-140, RN-156).
type AcessoRepo struct {
	q      *sqlc.Queries
	emails *EmailSaidaRepo
}

// NewAcessoRepo recebe o pool ou uma transação.
func NewAcessoRepo(db sqlc.DBTX) *AcessoRepo {
	return &AcessoRepo{q: sqlc.New(db), emails: NewEmailSaidaRepo(db)}
}

// ---------- usuário ----------

// BuscarUsuarioPorEmail devolve ErrRegistroNaoEncontrado quando não há conta com o e-mail.
func (r *AcessoRepo) BuscarUsuarioPorEmail(ctx context.Context, email string) (domain.Usuario, error) {
	linha, err := r.q.BuscarUsuarioPorEmail(ctx, email)
	if err != nil {
		return domain.Usuario{}, fmt.Errorf("buscar usuário por e-mail: %w", traduzir(err))
	}
	return usuarioDoBanco(linha), nil
}

// BuscarUsuarioPorEmailParaAlterar trava a linha até o fim da transação.
func (r *AcessoRepo) BuscarUsuarioPorEmailParaAlterar(ctx context.Context, email string) (domain.Usuario, error) {
	linha, err := r.q.BuscarUsuarioPorEmailParaAlterar(ctx, email)
	if err != nil {
		return domain.Usuario{}, fmt.Errorf("buscar usuário por e-mail: %w", traduzir(err))
	}
	return usuarioDoBanco(linha), nil
}

// BuscarUsuarioPorID devolve o usuário não excluído.
func (r *AcessoRepo) BuscarUsuarioPorID(ctx context.Context, id uuid.UUID) (domain.Usuario, error) {
	linha, err := r.q.BuscarUsuarioPorID(ctx, id)
	if err != nil {
		return domain.Usuario{}, fmt.Errorf("buscar usuário: %w", traduzir(err))
	}
	return usuarioDoBanco(linha), nil
}

// CriarUsuario devolve ErrEmailEmUso quando o e-mail já tem conta (RN-001).
func (r *AcessoRepo) CriarUsuario(ctx context.Context, u domain.Usuario) error {
	err := r.q.CriarUsuario(ctx, sqlc.CriarUsuarioParams{
		ID:                u.ID,
		Nome:              u.Nome,
		Email:             u.Email,
		SenhaHash:         texto(u.SenhaHash),
		Papel:             string(u.Papel),
		Status:            string(u.Status),
		Origem:            string(u.Origem),
		EmailVerificadoEm: momento(u.EmailVerificadoEm),
	})
	if err != nil {
		return fmt.Errorf("criar usuário: %w", traduzir(err))
	}
	return nil
}

// RefazerCadastroPendente troca o nome e a senha de um cadastro ainda não verificado.
func (r *AcessoRepo) RefazerCadastroPendente(ctx context.Context, id uuid.UUID, nome, senhaHash string) error {
	err := r.q.RefazerCadastroPendente(ctx, sqlc.RefazerCadastroPendenteParams{ID: id, Nome: nome, SenhaHash: texto(senhaHash)})
	if err != nil {
		return fmt.Errorf("refazer cadastro pendente: %w", traduzir(err))
	}
	return nil
}

// AtivarUsuario conclui o cadastro (RN-004).
func (r *AcessoRepo) AtivarUsuario(ctx context.Context, id uuid.UUID) error {
	if err := r.q.AtivarUsuario(ctx, id); err != nil {
		return fmt.Errorf("ativar usuário: %w", traduzir(err))
	}
	return nil
}

// RegistrarSenhaErrada grava a contagem e o bloqueio decididos pelo domínio (RN-008).
func (r *AcessoRepo) RegistrarSenhaErrada(ctx context.Context, id uuid.UUID, tentativas int, bloqueadaAte *time.Time) error {
	err := r.q.RegistrarSenhaErrada(ctx, sqlc.RegistrarSenhaErradaParams{
		ID: id, TentativasSenha: int32(tentativas), SenhaBloqueadaAte: momento(bloqueadaAte),
	})
	if err != nil {
		return fmt.Errorf("registrar senha errada: %w", traduzir(err))
	}
	return nil
}

// RegistrarLoginPorSenha zera a contagem e, quando `senhaHashNovo` vem preenchido, troca o
// hash feito com parâmetros antigos (RN-003).
func (r *AcessoRepo) RegistrarLoginPorSenha(ctx context.Context, id uuid.UUID, senhaHashNovo string) error {
	err := r.q.RegistrarLoginPorSenha(ctx, sqlc.RegistrarLoginPorSenhaParams{ID: id, SenhaHashNovo: texto(senhaHashNovo)})
	if err != nil {
		return fmt.Errorf("registrar login por senha: %w", traduzir(err))
	}
	return nil
}

// RegistrarLoginPorCodigo desfaz o bloqueio da senha e verifica o e-mail (RN-008, RN-010).
func (r *AcessoRepo) RegistrarLoginPorCodigo(ctx context.Context, id uuid.UUID) error {
	if err := r.q.RegistrarLoginPorCodigo(ctx, id); err != nil {
		return fmt.Errorf("registrar login por código: %w", traduzir(err))
	}
	return nil
}

// DefinirSenha grava o hash novo e zera o bloqueio.
func (r *AcessoRepo) DefinirSenha(ctx context.Context, id uuid.UUID, senhaHash string) error {
	if err := r.q.DefinirSenha(ctx, sqlc.DefinirSenhaParams{ID: id, SenhaHash: texto(senhaHash)}); err != nil {
		return fmt.Errorf("definir senha: %w", traduzir(err))
	}
	return nil
}

// DefinirPapel é usado só pelo comando create-admin (RN-015).
func (r *AcessoRepo) DefinirPapel(ctx context.Context, id uuid.UUID, papel domain.Papel) error {
	if err := r.q.DefinirPapel(ctx, sqlc.DefinirPapelParams{ID: id, Papel: string(papel)}); err != nil {
		return fmt.Errorf("definir papel: %w", traduzir(err))
	}
	return nil
}

// ApagarCadastrosPendentesVencidos chama a função do banco que apaga os cadastros não
// verificados há 7 dias. A aplicação não tem DELETE em usuario.
func (r *AcessoRepo) ApagarCadastrosPendentesVencidos(ctx context.Context) (int64, error) {
	quantos, err := r.q.ApagarCadastrosPendentesVencidos(ctx)
	if err != nil {
		return 0, fmt.Errorf("apagar cadastros pendentes: %w", traduzir(err))
	}
	return quantos, nil
}

// ---------- código de verificação ----------

// CriarCodigo invalida o código vivo da mesma finalidade e grava o novo (RN-005).
func (r *AcessoRepo) CriarCodigo(ctx context.Context, c domain.CodigoVerificacao) error {
	err := r.q.InvalidarCodigosVivos(ctx, sqlc.InvalidarCodigosVivosParams{UsuarioID: c.UsuarioID, Finalidade: string(c.Finalidade)})
	if err != nil {
		return fmt.Errorf("invalidar código anterior: %w", traduzir(err))
	}
	err = r.q.CriarCodigo(ctx, sqlc.CriarCodigoParams{
		ID: c.ID, UsuarioID: c.UsuarioID, Finalidade: string(c.Finalidade), CodigoHash: c.CodigoHash, ExpiraEm: c.ExpiraEm,
	})
	if err != nil {
		return fmt.Errorf("criar código: %w", traduzir(err))
	}
	return nil
}

// BuscarCodigoMaisRecente trava e devolve o último código pedido, vivo ou não. Quem decide se
// ele ainda vale é o domínio.
func (r *AcessoRepo) BuscarCodigoMaisRecente(ctx context.Context, usuarioID uuid.UUID, finalidade domain.FinalidadeCodigo) (domain.CodigoVerificacao, error) {
	linha, err := r.q.BuscarCodigoMaisRecente(ctx, sqlc.BuscarCodigoMaisRecenteParams{UsuarioID: usuarioID, Finalidade: string(finalidade)})
	if err != nil {
		return domain.CodigoVerificacao{}, fmt.Errorf("buscar código: %w", traduzir(err))
	}
	return domain.CodigoVerificacao{
		ID:           linha.ID,
		UsuarioID:    linha.UsuarioID,
		Finalidade:   domain.FinalidadeCodigo(linha.Finalidade),
		CodigoHash:   linha.CodigoHash,
		Tentativas:   int(linha.Tentativas),
		ExpiraEm:     linha.ExpiraEm,
		UsadoEm:      ponteiroDeMomento(linha.UsadoEm),
		InvalidadoEm: ponteiroDeMomento(linha.InvalidadoEm),
		CriadoEm:     linha.CriadoEm,
	}, nil
}

// RegistrarCodigoErrado grava a tentativa e, quando `morreuEm` vem preenchido, mata o código.
func (r *AcessoRepo) RegistrarCodigoErrado(ctx context.Context, id uuid.UUID, tentativas int, morreuEm *time.Time) error {
	err := r.q.RegistrarCodigoErrado(ctx, sqlc.RegistrarCodigoErradoParams{ID: id, Tentativas: int32(tentativas), InvalidadoEm: momento(morreuEm)})
	if err != nil {
		return fmt.Errorf("registrar código errado: %w", traduzir(err))
	}
	return nil
}

// MarcarCodigoUsado consome o código: ele é de uso único (RN-005).
func (r *AcessoRepo) MarcarCodigoUsado(ctx context.Context, id uuid.UUID) error {
	if err := r.q.MarcarCodigoUsado(ctx, id); err != nil {
		return fmt.Errorf("marcar código usado: %w", traduzir(err))
	}
	return nil
}

// ApagarCodigosEncerrados remove os códigos usados, invalidados ou vencidos antes de `antesDe`.
func (r *AcessoRepo) ApagarCodigosEncerrados(ctx context.Context, antesDe time.Time) (int64, error) {
	quantos, err := r.q.ApagarCodigosEncerrados(ctx, pgtype.Timestamptz{Time: antesDe, Valid: true})
	if err != nil {
		return 0, fmt.Errorf("apagar códigos encerrados: %w", traduzir(err))
	}
	return quantos, nil
}

// ---------- sessão ----------

// CriarSessao grava a sessão nova, já com os resumos do refresh e do fingerprint.
func (r *AcessoRepo) CriarSessao(ctx context.Context, s domain.Sessao) error {
	err := r.q.CriarSessao(ctx, sqlc.CriarSessaoParams{
		ID:                s.ID,
		UsuarioID:         s.UsuarioID,
		RefreshHash:       s.RefreshHash,
		FingerprintHash:   s.FingerprintHash,
		AbertaPorCodigoEm: momento(s.AbertaPorCodigoEm),
		ExpiraEm:          s.ExpiraEm,
		Ip:                s.IP,
		UserAgent:         texto(s.UserAgent),
	})
	if err != nil {
		return fmt.Errorf("criar sessão: %w", traduzir(err))
	}
	return nil
}

// BuscarSessaoPorID é a consulta de toda requisição autenticada (RN-011).
func (r *AcessoRepo) BuscarSessaoPorID(ctx context.Context, id uuid.UUID) (domain.Sessao, error) {
	linha, err := r.q.BuscarSessaoPorID(ctx, id)
	if err != nil {
		return domain.Sessao{}, fmt.Errorf("buscar sessão: %w", traduzir(err))
	}
	return sessaoDoBanco(linha), nil
}

// BuscarSessaoPorRefresh trava a sessão dona do refresh atual.
func (r *AcessoRepo) BuscarSessaoPorRefresh(ctx context.Context, refreshHash string) (domain.Sessao, error) {
	linha, err := r.q.BuscarSessaoPorRefresh(ctx, refreshHash)
	if err != nil {
		return domain.Sessao{}, fmt.Errorf("buscar sessão pelo refresh: %w", traduzir(err))
	}
	return sessaoDoBanco(linha), nil
}

// BuscarSessaoPorRefreshAnterior acha a sessão cujo refresh já trocado reapareceu (RN-012).
func (r *AcessoRepo) BuscarSessaoPorRefreshAnterior(ctx context.Context, refreshHash string) (domain.Sessao, error) {
	linha, err := r.q.BuscarSessaoPorRefreshAnterior(ctx, texto(refreshHash))
	if err != nil {
		return domain.Sessao{}, fmt.Errorf("buscar sessão pelo refresh anterior: %w", traduzir(err))
	}
	return sessaoDoBanco(linha), nil
}

// RodarRefresh troca o refresh, guarda o anterior com a hora da troca e renova os 30 dias
// (RN-012).
func (r *AcessoRepo) RodarRefresh(ctx context.Context, id uuid.UUID, refreshHashNovo string, trocadoEm, expiraEm time.Time) error {
	err := r.q.RodarRefresh(ctx, sqlc.RodarRefreshParams{
		ID:              id,
		RefreshHashNovo: refreshHashNovo,
		TrocadoEm:       momento(&trocadoEm),
		ExpiraEm:        expiraEm,
	})
	if err != nil {
		return fmt.Errorf("rodar o refresh: %w", traduzir(err))
	}
	return nil
}

// RevogarSessao encerra a sessão. Encerrar de novo não muda o motivo original.
func (r *AcessoRepo) RevogarSessao(ctx context.Context, id uuid.UUID, motivo domain.MotivoRevogacao) error {
	err := r.q.RevogarSessao(ctx, sqlc.RevogarSessaoParams{ID: id, MotivoRevogacao: texto(string(motivo))})
	if err != nil {
		return fmt.Errorf("revogar sessão: %w", traduzir(err))
	}
	return nil
}

// RevogarOutrasSessoes encerra todas as sessões da pessoa, menos a atual (RN-013).
func (r *AcessoRepo) RevogarOutrasSessoes(ctx context.Context, usuarioID, sessaoAtualID uuid.UUID, motivo domain.MotivoRevogacao) (int64, error) {
	quantas, err := r.q.RevogarOutrasSessoes(ctx, sqlc.RevogarOutrasSessoesParams{
		UsuarioID: usuarioID, SessaoAtualID: sessaoAtualID, MotivoRevogacao: texto(string(motivo)),
	})
	if err != nil {
		return 0, fmt.Errorf("revogar as outras sessões: %w", traduzir(err))
	}
	return quantas, nil
}

// EncerrarJanelaDeCodigo fecha a troca de senha sem a atual (RN-009).
func (r *AcessoRepo) EncerrarJanelaDeCodigo(ctx context.Context, id uuid.UUID) error {
	if err := r.q.EncerrarJanelaDeCodigo(ctx, id); err != nil {
		return fmt.Errorf("encerrar a janela do código: %w", traduzir(err))
	}
	return nil
}

// ApagarSessoesEncerradas remove as sessões vencidas ou revogadas antes de `antesDe`.
func (r *AcessoRepo) ApagarSessoesEncerradas(ctx context.Context, antesDe time.Time) (int64, error) {
	quantas, err := r.q.ApagarSessoesEncerradas(ctx, antesDe)
	if err != nil {
		return 0, fmt.Errorf("apagar sessões encerradas: %w", traduzir(err))
	}
	return quantas, nil
}

// ---------- fila de e-mail e auditoria ----------

// EnfileirarEmail grava o e-mail na mesma transação da operação (RN-156).
func (r *AcessoRepo) EnfileirarEmail(ctx context.Context, email domain.Email) error {
	return r.emails.Enfileirar(ctx, email)
}

// RegistrarAuditoria grava o evento na mesma transação da escrita (RN-140).
func (r *AcessoRepo) RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error {
	alteracoes, err := json.Marshal(e.Alteracoes)
	if err != nil {
		return fmt.Errorf("serializar as alterações da auditoria: %w", err)
	}
	parametros := sqlc.RegistrarEventoAuditoriaParams{
		ID:         domain.NovoID(),
		Entidade:   e.Entidade,
		EntidadeID: e.EntidadeID,
		Acao:       string(e.Acao),
		Alteracoes: alteracoes,
		Origem:     string(e.Origem),
		RequestID:  texto(e.RequestID),
		Ip:         e.IP,
	}
	if e.UsuarioID != nil {
		parametros.UsuarioID = uuid.NullUUID{UUID: *e.UsuarioID, Valid: true}
	}
	if err := r.q.RegistrarEventoAuditoria(ctx, parametros); err != nil {
		return fmt.Errorf("registrar evento de auditoria: %w", traduzir(err))
	}
	return nil
}

// ---------- conversões ----------

func usuarioDoBanco(l sqlc.Usuario) domain.Usuario {
	return domain.Usuario{
		ID:                l.ID,
		Nome:              l.Nome,
		Email:             l.Email,
		CPF:               l.Cpf.String,
		SenhaHash:         l.SenhaHash.String,
		Papel:             domain.Papel(l.Papel),
		Status:            domain.StatusUsuario(l.Status),
		Origem:            domain.OrigemUsuario(l.Origem),
		EmailVerificadoEm: ponteiroDeMomento(l.EmailVerificadoEm),
		TentativasSenha:   int(l.TentativasSenha),
		SenhaBloqueadaAte: ponteiroDeMomento(l.SenhaBloqueadaAte),
	}
}

func sessaoDoBanco(l sqlc.Sessao) domain.Sessao {
	return domain.Sessao{
		ID:                  l.ID,
		UsuarioID:           l.UsuarioID,
		RefreshHash:         l.RefreshHash,
		RefreshAnteriorHash: l.RefreshAnteriorHash.String,
		RefreshTrocadoEm:    ponteiroDeMomento(l.RefreshTrocadoEm),
		FingerprintHash:     l.FingerprintHash,
		AbertaPorCodigoEm:   ponteiroDeMomento(l.AbertaPorCodigoEm),
		ExpiraEm:            l.ExpiraEm,
		RevogadaEm:          ponteiroDeMomento(l.RevogadaEm),
		IP:                  l.Ip,
		UserAgent:           l.UserAgent.String,
		CriadaEm:            l.CriadoEm,
	}
}

// texto converte para o tipo anulável do driver: vazio vira NULL.
func texto(valor string) pgtype.Text {
	return pgtype.Text{String: valor, Valid: valor != ""}
}

func momento(valor *time.Time) pgtype.Timestamptz {
	if valor == nil {
		return pgtype.Timestamptz{}
	}
	return pgtype.Timestamptz{Time: *valor, Valid: true}
}

func ponteiroDeMomento(valor pgtype.Timestamptz) *time.Time {
	if !valor.Valid {
		return nil
	}
	return &valor.Time
}
