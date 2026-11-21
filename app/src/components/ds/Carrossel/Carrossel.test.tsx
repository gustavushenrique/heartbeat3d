import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Carrossel } from './Carrossel';

const slides = ['Black Friday', 'Kits', 'Montador'].map((rotulo) => ({ id: rotulo, rotulo, conteudo: <p>{rotulo}</p> }));

const atual = () => screen.getByRole('button', { name: /Ir para o destaque/, current: true });
const passar = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function comMenosMovimento(ligado: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: ligado && query.includes('reduce'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

describe('Carrossel (RN-174)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('passa sozinho a cada 6 segundos e volta ao primeiro depois do último', () => {
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
    passar(6000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 2: Kits');
    passar(12000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
  });

  it('o botão de pausa para a passagem, e o mesmo botão volta a passar', () => {
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pausar os destaques' }));
    passar(20000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar a passar os destaques' }));
    passar(6000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 2: Kits');
  });

  it('para enquanto o foco está nele', () => {
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    fireEvent.focus(screen.getByRole('button', { name: 'Próximo destaque' }));
    passar(20000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
  });

  it('com menos movimento pedido pelo sistema, começa parado', () => {
    comMenosMovimento(true);
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    expect(screen.getByRole('button', { name: 'Voltar a passar os destaques' })).toBeInTheDocument();
    passar(20000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
  });

  it('setas e pontos levam ao slide, e só o atual fica visível para o leitor de tela', () => {
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    fireEvent.click(screen.getByRole('button', { name: 'Destaque anterior' }));
    expect(atual()).toHaveAccessibleName('Ir para o destaque 3: Montador');
    fireEvent.click(screen.getByRole('button', { name: 'Ir para o destaque 2: Kits' }));
    expect(screen.getByRole('group', { name: '2 de 3: Kits' })).toBeVisible();
    expect(screen.queryByRole('group', { name: '1 de 3: Black Friday' })).not.toBeInTheDocument();
  });

  it('um slide só não tem controles', () => {
    render(<Carrossel rotulo="Destaques" slides={slides.slice(0, 1)} />);
    expect(screen.getByText('Black Friday')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
