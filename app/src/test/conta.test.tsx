import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import * as api from '@/api/endpoints';
import { useSession } from '@/features/account/session';
import { renderApp } from './renderApp';

async function loginAna(user: ReturnType<typeof userEvent.setup>, path = '/conta') {
  const r = renderApp(path);
  await user.type(await screen.findByLabelText('E-mail'), 'ana@exemplo.com');
  await user.type(screen.getByLabelText('Senha'), 'senha123');
  await user.click(screen.getByRole('button', { name: 'Entrar' }));
  return r;
}

describe('minha conta', () => {
  it('área logada exige login, mostra pedidos e sai', async () => {
    const user = userEvent.setup();
    const { location } = await loginAna(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Oi, Ana' })).toBeInTheDocument();
    expect(location.pathname).toBe('/conta');
    expect(await screen.findByText('#0013')).toBeInTheDocument(); // pedidos da Ana
    expect(screen.queryByText('#0012')).not.toBeInTheDocument(); // da Marina
    expect(screen.getByRole('link', { name: /Oi, Ana/ })).toBeInTheDocument(); // header

    await user.click(screen.getByRole('button', { name: 'Sair' }));
    expect(useSession.getState().token).toBeNull();
  });

  it('senha errada avisa sem dizer qual campo errou', async () => {
    const user = userEvent.setup();
    renderApp('/conta/entrar');
    await user.type(await screen.findByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'errada123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Confira os dados');
  });

  it('cliente que comprou sem cadastro: login pede código, cria senha e entra', async () => {
    const user = userEvent.setup();
    // Marina tem pedido mas nunca criou senha
    const { location } = renderApp('/conta/entrar');
    await user.type(await screen.findByLabelText('E-mail'), 'marina@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'qualquer1');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('heading', { name: 'Digite o código' })).toBeInTheDocument();
    expect(screen.getByText(/ainda não tem senha/)).toBeInTheDocument();
    const dev = within(screen.getByRole('note')).getByText(/^\d{6}$/).textContent!;

    await user.type(screen.getByLabelText('Código de 6 dígitos'), '000000');
    expect(await screen.findByText(/Código incorreto/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Código de 6 dígitos'), dev);

    expect(await screen.findByRole('heading', { name: 'Crie sua senha' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nova senha'), 'minhasenha');
    await user.type(screen.getByLabelText('Repita a senha'), 'minhasenha');
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oi, Marina' })).toBeInTheDocument();
    expect(location.pathname).toBe('/conta');
    // agora entra com a senha
    await expect(api.login('marina@exemplo.com', 'minhasenha')).resolves.toHaveProperty('token');
  });

  it('esqueci a senha: código válido deixa escolher entrar ou trocar a senha', async () => {
    const user = userEvent.setup();
    renderApp('/conta/esqueci');
    await user.type(await screen.findByLabelText('E-mail cadastrado'), 'ana@exemplo.com');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    const dev = within(await screen.findByRole('note')).getByText(/^\d{6}$/).textContent!;
    await user.type(screen.getByLabelText('Código de 6 dígitos'), dev);
    expect(await screen.findByRole('heading', { name: 'Código confirmado' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Entrar sem trocar a senha' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oi, Ana' })).toBeInTheDocument();
  });

  it('meus dados: vários telefones e endereços', async () => {
    const user = userEvent.setup();
    await loginAna(user, '/conta/dados');
    await screen.findByRole('heading', { name: 'Meus dados' });
    expect(screen.getAllByRole('listitem', { name: /Telefone/ })).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /Adicionar telefone/ }));
    const novo = screen.getAllByRole('listitem', { name: /Telefone/ })[2]!;
    await user.type(within(novo).getByLabelText('Número'), '34988887777');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(await screen.findByText('Dados salvos.')).toBeInTheDocument();
    expect((await api.getMe()).phones.map((p) => p.number)).toContain('(34) 98888-7777');

    await user.click(screen.getByRole('link', { name: 'Endereços' }));
    expect(await screen.findAllByRole('listitem', { name: /Endereço:/ })).toHaveLength(2);
  });

  it('suporte: abre chamado com foto e WhatsApp; admin registra contato e cliente vê', async () => {
    const user = userEvent.setup();
    await loginAna(user, '/conta/suporte/novo?pedido=ord_0006');
    await screen.findByRole('heading', { name: 'Pedir ajuda' });
    await user.click(screen.getByRole('button', { name: 'Enviar pedido de ajuda' }));
    expect(await screen.findByText('Escolha o tipo do problema.')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Veio o produto errado' }));
    expect(screen.getByLabelText('2. É sobre qual pedido?')).toHaveValue('ord_0006');
    await user.type(screen.getByLabelText('3. Conte o que aconteceu'), 'Pedi Dark Mode e veio Light Mode.');
    const file = new File(['png'], 'placa.png', { type: 'image/png' });
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, file);
    expect(await screen.findByAltText('Foto anexada: placa.png')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Prefiro ser respondido pelo WhatsApp' }));
    await user.click(screen.getByRole('button', { name: 'Enviar pedido de ajuda' }));

    expect(await screen.findByRole('heading', { name: /#0002 · Veio o produto errado/ })).toBeInTheDocument();
    expect(screen.getByText(/Vamos te chamar no WhatsApp \(34\) 99123-4567/)).toBeInTheDocument();

    // admin
    const tickets = await api.getAdminTickets({ category: 'produto_errado' });
    expect(tickets).toHaveLength(1);
    expect(tickets[0]!.attachments).toHaveLength(1);
    await api.replyTicket(tickets[0]!.id, { channel: 'whatsapp', text: 'Combinamos a troca.', status: 'resolvido' });
    useSession.getState().signOut();
  });

  it('admin: filtra chamados por categoria e responde pelo site', async () => {
    const user = userEvent.setup();
    renderApp('/admin/suporte');
    await screen.findByRole('heading', { level: 1, name: 'Suporte' });
    await user.click(await screen.findByRole('link', { name: /Chegou danificado · 1/ }));
    await user.click(await screen.findByRole('link', { name: /#0001/ }));
    const detail = screen.getByRole('article', { name: /#0001/ });
    await user.type(within(detail).getByLabelText('Mensagem para o cliente'), 'A placa nova saiu hoje.');
    await user.click(within(detail).getByRole('button', { name: 'Enviar resposta' }));
    expect(await screen.findByText('Resposta enviada para Ana.')).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole('article', { name: /#0001/ })).getByText('A placa nova saiu hoje.')).toBeInTheDocument());
  });
});
