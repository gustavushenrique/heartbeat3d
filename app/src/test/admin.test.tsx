import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMenuDoAdmin } from '@/features/admin/menu';
import { entrarComoAdmin } from './handlers/acesso';
import { atrasarPedidoDeTeste, contestarPedidoDeTeste, envioConfiguradoDeTeste, imprimirTudoDeTeste, retiradaDeTeste, semSaldoNoMelhorEnvioDeTeste } from './handlers/pedidos';
import { renderApp } from './renderApp';

const MARINA = '019e0000-0000-7000-8000-000000009012';

describe('admin de pedidos (módulo 9.1)', () => {
  // As telas do admin exigem o papel (RN-014).
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('abre na lista de pedidos, com os indicadores e o contador no menu (PT-038)', async () => {
    const { location, container } = renderApp('/admin');
    await screen.findByRole('heading', { level: 1, name: 'Pedidos' });
    expect(location.pathname).toBe('/admin/pedidos');
    expect(container.querySelector('svg[viewBox="0 0 1440 900"]')).toBeNull(); // sem MarbleBackground

    expect(await screen.findByRole('link', { name: '#0013' })).toBeInTheDocument();
    const kpis = within(screen.getByRole('list', { name: 'Indicadores' }));
    expect(kpis.getByText('A produzir').parentElement!.parentElement).toHaveTextContent('2');
    expect(kpis.getByText('Atrasados').parentElement!.parentElement).toHaveTextContent('0');
    // Os dois pedidos de exemplo estão na fila: o menu avisa, com o número no nome do link.
    const menu = screen.getByRole('navigation', { name: 'Admin' });
    expect(await within(menu).findByRole('link', { name: 'Pedidos 2 a produzir' })).toBeInTheDocument();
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

  it('filtra os atrasados pela URL e o menu conta à parte (RN-077)', async () => {
    atrasarPedidoDeTeste(MARINA);
    renderApp('/admin/pedidos?atrasado=true');
    expect(await screen.findByRole('link', { name: '#0012' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '#0013' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atrasados 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByRole('table')).getByText('Atrasado')).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'Admin' });
    expect(await within(menu).findByRole('link', { name: 'Pedidos 2 a produzir 1 atrasado' })).toBeInTheDocument();
  });

  it('o detalhe mostra o que só o admin vê, marca a peça impressa e volta para a mesma lista (RN-179)', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/admin/pedidos?busca=ana');
    await user.click(await screen.findByRole('link', { name: '#0013' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido #0013' })).toBeInTheDocument();
    expect(screen.getByText('529.982.247-25')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '(34) 99123-4567' })).toHaveAttribute('href', 'https://wa.me/5534991234567');

    // Não há botão de iniciar: a primeira peça impressa leva o pedido a "Imprimindo" (RN-179).
    expect(screen.queryByRole('button', { name: 'Iniciar impressão' })).not.toBeInTheDocument();
    expect(screen.getByText('faltam 1 peça')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Impressa · HTTP/1.1 200 OK' }));
    expect(await screen.findByText('tudo impresso')).toBeInTheDocument();
    // Na impressora, o admin não cancela mais (RN-077); com tudo impresso, a etiqueta fica liberada.
    expect(await screen.findByRole('button', { name: 'Gerar etiqueta…' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar pedido…' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: '← Pedidos' }));
    await screen.findByRole('heading', { level: 1, name: 'Pedidos' });
    expect(location.search).toBe('?busca=ana');
  });

  it('cancela pelo admin com o motivo (RN-087)', async () => {
    const user = userEvent.setup();
    renderApp(`/admin/pedidos/${MARINA}`);
    await user.click(await screen.findByRole('button', { name: 'Cancelar pedido…' }));
    const dialogo = screen.getByRole('dialog', { name: 'Cancelar o pedido #0012?' });
    await user.type(within(dialogo).getByLabelText('Motivo (vai no e-mail)'), 'Filamento da cor esgotado');
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar pedido' }));
    expect(await screen.findByText('Pedido cancelado')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Nova previsão' })).not.toBeInTheDocument();
  });

  it('a nova previsão tira o pedido do atraso (RN-077)', async () => {
    const user = userEvent.setup();
    atrasarPedidoDeTeste(MARINA);
    renderApp(`/admin/pedidos/${MARINA}`);
    await screen.findByRole('heading', { level: 1, name: 'Pedido #0012' });
    expect(screen.getByText('Atrasado')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nova previsão' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nova previsão de envio' });
    await user.type(within(dialogo).getByLabelText('Motivo (opcional, vai no e-mail)'), 'Impressora em manutenção');
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar previsão' }));
    expect(await screen.findByText('Nova previsão registrada')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Atrasado')).not.toBeInTheDocument());
  });

  it('estorna o que resta e recusa o valor acima do pago (RN-083)', async () => {
    const user = userEvent.setup();
    renderApp(`/admin/pedidos/${MARINA}`);
    await user.click(await screen.findByRole('button', { name: 'Estornar…' }));
    const dialogo = screen.getByRole('dialog', { name: 'Estornar o pedido #0012' });
    const valor = within(dialogo).getByLabelText('Valor a devolver');
    await user.clear(valor);
    await user.type(valor, '200');
    await user.click(within(dialogo).getByRole('button', { name: /^Estornar R\$\s200,00$/ }));
    expect(await within(dialogo).findByText('O estorno passa do que foi pago. Ainda cabe devolver R$ 122,80')).toBeInTheDocument();

    await user.click(within(dialogo).getByRole('button', { name: /^Tudo/ }));
    await user.type(within(dialogo).getByLabelText('Motivo'), 'Placa chegou quebrada');
    await user.click(within(dialogo).getByRole('button', { name: /^Estornar R\$\s122,80$/ }));
    expect(await screen.findByText('Estorno registrado')).toBeInTheDocument();
    expect(await screen.findByText('Placa chegou quebrada')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Estornar…' })).not.toBeInTheDocument());
  });
});

describe('envio no admin (módulo 9.2)', () => {
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('gera a etiqueta escolhendo a caixa e o peso, e mostra o rastreio e o PDF (RN-162, RN-177)', async () => {
    const user = userEvent.setup();
    envioConfiguradoDeTeste();
    imprimirTudoDeTeste(MARINA);
    renderApp(`/admin/pedidos/${MARINA}`);
    await user.click(await screen.findByRole('button', { name: 'Gerar etiqueta…' }));
    const dialogo = screen.getByRole('dialog', { name: 'Etiqueta do pedido #0012' });
    expect(await within(dialogo).findByText(/os itens somam 460 g/)).toBeInTheDocument();
    await user.selectOptions(await within(dialogo).findByLabelText('Caixa'), 'Caixa P · 251 × 50 × 160 mm');
    await user.type(within(dialogo).getByLabelText('Peso do conteúdo'), '480');
    expect(within(dialogo).getByText('600 g')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Gerar etiqueta' }));

    expect(await screen.findByText('Etiqueta gerada')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'PY65024198BR' })).toHaveAttribute('href', 'https://www.melhorrastreio.com.br/rastreio/PY65024198BR');
    expect(await screen.findByRole('link', { name: 'Imprimir etiqueta' })).toHaveAttribute('href', 'https://sandbox.melhorenvio.com.br/imprimir/teste');
    expect(screen.queryByRole('button', { name: 'Gerar etiqueta…' })).not.toBeInTheDocument();
  });

  it('sem saldo no Melhor Envio, o diálogo explica e o pedido continua impresso (RN-178)', async () => {
    const user = userEvent.setup();
    envioConfiguradoDeTeste();
    semSaldoNoMelhorEnvioDeTeste();
    imprimirTudoDeTeste(MARINA);
    renderApp(`/admin/pedidos/${MARINA}`);
    await user.click(await screen.findByRole('button', { name: 'Gerar etiqueta…' }));
    const dialogo = screen.getByRole('dialog', { name: 'Etiqueta do pedido #0012' });
    await user.selectOptions(await within(dialogo).findByLabelText('Caixa'), 'Caixa P · 251 × 50 × 160 mm');
    await user.type(within(dialogo).getByLabelText('Peso do conteúdo'), '480');
    await user.click(within(dialogo).getByRole('button', { name: 'Gerar etiqueta' }));
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Sem saldo no Melhor Envio');
    expect(screen.getByRole('button', { name: 'Gerar etiqueta…' })).toBeInTheDocument();
  });

  it('pedido de retirada fica pronto sem etiqueta (RN-164)', async () => {
    const user = userEvent.setup();
    retiradaDeTeste(MARINA);
    imprimirTudoDeTeste(MARINA);
    renderApp(`/admin/pedidos/${MARINA}`);
    await user.click(await screen.findByRole('button', { name: 'Pronto para retirada' }));
    expect(await screen.findByText('O cliente recebeu o e-mail para combinar a retirada pelo WhatsApp.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Marcar como entregue' })).toBeInTheDocument();
  });

  it('salva o remetente e cadastra uma embalagem (RN-176, RN-177)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/configuracao');
    await screen.findByRole('heading', { level: 1, name: 'Configurações da loja' });
    expect(await screen.findByText(/a etiqueta não é gerada/)).toBeInTheDocument();
    const remetente = screen.getByRole('region', { name: 'Remetente da etiqueta' });
    const preencher: [string, string][] = [
      ['Nome de quem envia', 'Rafael Lima'],
      ['CPF', '529.982.247-25'],
      ['Telefone com DDD', '34991234567'],
      ['E-mail', 'rafael@exemplo.com'],
      ['CEP', '38400-100'],
      ['Rua', 'Avenida Afonso Pena'],
      ['Número', '100'],
      ['Bairro', 'Centro'],
      ['Cidade', 'Uberlândia'],
    ];
    for (const [rotulo, valor] of preencher) await user.type(within(remetente).getByLabelText(rotulo), valor);
    await user.selectOptions(within(remetente).getByLabelText('UF'), 'MG');
    await user.click(within(remetente).getByRole('button', { name: 'Salvar remetente' }));
    expect(await screen.findByText('Remetente salvo')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/a etiqueta não é gerada/)).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Nova embalagem' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nova embalagem' });
    await user.type(within(dialogo).getByLabelText('Nome'), 'Caixa M');
    await user.type(within(dialogo).getByLabelText('Largura'), '300');
    await user.type(within(dialogo).getByLabelText('Altura'), '100');
    await user.type(within(dialogo).getByLabelText('Profundidade'), '200');
    await user.type(within(dialogo).getByLabelText('Peso da caixa vazia'), '180');
    await user.click(within(dialogo).getByRole('button', { name: 'Cadastrar' }));
    expect(await screen.findByRole('cell', { name: 'Caixa M' })).toBeInTheDocument();
    expect(screen.getByText('300 × 100 × 200 mm')).toBeInTheDocument();
  });
});

describe('produção no admin (entrega 9.3)', () => {
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('a fila de impressão junta os itens em lotes e a peça impressa sai da fila (RN-090, RN-179)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/pedidos');
    await user.click(await screen.findByRole('link', { name: 'Próximo lote' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Fila de impressão' })).toBeInTheDocument();
    // Os dois pedidos de exemplo têm as mesmas cores, acabamento e material: um lote só.
    const lote = await screen.findByRole('region', { name: /^Próximo lote/ });
    expect(within(lote).getByText(/Texturizada · PLA · 2 peças/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 lote · 2 peças por imprimir.');

    await user.click(within(lote).getByRole('button', { name: 'Marcar HTTP/1.1 200 OK do pedido #0012 como impressa' }));
    expect(await screen.findByText('Peça impressa')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 lote · 1 peça por imprimir.'));
    expect(screen.queryByRole('link', { name: '#0012' })).not.toBeInTheDocument();
  });

  it('desmarca a peça enquanto imprime, e a etiqueta espera tudo impresso (RN-179)', async () => {
    const user = userEvent.setup();
    imprimirTudoDeTeste(MARINA);
    renderApp(`/admin/pedidos/${MARINA}`);
    const caixa = await screen.findByRole('checkbox', { name: 'Impressa · HTTP/1.1 200 OK' });
    expect(caixa).toBeChecked();
    expect(screen.getByRole('button', { name: 'Gerar etiqueta…' })).toBeInTheDocument();
    await user.click(caixa);
    expect(await screen.findByText('faltam 1 peça')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gerar etiqueta…' })).not.toBeInTheDocument();
    expect(screen.getByText(/A etiqueta pode ser gerada quando todas as peças/)).toBeInTheDocument();
  });

  it('a contestação do pagamento aparece em destaque no pedido (RN-089)', async () => {
    contestarPedidoDeTeste(MARINA);
    renderApp(`/admin/pedidos/${MARINA}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('Pagamento contestado no gateway. CB-123');
  });

  it('salva a capacidade e o prazo base, e o servidor recusa fora dos limites (RN-091)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/configuracao');
    const producao = await screen.findByRole('region', { name: 'Produção' });
    const capacidade = await within(producao).findByLabelText('Capacidade');
    expect(capacidade).toHaveValue(6);
    await user.clear(capacidade);
    await user.type(capacidade, '900');
    await user.click(within(producao).getByRole('button', { name: 'Salvar produção' }));
    expect(await within(producao).findByText('De 1 a 500 peças por dia')).toBeInTheDocument();

    await user.clear(capacidade);
    await user.type(capacidade, '8');
    const prazo = within(producao).getByLabelText('Prazo base');
    await user.clear(prazo);
    await user.type(prazo, '4');
    await user.click(within(producao).getByRole('button', { name: 'Salvar produção' }));
    expect(await screen.findByText('Produção salva')).toBeInTheDocument();
    expect(screen.getByText('Prazo base de 4 dias úteis, 8 peças por dia.')).toBeInTheDocument();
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

    // Os contadores de "Pedidos" (PT-038) chegam depois e não fazem parte do nome da tela.
    const nomes = (grupo: string) =>
      within(within(menu).getByRole('list', { name: grupo }))
        .getAllByRole('listitem')
        .map((i) => i.textContent?.replace(/\d+ a produzir.*$/, ''));
    // Dentro dos cadastros, o que vem antes: o produto aponta para cor e profissão; o banner, para produto, kit e cupom.
    expect(nomes('Cadastros')).toEqual(['Cores e materiais', 'Profissões', 'Produtos', 'Kits', 'Cupons', 'Banners da home']);
    expect(nomes('Vendas')).toEqual(['Pedidos', 'Orçamentos e espera', 'Suporte', 'Fila de impressão']);
    expect(nomes('Gestão')).toEqual(['Faturamento', 'Estoque e compras', 'Calculadora', 'Configurações da loja']);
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
