import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useCart } from '@/features/cart/store';
import { produtoDeTeste } from './handlers/catalogo';
import { atrasarPedidoDeTeste, mudarStatusDeTeste, PEDIDO_DA_ANA, pedidosCriados, postarPedidoDeTeste, semTextoDeTeste } from './handlers/pedidos';
import { renderApp } from './renderApp';

const linkDaAna = `/pedido/${PEDIDO_DA_ANA.id}?token=${PEDIDO_DA_ANA.token}`;

describe('pedido (módulo 7.1)', () => {
  it('pelo link do e-mail, o cliente corrige o texto até a impressão começar (RN-075, RN-078)', async () => {
    const user = userEvent.setup();
    renderApp(linkDaAna);
    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' })).toBeInTheDocument();
    expect(screen.getByText('#0013')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Corrigir texto de HTTP\/1.1 200 OK/ }));
    const campo = screen.getByLabelText('Texto da placa');
    await user.clear(campo);
    await user.type(campo, 'Location: /escritorio');
    await user.click(screen.getByRole('button', { name: 'Salvar texto' }));
    expect(await screen.findByText(/Location: \/escritorio/, { selector: 'span' })).toBeInTheDocument();
  });

  it('sem texto digitado, o cliente personaliza o item até a impressão (RN-075)', async () => {
    const user = userEvent.setup();
    semTextoDeTeste(PEDIDO_DA_ANA.id);
    renderApp(linkDaAna);
    expect(await screen.findByText(/texto: padrão da placa/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Personalizar texto de HTTP\/1.1 200 OK/ }));
    await user.type(screen.getByLabelText('Texto da placa'), 'Location: /quarto');
    await user.click(screen.getByRole('button', { name: 'Salvar texto' }));
    expect(await screen.findByText(/Location: \/quarto/, { selector: 'span' })).toBeInTheDocument();
  });

  it('em impressão, a correção some (RN-075)', async () => {
    mudarStatusDeTeste(PEDIDO_DA_ANA.id, 'IMPRIMINDO');
    renderApp(linkDaAna);
    await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' });
    expect(screen.queryByRole('button', { name: /Corrigir texto/ })).not.toBeInTheDocument();
    const andamento = screen.getByRole('heading', { name: 'O que acontece agora' }).parentElement!;
    expect(within(andamento).getByText('Imprimindo').closest('li')).toHaveAttribute('aria-current', 'step');
  });

  it('o cliente vê a previsão de envio e, atrasado, a marcação (RN-077, PN-056)', async () => {
    const { unmount } = renderApp(linkDaAna);
    expect(await screen.findByText('Envio previsto até 18/11/2026')).toBeInTheDocument();
    expect(screen.queryByText('Atrasado')).not.toBeInTheDocument();
    unmount();

    atrasarPedidoDeTeste(PEDIDO_DA_ANA.id);
    renderApp(linkDaAna);
    expect(await screen.findByText('Atrasado')).toBeInTheDocument();
  });

  it('postado, o cliente vê o código de rastreio com o link e os eventos (RN-163)', async () => {
    postarPedidoDeTeste(PEDIDO_DA_ANA.id);
    renderApp(linkDaAna);
    expect(await screen.findByRole('link', { name: 'PY65024198BR' })).toHaveAttribute('href', 'https://www.melhorrastreio.com.br/rastreio/PY65024198BR');
    expect(screen.getByText(/Postado · 24\/11/)).toBeInTheDocument();
  });

  it('sem o token, o pedido não existe (RN-078)', async () => {
    renderApp(`/pedido/${PEDIDO_DA_ANA.id}`);
    expect(await screen.findByText(/dev\/null/)).toBeInTheDocument();
  });

  it('clique duplo em finalizar vira um pedido só (RN-079)', async () => {
    const user = userEvent.setup();
    const p = produtoDeTeste('http-200-ok');
    useCart.getState().add({
      productId: p.id,
      slug: p.slug,
      title: p.titulo,
      typeLabel: p.tipo_rotulo,
      paletteId: 'deep',
      optionId: p.opcoes[0]!.id,
      sizeLabel: p.opcoes[0]!.nome,
      materialId: 'pla',
      unitPriceCents: 9990,
      baseLines: p.linhas_previa,
      productionDays: 5,
    });
    renderApp('/checkout');
    await user.type(await screen.findByLabelText('Nome completo'), 'Bruno Alves');
    await user.type(screen.getByLabelText('E-mail'), 'bruno@exemplo.com');
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    await user.click(await screen.findByRole('radio', { name: /Retirar/ }));

    const finalizar = screen.getByRole('button', { name: 'Finalizar compra' });
    await user.dblClick(finalizar);
    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' })).toBeInTheDocument();
    await waitFor(() => expect(pedidosCriados()).toBe(1));
  });
});
