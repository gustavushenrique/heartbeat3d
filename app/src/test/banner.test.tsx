import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { entrarComoAdmin } from './handlers/acesso';
import { semBannersDeTeste } from './handlers/banners';
import { renderApp } from './renderApp';

describe('banners da home (entrega 7.3)', () => {
  it('a home abre com o hero do seed, vindo da API, com o preço do produto (RN-170, RN-172)', async () => {
    renderApp('/');
    const titulo = await screen.findByRole('heading', { level: 1, name: /Seu quarto/ });
    expect(titulo).toHaveTextContent('Seu quarto, versão 2.0.');
    // O menu do site também leva ao montador: os botões conferidos são os do slide, junto do título.
    const slide = titulo.parentElement!;
    expect(within(slide).getByRole('link', { name: 'Ver catálogo' })).toHaveAttribute('href', '/catalogo');
    expect(within(slide).getByRole('link', { name: 'Monte a sua placa' })).toHaveAttribute('href', '/monte-sua-placa');
    expect(screen.getByText(/paleta Deep Blue · texturizada · 24 × 12 cm · a partir de R\$/)).toBeInTheDocument();
  });

  it('sem banner no ar, a home mostra a faixa com o nome da loja (RN-175)', async () => {
    semBannersDeTeste();
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Heartbeat 3D' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver catálogo' })).toBeInTheDocument();
  });

  it('o admin cria um banner com produto, vê a prévia e ele entra no carrossel', async () => {
    const user = userEvent.setup();
    entrarComoAdmin();
    renderApp('/admin/banners');
    const tabela = await screen.findByRole('table', { name: 'Banners da home, na ordem do carrossel' });
    expect(within(tabela).getByRole('link', { name: 'Seu quarto, versão 2.0.' })).toBeInTheDocument();
    expect(screen.getByText('1 de 6 ativos. A ordem da lista é a do carrossel.')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /Novo banner/ }));
    const form = await screen.findByRole('form', { name: 'Novo banner' });
    await user.type(within(form).getByLabelText('Chamada (opcional)'), 'Black Friday');
    await user.type(within(form).getByLabelText('Título'), 'Tudo com 15% off');
    await user.selectOptions(within(form).getByLabelText('Leva para'), 'PRODUTO');
    await user.selectOptions(within(form).getByLabelText('Produto'), 'http-200-ok');
    const naPrevia = within(form).getByLabelText('Produto na prévia (opcional)');
    await user.selectOptions(naPrevia, within(naPrevia).getByRole('option', { name: 'HTTP/1.1 200 OK' }));

    // A prévia acompanha o rascunho, com o preço que vem do produto.
    const previa = screen.getByRole('region', { name: 'Prévia do banner' });
    expect(within(previa).getByRole('heading', { name: 'Tudo com 15% off' })).toBeInTheDocument();
    expect(within(previa).getByText(/a partir de R\$/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Salvar banner' }));
    expect(await screen.findByRole('form', { name: 'Editar banner' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Voltar para os banners' }));
    const lista = await screen.findByRole('table', { name: 'Banners da home, na ordem do carrossel' });
    expect(within(lista).getByRole('link', { name: 'Tudo com 15% off' })).toBeInTheDocument();
    expect(screen.getByText('2 de 6 ativos. A ordem da lista é a do carrossel.')).toBeInTheDocument();

    // Subir o novo banner para o primeiro lugar.
    await user.click(within(lista).getByRole('button', { name: 'Subir Tudo com 15% off' }));
    const linhas = await within(lista).findAllByRole('row');
    expect(linhas[1]).toHaveTextContent('Tudo com 15% off');
  });

  describe('imagem de fundo (RN-172)', () => {
    // O jsdom não cria endereço local de arquivo: o teste dá um, para a prévia ter o que mostrar.
    afterEach(() => vi.unstubAllGlobals());
    const comEnderecoLocal = () =>
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:imagem-de-teste'), revokeObjectURL: vi.fn() }));

    it('o admin envia a imagem, vê na prévia, e o banner vai para a home com a imagem da API', async () => {
      comEnderecoLocal();
      const user = userEvent.setup();
      entrarComoAdmin();
      renderApp('/admin/banners/novo');
      const form = await screen.findByRole('form', { name: 'Novo banner' });
      await user.type(within(form).getByLabelText('Título'), 'Noite de ofertas');
      await user.click(within(form).getByRole('radio', { name: 'Imagem' }));

      // Arquivo recusado pelo servidor: a mensagem aparece no campo, e nada muda na prévia.
      const entrada = within(form).getByLabelText('Imagem de fundo');
      await user.upload(entrada, new File(['x'], 'pequena.png', { type: 'image/png' }));
      expect(await within(form).findByText('A imagem precisa ter pelo menos 1600×600 pixels')).toBeInTheDocument();

      await user.upload(entrada, new File(['x'], 'noite.png', { type: 'image/png' }));
      expect(await within(form).findByRole('button', { name: 'Trocar imagem' })).toBeInTheDocument();
      expect(within(form).queryByText('A imagem precisa ter pelo menos 1600×600 pixels')).not.toBeInTheDocument();
      const previa = screen.getByRole('region', { name: 'Prévia do banner' });
      expect(previa.querySelector('img[src="blob:imagem-de-teste"]')).not.toBeNull();

      await user.click(screen.getByRole('button', { name: 'Salvar banner' }));
      expect(await screen.findByRole('form', { name: 'Editar banner' })).toBeInTheDocument();

      await user.click(screen.getByRole('link', { name: 'Voltar para os banners' }));
      await screen.findByRole('table', { name: 'Banners da home, na ordem do carrossel' });
      await user.click(screen.getByRole('link', { name: 'Ver loja' }));
      // O banner novo é o segundo slide: fora da vista, ele fica escondido do leitor de tela até chegar a vez.
      const titulo = await screen.findByRole('heading', { name: 'Noite de ofertas', hidden: true });
      // Decorativa: sem texto alternativo, pela rota pública da API.
      const imagem = titulo.closest('[data-fundo="IMAGEM"]')!.querySelector('img')!;
      expect(imagem).toHaveAttribute('alt', '');
      expect(imagem.getAttribute('src')).toMatch(/\/api\/v1\/banners\/imagens\/.+/);
    });

    it('SVG é recusado antes de enviar, com o caminho para resolver', async () => {
      const user = userEvent.setup({ applyAccept: false });
      entrarComoAdmin();
      renderApp('/admin/banners/novo');
      const form = await screen.findByRole('form', { name: 'Novo banner' });
      await user.click(within(form).getByRole('radio', { name: 'Imagem' }));
      await user.upload(within(form).getByLabelText('Imagem de fundo'), new File(['<svg/>'], 'arte.svg', { type: 'image/svg+xml' }));
      expect(await within(form).findByText(/SVG precisa ser exportado em PNG/)).toBeInTheDocument();
    });
  });
});
