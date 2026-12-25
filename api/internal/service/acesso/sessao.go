package acesso

import (
	"context"
	"errors"
	"log/slog"

	"github.com/gustavushenrique/heartbeat3d/api/internal/credencial"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/email"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
	"github.com/gustavushenrique/heartbeat3d/api/internal/token"
)

// Entrar é o login por senha. Toda recusa que poderia contar algo sobre a conta devolve o
// mesmo erro (RN-007), depois do mesmo trabalho de conferir uma senha (RN-006).
func (s *Servico) Entrar(ctx context.Context, enderecoInformado, senha, tokenHumano string, origem Origem) (SessaoAberta, error) {
	if err := s.humano.Verificar(ctx, tokenHumano, AcaoLogin, origem.ipComoTexto()); err != nil {
		return SessaoAberta{}, err
	}
	endereco := domain.NormalizarEmail(enderecoInformado)

	var aberta SessaoAberta
	// A falha sai depois do commit, para a contagem de senhas erradas ficar gravada (RN-008).
	var falha error
	err := s.transacao(ctx, func(r Repositorio) error {
		usuario, err := r.BuscarUsuarioPorEmailParaAlterar(ctx, endereco)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			s.gastarTempoDeSenha(senha)
			falha = domain.ErrCredenciaisInvalidas
			return nil
		}
		if err != nil {
			return err
		}
		agora := s.agora()

		if usuario.Status == domain.UsuarioBloqueado || usuario.SenhaBloqueada(agora) {
			// No bloqueio nem a senha certa entra, e a contagem não anda.
			s.gastarTempoDeSenha(senha)
			falha = domain.ErrCredenciaisInvalidas
			return nil
		}
		if !usuario.TemSenha() {
			// RN-010: a senha não pôde ser conferida porque não existe. O front leva para o
			// código (docs/api/conventions.md §3.1).
			falha = domain.ErrContaSemSenha
			return nil
		}

		confere, refazer, err := s.cofre.ConferirSenha(usuario.SenhaHash, senha)
		if err != nil {
			return err
		}
		if !confere {
			tentativas, bloqueadaAte := usuario.DepoisDeSenhaErrada(agora)
			if err := r.RegistrarSenhaErrada(ctx, usuario.ID, tentativas, bloqueadaAte); err != nil {
				return err
			}
			if bloqueadaAte != nil {
				slog.WarnContext(ctx, "login por senha bloqueado depois de cinco erros", "usuario_id", usuario.ID)
			}
			falha = domain.ErrCredenciaisInvalidas
			return nil
		}
		if usuario.Status == domain.UsuarioPendente {
			// Só quem acertou a senha fica sabendo que falta o código: para os outros, a
			// resposta continua sendo a de credenciais inválidas (RN-004, RN-007).
			falha = domain.ErrEmailNaoVerificado
			return nil
		}

		var hashNovo string
		if refazer {
			// RN-003: os parâmetros subiram desde que este hash foi feito.
			if hashNovo, err = s.cofre.HashSenha(senha); err != nil {
				return err
			}
		}
		if err := r.RegistrarLoginPorSenha(ctx, usuario.ID, hashNovo); err != nil {
			return err
		}
		aberta, err = s.abrirSessao(ctx, r, usuario, false, origem)
		return err
	})
	if err != nil {
		return SessaoAberta{}, err
	}
	if falha != nil {
		return SessaoAberta{}, falha
	}
	return aberta, nil
}

// gastarTempoDeSenha confere a senha contra um hash que não é de ninguém. O resultado é
// descartado: o que importa é a resposta demorar o mesmo que a de uma conta real (RN-006).
func (s *Servico) gastarTempoDeSenha(senha string) {
	_, _, _ = s.cofre.ConferirSenha(s.hashFicticio, senha)
}

// abrirSessao cria a sessão no banco e emite o token de acesso (RN-011). O refresh e o
// fingerprint saem daqui em claro uma única vez, a caminho dos cookies.
func (s *Servico) abrirSessao(ctx context.Context, r Repositorio, usuario domain.Usuario, porCodigo bool, origem Origem) (SessaoAberta, error) {
	refresh, err := credencial.NovoSegredo()
	if err != nil {
		return SessaoAberta{}, err
	}
	fingerprint, err := credencial.NovoSegredo()
	if err != nil {
		return SessaoAberta{}, err
	}

	agora := s.agora()
	nova := domain.Sessao{
		ID:              domain.NovoID(),
		UsuarioID:       usuario.ID,
		RefreshHash:     s.cofre.Resumo(refresh),
		FingerprintHash: s.cofre.Resumo(fingerprint),
		ExpiraEm:        agora.Add(domain.ValidadeDaSessao),
		IP:              origem.IP,
		UserAgent:       limitar(origem.UserAgent, 400),
	}
	if porCodigo {
		nova.AbertaPorCodigoEm = &agora
	}
	if err := r.CriarSessao(ctx, nova); err != nil {
		return SessaoAberta{}, err
	}
	return s.montarSessaoAberta(nova, usuario, refresh, fingerprint)
}

func (s *Servico) montarSessaoAberta(sessaoDoBanco domain.Sessao, usuario domain.Usuario, refresh, fingerprint string) (SessaoAberta, error) {
	accessToken, err := s.emissor.Emitir(token.Declaracoes{
		UsuarioID:   usuario.ID,
		SessaoID:    sessaoDoBanco.ID,
		Fingerprint: sessaoDoBanco.FingerprintHash,
	}, s.agora())
	if err != nil {
		return SessaoAberta{}, err
	}
	return SessaoAberta{
		AccessToken:      accessToken,
		ExpiraEmSegundos: int(s.emissor.Validade().Seconds()),
		Refresh:          refresh,
		Fingerprint:      fingerprint,
		Usuario:          usuario,
	}, nil
}

// Renovar troca o refresh e emite outro token de acesso (RN-012). O refresh anterior que
// reaparece indica que alguém copiou o cookie: a sessão é encerrada e a pessoa é avisada.
func (s *Servico) Renovar(ctx context.Context, refresh, fingerprint string, origem Origem) (SessaoAberta, error) {
	if refresh == "" || fingerprint == "" {
		return SessaoAberta{}, domain.ErrNaoAutenticado
	}
	refreshHash := s.cofre.Resumo(refresh)

	var aberta SessaoAberta
	// O encerramento por reuso precisa do commit: a falha sai depois dele.
	var falha error
	err := s.transacao(ctx, func(r Repositorio) error {
		atual, err := r.BuscarSessaoPorRefresh(ctx, refreshHash)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			falha, err = s.tratarRefreshDesconhecido(ctx, r, refreshHash, fingerprint, origem)
			return err
		}
		if err != nil {
			return err
		}

		agora := s.agora()
		switch {
		case atual.Revogada():
			falha = domain.ErrSessaoRevogada
			return nil
		case atual.Vencida(agora):
			falha = domain.ErrSessaoExpirada
			return nil
		case !s.cofre.ResumoConfere(atual.FingerprintHash, fingerprint):
			// O refresh veio sem o fingerprint do mesmo navegador.
			falha = domain.ErrNaoAutenticado
			return nil
		}

		usuario, err := r.BuscarUsuarioPorID(ctx, atual.UsuarioID)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) || (err == nil && usuario.Status != domain.UsuarioAtivo) {
			falha = domain.ErrSessaoRevogada
			return nil
		}
		if err != nil {
			return err
		}

		novoRefresh, err := credencial.NovoSegredo()
		if err != nil {
			return err
		}
		if err := r.RodarRefresh(ctx, atual.ID, s.cofre.Resumo(novoRefresh), agora, agora.Add(domain.ValidadeDaSessao)); err != nil {
			return err
		}
		aberta, err = s.montarSessaoAberta(atual, usuario, novoRefresh, fingerprint)
		return err
	})
	if err != nil {
		return SessaoAberta{}, err
	}
	if falha != nil {
		return SessaoAberta{}, falha
	}
	return aberta, nil
}

// tratarRefreshDesconhecido decide entre "cookie que não é de sessão nenhuma", "refresh que
// acabou de ser trocado e voltou do mesmo navegador" e "refresh já trocado que reapareceu"
// (RN-012).
func (s *Servico) tratarRefreshDesconhecido(ctx context.Context, r Repositorio, refreshHash, fingerprint string, origem Origem) (falha, err error) {
	roubada, err := r.BuscarSessaoPorRefreshAnterior(ctx, refreshHash)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return domain.ErrNaoAutenticado, nil
	}
	if err != nil {
		return nil, err
	}
	if roubada.Revogada() {
		return domain.ErrSessaoRevogada, nil
	}
	// Logo depois da troca e do mesmo navegador, o mais provável é a resposta da troca não ter
	// chegado: a sessão fica de pé, sem aviso, e só este cookie deixa de valer. A pessoa entra
	// de novo. Quem copiou o cookie e o fingerprint ganha no máximo esses segundos, e o
	// refresh atual segue protegido pela detecção de reuso.
	if s.cofre.ResumoConfere(roubada.FingerprintHash, fingerprint) && roubada.RefreshAnteriorTolerado(s.agora()) {
		slog.InfoContext(ctx, "refresh anterior dentro da tolerância: sessão mantida", "sessao_id", roubada.ID)
		return domain.ErrNaoAutenticado, nil
	}

	if err := r.RevogarSessao(ctx, roubada.ID, domain.RevogadaPorReusoDeRefresh); err != nil {
		return nil, err
	}
	slog.WarnContext(ctx, "reuso de refresh: sessão encerrada", "sessao_id", roubada.ID, "usuario_id", roubada.UsuarioID, "ip", origem.ipComoTexto())

	usuario, err := r.BuscarUsuarioPorID(ctx, roubada.UsuarioID)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return domain.ErrSessaoRevogada, nil
	}
	if err != nil {
		return nil, err
	}
	dados := email.DadosDaSessaoSuspeita{UserAgent: roubada.UserAgent, AbertaEm: roubada.CriadaEm}
	if roubada.IP != nil {
		dados.IP = roubada.IP.String()
	}
	aviso, err := email.SessaoSuspeita(usuario.Nome, usuario.Email, s.appURL, dados)
	if err != nil {
		return nil, err
	}
	if err := r.EnfileirarEmail(ctx, aviso); err != nil {
		return nil, err
	}
	return domain.ErrSessaoRevogada, nil
}

// Sair encerra a sessão dona do refresh (RN-013: só a atual). É idempotente: cookie ausente,
// desconhecido ou de sessão já encerrada não é erro.
func (s *Servico) Sair(ctx context.Context, refresh string) error {
	if refresh == "" {
		return nil
	}
	refreshHash := s.cofre.Resumo(refresh)
	return s.transacao(ctx, func(r Repositorio) error {
		atual, err := r.BuscarSessaoPorRefresh(ctx, refreshHash)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return nil
		}
		if err != nil {
			return err
		}
		return r.RevogarSessao(ctx, atual.ID, domain.RevogadaPorLogout)
	})
}

// Autenticar é a conferência de toda requisição com token (RN-011): assinatura e validade do
// token, fingerprint do cookie, sessão ativa no banco e usuário ativo. O papel sai do banco
// nesta mesma consulta (RN-014).
func (s *Servico) Autenticar(ctx context.Context, accessToken, fingerprint string) (sessao.Atual, error) {
	declaracoes, err := s.emissor.Validar(accessToken, s.agora())
	if errors.Is(err, token.ErrExpirado) {
		return sessao.Atual{}, domain.ErrSessaoExpirada
	}
	if err != nil {
		return sessao.Atual{}, domain.ErrNaoAutenticado
	}
	// Token copiado sem o cookie do navegador de origem não serve.
	if fingerprint == "" || !s.cofre.ResumoConfere(declaracoes.Fingerprint, fingerprint) {
		return sessao.Atual{}, domain.ErrNaoAutenticado
	}

	doBanco, err := s.leitura.BuscarSessaoPorID(ctx, declaracoes.SessaoID)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return sessao.Atual{}, domain.ErrNaoAutenticado
	}
	if err != nil {
		return sessao.Atual{}, err
	}
	switch {
	case doBanco.UsuarioID != declaracoes.UsuarioID || doBanco.FingerprintHash != declaracoes.Fingerprint:
		return sessao.Atual{}, domain.ErrNaoAutenticado
	case doBanco.Revogada():
		return sessao.Atual{}, domain.ErrSessaoRevogada
	case doBanco.Vencida(s.agora()):
		return sessao.Atual{}, domain.ErrSessaoExpirada
	}

	usuario, err := s.leitura.BuscarUsuarioPorID(ctx, doBanco.UsuarioID)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return sessao.Atual{}, domain.ErrSessaoRevogada
	}
	if err != nil {
		return sessao.Atual{}, err
	}
	if usuario.Status != domain.UsuarioAtivo {
		return sessao.Atual{}, domain.ErrSessaoRevogada
	}

	return sessao.Atual{
		SessaoID:          doBanco.ID,
		UsuarioID:         usuario.ID,
		Papel:             usuario.Papel,
		AbertaPorCodigoEm: doBanco.AbertaPorCodigoEm,
	}, nil
}

// UsuarioDaSessao devolve os dados de quem está autenticado.
func (s *Servico) UsuarioDaSessao(ctx context.Context, atual sessao.Atual) (domain.Usuario, error) {
	return s.leitura.BuscarUsuarioPorID(ctx, atual.UsuarioID)
}

// TrocarSenha define a senha nova. A atual é dispensada na conta sem senha (RN-010) e nos 15
// minutos depois de entrar com código (RN-009). Encerra todas as outras sessões (RN-013).
func (s *Servico) TrocarSenha(ctx context.Context, atual sessao.Atual, senhaAtual, novaSenha string) (domain.Usuario, error) {
	if err := domain.ValidarSenha(novaSenha); err != nil {
		return domain.Usuario{}, err
	}
	// O hash fica fora da transação: ele é demorado, e a trava de linha não espera por ele.
	hashNovo, err := s.cofre.HashSenha(novaSenha)
	if err != nil {
		return domain.Usuario{}, err
	}

	var usuario domain.Usuario
	var falha error
	err = s.transacao(ctx, func(r Repositorio) error {
		var err error
		if usuario, err = r.BuscarUsuarioPorID(ctx, atual.UsuarioID); err != nil {
			return err
		}
		doBanco, err := r.BuscarSessaoPorID(ctx, atual.SessaoID)
		if err != nil {
			return err
		}

		motivo := domain.RevogadaPorSenhaAlterada
		switch {
		case !usuario.TemSenha():
		case doBanco.PodeTrocarSenhaSemAtual(s.agora()):
			motivo = domain.RevogadaPorSenhaRedefinida
		default:
			confere, _, err := s.cofre.ConferirSenha(usuario.SenhaHash, senhaAtual)
			if err != nil {
				return err
			}
			if !confere {
				falha = domain.ErrSenhaAtualIncorreta
				return nil
			}
		}

		if err := r.DefinirSenha(ctx, usuario.ID, hashNovo); err != nil {
			return err
		}
		// A janela de RN-009 vale para uma troca.
		if err := r.EncerrarJanelaDeCodigo(ctx, doBanco.ID); err != nil {
			return err
		}
		encerradas, err := r.RevogarOutrasSessoes(ctx, usuario.ID, doBanco.ID, motivo)
		if err != nil {
			return err
		}
		slog.InfoContext(ctx, "senha trocada", "usuario_id", usuario.ID, "outras_sessoes_encerradas", encerradas)
		usuario.SenhaHash = hashNovo
		return nil
	})
	if err != nil {
		return domain.Usuario{}, err
	}
	if falha != nil {
		return domain.Usuario{}, falha
	}
	return usuario, nil
}

// limitar corta o texto em `maximo` caracteres, sem partir um caractere no meio.
func limitar(texto string, maximo int) string {
	caracteres := []rune(texto)
	if len(caracteres) <= maximo {
		return texto
	}
	return string(caracteres[:maximo])
}
