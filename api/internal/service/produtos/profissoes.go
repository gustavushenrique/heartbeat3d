package produtos

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Profissoes devolve todas as profissões, ativas ou não, com quantos produtos estão em cada uma.
func (s *Servico) Profissoes(ctx context.Context) ([]domain.ProfissaoDoAdmin, error) {
	return s.leitura.ListarProfissoes(ctx, uuid.NullUUID{})
}

func normalizarProfissao(d domain.DadosDaProfissao) domain.DadosDaProfissao {
	d.Nome, d.Descricao = strings.TrimSpace(d.Nome), strings.TrimSpace(d.Descricao)
	return d
}

func mapaDaProfissao(p domain.ProfissaoDoAdmin) map[string]any {
	return map[string]any{"nome": p.Nome, "descricao": p.Descricao, "ordem": p.Ordem, "ativa": p.Ativa}
}

// CriarProfissao cadastra a profissão, com o slug tirado do nome, que não muda mais (RN-048).
func (s *Servico) CriarProfissao(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDaProfissao) (domain.ProfissaoDoAdmin, error) {
	d = normalizarProfissao(d)
	if err := domain.ValidarProfissao(d); err != nil {
		return domain.ProfissaoDoAdmin{}, err
	}
	slug := domain.GerarSlug(d.Nome)
	if slug == "" {
		return domain.ProfissaoDoAdmin{}, &domain.ErroDeValidacao{Campos: map[string]string{"nome": "Use letras ou números no nome"}}
	}
	id := domain.NovoID()
	var criada domain.ProfissaoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.CriarProfissao(ctx, id, slug, d); err != nil {
			return err
		}
		var err error
		if criada, err = r.BuscarProfissao(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeProfissao, id, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDaProfissao(criada))))
	})
	return criada, err
}

// AtualizarProfissao grava a profissão inteira, menos o slug (RN-048).
func (s *Servico) AtualizarProfissao(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDaProfissao) (domain.ProfissaoDoAdmin, error) {
	d = normalizarProfissao(d)
	if err := domain.ValidarProfissao(d); err != nil {
		return domain.ProfissaoDoAdmin{}, err
	}
	var depois domain.ProfissaoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarProfissao(ctx, id); err != nil {
			return err
		}
		antes, err := r.BuscarProfissao(ctx, id)
		if err != nil {
			return err
		}
		if err := r.AtualizarProfissao(ctx, id, d); err != nil {
			return err
		}
		if depois, err = r.BuscarProfissao(ctx, id); err != nil {
			return err
		}
		return registrarSeMudou(ctx, r, autor, entidadeProfissao, id, mapaDaProfissao(antes), mapaDaProfissao(depois))
	})
	return depois, err
}

// ExcluirProfissao tira a profissão do cadastro, se nenhum produto estiver nela: a ligação só se
// faz no editor do produto, e é lá que se tira (RN-053). Para só esconder, marque como inativa.
func (s *Servico) ExcluirProfissao(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarProfissao(ctx, id); err != nil {
			return err
		}
		profissao, err := r.BuscarProfissao(ctx, id)
		if err != nil {
			return err
		}
		if profissao.QuantidadeProdutos > 0 {
			return &domain.ErroEmUso{Mensagem: fmt.Sprintf("Esta profissão está em %d produto(s). Tire dos produtos no editor de cada um, ou marque como inativa.", profissao.QuantidadeProdutos)}
		}
		if err := r.ExcluirProfissao(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeProfissao, id, domain.AuditoriaExcluir, domain.Diferencas(mapaDaProfissao(profissao), nil)))
	})
}
