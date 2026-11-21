import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from './renderApp';

describe('fluxo de compra (MSW)', () => {
  it('produto → carrinho → checkout → confirmação', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/produto/http-200-ok');

    expect(await screen.findByRole('heading', { level: 1, name: 'HTTP/1.1 200 OK' })).toBeInTheDocument();

    // Placa de porta: Build Passing não aparece
    expect(await screen.findByRole('radio', { name: /Deep Blue/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /Build Passing/ })).not.toBeInTheDocument();
    expect(screen.getByText('Onde vai ficar?')).toBeInTheDocument();
    // acabamento fixo do modelo, aplicado na prévia
    expect(screen.getByText('Texturizada', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /HTTP\/1.1 200 OK/ })[0]).toHaveAttribute('data-texture', 'texturizada');

    await user.click(screen.getByRole('radio', { name: /Dark Mode/ }));
    await user.click(screen.getByRole('radio', { name: /PLA · área interna/ }));
    await user.type(screen.getByLabelText('Última linha (opcional)'), 'Location: /quarto');
    expect(screen.getByRole('img', { name: /Location: \/quarto/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Adicionar ao carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ver carrinho' }));

    // Carrinho
    expect(await screen.findByRole('heading', { level: 1, name: 'Carrinho' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Carrinho, 1 item' })).toBeInTheDocument();
    expect(screen.getByText('Location: /quarto', { selector: 'code' })).toBeInTheDocument();
    expect(screen.getByText('Dark Mode · 24 × 12 cm · PLA · Texturizada')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aumentar' }));
    expect(screen.getByRole('link', { name: 'Carrinho, 2 itens' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Ir para o checkout' }));

    // Checkout
    expect(await screen.findByRole('heading', { level: 1, name: 'Finalizar compra' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nome completo'), 'Ana Souza');
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));

    expect(await screen.findByRole('radio', { name: /PAC/ })).toBeChecked();
    await user.type(screen.getByLabelText('Rua'), 'Rua dos Testes');
    await user.type(screen.getByLabelText('Número'), '42');
    await user.type(screen.getByLabelText('Bairro'), 'Centro');
    await user.type(screen.getByLabelText('Cidade'), 'Uberlândia');
    await user.selectOptions(screen.getByLabelText('Estado'), 'MG');

    // RN-165: com texto personalizado, o pedido só sai com a conferência.
    expect(screen.getByText('Location: /quarto', { selector: 'code' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));
    expect(await screen.findByText('Marque que conferiu o texto para finalizar.')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Conferi o texto e está como eu quero'));
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));

    // Confirmação: o token na URL deixa quem comprou sem conta ver o pedido (RN-078).
    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' })).toBeInTheDocument();
    expect(location.pathname).toMatch(/^\/pedido\/[0-9a-f-]{36}$/);
    expect(location.search).toMatch(/^\?token=/);
    expect(screen.getByText('#0001')).toBeInTheDocument();
    expect(screen.getAllByText('ana@exemplo.com').length).toBeGreaterThan(0);
    // comprou sem conta: avisa que a conta foi criada e oferece criar senha
    expect(screen.getByRole('link', { name: 'Criar senha' })).toHaveAttribute('href', '/conta/esqueci?email=ana%40exemplo.com');
    const timeline = screen.getByRole('heading', { name: 'O que acontece agora' }).parentElement!;
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(5);
    // O Pix de verdade entra com o pagamento (módulo 8); até lá, o pedido aguarda.
    expect(screen.getByText('A produção começa assim que o pagamento for confirmado.')).toBeInTheDocument();
  });

  it('checkout mostra erros de validação', async () => {
    const user = userEvent.setup();
    renderApp('/produto/http-200-ok');
    await user.click(await screen.findByRole('button', { name: 'Adicionar ao carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ver carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ir para o checkout' }));
    await screen.findByRole('heading', { level: 1, name: 'Finalizar compra' });

    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '11111111111');
    await user.type(screen.getByLabelText('CEP'), '123');
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));

    expect(await screen.findByText('CPF inválido. Confira os números.')).toBeInTheDocument();
    expect(screen.getByText('Informe seu nome completo.')).toBeInTheDocument();
    expect(screen.getByText('CEP inválido: são 8 números.')).toBeInTheDocument();
    expect(screen.getByLabelText('CPF (para a nota fiscal)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('home mostra uma seção por categoria', async () => {
    renderApp('/');
    for (const t of ['Placas decorativas', 'Placas personalizáveis', 'Chaveiros personalizados', 'Escritório e produtividade', 'Setup gamer', 'Utilidades do dia a dia']) {
      expect(await screen.findByRole('heading', { level: 2, name: t })).toBeInTheDocument();
    }
    expect(await screen.findByRole('link', { name: /Ver todos \(11\) de Escritório/ })).toHaveAttribute('href', '/categoria/escritorio');
    expect(screen.getByRole('link', { name: /Começar a montar/ })).toHaveAttribute('href', '/monte-sua-placa');
  });

  it('página de categoria filtra por tipo pela URL (decoração → mesa)', async () => {
    renderApp('/categoria/decoracao?tipo=mesa');
    await screen.findByText('Developer', { selector: 'h2' });
    expect(screen.queryByText('HTTP/1.1 200 OK', { selector: 'h2' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mesa', current: true })).toBeInTheDocument();
  });

  it('produto específico: abre na opção Padrão e troca para Premium', async () => {
    const user = userEvent.setup();
    renderApp('/produto/suporte-de-headset');
    expect(await screen.findByRole('heading', { level: 1, name: 'Suporte de headset' })).toBeInTheDocument();
    expect(screen.queryByText('Acabamento')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Padrão/ })).toBeChecked();
    expect(screen.getByText('Mais escolhido')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Premium/ }));
    await user.click(screen.getByRole('button', { name: 'Adicionar ao carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ver carrinho' }));
    expect(await screen.findByText('Premium · Dark Mode · PLA')).toBeInTheDocument();
  });

  it('carrinho vazio e 404', async () => {
    renderApp('/carrinho');
    expect(await screen.findByText('cart.length === 0')).toBeInTheDocument();
    renderApp('/produto/nao-existe');
    expect(await screen.findByText('HTTP/1.1 404 Not Found', { selector: 'code' })).toBeInTheDocument();
  });

  it('página de componentes renderiza', async () => {
    renderApp('/dev/componentes');
    expect(await screen.findByRole('radio', { name: /Build Passing/ })).toBeInTheDocument();
  });
});
