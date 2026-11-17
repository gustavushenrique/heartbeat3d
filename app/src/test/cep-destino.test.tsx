import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCart } from '@/features/cart/store';
import { renderApp } from './renderApp';

// Uma linha no carrinho basta para a tela de frete aparecer.
beforeEach(() => {
  useCart.getState().add({
    productId: '019b0000-0000-7000-8000-000000001000',
    slug: 'http-200-ok',
    title: 'HTTP/1.1 200 OK',
    typeLabel: 'Placa de porta',
    paletteId: 'deep',
    optionId: '019b0000-0000-7000-8000-000000005000',
    sizeLabel: '24 × 12 cm · porta',
    materialId: 'pla',
    unitPriceCents: 9990,
    baseLines: ['HTTP/1.1 200 OK'],
    productionDays: 5,
  });
});

describe('para onde vai o pedido (RN-025)', () => {
  it('o carrinho mostra bairro e cidade do CEP calculado, e a linha some ao editar', async () => {
    const user = userEvent.setup();
    renderApp('/carrinho');
    const campo = await screen.findByLabelText('Calcular frete');
    await user.type(campo, '38400000');
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('Centro · Uberlândia/MG')).toBeInTheDocument();
    expect(screen.getByText(/Entrega em/)).toBeInTheDocument();

    await user.type(campo, '1');
    expect(screen.queryByText(/Entrega em/)).not.toBeInTheDocument();
  });

  it('CEP de cidade inteira mostra só a cidade; serviço fora do ar não mostra nada', async () => {
    const user = userEvent.setup();
    renderApp('/carrinho');
    const campo = await screen.findByLabelText('Calcular frete');
    await user.type(campo, '38990000');
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('Douradoquara/MG')).toBeInTheDocument();

    await user.clear(campo);
    await user.type(campo, '00000000');
    await user.click(screen.getByRole('button', { name: 'OK' }));
    // O simulador de CEP responde 503 para este CEP, e o mock de frete o recusa: a tela mostra o
    // aviso do frete, e a linha de destino não aparece.
    expect(await within(screen.getByRole('list', { name: 'Avisos' })).findByText('CEP não encontrado')).toBeInTheDocument();
    expect(screen.queryByText(/Entrega em/)).not.toBeInTheDocument();
  });

  it('no checkout, a linha aparece junto das opções de frete', async () => {
    const user = userEvent.setup();
    renderApp('/checkout');
    await user.type(await screen.findByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    expect(await screen.findByText('Centro · Uberlândia/MG')).toBeInTheDocument();
  });
});
