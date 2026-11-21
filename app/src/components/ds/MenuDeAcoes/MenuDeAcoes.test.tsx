import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MenuDeAcoes } from './MenuDeAcoes';

function montar(onDesativar = vi.fn(), onExcluir = vi.fn()) {
  const { container } = render(
    <div style={{ overflow: 'auto' }}>
      <MenuDeAcoes
        rotulo="Mais ações para NATAL15"
        titulo="Ações de NATAL15"
        itens={[
          { rotulo: 'Desativar', onSelect: onDesativar },
          { rotulo: 'Excluir…', onSelect: onExcluir, perigo: true, separadorAntes: true },
        ]}
      />
    </div>,
  );
  return { container, onDesativar, onExcluir };
}

describe('MenuDeAcoes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('abre fora do contêiner com overflow, para a tabela não cortar o menu', async () => {
    const user = userEvent.setup();
    const { container } = montar();
    await user.click(screen.getByRole('button', { name: 'Mais ações para NATAL15' }));
    const menu = screen.getByRole('menu', { name: 'Ações de NATAL15' });
    expect(container.contains(menu)).toBe(false);
    expect(document.body.contains(menu)).toBe(true);
  });

  it('teclado: foco no primeiro item, setas andam, Esc fecha e devolve o foco ao botão', async () => {
    const user = userEvent.setup();
    montar();
    const botao = screen.getByRole('button', { name: 'Mais ações para NATAL15' });
    await user.click(botao);
    expect(screen.getByRole('menuitem', { name: 'Desativar' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Excluir…' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(botao).toHaveFocus();
  });

  it('escolher um item fecha o menu e chama a ação', async () => {
    const user = userEvent.setup();
    const { onExcluir } = montar();
    await user.click(screen.getByRole('button', { name: 'Mais ações para NATAL15' }));
    await user.click(screen.getByRole('menuitem', { name: 'Excluir…' }));
    expect(onExcluir).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('abre para cima quando não cabe embaixo', async () => {
    const user = userEvent.setup();
    montar();
    const botao = screen.getByRole('button', { name: 'Mais ações para NATAL15' });
    // Botão encostado no fim da tela e um menu de 120px: embaixo não cabe.
    vi.spyOn(botao, 'getBoundingClientRect').mockReturnValue({ top: window.innerHeight - 40, bottom: window.innerHeight - 4, right: 500 } as DOMRect);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120);
    await user.click(botao);
    expect(screen.getByRole('menu').style.top).toBe(`${window.innerHeight - 40 - 4 - 120}px`);
  });
});
