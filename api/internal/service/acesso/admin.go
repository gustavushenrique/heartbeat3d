package acesso

import (
	"context"
	"errors"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// ResultadoCriarAdmin diz o que o comando create-admin encontrou.
type ResultadoCriarAdmin string

const (
	AdminCriado    ResultadoCriarAdmin = "CRIADO"
	AdminPromovido ResultadoCriarAdmin = "PROMOVIDO"
	AdminJaExistia ResultadoCriarAdmin = "JA_ERA_ADMIN"
)

// CriarAdmin é o único caminho para o papel ADMIN (RN-015): ninguém vira admin pela
// interface. Conta existente é promovida; e-mail novo ganha uma conta ativa e sem senha, e a
// pessoa entra pela primeira vez com código, definindo a senha em seguida (RN-009). Assim
// nenhuma senha passa pela linha de comando nem pelo histórico do terminal.
func (s *Servico) CriarAdmin(ctx context.Context, nomeInformado, enderecoInformado string) (ResultadoCriarAdmin, error) {
	nome := domain.NormalizarNome(nomeInformado)
	endereco := domain.NormalizarEmail(enderecoInformado)

	var resultado ResultadoCriarAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		existente, err := r.BuscarUsuarioPorEmailParaAlterar(ctx, endereco)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			if !domain.NomeCompleto(nome) {
				return &domain.ErroDeValidacao{Campos: map[string]string{"nome": "Informe nome e sobrenome"}}
			}
			novo := domain.Usuario{
				ID:     domain.NovoID(),
				Nome:   nome,
				Email:  endereco,
				Papel:  domain.PapelAdmin,
				Status: domain.UsuarioAtivo,
				Origem: domain.OrigemCadastro,
			}
			if err := r.CriarUsuario(ctx, novo); err != nil {
				return err
			}
			resultado = AdminCriado
			return r.RegistrarAuditoria(ctx, domain.EventoAuditoria{
				Entidade:   "usuario",
				EntidadeID: novo.ID,
				Acao:       domain.AuditoriaCriar,
				Alteracoes: map[string]domain.Alteracao{"papel": {De: nil, Para: domain.PapelAdmin}},
				Origem:     domain.AuditoriaSistema,
			})
		}
		if err != nil {
			return err
		}
		if existente.Papel == domain.PapelAdmin {
			resultado = AdminJaExistia
			return nil
		}
		if err := r.DefinirPapel(ctx, existente.ID, domain.PapelAdmin); err != nil {
			return err
		}
		resultado = AdminPromovido
		return r.RegistrarAuditoria(ctx, domain.EventoAuditoria{
			Entidade:   "usuario",
			EntidadeID: existente.ID,
			Acao:       domain.AuditoriaAlterar,
			Alteracoes: map[string]domain.Alteracao{"papel": {De: existente.Papel, Para: domain.PapelAdmin}},
			Origem:     domain.AuditoriaSistema,
		})
	})
	return resultado, err
}
