import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { entrarComoAdmin } from './handlers/acesso';
import { produtosDeTeste } from './handlers/catalogo';
import { venderProdutoDeTeste } from './handlers/produtos';
import { renderApp } from './renderApp';

const idDe = (slug: string) => produtosDeTeste.find((p) => p.slug === slug)!.id;
const avisos = () => screen.getByRole('list', { name: 'Avisos' });
const conferencia = () => screen.getByRole('region', { name: /Para publicar|Na loja/ });

// O cadastro de produtos é da API (módulo 5); o simulador responde no formato v1. As regras de
// verdade (RN-030 a RN-039, RN-050) são testadas na API, contra o banco.
describe('admin · produtos', () => {
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('a lista junta os três estados numa frase e filtra pela URL', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/admin/produtos');
    await screen.findByRole('heading', { level: 1, name: 'Produtos' });
    const linha = (await screen.findByRole('link', { name: 'HTTP/1.1 200 OK' })).closest('tr')!;
    expect(within(linha).getByText('Nas listas, à venda')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Rascunho/ }));
    expect(location.search).toContain('status=RASCUNHO');
    expect(
      await screen.findByRole('heading', {
        name: '404: nenhum produto com esses filtros',
      }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(await screen.findByRole('link', { name: 'HTTP/1.1 200 OK' })).toBeInTheDocument();
    expect(location.search).toBe('');
  });

  it('o menu da linha oculta o produto, e a frase muda para "Só pelo link"', async () => {
    const user = userEvent.setup();
    renderApp('/admin/produtos');
    const linha = (await screen.findByRole('link', { name: 'HTTP/1.1 200 OK' })).closest('tr')!;
    await user.click(
      within(linha).getByRole('button', {
        name: 'Mais ações para HTTP/1.1 200 OK',
      }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Ocultar das listas' }));
    await within(avisos()).findByText('Vitrine atualizada');
    await waitFor(() => expect(within(screen.getByRole('link', { name: 'HTTP/1.1 200 OK' }).closest('tr')!).getByText('Só pelo link, à venda')).toBeInTheDocument());
    expect(within(screen.getByRole('link', { name: 'HTTP/1.1 200 OK' }).closest('tr')!).getByText('Oculto')).toBeInTheDocument();
  });

  it('cria o rascunho, o slug acompanha o título, e publicar sem o que falta marca cada campo', async () => {
    const user = userEvent.setup();
    renderApp('/admin/produtos/novo');
    const dialogo = await screen.findByRole('dialog', { name: 'Novo produto' });
    await user.type(within(dialogo).getByLabelText('Título'), 'Commit sem mensagem');
    await user.click(within(dialogo).getByRole('radio', { name: 'Chaveiro' }));
    await user.selectOptions(within(dialogo).getByLabelText('Categoria'), 'chaveiros');
    await user.click(within(dialogo).getByRole('button', { name: 'Criar rascunho' }));

    await screen.findByRole('heading', {
      level: 1,
      name: 'Commit sem mensagem',
    });
    expect(screen.getByLabelText(/^Slug/)).toHaveValue('commit-sem-mensagem');
    const titulo = screen.getByLabelText('Título');
    await user.clear(titulo);
    await user.type(titulo, 'Commit vazio');
    expect(screen.getByLabelText(/^Slug/)).toHaveValue('commit-vazio');

    // O checklist é a mesma regra do servidor: começa com quase tudo faltando.
    expect(
      within(conferencia()).getByRole('button', {
        name: /^Descrição\s*: falta$/,
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Publicar' }));
    const resumo = await screen.findByRole('alert');
    expect(within(resumo).getByText(/Não deu para publicar/)).toBeInTheDocument();
    expect(within(resumo).getByText(/O rascunho foi salvo/)).toBeInTheDocument();
    const descricao = screen.getByLabelText('Descrição');
    expect(descricao).toHaveAttribute('aria-invalid', 'true');
    expect(document.getElementById(descricao.getAttribute('aria-describedby')!)).toHaveTextContent('Escreva a descrição');

    // Preencher tira o item do checklist.
    await user.type(descricao, 'Para quem já fez isso numa sexta.');
    expect(
      within(conferencia()).queryByRole('button', {
        name: /^Descrição\s*: falta$/,
      }),
    ).not.toBeInTheDocument();
  });

  it('produto publicado: slug travado, e o erro do servidor ao salvar marca o campo da opção', async () => {
    const user = userEvent.setup();
    renderApp(`/admin/produtos/${idDe('http-200-ok')}`);
    await screen.findByRole('heading', { level: 1, name: 'HTTP/1.1 200 OK' });
    const slug = screen.getByLabelText(/^Slug/);
    expect(slug).toHaveAttribute('readonly');
    expect(screen.getByText(/Travado depois da publicação/)).toBeInTheDocument();

    // Os produtos do seed ainda não têm embalagem (PN-025): publicado, não salva sem ela (RN-033).
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    const resumo = await screen.findByRole('alert');
    expect(within(resumo).getByText(/Não deu para salvar/)).toBeInTheDocument();
    const peso = document.getElementById('campo-opcoes-0-peso_embalado_g')!;
    expect(peso).toHaveAttribute('aria-invalid', 'true');
    await user.click(within(resumo).getAllByRole('button', { name: /Peso da embalagem/ })[0]!);
    await waitFor(() => expect(peso).toHaveFocus());
  });

  it('trocar tamanho por nível pede confirmação, cria os três níveis e deixa uma recomendada só', async () => {
    const user = userEvent.setup();
    renderApp(`/admin/produtos/${idDe('http-200-ok')}`);
    await screen.findByRole('heading', { level: 1, name: 'HTTP/1.1 200 OK' });
    await user.click(within(screen.getByRole('radiogroup', { name: 'Tipo de opção' })).getByRole('radio', { name: 'Nível' }));
    const confirmar = screen.getByRole('dialog', {
      name: 'Trocar tamanhos por níveis?',
    });
    await user.click(within(confirmar).getByRole('button', { name: 'Trocar para nível' }));

    const opcoes = screen.getByRole('radiogroup', {
      name: 'Opção recomendada',
    });
    const cards = within(opcoes).getAllByRole('article');
    expect(cards.map((c) => within(c).getByLabelText('Nome')).map((i) => (i as HTMLInputElement).value)).toEqual(['Essencial', 'Padrão', 'Premium']);
    const recomendadas = () =>
      within(opcoes).getAllByRole('radio', {
        name: 'Recomendada',
      }) as HTMLInputElement[];
    expect(recomendadas().map((r) => r.checked)).toEqual([false, true, false]);
    await user.click(recomendadas()[2]!);
    expect(recomendadas().map((r) => r.checked)).toEqual([false, false, true]);
    expect(screen.getByText('Alterações não salvas')).toBeInTheDocument();
  });

  it('descartar volta o formulário ao que foi salvo', async () => {
    const user = userEvent.setup();
    renderApp(`/admin/produtos/${idDe('http-200-ok')}`);
    await screen.findByRole('heading', { level: 1, name: 'HTTP/1.1 200 OK' });
    expect(screen.queryByRole('button', { name: 'Descartar alterações' })).not.toBeInTheDocument();
    const titulo = screen.getByLabelText('Título');
    await user.clear(titulo);
    await user.type(titulo, 'Outro título');
    await user.click(screen.getByRole('button', { name: 'Descartar alterações' }));
    const dialogo = screen.getByRole('dialog', { name: 'Descartar as alterações deste produto?' });
    await user.click(within(dialogo).getByRole('button', { name: 'Descartar alterações' }));
    expect(screen.getByLabelText('Título')).toHaveValue('HTTP/1.1 200 OK');
    expect(screen.queryByText('Alterações não salvas')).not.toBeInTheDocument();
  });

  it('produto já vendido não oferece excluir, só inativar (RN-039)', async () => {
    const user = userEvent.setup();
    venderProdutoDeTeste('http-200-ok');
    renderApp(`/admin/produtos/${idDe('http-200-ok')}`);
    await screen.findByRole('heading', { level: 1, name: 'HTTP/1.1 200 OK' });
    expect(screen.queryByRole('button', { name: 'Excluir…' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Inativar…' }));
    const dialogo = screen.getByRole('dialog', {
      name: 'Inativar “HTTP/1.1 200 OK”?',
    });
    expect(within(dialogo).queryByRole('button', { name: 'Excluir de vez' })).not.toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Inativar' }));
    await within(avisos()).findByText('Produto inativado');
  });

  it('produto nunca vendido e usado em kit: o diálogo lista os kits que saem da loja', async () => {
    const user = userEvent.setup();
    renderApp(`/admin/produtos/${idDe('porta-copos-nerd')}`);
    await user.click(await screen.findByRole('button', { name: 'Excluir…' }));
    const dialogo = screen.getByRole('dialog', { name: /^Excluir/ });
    expect(within(dialogo).getByText(/Está em 2 kits/)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Inativar em vez disso' })).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Excluir de vez' })).toBeInTheDocument();
  });
});

describe('admin · kits', () => {
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('preço do kit maior ou igual à soma avulsa não salva (RN-050)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/kits');
    await user.click(await screen.findByRole('link', { name: 'Setup do dev júnior' }));
    const preco = await screen.findByLabelText('Preço do kit');
    await user.clear(preco);
    await user.type(preco, '9999');
    await user.click(screen.getByRole('button', { name: 'Salvar kit' }));
    expect(preco).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Precisa ser menor que a soma avulsa.')).toBeInTheDocument();
    expect(within(avisos()).queryByText('Kit salvo')).not.toBeInTheDocument();

    await user.clear(preco);
    await user.type(preco, '50');
    await user.click(screen.getByRole('button', { name: 'Salvar kit' }));
    expect(await within(avisos()).findByText('Kit salvo')).toBeInTheDocument();
  });

  it('a lista filtra pelo status e pela busca, e o editor volta para ela', async () => {
    const user = userEvent.setup();
    renderApp('/admin/kits');
    const tabela = await screen.findByRole('table', { name: 'Kits do cadastro' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(4);
    const status = screen.getByRole('group', { name: 'Status' });
    expect(within(status).getByRole('button', { name: /Ativo 3/ })).toBeInTheDocument();

    await user.click(within(status).getByRole('button', { name: /Rascunho/ }));
    expect(await screen.findByText('404: nenhum kit com esses filtros')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    await user.type(screen.getByLabelText('Buscar kit'), 'home office');
    const filtrada = await screen.findByRole('table', { name: 'Kits do cadastro' });
    expect(within(filtrada).getAllByRole('row')).toHaveLength(2);

    await user.click(within(filtrada).getByRole('link', { name: 'Home office em paz' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Home office em paz' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Voltar para os kits' }));
    expect(await screen.findByRole('table', { name: 'Kits do cadastro' })).toBeInTheDocument();
  });
});

describe('admin · profissões', () => {
  beforeEach(() => {
    entrarComoAdmin();
  });

  it('o "N produtos" da profissão abre a lista de produtos filtrada por ela', async () => {
    const user = userEvent.setup();
    renderApp('/admin/profissoes');
    const dev = await screen.findByRole('article', { name: 'Desenvolvedor(a)' });
    const link = within(dev).getByRole('link', { name: /^\d+ produtos?$/ });
    const quantos = Number(link.textContent!.split(' ')[0]);
    expect(link).toHaveAttribute('href', '/admin/produtos?profissao=developer');

    await user.click(link);
    expect(await screen.findByText('Profissão: Desenvolvedor(a)')).toBeInTheDocument();
    const tabela = await screen.findByRole('table', { name: 'Produtos do cadastro' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(quantos + 1);
  });

  it('profissão com produto não oferece excluir; a nova ganha o slug do nome', async () => {
    const user = userEvent.setup();
    renderApp('/admin/profissoes');
    const dev = await screen.findByRole('article', {
      name: 'Desenvolvedor(a)',
    });
    await user.click(within(dev).getByRole('button', { name: 'Excluir Desenvolvedor(a)' }));
    const dialogo = screen.getByRole('dialog', {
      name: 'Não dá para excluir Desenvolvedor(a)',
    });
    expect(within(dialogo).queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
    // Os produtos aparecem pelo nome, cada um com link para o editor dele.
    const produtos = within(within(dialogo).getByRole('region', { name: 'Produtos' })).getAllByRole('link');
    expect(produtos.length).toBeGreaterThan(0);
    expect(produtos[0]).toHaveAttribute('href', expect.stringMatching(/^\/admin\/produtos\/[0-9a-f-]+$/));
    await user.click(within(dialogo).getByRole('button', { name: 'Entendi' }));

    await user.click(screen.getByRole('button', { name: 'Adicionar profissão' }));
    const nova = screen.getByRole('article', { name: 'Nova profissão' });
    await user.type(within(nova).getByLabelText('Nome'), 'Designer de interação');
    await user.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(await within(avisos()).findByText('Cadastrado: Designer de interação.')).toBeInTheDocument();
    expect(await screen.findByText('/profissao/designer-de-interacao')).toBeInTheDocument();
  });
});
