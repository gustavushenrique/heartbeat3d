import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { tirarCorDeEstoque, tirarProdutoDeVenda } from './handlers/catalogo';
import { renderApp } from './renderApp';

describe('catálogo pela API', () => {
  it('busca curta demais mostra a mensagem do servidor, e não o aviso de falha', async () => {
    renderApp('/catalogo?q=a');
    expect(await screen.findByText(/Digite de 2 a 60 caracteres/)).toBeInTheDocument();
    expect(screen.queryByText(/Não conseguimos carregar o catálogo/)).not.toBeInTheDocument();
  });

  it('busca ignora acento e acha pelo título', async () => {
    renderApp('/catalogo?q=reuniao');
    expect(await screen.findByRole('heading', { name: 'Em reunião · 503' })).toBeInTheDocument();
    expect(screen.getByText('1 produto')).toBeInTheDocument();
  });

  it('cor sem estoque tira a paleta da página do produto (RN-038, RN-040)', async () => {
    tirarCorDeEstoque('marinho');
    renderApp('/produto/http-200-ok');
    const grupo = await screen.findByRole('group', { name: 'Paleta de cores' });
    // As paletas chegam de GET /paletas, depois do produto.
    expect(await within(grupo).findByRole('radio', { name: /Dark Mode/ })).toBeInTheDocument();
    expect(within(grupo).queryByRole('radio', { name: /Deep Blue/ })).not.toBeInTheDocument();
    // A paleta padrão da placa (Deep Blue) saiu: a página abre na primeira oferecida.
    expect(within(grupo).getByRole('radio', { name: /Dark Mode/ })).toBeChecked();
  });

  it('produto fora de venda responde como página inexistente (RN-030)', async () => {
    tirarProdutoDeVenda('cafe-loop');
    renderApp('/produto/cafe-loop');
    expect(await screen.findByText('HTTP/1.1 404 Not Found', { selector: 'code' })).toBeInTheDocument();
  });
});
