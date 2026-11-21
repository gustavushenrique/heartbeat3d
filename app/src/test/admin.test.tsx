import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/mocks/server';
import { useAvisos } from '@/components/Toast';
import { useMenuDoAdmin } from '@/features/admin/menu';
import { entrarComoAdmin } from './handlers/acesso';
import { renderApp } from './renderApp';

const row = (n: string) => screen.getByRole('cell', { name: `#${n}` }).closest('tr')!;

describe('admin de pedidos (MSW)', () => {
  // As telas do admin exigem o papel (RN-014).
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('layout sem mármore, indicadores e lotes por cores + acabamento', async () => {
    const { location, container } = renderApp('/admin');
    await screen.findByRole('heading', { level: 1, name: 'Pedidos' });
    expect(location.pathname).toBe('/admin/pedidos');
    expect(container.querySelector('svg[viewBox="0 0 1440 900"]')).toBeNull(); // sem MarbleBackground
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument();

    await screen.findByRole('cell', { name: '#0013' });
    const kpis = within(screen.getByRole('list', { name: 'Indicadores' }));
    expect(kpis.getByText('A produzir').parentElement!.parentElement).toHaveTextContent('5');
    expect(kpis.getByText('Atrasados').parentElement!.parentElement).toHaveTextContent('1');

    const lote = within(screen.getByRole('complementary', { name: 'Por cores e acabamento' }));
    // Deep Blue texturizada (#0013 #0011) separado de Deep Blue fibra (#0009)
    expect(await lote.findByText('#0013 #0011')).toBeInTheDocument();
    expect(lote.getByText('#0009')).toBeInTheDocument();
  });

  it('recolhe o menu lateral, mantém os nomes acessíveis e lembra a escolha', async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp('/admin/pedidos');
    await screen.findByRole('heading', { level: 1, name: 'Pedidos' });
    const menu = screen.getByRole('navigation', { name: 'Admin' });
    await user.click(within(menu).getByRole('button', { name: 'Recolher menu' }));
    const expandir = within(menu).getByRole('button', { name: 'Expandir menu' });
    expect(expandir).toHaveAttribute('aria-expanded', 'false');
    // Recolhido, o nome sai da vista mas continua sendo o nome do link.
    expect(within(menu).getByRole('link', { name: 'Produtos' })).toBeInTheDocument();

    unmount();
    useMenuDoAdmin.persist.rehydrate();
    renderApp('/admin/pedidos');
    await screen.findByRole('heading', { level: 1, name: 'Pedidos' });
    await user.click(within(screen.getByRole('navigation', { name: 'Admin' })).getByRole('button', { name: 'Expandir menu' }));
    expect(within(screen.getByRole('navigation', { name: 'Admin' })).getByRole('button', { name: 'Recolher menu' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('filtra por status pela URL', async () => {
    renderApp('/admin/pedidos?status=atrasado');
    await screen.findByRole('cell', { name: '#0007' });
    expect(screen.queryByRole('cell', { name: '#0013' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Atrasado · 1', current: true })).toBeInTheDocument();
  });

  it('muda status na hora (otimista) e confirma', async () => {
    let release!: () => void;
    server.use(
      http.patch('*/api/admin/orders/:id/status', async () => {
        await new Promise<void>((r) => (release = r));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp('/admin/pedidos');
    await screen.findByRole('cell', { name: '#0012' });

    await user.selectOptions(screen.getByLabelText('Mudar status do pedido #0012'), 'imprimindo');
    // antes do servidor responder
    expect(within(row('0012')).getByText('Imprimindo', { selector: 'span' })).toBeInTheDocument();
    release();
    await waitFor(() => expect(useAvisos.getState().visiveis.some((t) => t.code === 204 && t.description?.includes('#0012 agora está "Imprimindo"'))).toBe(true));
  });

  it('desfaz a mudança se o servidor recusar', async () => {
    server.use(
      http.patch('*/api/admin/orders/:id/status', async () => {
        await delay(20);
        return HttpResponse.json({ title: 'Erro', status: 500, detail: 'Banco fora do ar' }, { status: 500, headers: { 'Content-Type': 'application/problem+json' } });
      }),
    );
    const user = userEvent.setup();
    renderApp('/admin/pedidos');
    await screen.findByRole('cell', { name: '#0012' });
    await user.selectOptions(screen.getByLabelText('Mudar status do pedido #0012'), 'enviado');
    expect(within(row('0012')).getByText('Enviado', { selector: 'span' })).toBeInTheDocument();
    await waitFor(() => expect(within(row('0012')).getByText('Pago', { selector: 'span' })).toBeInTheDocument());
    expect(await screen.findByText('Não deu para mudar o status do #0012.')).toBeInTheDocument();
  });

  it('Gerar SVG enfileira o job (202)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/pedidos');
    await screen.findByRole('cell', { name: '#0013' });
    await user.click(screen.getByRole('button', { name: 'Gerar SVG do pedido #0013' }));
    const avisos = screen.getByRole('list', { name: 'Avisos' });
    expect(await within(avisos).findByText('SVG na fila de geração')).toBeInTheDocument();
    expect(within(avisos).getByText('202 Accepted')).toBeInTheDocument();
    expect(within(avisos).getByText(/^#0013 · job job_0013_/)).toBeInTheDocument();
    // atrasado/enviado não têm o botão
    expect(screen.queryByRole('button', { name: 'Gerar SVG do pedido #0007' })).not.toBeInTheDocument();
  });
});

describe('menu do admin', () => {
  it('agrupa as telas na ordem da dependência: cadastros, vendas e gestão', async () => {
    entrarComoAdmin();
    renderApp('/admin/produtos');
    const menu = await screen.findByRole('navigation', { name: 'Admin' });
    const grupos = within(menu)
      .getAllByRole('list')
      .map((l) => l.getAttribute('aria-labelledby') && document.getElementById(l.getAttribute('aria-labelledby')!)?.textContent);
    expect(grupos).toEqual(['Cadastros', 'Vendas', 'Gestão']);

    const nomes = (grupo: string) => within(within(menu).getByRole('list', { name: grupo })).getAllByRole('listitem').map((i) => i.textContent);
    // Dentro dos cadastros, o que vem antes: o produto aponta para cor e profissão; o banner, para produto, kit e cupom.
    expect(nomes('Cadastros')).toEqual(['Cores e materiais', 'Profissões', 'Produtos', 'Kits', 'Cupons', 'Banners da home']);
    expect(nomes('Vendas')).toEqual(['Pedidos', 'Orçamentos e espera', 'Suporte', 'Fila de impressãoem breve']);
    expect(nomes('Gestão')).toEqual(['Faturamento', 'Estoque e compras', 'Calculadora']);
    expect(within(menu).getByRole('link', { name: 'Produtos' })).toHaveAttribute('aria-current', 'page');
  });

  it('recolhido, o nome da tela aparece numa etiqueta fora do menu, que pode rolar', async () => {
    const user = userEvent.setup();
    useMenuDoAdmin.setState({ recolhido: true });
    entrarComoAdmin();
    renderApp('/admin/produtos');
    const menu = await screen.findByRole('navigation', { name: 'Admin' });
    // O nome continua no item, para o leitor de tela; a etiqueta é só visual.
    const cupons = within(menu).getByRole('link', { name: 'Cupons' });
    expect(screen.getAllByText('Cupons')).toHaveLength(1);
    await user.hover(cupons);
    const etiquetas = screen.getAllByText('Cupons');
    expect(etiquetas).toHaveLength(2);
    expect(menu).not.toContainElement(etiquetas[1]!);
    await user.unhover(menu);
    expect(screen.getAllByText('Cupons')).toHaveLength(1);
  });

  it('no celular, o menu vira uma faixa e a conta abre pelas iniciais', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('max-width: 879px'),
          media: query,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    );
    entrarComoAdmin();
    renderApp('/admin/produtos');
    const menu = await screen.findByRole('navigation', { name: 'Admin' });
    expect(within(menu).queryByRole('button', { name: /Recolher menu/ })).not.toBeInTheDocument();
    expect(within(menu).getByRole('list', { name: 'Cadastros' })).toBeInTheDocument();
    await user.click(within(menu).getByRole('button', { name: /^Conta de / }));
    const conta = screen.getByRole('menu', { name: 'Sua conta' });
    expect(within(conta).getByRole('menuitem', { name: 'Ver loja' })).toBeInTheDocument();
    await user.click(within(conta).getByRole('menuitem', { name: 'Sair' }));
    expect(await screen.findByText('Você saiu da conta.')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('o rodapé mostra a conta aberta e sai pelo mesmo caminho da loja', async () => {
    const user = userEvent.setup();
    entrarComoAdmin();
    renderApp('/admin/produtos');
    const menu = await screen.findByRole('navigation', { name: 'Admin' });
    expect(within(menu).getByRole('link', { name: 'Ver loja' })).toHaveAttribute('href', '/');
    await user.click(within(menu).getByRole('button', { name: 'Sair' }));
    expect(await screen.findByText('Você saiu da conta.')).toBeInTheDocument();
    // Sai para a home, e não para o login: a tela do admin não pode ver a sessão vazia antes da navegação.
    expect(await screen.findByRole('heading', { level: 1, name: /Seu quarto/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Entrar' })).not.toBeInTheDocument();
  });
});
