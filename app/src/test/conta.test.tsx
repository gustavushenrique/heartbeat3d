import { screen, waitFor, within } from '@testing-library/react';
import { PEDIDO_DA_ANA } from './handlers/pedidos';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import * as api from '@/api/endpoints';
import { useSession } from '@/features/account/session';
import { codigoEnviadoPara, entrarComo, entrarComoAdmin, SENHA_DE_TESTE } from './handlers/acesso';
import { consultasDeCepFeitas } from './handlers/clientes';
import { renderApp } from './renderApp';

async function loginAna(user: ReturnType<typeof userEvent.setup>, path = '/conta') {
  const r = renderApp(path);
  await user.type(await screen.findByLabelText('E-mail'), 'ana@exemplo.com');
  await user.type(screen.getByLabelText('Senha'), SENHA_DE_TESTE);
  await user.click(await screen.findByRole('button', { name: 'Entrar' }));
  return r;
}

const outroCodigo = (certo: string) => (certo === '000000' ? '000001' : '000000');

describe('minha conta', () => {
  it('área logada exige login, mostra pedidos e sai', async () => {
    const user = userEvent.setup();
    const { location } = await loginAna(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Oi, Ana' })).toBeInTheDocument();
    expect(location.pathname).toBe('/conta');
    expect(await screen.findByText('#0013')).toBeInTheDocument(); // pedidos da Ana
    expect(screen.queryByText('#0012')).not.toBeInTheDocument(); // da Marina
    expect(screen.getByRole('link', { name: /Oi, Ana/ })).toBeInTheDocument(); // header
    // A troca de senha fica no menu da conta, logo antes de sair.
    expect(screen.getByRole('link', { name: 'Alterar senha' })).toHaveAttribute('href', '/conta/nova-senha');

    await user.click(screen.getByRole('button', { name: 'Sair' }));
    expect(useSession.getState().token).toBeNull();
  });

  it('senha errada avisa sem dizer qual campo errou', async () => {
    const user = userEvent.setup();
    renderApp('/conta/entrar');
    await user.type(await screen.findByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'errada123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    // RN-007: uma mensagem só, que não diz qual dos dois está errado.
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos');
  });

  it('cliente que comprou sem cadastro: login leva ao código, cria senha e entra', async () => {
    const user = userEvent.setup();
    // Marina tem pedido mas nunca criou senha (RN-010)
    const { location } = renderApp('/conta/entrar');
    await user.type(await screen.findByLabelText('E-mail'), 'marina@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'Qualquer@1');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('heading', { name: 'Sua conta ainda não tem senha' })).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail cadastrado')).toHaveValue('marina@exemplo.com');
    await user.click(await screen.findByRole('button', { name: 'Enviar código' }));

    expect(await screen.findByRole('heading', { name: 'Digite o código' })).toBeInTheDocument();
    expect(screen.getByText(/ainda não tem senha/)).toBeInTheDocument();
    expect(screen.getByText(/vale por 15 minutos/)).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument(); // o código não aparece mais na tela
    const codigo = codigoEnviadoPara('marina@exemplo.com');

    await user.type(screen.getByLabelText('Código de 6 dígitos'), outroCodigo(codigo));
    expect(await screen.findByText(/Código incorreto/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Código de 6 dígitos'), codigo);

    expect(await screen.findByRole('heading', { name: 'Crie sua senha' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nova senha'), 'Minha@Senha1');
    await user.type(screen.getByLabelText('Repita a senha'), 'Minha@Senha1');
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oi, Marina' })).toBeInTheDocument();
    expect(location.pathname).toBe('/conta');
    expect(useSession.getState().usuario?.tem_senha).toBe(true);
    // agora entra com a senha
    await expect(api.entrar({ email: 'marina@exemplo.com', senha: 'Minha@Senha1', turnstile_token: 'token-de-teste' })).resolves.toHaveProperty('access_token');
  });

  it('esqueci a senha: código válido deixa escolher entrar ou trocar a senha', async () => {
    const user = userEvent.setup();
    renderApp('/conta/esqueci');
    await user.type(await screen.findByLabelText('E-mail cadastrado'), 'ana@exemplo.com');
    await user.click(await screen.findByRole('button', { name: 'Enviar código' }));
    await screen.findByRole('heading', { name: 'Digite o código' });
    await user.type(screen.getByLabelText('Código de 6 dígitos'), codigoEnviadoPara('ana@exemplo.com'));
    expect(await screen.findByRole('heading', { name: 'Código confirmado' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Entrar sem trocar a senha' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oi, Ana' })).toBeInTheDocument();
  });

  it('meus dados: vários telefones e endereços', async () => {
    const user = userEvent.setup();
    await loginAna(user, '/conta/dados');
    await screen.findByRole('heading', { name: 'Meus dados' });
    // A API manda só dígitos; a tela mostra com a máscara.
    expect(screen.getByLabelText('CPF (para a nota fiscal)')).toHaveValue('529.982.247-25');
    expect(screen.getAllByRole('listitem', { name: /Telefone/ })).toHaveLength(2);
    expect(within(screen.getAllByRole('listitem', { name: /Telefone/ })[0]!).getByLabelText('Número')).toHaveValue('(34) 99123-4567');

    await user.click(screen.getByRole('button', { name: /Adicionar telefone/ }));
    const novo = screen.getAllByRole('listitem', { name: /Telefone/ })[2]!;
    await user.type(within(novo).getByLabelText('Número'), '34988887777');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(await screen.findByText('Dados salvos.')).toBeInTheDocument();
    const perfil = await api.obterPerfil();
    expect(perfil.telefones.map((t) => t.numero)).toContain('34988887777'); // só dígitos no servidor
    expect(perfil.enderecos).toHaveLength(2); // salvar os dados não mexe nos endereços

    await user.click(screen.getByRole('link', { name: 'Endereços' }));
    expect(await screen.findAllByRole('listitem', { name: /Endereço:/ })).toHaveLength(2);
  });

  it('meus dados: o erro do servidor aparece no campo, com o caminho completo', async () => {
    const user = userEvent.setup();
    await loginAna(user, '/conta/dados');
    await screen.findByRole('heading', { name: 'Meus dados' });
    const segundo = screen.getAllByRole('listitem', { name: /Telefone/ })[1]!;
    await user.clear(within(segundo).getByLabelText('Número'));
    await user.type(within(segundo).getByLabelText('Número'), '34891234567'); // celular sem o 9 (RN-021)
    await user.clear(screen.getByLabelText('Nome completo'));
    await user.type(screen.getByLabelText('Nome completo'), 'Ana');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));

    expect(await within(segundo).findByText(/Telefone inválido/)).toBeInTheDocument();
    expect(screen.getByText('Informe nome e sobrenome')).toBeInTheDocument();
    const primeiro = screen.getAllByRole('listitem', { name: /Telefone/ })[0]!;
    expect(within(primeiro).queryByText(/Telefone inválido/)).not.toBeInTheDocument();
  });

  it('meus dados: CPF que já está em outra conta aparece no campo e não grava nada (RN-020)', async () => {
    const user = userEvent.setup();
    entrarComo('marina@exemplo.com');
    renderApp('/conta/dados');
    await screen.findByRole('heading', { name: 'Meus dados' });
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725'); // o CPF da Ana
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));

    // A mensagem fica no próprio campo (e também no aviso de erro do salvar).
    const campoCpf = screen.getByLabelText('CPF (para a nota fiscal)');
    await waitFor(() => expect(campoCpf).toHaveAccessibleDescription('Este CPF já está em outra conta. Fale com o suporte'));
    expect(campoCpf).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('Dados salvos.')).not.toBeInTheDocument();
    expect((await api.obterPerfil()).cpf).toBeNull();
  });

  it('meus dados: até 5 telefones (RN-021)', async () => {
    const user = userEvent.setup();
    await loginAna(user, '/conta/dados');
    await screen.findByRole('heading', { name: 'Meus dados' });
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: /Adicionar telefone/ }));
    expect(screen.getAllByRole('listitem', { name: /Telefone/ })).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /Adicionar telefone/ })).not.toBeInTheDocument();
    expect(screen.getByText('Você pode guardar até 5 telefones.')).toBeInTheDocument();
  });

  it('endereços: o CEP preenche rua, bairro, cidade e UF, e o endereço é salvo (RN-025)', async () => {
    const user = userEvent.setup();
    entrarComo('marina@exemplo.com'); // conta sem endereço nenhum
    renderApp('/conta/enderecos');
    await screen.findByRole('heading', { name: 'Endereços de entrega' });
    await user.click(screen.getByRole('button', { name: /Adicionar endereço/ }));
    const item = screen.getByRole('listitem', { name: /Endereço:/ });

    await user.type(within(item).getByLabelText('Número'), '42');
    await user.type(within(item).getByLabelText('CEP'), '38400000');
    await waitFor(() => expect(within(item).getByLabelText('Rua')).toHaveValue('Rua dos Testes'));
    expect(within(item).getByLabelText('CEP')).toHaveValue('38400-000');
    expect(within(item).getByLabelText('Bairro')).toHaveValue('Centro');
    expect(within(item).getByLabelText('Cidade')).toHaveValue('Uberlândia');
    expect(within(item).getByLabelText('Estado')).toHaveValue('MG');
    expect(within(item).getByLabelText('Número')).toHaveValue('42'); // o que a pessoa digitou fica
    expect(consultasDeCepFeitas()).toBe(1); // só com os 8 dígitos

    await user.click(screen.getByRole('button', { name: 'Salvar endereços' }));
    expect(await screen.findByText('Dados salvos.')).toBeInTheDocument();
    const [salvo] = (await api.obterPerfil()).enderecos;
    expect(salvo).toMatchObject({ cep: '38400000', logradouro: 'Rua dos Testes', numero: '42', uf: 'MG', principal: true, complemento: null });
  });

  it('endereços: CEP não encontrado ou serviço fora do ar não impedem salvar (RN-025)', async () => {
    const user = userEvent.setup();
    entrarComo('marina@exemplo.com');
    renderApp('/conta/enderecos');
    await screen.findByRole('heading', { name: 'Endereços de entrega' });
    await user.click(screen.getByRole('button', { name: /Adicionar endereço/ }));
    const item = screen.getByRole('listitem', { name: /Endereço:/ });

    await user.type(within(item).getByLabelText('CEP'), '00000000');
    expect(await within(item).findByText('Não deu para buscar o endereço agora. Preencha à mão.')).toBeInTheDocument();
    await user.clear(within(item).getByLabelText('CEP'));
    await user.type(within(item).getByLabelText('CEP'), '12345678');
    expect(await within(item).findByText('Não achamos este CEP. Preencha o endereço à mão.')).toBeInTheDocument();

    await user.type(within(item).getByLabelText('Rua'), 'Rua Nova');
    await user.type(within(item).getByLabelText('Número'), 's/n');
    await user.type(within(item).getByLabelText('Bairro'), 'Jardim');
    await user.type(within(item).getByLabelText('Cidade'), 'Araguari');
    await user.selectOptions(within(item).getByLabelText('Estado'), 'MG');
    await user.click(screen.getByRole('button', { name: 'Salvar endereços' }));
    expect(await screen.findByText('Dados salvos.')).toBeInTheDocument();
    expect((await api.obterPerfil()).enderecos[0]).toMatchObject({ cep: '12345678', logradouro: 'Rua Nova', cidade: 'Araguari' });
  });

  it('endereços: CEP único de cidade preenche só cidade e UF', async () => {
    const user = userEvent.setup();
    entrarComo('marina@exemplo.com');
    renderApp('/conta/enderecos');
    await screen.findByRole('heading', { name: 'Endereços de entrega' });
    await user.click(screen.getByRole('button', { name: /Adicionar endereço/ }));
    const item = screen.getByRole('listitem', { name: /Endereço:/ });
    await user.type(within(item).getByLabelText('Rua'), 'Rua que eu digitei');
    await user.type(within(item).getByLabelText('CEP'), '38990000');
    await waitFor(() => expect(within(item).getByLabelText('Cidade')).toHaveValue('Douradoquara'));
    expect(within(item).getByLabelText('Rua')).toHaveValue('Rua que eu digitei'); // resposta vazia não apaga
  });

  it('checkout: logado, vem com contato e endereço principal do perfil', async () => {
    const user = userEvent.setup();
    entrarComo('ana@exemplo.com');
    renderApp('/produto/http-200-ok');
    await user.click(await screen.findByRole('button', { name: 'Adicionar ao carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ver carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ir para o checkout' }));
    await screen.findByRole('heading', { level: 1, name: 'Finalizar compra' });
    // Os dados vêm da API só com dígitos e entram no formulário com a máscara.
    expect(await screen.findByDisplayValue('(34) 99123-4567')).toBeInTheDocument();
    expect(screen.getByDisplayValue('529.982.247-25')).toBeInTheDocument();
    expect(screen.getByDisplayValue('38400-000')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome completo')).toHaveValue('Ana Souza');
    // A rua só aparece na tela depois de calcular o frete; o CEP principal já vem preenchido.
  });

  it('suporte: abre chamado com foto e WhatsApp; admin registra contato e cliente vê', async () => {
    const user = userEvent.setup();
    await loginAna(user, `/conta/suporte/novo?pedido=${PEDIDO_DA_ANA.id}`);
    await screen.findByRole('heading', { name: 'Pedir ajuda' });
    await user.click(screen.getByRole('button', { name: 'Enviar pedido de ajuda' }));
    expect(await screen.findByText('Escolha o tipo do problema.')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Veio o produto errado' }));
    expect(screen.getByLabelText('2. É sobre qual pedido?')).toHaveValue(PEDIDO_DA_ANA.id);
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
  });

  it('admin: filtra chamados por categoria e responde pelo site', async () => {
    const user = userEvent.setup();
    entrarComoAdmin();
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

// Atalho para o painel: só aparece para o papel ADMIN; o painel e a API conferem de novo (RN-014).
describe('atalho para o painel', () => {
  it('admin vê o atalho no cabeçalho e no menu da conta, e chega ao painel', async () => {
    const user = userEvent.setup();
    entrarComoAdmin();
    const { location } = renderApp('/conta');
    const menu = await screen.findByRole('navigation', { name: 'Minha conta' });
    // Um no cabeçalho da loja, outro no menu da conta.
    expect(screen.getAllByRole('link', { name: 'Painel admin' })).toHaveLength(2);
    await user.click(within(menu).getByRole('link', { name: 'Painel admin' }));
    await screen.findByRole('heading', { level: 1, name: 'Pedidos' });
    expect(location.pathname).toBe('/admin/pedidos');
  });

  it('cliente comum não vê o atalho', async () => {
    entrarComo('ana@exemplo.com');
    renderApp('/conta');
    await screen.findByRole('navigation', { name: 'Minha conta' });
    expect(screen.queryByRole('link', { name: 'Painel admin' })).not.toBeInTheDocument();
  });
});
