import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { obterKit } from '@/api/endpoints';
import { describe, expect, it } from 'vitest';
import { useCart } from '@/features/cart/store';
import { entrarComoAdmin } from './handlers/acesso';
import { mudarStatusDeTeste } from './handlers/pedidos';
import { renderApp } from './renderApp';

describe('personalidade da loja', () => {
  it('home mostra a fila agora, o prazo base e os kits (RN-091, RN-092)', async () => {
    // Um dos pedidos de exemplo já está na impressora; o outro espera na fila.
    mudarStatusDeTeste('019e0000-0000-7000-8000-000000009012', 'IMPRIMINDO');
    renderApp('/');
    const band = await screen.findByRole('region', { name: 'Na fila agora' });
    expect(within(band).getByText(/imprimindo:/)).toBeInTheDocument();
    expect(band).toHaveTextContent('Placa de porta · deep → Uberlândia/MG');
    // 2 peças na fila, 6 por dia: o prazo base (3) mais 1 dia.
    expect(band).toHaveTextContent('2 na fila');
    expect(band).toHaveTextContent('prazo atual: 4 dias úteis');
    expect(screen.getByText('Produção em 3 dias úteis depois da confirmação do pagamento.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Setup do dev júnior/ })).toBeInTheDocument();
  });

  it('kit vai ao carrinho como uma linha e fecha pedido com o preço de kit', async () => {
    const user = userEvent.setup();
    renderApp('/kit/setup-do-dev-junior');
    expect(await screen.findByRole('heading', { level: 1, name: 'Setup do dev júnior' })).toBeInTheDocument();
    expect(screen.getByText(/economize/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Adicionar/ }));
    await user.click(await screen.findByRole('link', { name: 'Ver carrinho' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Carrinho' })).toBeInTheDocument();
    const items = useCart.getState().items;
    const kit = await obterKit('setup-do-dev-junior');
    expect(items).toHaveLength(1);
    expect(items[0]?.kitId).toBe(kit.id);
    expect(items[0]?.unitPriceCents).toBe(kit.preco_centavos);
  });

  it('produto em breve troca o botão de compra por "me avise"', async () => {
    const user = userEvent.setup();
    renderApp('/produto/tampa-de-webcam');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tampa de webcam' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar ao carrinho' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('E-mail para o aviso'), 'carla@exemplo.com');
    await user.click(screen.getByRole('button', { name: 'Me avise quando sair' }));
    expect(await screen.findByText(/Combinado: avisamos em/)).toBeInTheDocument();
  });

  it('ver na minha porta abre e fecha o modal', async () => {
    const user = userEvent.setup();
    renderApp('/produto/http-200-ok');
    await user.click(await screen.findByRole('button', { name: /Ver na minha porta/ }));
    expect(screen.getByRole('dialog', { name: 'Ver na minha porta' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('changelog: lista versões e a inscrição devolve o cupom', async () => {
    const user = userEvent.setup();
    renderApp('/changelog');
    expect(await screen.findByText('v1.4.0')).toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Receber o changelog por e-mail' });
    await user.type(within(form).getByLabelText('Seu e-mail'), 'bruno@exemplo.com');
    await user.click(within(form).getByLabelText(/Quero receber/));
    await user.click(within(form).getByRole('button', { name: 'Assinar o changelog' }));
    expect(await screen.findByText('CHANGELOG10')).toBeInTheDocument();
  });

  it('newsletter exige consentimento', async () => {
    const user = userEvent.setup();
    renderApp('/changelog');
    const form = await screen.findByRole('form', { name: 'Receber o changelog por e-mail' });
    await user.type(within(form).getByLabelText('Seu e-mail'), 'bruno@exemplo.com');
    await user.click(within(form).getByRole('button', { name: 'Assinar o changelog' }));
    await waitFor(() => expect(within(form).getByLabelText('Seu e-mail')).toBeInTheDocument());
    expect(screen.queryByText('CHANGELOG10')).not.toBeInTheDocument();
    expect(await within(form).findByText(/consentimento|marque|aceite|autoriz/i)).toBeInTheDocument();
  });

  it('empresas: valida e envia o pedido de orçamento, que aparece no admin', async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp('/empresas');
    expect(await screen.findByRole('heading', { level: 1, name: 'Placas e brindes para empresas' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enviar pedido de orçamento' }));
    expect(await screen.findAllByText(/obrigat|Informe|Conte/i)).not.toHaveLength(0);

    await user.click(screen.getByRole('radio', { name: /Placas de sala de reunião/ }));
    await user.type(screen.getByLabelText('Empresa'), 'Acme Software');
    await user.type(screen.getByLabelText('Seu nome'), 'Rafael Lima');
    await user.type(screen.getByLabelText('E-mail'), 'rafael@acme.dev');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.clear(screen.getByLabelText('Quantidade de peças'));
    await user.type(screen.getByLabelText('Quantidade de peças'), '8');
    await user.type(screen.getByLabelText(/Conte o que imagina/), 'Placas para 8 salas com nomes de protocolos.');
    await user.click(screen.getByRole('button', { name: 'Enviar pedido de orçamento' }));
    expect(await screen.findByRole('heading', { level: 1, name: /Pedido de orçamento #\d+ recebido/ })).toBeInTheDocument();
    unmount();

    entrarComoAdmin();
    renderApp('/admin/orcamentos');
    expect(await screen.findByText('Acme Software')).toBeInTheDocument();
    const select = screen.getAllByRole('combobox', { name: /Status do orçamento/ })[0]!;
    await user.selectOptions(select, 'em_contato');
    await waitFor(() => expect(select).toHaveValue('em_contato'));
    expect(screen.getByRole('heading', { name: 'Lista de espera' })).toBeInTheDocument();
  });

  it('checkout com presente soma o embrulho e marca o pedido', async () => {
    const user = userEvent.setup();
    renderApp('/produto/http-200-ok');
    await user.click(await screen.findByRole('button', { name: 'Adicionar ao carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ver carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ir para o checkout' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Finalizar compra' })).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Sim, é presente/));
    await user.type(screen.getByLabelText(/Mensagem no cartão/), 'Parabéns, Lucas!');
    await user.click(screen.getByLabelText(/Embrulho de presente/));
    expect(screen.getAllByText('Embrulho de presente').length).toBeGreaterThan(0);

    await user.type(screen.getByLabelText('Nome completo'), 'Ana Souza');
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    await screen.findByRole('radio', { name: /PAC/ });
    await user.type(screen.getByLabelText('Rua'), 'Rua dos Testes');
    await user.type(screen.getByLabelText('Número'), '42');
    await user.type(screen.getByLabelText('Bairro'), 'Centro');
    await user.type(screen.getByLabelText('Cidade'), 'Uberlândia');
    await user.selectOptions(screen.getByLabelText('Estado'), 'MG');
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' })).toBeInTheDocument();
    expect(screen.getByText(/Parabéns, Lucas!/)).toBeInTheDocument();
  });

  it('terminal: Ctrl+K abre, busca e navega', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/');
    await screen.findByRole('heading', { level: 1 });
    await user.keyboard('{Control>}k{/Control}');
    const input = await screen.findByRole('combobox', { name: 'Comando ou busca' });
    await user.type(input, 'cd kits');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { level: 1, name: 'Kits prontos para presentear' })).toBeInTheDocument();
    expect(location.pathname).toBe('/kits');
  });

  it('terminal: "tema escuro" troca o tema', async () => {
    const user = userEvent.setup();
    renderApp('/');
    await screen.findByRole('heading', { level: 1 });
    await user.keyboard('{Control>}k{/Control}');
    await user.type(await screen.findByRole('combobox', { name: 'Comando ou busca' }), 'tema');
    await user.click(screen.getByRole('option', { name: /tema escuro/ }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
