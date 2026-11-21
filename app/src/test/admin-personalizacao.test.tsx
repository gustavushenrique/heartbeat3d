import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { entrarComoAdmin } from './handlers/acesso';
import { renderApp } from './renderApp';

const card = (name: string) => screen.getByRole('article', { name });
const avisos = () => screen.getByRole('list', { name: 'Avisos' });

/** Fecha o admin e abre o montador da loja, que lê o mesmo cadastro do simulador. */
async function abrirMontador(unmount: () => void) {
  unmount();
  renderApp('/monte-sua-placa');
  await screen.findByRole('heading', { level: 1, name: 'Monte a sua placa.' });
}

// O cadastro de personalização é da API (módulo 4): o simulador do admin altera o mesmo estado que
// a vitrine lê, e por isso os testes conferem que o que se salva aqui chega à loja.
describe('admin · personalização', () => {
  // As telas do admin exigem o papel (RN-014).
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('desativar uma cor avisa que ela some da loja, salva e tira a cor do montador', async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp('/admin/personalizacao');
    await screen.findByRole('heading', { level: 1, name: 'Cores e materiais' });
    const preto = await screen.findByRole('article', { name: 'Preto' });
    expect(within(preto).getByText(/Em uso nas paletas Dark Mode, Light Mode, Build Passing/)).toBeInTheDocument();

    await user.click(within(preto).getByRole('checkbox', { name: 'Disponível na loja' }));
    expect(within(preto).getByText(/Ao salvar, isto some da loja/)).toBeInTheDocument();
    await user.click(within(preto).getByRole('button', { name: 'Salvar' }));
    expect(await within(avisos()).findByText('Salvo: Preto.')).toBeInTheDocument();
    expect(within(card('Preto')).getByText('Indisponível')).toBeInTheDocument();

    await abrirMontador(unmount);
    const base = await screen.findByRole('group', { name: 'Cor da base' });
    expect(within(base).queryByRole('radio', { name: 'Preto' })).not.toBeInTheDocument();
    expect(within(base).getByRole('radio', { name: 'Branco' })).toBeInTheDocument();
  });

  it('ativar uma cor (vermelho) salva, e a variável de cor vem do catálogo', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=cores');
    const vermelho = await screen.findByRole('article', { name: 'Vermelho' });
    await user.click(within(vermelho).getByRole('checkbox', { name: 'Disponível na loja' }));
    await user.click(within(vermelho).getByRole('button', { name: 'Salvar' }));
    await within(avisos()).findByText('Salvo: Vermelho.');
    // GET /cores traz também as indisponíveis, porque o hex delas pinta pedidos antigos (RN-040).
    await waitFor(() => expect(document.querySelector('style[data-filaments]')?.textContent).toContain('--fil-vermelho: #c62828'));
  });

  it('não exclui cor em uso (409), valida a cor nova e recusa nome repetido (RN-048)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=cores');
    const preto = await screen.findByRole('article', { name: 'Preto' });
    // Item em uso: o diálogo diz onde e oferece tirar da loja, sem botão de excluir (RN-041).
    await user.click(within(preto).getByRole('button', { name: 'Excluir Preto' }));
    const emUso = screen.getByRole('dialog', { name: 'Não dá para excluir Preto' });
    expect(within(emUso).getByText(/Em uso nas paletas Dark Mode/)).toBeInTheDocument();
    expect(within(emUso).queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
    await user.click(within(emUso).getByRole('button', { name: 'Marcar como indisponível' }));
    await within(avisos()).findByText('Indisponível: Preto.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(card('Preto')).getByText('Indisponível')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Adicionar cor' }));
    const nova = screen.getByRole('article', { name: 'Nova cor' });
    await user.clear(within(nova).getByLabelText('Tom (hex)'));
    await user.type(within(nova).getByLabelText('Tom (hex)'), 'azul');
    await user.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(await within(nova).findByText('Campo obrigatório')).toBeInTheDocument();
    expect(within(nova).getByText('Use o formato #rrggbb')).toBeInTheDocument();

    // O slug sai do nome: "Préto" vira "preto", que já existe.
    await user.type(within(nova).getByLabelText('Nome'), 'Préto');
    await user.clear(within(nova).getByLabelText('Tom (hex)'));
    await user.type(within(nova).getByLabelText('Tom (hex)'), '#4a90d9');
    await user.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(await within(nova).findByText('Já existe um item com esse nome')).toBeInTheDocument();

    await user.clear(within(nova).getByLabelText('Nome'));
    await user.type(within(nova).getByLabelText('Nome'), 'Azul-claro');
    await user.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    const azul = await screen.findByRole('article', { name: 'Azul-claro' });

    // Item sem uso: o diálogo pede confirmação e a exclusão tira o card.
    await user.click(within(azul).getByRole('button', { name: 'Excluir Azul-claro' }));
    const confirmar = screen.getByRole('dialog', { name: 'Excluir Azul-claro?' });
    await user.click(within(confirmar).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Azul-claro' })).not.toBeInTheDocument());
  });

  it('formato marcado como indisponível some do montador', async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp('/admin/personalizacao?aba=formatos');
    const circulo = await screen.findByRole('article', { name: 'Círculo' });
    await user.click(within(circulo).getByRole('checkbox', { name: 'Disponível na loja' }));
    await user.click(within(circulo).getByRole('button', { name: 'Salvar' }));
    expect(await within(avisos()).findByText('Salvo: Círculo.')).toBeInTheDocument();
    expect(within(card('Círculo')).getByText('Indisponível')).toBeInTheDocument();

    await abrirMontador(unmount);
    expect(screen.queryByRole('radio', { name: /Círculo/ })).not.toBeInTheDocument();
  });

  it('paleta nova exige texto de outra cor que a base, e paleta em uso não é excluída (RN-049)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/personalizacao?aba=paletas');
    const dark = await screen.findByRole('article', { name: 'Dark Mode' });
    // Paleta não tem "disponível": o diálogo só explica onde ela está em uso (RN-049).
    await user.click(within(dark).getByRole('button', { name: 'Excluir Dark Mode' }));
    const emUso = screen.getByRole('dialog', { name: 'Não dá para excluir Dark Mode' });
    expect(within(emUso).getByText(/Em uso em \d+ produto/)).toBeInTheDocument();
    expect(within(emUso).queryByRole('button', { name: /indisponível|^Excluir$/ })).not.toBeInTheDocument();
    await user.click(within(emUso).getByRole('button', { name: 'Entendi' }));

    await user.click(screen.getByRole('button', { name: 'Adicionar paleta' }));
    const nova = screen.getByRole('article', { name: 'Nova paleta' });
    await user.type(within(nova).getByLabelText('Nome'), 'Sunset');
    await user.selectOptions(within(nova).getByLabelText('Base'), 'preto');
    await user.selectOptions(within(nova).getByLabelText('Texto'), 'preto');
    await user.selectOptions(within(nova).getByLabelText('Borda'), 'verde');
    await user.selectOptions(within(nova).getByLabelText('1ª linha'), 'verde');
    await user.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(await within(nova).findByText('O texto precisa ser de outra cor que a base')).toBeInTheDocument();

    await user.selectOptions(within(nova).getByLabelText('Texto'), 'branco');
    await user.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(await screen.findByRole('article', { name: 'Sunset' })).toBeInTheDocument();
  });

  it('o montador salva frase nova e a loja passa a oferecê-la; padrão inválido volta no campo', async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp('/admin/personalizacao?aba=montador');
    const form = await screen.findByRole('form', { name: 'Configuração do montador' });

    // RN-042: texto da mesma cor da base é recusado pelo servidor, no campo.
    await user.selectOptions(within(form).getByLabelText('Cor do texto'), 'marinho');
    await user.click(within(form).getByRole('button', { name: 'Salvar montador' }));
    expect(await within(form).findByText('O texto precisa ser de outra cor que a base')).toBeInTheDocument();
    await user.selectOptions(within(form).getByLabelText('Cor do texto'), 'branco');

    await user.click(within(form).getByRole('button', { name: 'Adicionar frase' }));
    const nova = within(form).getByRole('listitem', { name: 'Frase Frase nova' });
    await user.type(within(nova).getByLabelText('Grupo'), 'humor');
    await user.type(within(nova).getByLabelText('Linhas'), 'Deploy na sexta{enter}nunca mais');
    await user.click(within(form).getByRole('button', { name: 'Salvar montador' }));
    expect(await within(avisos()).findByText('Montador salvo.')).toBeInTheDocument();

    await abrirMontador(unmount);
    expect(await screen.findByRole('radio', { name: /Deploy na sexta/ })).toBeInTheDocument();
  });
});
