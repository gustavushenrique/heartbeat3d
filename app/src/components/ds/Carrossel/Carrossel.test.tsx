import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Carrossel } from './Carrossel';

const slides = ['Black Friday', 'Kits', 'Montador'].map((rotulo) => ({ id: rotulo, rotulo, conteudo: <p>{rotulo}</p> }));

const atual = () => screen.getByRole('button', { name: /Ir para o destaque/, current: true });
const passar = (ms: number) => act(() => vi.advanceTimersByTime(ms));

/**
 * O jsdom não tem `PointerEvent`: o evento sai sem `pointerType`, e o carrossel só pausa com mouse.
 * O React monta o `onPointerEnter` a partir do `pointerover`, então é esse que se dispara.
 */
function mouseEntra(el: Element) {
  const evento = new MouseEvent('pointerover', { bubbles: true });
  Object.defineProperty(evento, 'pointerType', { value: 'mouse' });
  fireEvent(el, evento);
}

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
    // Um passo por slide: cada troca agenda a próxima depois da renderização.
    passar(6000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 3: Montador');
    passar(6000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
  });

  it('não tem botão de pausa na web (RN-174)', () => {
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    expect(screen.queryByRole('button', { name: /Pausar|Voltar a passar/ })).not.toBeInTheDocument();
  });

  it('para enquanto o foco está nele', () => {
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    fireEvent.focus(screen.getByRole('button', { name: 'Próximo destaque' }));
    passar(20000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
  });

  it('com o mouse em cima, congela o tempo e retoma de onde parou ao sair', () => {
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    const carrossel = screen.getByRole('region', { name: 'Destaques' });
    passar(4000);
    mouseEntra(carrossel);
    passar(20000);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
    fireEvent.pointerLeave(carrossel);
    // Faltavam 2 dos 6 segundos: troca nesse tempo, sem recomeçar a contagem.
    passar(1999);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
    passar(1);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 2: Kits');
  });

  it('trocar de slide recomeça o tempo do slide novo', () => {
    render(<Carrossel rotulo="Destaques" slides={slides} />);
    passar(5000);
    fireEvent.click(screen.getByRole('button', { name: 'Ir para o destaque 3: Montador' }));
    passar(5999);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 3: Montador');
    passar(1);
    expect(atual()).toHaveAccessibleName('Ir para o destaque 1: Black Friday');
  });

  it('com menos movimento pedido pelo sistema, não passa sozinho', () => {
    comMenosMovimento(true);
    render(<Carrossel rotulo="Destaques" slides={slides} />);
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
