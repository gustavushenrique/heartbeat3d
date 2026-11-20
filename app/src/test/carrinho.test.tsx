import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useCart } from '@/features/cart/store';
import type { NewCartItem } from '@/features/cart/rules';
import { produtoDeTeste, tirarProdutoDeVenda } from './handlers/catalogo';
import { adiantarCotacoes } from './handlers/carrinho';
import { renderApp } from './renderApp';

/** A placa de porta do seed, com o preço do navegador de propósito errado: quem vale é o servidor. */
function porta(quantidade = 1, precoNoNavegador = 1): NewCartItem {
  const p = produtoDeTeste('http-200-ok');
  return {
    productId: p.id,
    slug: p.slug,
    title: p.titulo,
    typeLabel: p.tipo_rotulo,
    paletteId: 'deep',
    optionId: p.opcoes[0]!.id,
    sizeLabel: p.opcoes[0]!.nome,
    materialId: 'pla',
    unitPriceCents: precoNoNavegador,
    baseLines: p.linhas_previa,
    productionDays: p.dias_producao,
    quantity: quantidade,
  };
}

function devops(): NewCartItem {
  const p = produtoDeTeste('devops');
  return { ...porta(), productId: p.id, slug: p.slug, title: p.titulo, optionId: p.opcoes[0]!.id, sizeLabel: p.opcoes[0]!.nome };
}

describe('carrinho calculado no servidor (módulo 6)', () => {
  it('o preço vem do servidor, e o item fora de venda fica marcado e fora do total (RN-070, RN-071)', async () => {
    useCart.getState().add(porta());
    useCart.getState().add(devops());
    tirarProdutoDeVenda('devops');
    renderApp('/carrinho');

    // R$ 99,90 é o preço do seed; o R$ 0,01 guardado no navegador não aparece.
    expect((await screen.findAllByText('R$ 99,90')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Este produto não está mais à venda\. Fora do total\./)).toBeInTheDocument();
    const resumo = screen.getByRole('heading', { name: 'Resumo' }).closest('section, aside, div')!;
    expect(within(resumo as HTMLElement).getAllByText('R$ 99,90').length).toBeGreaterThan(0);
  });

  it('a cotação mostra o frete mais barato e quanto falta para o frete grátis (RN-159)', async () => {
    const user = userEvent.setup();
    useCart.getState().add(porta());
    renderApp('/carrinho');
    await user.type(await screen.findByLabelText('Calcular frete'), '38400000');
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('a partir de R$ 22,90')).toBeInTheDocument();
    expect(screen.getByText('Faltam R$ 200,10 para o frete grátis.')).toBeInTheDocument();
  });

  it('a partir de R$ 300,00 a entrega mais barata sai grátis, e a cotação some quando o carrinho muda', async () => {
    const user = userEvent.setup();
    useCart.getState().add(porta(4));
    renderApp('/carrinho');
    await user.type(await screen.findByLabelText('Calcular frete'), '38400000');
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('grátis')).toBeInTheDocument();
    expect(screen.queryByText(/para o frete grátis/)).not.toBeInTheDocument();

    // RN-160: a cotação é dos itens cotados; mudou a quantidade, ela deixa de valer.
    await user.click(screen.getByRole('button', { name: 'Diminuir' }));
    expect(await screen.findByText('informe o CEP')).toBeInTheDocument();
  });

  it('no checkout, cotação vencida é recusada no pedido e pede outra (RN-072)', async () => {
    const user = userEvent.setup();
    useCart.getState().add(porta());
    renderApp('/checkout');
    await user.type(await screen.findByLabelText('Nome completo'), 'Ana Souza');
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    await user.click(await screen.findByRole('radio', { name: /Retirar em Uberlândia/ }));

    adiantarCotacoes(31 * 60_000);
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));
    expect((await screen.findAllByText('A cotação de frete venceu. Calcule o frete de novo.')).length).toBeGreaterThan(0);
  });
});
