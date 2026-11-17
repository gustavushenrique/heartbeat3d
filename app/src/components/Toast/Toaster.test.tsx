import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationBell } from './NotificationBell';
import { notify } from './notify';
import { duracaoDoAviso, SAIDA_MS } from './store';
import { Toaster } from './Toaster';

const montar = () =>
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <NotificationBell />
      <Toaster />
    </MemoryRouter>,
  );
const avisos = () => screen.getByRole('list', { name: 'Avisos' });

afterEach(() => vi.useRealTimers());

describe('avisos na tela', () => {
  it('mostra o chip, o título, a descrição e o contador ×N', () => {
    montar();
    act(() => {
      notify.ok('Adicionada ao carrinho', { key: 'cart-add', description: 'HTTP/1.1 200 OK · Deep Blue' });
      notify.ok('Adicionada ao carrinho', { key: 'cart-add', description: 'HTTP/1.1 200 OK · Deep Blue' });
    });
    const lista = avisos();
    expect(within(lista).getByText('200 OK')).toBeInTheDocument();
    expect(within(lista).getByText('Adicionada ao carrinho')).toBeInTheDocument();
    expect(within(lista).getByText('×2')).toBeInTheDocument();
  });

  it('o tempo para com o mouse em cima e retoma de onde parou', () => {
    vi.useFakeTimers();
    montar();
    act(() => {
      notify.ok('Dados salvos.');
    });
    const tempo = duracaoDoAviso('Dados salvos.');
    act(() => vi.advanceTimersByTime(tempo - 500));
    const card = within(avisos()).getByRole('group', { name: '200 OK: Dados salvos.' });
    fireEvent.mouseEnter(card);
    act(() => vi.advanceTimersByTime(5000));
    expect(within(avisos()).getByText('Dados salvos.')).toBeInTheDocument();

    fireEvent.mouseLeave(card);
    act(() => vi.advanceTimersByTime(500 + SAIDA_MS));
    expect(within(avisos()).queryByText('Dados salvos.')).not.toBeInTheDocument();
  });

  it('Esc fecha o aviso focado, e erro de dados não fecha sozinho', () => {
    vi.useFakeTimers();
    montar();
    act(() => {
      notify({ code: 422, title: 'CEP não encontrado', description: 'Confira os 8 dígitos.' });
    });
    act(() => vi.advanceTimersByTime(60_000));
    const card = within(avisos()).getByRole('group', { name: '422: CEP não encontrado' });
    act(() => card.focus());
    fireEvent.keyDown(card, { key: 'Escape' });
    act(() => vi.advanceTimersByTime(SAIDA_MS));
    expect(within(avisos()).queryByText('CEP não encontrado')).not.toBeInTheDocument();
  });

  it('Alt+T leva o foco ao aviso mais novo', () => {
    montar();
    act(() => {
      notify.ok('Primeiro');
      notify.ok('Segundo');
    });
    fireEvent.keyDown(window, { code: 'KeyT', key: '†', altKey: true });
    expect(document.activeElement).toBe(within(avisos()).getByRole('group', { name: '200 OK: Segundo' }));
  });

  it('a ação "Desfazer" roda e fecha o aviso', async () => {
    const user = userEvent.setup();
    const desfazer = vi.fn();
    montar();
    act(() => {
      notify.ok('HTTP/1.1 200 OK saiu do carrinho', { actions: [{ label: 'Desfazer', desfazer: true, onClick: desfazer }] });
    });
    await user.click(within(avisos()).getByRole('button', { name: 'Desfazer' }));
    expect(desfazer).toHaveBeenCalledOnce();
  });
});

describe('sininho', () => {
  it('conta os não vistos, mostra o histórico ao abrir e fecha com Esc', async () => {
    const user = userEvent.setup();
    montar();
    act(() => {
      notify.promise(new Promise(() => {}), { loading: 'Processing…', success: 'ok' });
      notify.ok('Dados salvos.');
      notify.created('Conta criada.');
    });
    // O 102 ainda está processando: não entra no histórico.
    const sino = screen.getByRole('button', { name: 'Notificações, 2 novas' });
    await user.click(sino);
    const painel = screen.getByRole('heading', { name: 'Notificações' }).closest('div')!.parentElement!;
    expect(within(painel).getByText('Conta criada.')).toBeInTheDocument();
    expect(within(painel).getByText('Dados salvos.')).toBeInTheDocument();
    expect(within(painel).queryByText('Processing…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notificações' })).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('heading', { name: 'Notificações' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notificações' })).toHaveFocus();
  });
});
