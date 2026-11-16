import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import * as api from '@/api/endpoints';
import { requisitosDaSenha, senhaAtendeAPolitica } from '@/features/account/senha';
import { renovarSessao, restaurarSessao, SESSION_FLAG, useSession } from '@/features/account/session';
import { server } from '@/mocks/server';
import { codigoEnviadoPara, codigoFoiEnviadoPara, definirPapel, definirRefresh, entrarComo, entrarComoAdmin, fecharJanelaDeCodigo, SENHA_DE_TESTE, vencerTokens } from './handlers/acesso';
import { renderApp } from './renderApp';

const outroCodigo = (certo: string) => (certo === '000000' ? '000001' : '000000');

describe('política de senha (RN-002), espelho do servidor', () => {
  it('marca cada requisito e lista os mesmos itens que a API devolve', () => {
    expect(requisitosDaSenha('').map((r) => r.rotulo)).toEqual(['pelo menos 8 caracteres', 'letra maiúscula', 'letra minúscula', 'número', 'caractere especial']);
    expect(requisitosDaSenha('abc').filter((r) => r.atendido).map((r) => r.id)).toEqual(['minuscula']);
    expect(senhaAtendeAPolitica('Senha@Forte1')).toBe(true);
    expect(senhaAtendeAPolitica('Senha Forte1')).toBe(true); // espaço conta como especial
    expect(senhaAtendeAPolitica('SenhaForte1')).toBe(false);
    expect(senhaAtendeAPolitica('Çenha@Forté1')).toBe(true);
    expect(senhaAtendeAPolitica(`Ab1!${'a'.repeat(124)}`)).toBe(true); // 128
    expect(senhaAtendeAPolitica(`Ab1!${'a'.repeat(125)}`)).toBe(false); // 129
  });
});

describe('criar conta em duas etapas (RN-004)', () => {
  it('lista os requisitos da senha, pede o código e só então entra', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/conta/cadastro');
    await user.type(await screen.findByLabelText('Nome completo'), 'Lucas Prado');
    await user.type(screen.getByLabelText('E-mail'), 'lucas.novo@exemplo.com');

    // A lista marca cada item conforme a pessoa digita, com texto além do ícone.
    await user.type(screen.getByLabelText('Senha'), 'senha');
    const lista = screen.getByRole('list', { name: 'Requisitos da senha' });
    expect(lista).toHaveTextContent('letra minúscula (atendido)');
    expect(lista).toHaveTextContent('letra maiúscula (falta)');
    expect(lista).toHaveTextContent('pelo menos 8 caracteres (falta)');

    // Senha fraca não sai do navegador: a resposta é imediata.
    await user.click(await screen.findByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('A senha ainda não atende a todos os requisitos.')).toBeInTheDocument();
    expect(codigoFoiEnviadoPara('lucas.novo@exemplo.com')).toBe(false);

    await user.clear(screen.getByLabelText('Senha'));
    await user.type(screen.getByLabelText('Senha'), SENHA_DE_TESTE);
    expect(lista).not.toHaveTextContent('(falta)');
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));

    expect(await screen.findByRole('heading', { name: 'Digite o código' })).toBeInTheDocument();
    expect(screen.getByText('lucas.novo@exemplo.com')).toBeInTheDocument();
    expect(useSession.getState().token).toBeNull(); // ainda não está logado
    // RN-005: o reenvio só libera depois de 60 segundos, com a contagem na tela.
    expect(screen.getByRole('button', { name: /mande um código novo em \d+ s/ })).toBeDisabled();

    const codigo = codigoEnviadoPara('lucas.novo@exemplo.com');
    await user.type(screen.getByLabelText('Código de 6 dígitos'), outroCodigo(codigo));
    expect(await screen.findByText(/Código incorreto/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Código de 6 dígitos'), codigo);

    expect(await screen.findByRole('heading', { level: 1, name: 'Oi, Lucas' })).toBeInTheDocument();
    expect(location.pathname).toBe('/conta');
    expect(screen.getByRole('link', { name: /Oi, Lucas/ })).toBeInTheDocument(); // header
  });

  it('senha fraca recusada pelo servidor aparece no campo da senha', async () => {
    const user = userEvent.setup();
    // O servidor decide (RN-150): mesmo que o front deixasse passar, a recusa volta no campo.
    server.use(
      http.post('/api/v1/auth/cadastro', () =>
        HttpResponse.json({ success: false, message: 'A senha não atende aos requisitos', data: { campos: { senha: 'Falta: caractere especial' } }, error: 'ERR_SENHA_FRACA' }, { status: 422 }),
      ),
    );
    renderApp('/conta/cadastro');
    await user.type(await screen.findByLabelText('Nome completo'), 'Lucas Prado');
    await user.type(screen.getByLabelText('E-mail'), 'lucas.novo@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), SENHA_DE_TESTE);
    await user.click(await screen.findByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Falta: caractere especial')).toBeInTheDocument();
    expect(screen.getByLabelText('Senha')).toHaveAttribute('aria-invalid', 'true');
  });

  it('e-mail que já tem conta vê a mesma tela de código (RN-006)', async () => {
    const user = userEvent.setup();
    renderApp('/conta/cadastro');
    await user.type(await screen.findByLabelText('Nome completo'), 'Ana Souza');
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), SENHA_DE_TESTE);
    await user.click(await screen.findByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByRole('heading', { name: 'Digite o código' })).toBeInTheDocument();
  });

  it('código morto por tentativas oferece pedir outro', async () => {
    const user = userEvent.setup();
    renderApp('/conta/esqueci');
    await user.type(await screen.findByLabelText('E-mail cadastrado'), 'ana@exemplo.com');
    await user.click(await screen.findByRole('button', { name: 'Enviar código' }));
    await screen.findByRole('heading', { name: 'Digite o código' });
    const errado = outroCodigo(codigoEnviadoPara('ana@exemplo.com'));

    for (let i = 0; i < 4; i++) {
      await user.type(screen.getByLabelText('Código de 6 dígitos'), errado);
      await screen.findByText(/Código incorreto/);
      await waitFor(() => expect(screen.getByLabelText('Código de 6 dígitos')).toHaveValue(''));
    }
    await user.type(screen.getByLabelText('Código de 6 dígitos'), errado);
    expect(await screen.findByText(/não vale mais/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pedir outro código/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar' })).not.toBeInTheDocument();
  });
});

describe('entrar e recuperar a senha', () => {
  it('esqueci a senha com e-mail que não existe mostra a mesma tela (RN-006)', async () => {
    const user = userEvent.setup();
    renderApp('/conta/esqueci');
    await user.type(await screen.findByLabelText('E-mail cadastrado'), 'ninguem@exemplo.com');
    await user.click(await screen.findByRole('button', { name: 'Enviar código' }));
    expect(await screen.findByRole('heading', { name: 'Digite o código' })).toBeInTheDocument();
    expect(codigoFoiEnviadoPara('ninguem@exemplo.com')).toBe(false);
  });

  it('verificação humana recusada pelo servidor aparece no formulário (RN-158)', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('/api/v1/auth/login', () =>
        HttpResponse.json({ success: false, message: 'Não conseguimos confirmar que você é uma pessoa. Tente de novo', data: null, error: 'ERR_VERIFICACAO_HUMANA' }, { status: 422 }),
      ),
    );
    renderApp('/conta/entrar');
    await user.type(await screen.findByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), SENHA_DE_TESTE);
    await user.click(await screen.findByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('confirmar que você é uma pessoa');
  });

  it('o login manda o token do Turnstile e não guarda o token de acesso no navegador', async () => {
    const user = userEvent.setup();
    let corpo: Record<string, unknown> = {};
    server.events.on('request:start', async ({ request }) => {
      if (request.url.endsWith('/api/v1/auth/login')) corpo = (await request.clone().json()) as Record<string, unknown>;
    });
    renderApp('/conta/entrar');
    await user.type(await screen.findByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), SENHA_DE_TESTE);
    await user.click(await screen.findByRole('button', { name: 'Entrar' }));
    await screen.findByRole('heading', { level: 1, name: 'Oi, Ana' });
    server.events.removeAllListeners();

    expect(corpo.turnstile_token).toBe('token-de-teste');
    const token = useSession.getState().token!;
    expect(token).toBeTruthy();
    // PT-032: o token vive só em memória. No armazenamento fica uma marca sem segredo.
    expect(JSON.stringify({ ...localStorage })).not.toContain(token);
    expect(localStorage.getItem(SESSION_FLAG)).toBe('1');
  });

  it('trocar a senha fora da janela do código pede a senha atual (RN-009)', async () => {
    const user = userEvent.setup();
    entrarComo('ana@exemplo.com');
    fecharJanelaDeCodigo('ana@exemplo.com');
    renderApp('/conta/nova-senha');
    // O título da tela também se chama "Nova senha": o seletor escolhe o campo.
    await user.type(await screen.findByLabelText('Nova senha', { selector: 'input' }), 'Outra#Senha2');
    await user.type(screen.getByLabelText('Repita a senha'), 'Outra#Senha2');
    expect(screen.queryByLabelText('Senha atual')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));

    expect(await screen.findByLabelText('Senha atual')).toBeInTheDocument();
    expect(screen.getByText('Para trocar a senha agora, informe a senha atual.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Senha atual'), SENHA_DE_TESTE);
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    expect(await screen.findByText('Senha alterada.')).toBeInTheDocument();
  });
});

describe('sessão em memória com renovação (RN-011, RN-012)', () => {
  it('ao abrir o app, quem tem a marca recupera a sessão pelo refresh', async () => {
    localStorage.setItem(SESSION_FLAG, '1');
    definirRefresh('ana@exemplo.com');
    await act(() => restaurarSessao());
    expect(useSession.getState().status).toBe('autenticado');
    expect(useSession.getState().firstName).toBe('Ana');
  });

  it('quem nunca entrou não gera chamada de refresh', async () => {
    let chamadas = 0;
    server.use(http.post('/api/v1/auth/refresh', () => (chamadas++, HttpResponse.json({}, { status: 500 }))));
    await restaurarSessao();
    expect(chamadas).toBe(0);
    expect(useSession.getState().status).toBe('anonimo');
  });

  it('refresh recusado derruba a sessão e apaga a marca', async () => {
    localStorage.setItem(SESSION_FLAG, '1');
    definirRefresh(null);
    await act(() => restaurarSessao());
    expect(useSession.getState().status).toBe('anonimo');
    expect(localStorage.getItem(SESSION_FLAG)).toBeNull();
  });

  it('falha de rede no refresh não encerra a sessão guardada no cookie', async () => {
    localStorage.setItem(SESSION_FLAG, '1');
    server.use(http.post('/api/v1/auth/refresh', () => HttpResponse.error()));
    await act(() => restaurarSessao());
    expect(useSession.getState().status).toBe('anonimo');
    expect(localStorage.getItem(SESSION_FLAG)).toBe('1'); // a próxima abertura tenta de novo
  });

  it('token de acesso vencido: renova uma vez e repete a requisição', async () => {
    entrarComoAdmin();
    const antigo = useSession.getState().token;
    vencerTokens();
    let recusas = 0;
    server.use(
      http.get('/api/v1/admin/sessao', ({ request }) => {
        if (request.headers.get('Authorization') !== `Bearer ${antigo}`) return undefined; // token novo: segue para o simulador
        recusas++;
        return HttpResponse.json({ success: false, message: 'Sua sessão expirou. Entre de novo', data: null, error: 'ERR_SESSAO_EXPIRADA' }, { status: 401 });
      }),
    );

    await expect(api.conferirSessaoDeAdmin()).resolves.toHaveProperty('papel', 'ADMIN');
    expect(recusas).toBe(1);
    expect(useSession.getState().token).not.toBe(antigo);
  });

  it('sessão encerrada no servidor derruba a sessão local', async () => {
    entrarComo('ana@exemplo.com');
    server.use(http.get('/api/v1/admin/sessao', () => HttpResponse.json({ success: false, message: 'Sua sessão foi encerrada. Entre de novo', data: null, error: 'ERR_SESSAO_REVOGADA' }, { status: 401 })));
    await expect(api.conferirSessaoDeAdmin()).rejects.toHaveProperty('code', 'ERR_SESSAO_REVOGADA');
    expect(useSession.getState().token).toBeNull();
  });

  it('duas renovações ao mesmo tempo viram uma requisição só', async () => {
    entrarComo('ana@exemplo.com');
    let chamadas = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/api/v1/auth/refresh')) chamadas++;
    });
    const [a, b] = await Promise.all([renovarSessao(), renovarSessao()]);
    server.events.removeAllListeners();
    expect([a, b]).toEqual([true, true]);
    expect(chamadas).toBe(1);
  });

  it('sair encerra a sessão no servidor e volta deslogado', async () => {
    const user = userEvent.setup();
    entrarComo('ana@exemplo.com');
    renderApp('/conta');
    await user.click(await screen.findByRole('button', { name: 'Sair' }));
    await waitFor(() => expect(useSession.getState().token).toBeNull());
    expect(localStorage.getItem(SESSION_FLAG)).toBeNull();
    // O cookie de refresh foi apagado: abrir de novo não recupera nada.
    await expect(renovarSessao()).resolves.toBe(false);
  });
});

describe('proteção do /admin (RN-014)', () => {
  it('deslogado vai para o login e volta para o admin depois de entrar', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/admin/pedidos');
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
    expect(location.search).toContain(encodeURIComponent('/admin/pedidos'));

    await user.type(screen.getByLabelText('E-mail'), 'carla@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), SENHA_DE_TESTE);
    await user.click(await screen.findByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pedidos' })).toBeInTheDocument();
    expect(location.pathname).toBe('/admin/pedidos');
  });

  it('cliente não entra', async () => {
    entrarComo('ana@exemplo.com');
    renderApp('/admin/pedidos');
    expect(await screen.findByRole('heading', { name: 'Você não tem permissão para acessar esta área' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('quem perde o papel é recusado na tela seguinte, com o mesmo token', async () => {
    const user = userEvent.setup();
    entrarComoAdmin();
    renderApp('/admin/pedidos');
    await screen.findByRole('heading', { level: 1, name: 'Pedidos' });

    definirPapel('carla@exemplo.com', 'CLIENTE');
    await user.click(screen.getByRole('link', { name: 'Suporte' }));
    expect(await screen.findByRole('heading', { name: 'Você não tem permissão para acessar esta área' })).toBeInTheDocument();
    expect(useSession.getState().usuario?.papel).toBe('CLIENTE');
  });
});
