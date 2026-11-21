import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CampoDeData } from './CampoDeData';
import { lerTexto, mascararData, semanasDoMes, somarMeses } from './datas';

function Controlado({ inicial = '', min, max, onChange = vi.fn() }: { inicial?: string; min?: string; max?: string; onChange?: (v: string) => void }) {
  const [v, setV] = useState(inicial);
  return (
    <>
      <CampoDeData
        label="Começa em"
        value={v}
        min={min}
        max={max}
        onChange={(x) => {
          setV(x);
          onChange(x);
        }}
      />
      <output aria-label="valor">{v}</output>
    </>
  );
}

const valor = () => screen.getByLabelText('valor').textContent;

describe('datas do calendário', () => {
  it('máscara, leitura e meses sem passar por new Date("…")', () => {
    expect(mascararData('21112026')).toBe('21/11/2026');
    expect(mascararData('2111')).toBe('21/11');
    expect(lerTexto('31/02/2026')).toBeNull();
    expect(lerTexto('29/02/2028')).toBe('2028-02-29');
    expect(somarMeses({ ano: 2026, mes: 1, dia: 31 }, 1)).toEqual({ ano: 2026, mes: 2, dia: 28 });
    // Novembro de 2026 começa num domingo: a grade abre no dia 1.
    expect(semanasDoMes(2026, 11)[0]![0]).toEqual({ ano: 2026, mes: 11, dia: 1 });
  });
});

describe('CampoDeData', () => {
  afterEach(() => vi.restoreAllMocks());

  it('digitar a data completa muda o valor; incompleta volta ao valor anterior ao sair', async () => {
    const user = userEvent.setup();
    render(<Controlado inicial="2026-11-21" />);
    const campo = screen.getByLabelText('Começa em');
    expect(campo).toHaveValue('21/11/2026');

    await user.clear(campo);
    await user.type(campo, '05122026');
    expect(campo).toHaveValue('05/12/2026');
    expect(valor()).toBe('2026-12-05');

    await user.clear(campo);
    expect(valor()).toBe('');
    await user.type(campo, '0512');
    await user.tab();
    expect(campo).toHaveValue('');
  });

  it('o calendário abre no mês da data, escolhe com o teclado e devolve o foco', async () => {
    const user = userEvent.setup();
    render(<Controlado inicial="2026-11-21" />);
    const botao = screen.getByRole('button', { name: /Escolher no calendário/ });
    await user.click(botao);

    expect(screen.getByRole('dialog', { name: 'Escolher data' })).toBeInTheDocument();
    expect(screen.getByRole('grid', { name: 'novembro de 2026' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^21 de novembro de 2026/ })).toHaveFocus();

    await user.keyboard('{ArrowRight}{ArrowDown}');
    expect(screen.getByRole('button', { name: /^29 de novembro de 2026/ })).toHaveFocus();
    await user.keyboard('{PageDown}');
    expect(screen.getByRole('grid', { name: 'dezembro de 2026' })).toBeInTheDocument();
    await user.keyboard('{Enter}');

    expect(valor()).toBe('2026-12-29');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(botao).toHaveFocus();
  });

  it('dias fora do limite não são escolhidos, e Esc fecha sem mudar', async () => {
    const user = userEvent.setup();
    render(<Controlado inicial="2026-11-21" min="2026-11-10" />);
    await user.click(screen.getByRole('button', { name: /Escolher no calendário/ }));
    const bloqueado = screen.getByRole('button', { name: /^5 de novembro de 2026/ });
    expect(bloqueado).toHaveAttribute('aria-disabled', 'true');
    await user.click(bloqueado);
    expect(valor()).toBe('2026-11-21');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o calendário abre alinhado pela direita do campo, embaixo do ícone', async () => {
    const user = userEvent.setup();
    render(<Controlado inicial="2026-11-21" />);
    const campo = screen.getByLabelText('Começa em').parentElement!;
    vi.spyOn(campo, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 144, left: 400, right: 584 } as DOMRect);
    await user.click(screen.getByRole('button', { name: /Escolher no calendário/ }));
    const painel = screen.getByRole('dialog', { name: 'Escolher data' });
    // 584 (direita do campo) − 304 (largura do calendário).
    expect(painel.style.left).toBe('280px');
    expect(painel.style.top).toBe('148px');
  });

  it('"Limpar" deixa o campo vazio', async () => {
    const user = userEvent.setup();
    render(<Controlado inicial="2026-11-21" />);
    await user.click(screen.getByRole('button', { name: /Escolher no calendário/ }));
    await user.click(screen.getByRole('button', { name: 'Limpar' }));
    expect(valor()).toBe('');
    expect(screen.getByLabelText('Começa em')).toHaveValue('');
  });
});
