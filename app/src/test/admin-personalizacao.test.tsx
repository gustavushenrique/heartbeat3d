import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import * as api from '@/api/endpoints';
import { entrarComoAdmin } from './handlers/acesso';
import { renderApp } from './renderApp';

const card = (name: string) => screen.getByRole('article', { name });

describe('admin · personalização', () => {
  // As telas do admin exigem o papel (RN-014).
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('desativar uma cor avisa, salva e tira as paletas e a cor da loja', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao');
    await screen.findByRole('heading', { level: 1, name: 'Personalização' });
    const preto = await screen.findByRole('article', { name: 'Preto' });
    expect(within(preto).getByText(/Usada nas paletas Dark Mode, Light Mode, Build Passing/)).toBeInTheDocument();

    await user.click(within(preto).getByRole('checkbox', { name: 'Disponível na loja' }));
    expect(within(preto).getByText(/Ao salvar, isto some da loja/)).toBeInTheDocument();
    await user.click(within(preto).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Salvo: Preto.')).toBeInTheDocument();
    expect(within(card('Preto')).getByText('Indisponível')).toBeInTheDocument();

    const palettes = await api.getPalettes();
    expect(palettes.filter((p) => p.available).map((p) => p.id)).toEqual(['deep']);
    const builder = await api.getBuilderOptions();
    expect(builder.filaments.map((f) => f.id)).not.toContain('preto');
    expect(builder.defaults.baseColor).not.toBe('preto');
  });

  it('ativar uma cor nova (vermelho) leva ela ao montador e às variáveis de cor', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=cores');
    const vermelho = await screen.findByRole('article', { name: 'Vermelho' });
    await user.click(within(vermelho).getByRole('checkbox', { name: 'Disponível na loja' }));
    await user.click(within(vermelho).getByRole('button', { name: 'Salvar' }));
    await screen.findByText('Salvo: Vermelho.');
    expect((await api.getBuilderOptions()).filaments.map((f) => f.id)).toContain('vermelho');
    await waitFor(() => expect(document.querySelector('style[data-filaments]')?.textContent).toContain('--fil-vermelho: #c62828'));
  });

  it('não exclui cor usada em paleta (409) e valida cadastro novo', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=cores');
    const preto = await screen.findByRole('article', { name: 'Preto' });
    await user.click(within(preto).getByRole('button', { name: 'Excluir Preto' }));
    await user.click(within(preto).getByRole('button', { name: 'Confirmar exclusão' }));
    expect(await screen.findByText(/Usada nas paletas Dark Mode.*Marque como indisponível/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Adicionar cor' }));
    const nova = screen.getByRole('article', { name: 'Nova cor' });
    await user.clear(within(nova).getByLabelText('Tom (hex)'));
    await user.type(within(nova).getByLabelText('Tom (hex)'), 'azul');
    await user.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(await within(nova).findByText('Informe o nome da cor.')).toBeInTheDocument();
    expect(within(nova).getByText('Use o formato #rrggbb.')).toBeInTheDocument();

    await user.type(within(nova).getByLabelText('Nome'), 'Azul-claro');
    await user.clear(within(nova).getByLabelText('Tom (hex)'));
    await user.type(within(nova).getByLabelText('Tom (hex)'), '#4a90d9');
    await user.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(await screen.findByRole('article', { name: 'Azul-claro' })).toBeInTheDocument();
  });

  it('formato indisponível some do montador', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=formatos');
    const circulo = await screen.findByRole('article', { name: 'Círculo' });
    await user.click(within(circulo).getByRole('checkbox', { name: 'Disponível na loja' }));
    await user.click(within(circulo).getByRole('button', { name: 'Salvar' }));
    await screen.findByText('Salvo: Círculo.');
    expect((await api.getBuilderOptions()).shapes.map((s) => s.id)).toEqual(['retangular', 'quadrado']);
  });
});
