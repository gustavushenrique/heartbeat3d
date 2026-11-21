import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { entrarComoAdmin } from './handlers/acesso';
import { renderApp } from './renderApp';

describe('admin · financeiro', () => {
  // As telas do admin exigem o papel (RN-014).
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('faturamento: indicadores, gráfico, mais vendidos e troca de período', async () => {
    const user = userEvent.setup();
    renderApp('/admin/faturamento');
    await screen.findByRole('heading', { level: 1, name: 'Faturamento' });
    const kpis = await screen.findByRole('list', { name: 'Indicadores do período' });
    for (const k of ['Faturamento', 'Pedidos', 'Ticket médio', 'Lucro estimado']) expect(within(kpis).getByText(k)).toBeInTheDocument();
    const apoio = screen.getByRole('list', { name: 'Indicadores de apoio' });
    for (const k of ['Peças vendidas', 'Custo estimado', 'Compras de filamento']) expect(within(apoio).getByText(k)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Faturamento de R\$.*Melhor dia/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mais vendidos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '30 dias', current: true })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: '90 dias' }));
    expect(await screen.findByRole('heading', { name: 'Faturamento por semana' })).toBeInTheDocument();
    // Os campos de data acompanham o atalho escolhido.
    const hoje = new Date();
    const inicio = new Date(hoje);
    inicio.setDate(hoje.getDate() - 89);
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(screen.getByLabelText('De')).toHaveValue(ymd(inicio).split('-').reverse().join('/'));
    expect(screen.getByLabelText('Até')).toHaveValue(ymd(hoje).split('-').reverse().join('/'));
  });

  it('estoque: mostra o que comprar, registra compra e pesagem', async () => {
    const user = userEvent.setup();
    renderApp('/admin/estoque');
    await screen.findByRole('heading', { level: 1, name: 'Estoque e compras' });
    const verde = await screen.findByRole('listitem', { name: /Verde PLA: Comprar agora/ });
    expect(within(verde).getByText(/comprar/)).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: /Preto PLA: Comprar em breve/ })).toBeInTheDocument();

    // compra de 2 kg de verde PLA tira do "comprar agora"
    const form = screen.getByRole('form', { name: 'Registrar compra' });
    await user.selectOptions(within(form).getByLabelText('Cor'), 'verde');
    await user.clear(within(form).getByLabelText('Rolos'));
    await user.type(within(form).getByLabelText('Rolos'), '2');
    await user.type(within(form).getByLabelText('Valor total (R$)'), '199,80');
    await user.click(within(form).getByRole('button', { name: 'Registrar compra' }));
    expect(await within(screen.getByRole('list', { name: 'Avisos' })).findByText(/Compra registrada: 2 × 1 kg de Verde/)).toBeInTheDocument();
    expect(await screen.findByRole('listitem', { name: /Verde PLA: OK/ })).toBeInTheDocument();

    // pesagem
    const preto = screen.getByRole('listitem', { name: /Preto PETG/ });
    await user.click(within(preto).getByRole('button', { name: /Pesei os rolos/ }));
    await user.type(within(preto).getByLabelText(/Quantos gramas sobraram/), '0');
    await user.click(within(preto).getByRole('button', { name: 'Salvar' }));
    expect(await within(screen.getByRole('list', { name: 'Avisos' })).findByText(/Saldo de Preto PETG atualizado para 0 g/)).toBeInTheDocument();
    expect(await screen.findByRole('listitem', { name: /Preto PETG: Comprar (agora|em breve)/ })).toBeInTheDocument();
  });

  it('calculadora: recalcula na hora e salva os parâmetros', async () => {
    const user = userEvent.setup();
    renderApp('/admin/calculadora');
    await screen.findByRole('heading', { level: 1, name: 'Calculadora de preço' });
    const grams = await screen.findByLabelText('Filamento usado');
    const priceEl = () => screen.getByText('Preço sugerido').parentElement!.querySelector('span:nth-of-type(2)')!.textContent;
    const before = priceEl();
    await user.clear(grams);
    await user.type(grams, '300');
    expect(priceEl()).not.toBe(before);

    const margin = screen.getByLabelText('Margem desejada');
    await user.clear(margin);
    await user.type(margin, '95');
    expect(screen.getByRole('alert')).toHaveTextContent('Precisa ser menos de 100%');
    expect(screen.getByRole('button', { name: 'Salvar como padrão' })).toBeDisabled();
    await user.clear(margin);
    await user.type(margin, '40');
    await user.click(screen.getByRole('button', { name: 'Salvar como padrão' }));
    expect(await screen.findByText('Parâmetros salvos como padrão.')).toBeInTheDocument();
  });
});
