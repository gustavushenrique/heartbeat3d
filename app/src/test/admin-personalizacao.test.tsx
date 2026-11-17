import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { entrarComoAdmin } from './handlers/acesso';
import { renderApp } from './renderApp';

const card = (name: string) => screen.getByRole('article', { name });

// O cadastro de personalização ainda é mock (módulo 4). Desde o módulo 3 a vitrine e o montador
// leem o catálogo da API, e por isso o que se salva aqui ainda não chega à loja: isso volta a ser
// testado quando o cadastro migrar.
describe('admin · personalização', () => {
  // As telas do admin exigem o papel (RN-014).
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('desativar uma cor avisa que ela some da loja e salva', async () => {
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
  });

  it('ativar uma cor (vermelho) salva, e a variável de cor vem do catálogo', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=cores');
    const vermelho = await screen.findByRole('article', { name: 'Vermelho' });
    await user.click(within(vermelho).getByRole('checkbox', { name: 'Disponível na loja' }));
    await user.click(within(vermelho).getByRole('button', { name: 'Salvar' }));
    await screen.findByText('Salvo: Vermelho.');
    // GET /cores traz também as indisponíveis, porque o hex delas pinta pedidos antigos (RN-040).
    await waitFor(() => expect(document.querySelector('style[data-filaments]')?.textContent).toContain('--fil-vermelho: #c62828'));
  });

  it('não exclui cor usada em paleta (409) e valida cadastro novo', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=cores');
    const preto = await screen.findByRole('article', { name: 'Preto' });
    await user.click(within(preto).getByRole('button', { name: 'Excluir Preto' }));
    await user.click(within(preto).getByRole('button', { name: 'Confirmar exclusão' }));
    expect(await within(screen.getByRole('list', { name: 'Avisos' })).findByText(/Usada nas paletas Dark Mode.*Marque como indisponível/)).toBeInTheDocument();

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

  it('formato pode ser marcado como indisponível', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=formatos');
    const circulo = await screen.findByRole('article', { name: 'Círculo' });
    await user.click(within(circulo).getByRole('checkbox', { name: 'Disponível na loja' }));
    await user.click(within(circulo).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Salvo: Círculo.')).toBeInTheDocument();
    expect(within(card('Círculo')).getByText('Indisponível')).toBeInTheDocument();
  });
});
