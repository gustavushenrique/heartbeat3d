import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from './renderApp';

describe('mega menu de categorias', () => {
  it('abre no clique, mostra produtos e atalhos, fecha com Esc e devolve o foco', async () => {
    const user = userEvent.setup();
    renderApp('/carrinho');
    const nav = screen.getByRole('navigation', { name: 'Categorias' });
    // As categorias vêm de GET /categorias: o menu aparece quando a API responde.
    const trigger = await within(nav).findByRole('button', { name: /Decoração/ });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    expect(await within(panel).findByRole('link', { name: /Ver todos \(12\)/ })).toHaveAttribute('href', '/categoria/decoracao');
    expect(within(panel).getByRole('link', { name: /Para a mesa/ })).toHaveAttribute('href', '/categoria/decoracao?tipo=mesa');
    expect(within(panel).getByRole('link', { name: /HTTP\/1.1 200 OK/ })).toHaveAttribute('href', '/produto/http-200-ok');

    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();

    // A abertura agendada pelo hover (OPEN_DELAY) não pode reabrir o menu depois do Esc.
    await new Promise((r) => setTimeout(r, 300));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('setas andam entre categorias e o painel fecha ao navegar', async () => {
    const user = userEvent.setup();
    renderApp('/carrinho');
    const nav = screen.getByRole('navigation', { name: 'Categorias' });
    await user.click(await within(nav).findByRole('button', { name: /Escritório/ }));
    await user.keyboard('{ArrowRight}');
    const gamer = within(nav).getByRole('button', { name: /Gamer/ });
    expect(gamer).toHaveFocus();
    expect(gamer).toHaveAttribute('aria-expanded', 'true');

    const panel = document.getElementById(gamer.getAttribute('aria-controls')!)!;
    await user.click(await within(panel).findByRole('link', { name: /Suporte de headset/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Suporte de headset' })).toBeInTheDocument();
    expect(gamer).toHaveAttribute('aria-expanded', 'false');
  });
});
