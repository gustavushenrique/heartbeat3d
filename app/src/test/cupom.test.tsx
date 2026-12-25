import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useCart } from '@/features/cart/store';
import type { NewCartItem } from '@/features/cart/rules';
import { entrarComoAdmin } from './handlers/acesso';
import { produtoDeTeste } from './handlers/catalogo';
import { criarCupomDeTeste } from './handlers/cupons';
import { renderApp } from './renderApp';

function porta(): NewCartItem {
  const p = produtoDeTeste('http-200-ok');
  return {
    productId: p.id,
    slug: p.slug,
    title: p.titulo,
    typeLabel: p.tipo_rotulo,
    paletteId: 'deep',
    optionId: p.opcoes[0]!.id,
    sizeLabel: p.opcoes[0]!.nome,
    materialId: 'pla',
    unitPriceCents: 9990,
    baseLines: p.linhas_previa,
    productionDays: 5,
  };
}

describe('cupom de desconto (módulo 7.2)', () => {
  it('no carrinho, o código aplicado mostra o desconto do servidor, e dá para remover (RN-066)', async () => {
    const user = userEvent.setup();
    criarCupomDeTeste({ codigo: 'DEZ' });
    useCart.getState().add(porta());
    renderApp('/carrinho');

    await user.type(await screen.findByLabelText('Cupom de desconto'), 'dez');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText(/Cupom/, { selector: 'p > span' })).toHaveTextContent('Cupom DEZ aplicado · − R$ 9,99');
    expect(screen.getByText('Desconto (DEZ)')).toBeInTheDocument();
    expect(useCart.getState().cupom).toBe('DEZ');

    await user.click(screen.getByRole('button', { name: /Remover o cupom DEZ/ }));
    expect(await screen.findByLabelText('Cupom de desconto')).toHaveValue('');
    expect(screen.queryByText('Desconto (DEZ)')).not.toBeInTheDocument();
  });

  it('código que não vale mostra o motivo no campo (RN-060)', async () => {
    const user = userEvent.setup();
    useCart.getState().add(porta());
    renderApp('/carrinho');
    await user.type(await screen.findByLabelText('Cupom de desconto'), 'NAOEXISTE');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('Cupom não encontrado. Confira o código')).toBeInTheDocument();
  });

  it('apagar o código recusado tira o cupom do carrinho, e editar o texto não esconde a recusa (RN-066)', async () => {
    const user = userEvent.setup();
    useCart.getState().add(porta());
    renderApp('/carrinho');
    const campo = await screen.findByLabelText('Cupom de desconto');
    await user.type(campo, 'NAOEXISTE');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('Cupom não encontrado. Confira o código')).toBeInTheDocument();

    // Mexendo no texto sem aplicar, o código recusado continua no carrinho e aparece com o motivo.
    await user.type(campo, 'X');
    expect(await screen.findByText(/não vale/, { selector: 'p > span' })).toHaveTextContent('O cupom NAOEXISTE não vale: Cupom não encontrado. Confira o código.');
    expect(useCart.getState().cupom).toBe('NAOEXISTE');

    // Campo vazio é cupom nenhum.
    await user.clear(campo);
    expect(useCart.getState().cupom).toBe('');
    expect(screen.queryByText(/O cupom NAOEXISTE/)).not.toBeInTheDocument();
  });

  it('o código recusado tem como sair pelo Remover (RN-066)', async () => {
    const user = userEvent.setup();
    useCart.getState().add(porta());
    useCart.getState().setCupom('NAOEXISTE');
    renderApp('/carrinho');
    await user.click(await screen.findByRole('button', { name: /Remover o cupom NAOEXISTE/ }));
    expect(useCart.getState().cupom).toBe('');
    expect(screen.getByLabelText('Cupom de desconto')).toHaveValue('');
  });

  it('no checkout, o código recusado e apagado não vai no pedido (RN-066)', async () => {
    const user = userEvent.setup();
    useCart.getState().add(porta());
    renderApp('/checkout');
    const campo = await screen.findByLabelText('Cupom de desconto');
    await user.type(campo, 'NAOEXISTE');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('Cupom não encontrado. Confira o código')).toBeInTheDocument();
    await user.clear(campo);

    await user.type(screen.getByLabelText('Nome completo'), 'Ana Souza');
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    expect(await screen.findByRole('radio', { name: /PAC/ })).toBeChecked();
    await user.type(screen.getByLabelText('Rua'), 'Rua dos Testes');
    await user.type(screen.getByLabelText('Número'), '42');
    await user.type(screen.getByLabelText('Bairro'), 'Centro');
    await user.type(screen.getByLabelText('Cidade'), 'Uberlândia');
    await user.selectOptions(screen.getByLabelText('Estado'), 'MG');
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' })).toBeInTheDocument();
  });

  it('primeira compra: o visitante vê o aviso no carrinho e o desconto no checkout, com o CPF (RN-064)', async () => {
    const user = userEvent.setup();
    criarCupomDeTeste({ codigo: 'PRIMEIRA', aplicacao: 'AUTOMATICA', so_primeira_compra: true, percentual: '20' });
    useCart.getState().add(porta());
    renderApp('/carrinho');
    expect(await screen.findByText('Primeira compra? O desconto aparece no checkout, ao informar o CPF.')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Ir para o checkout' }));
    await user.type(await screen.findByLabelText('CPF (para a nota fiscal)'), '52998224725');
    expect(await screen.findByText(/Desconto de primeira compra aplicado/)).toBeInTheDocument();
    expect(screen.getByText('Desconto (PRIMEIRA)')).toBeInTheDocument();
  });

  it('o produto anuncia o cupom em destaque (RN-065)', async () => {
    criarCupomDeTeste({ codigo: 'PLACA10', destacar_no_produto: true, texto_destaque: '10% off na sua placa' });
    renderApp('/produto/http-200-ok');
    expect(await screen.findByText(/10% off na sua placa · use o cupom/)).toBeInTheDocument();
    expect(screen.getByText('PLACA10', { selector: 'code' })).toBeInTheDocument();
  });

  it('o admin cria um cupom, e o código repetido volta no campo (RN-060)', async () => {
    const user = userEvent.setup();
    entrarComoAdmin();
    criarCupomDeTeste({ codigo: 'NATAL15' });
    renderApp('/admin/cupons/novo');
    const editor = await screen.findByRole('form', { name: 'Novo cupom' });
    await user.type(within(editor).getByLabelText('Código'), 'primeira10');
    await user.type(within(editor).getByLabelText('Para que serve (uso interno)'), 'Boas-vindas');
    await user.type(within(editor).getByLabelText('Percentual do desconto'), '10');
    await user.click(within(editor).getByRole('radio', { name: /Automático na primeira compra/ }));
    expect(within(editor).getByRole('switch', { name: 'Só na primeira compra' })).toHaveAttribute('aria-checked', 'true');
    // O resumo fixo ao lado diz o que o cupom faz, e o salvar fica nele.
    const resumo = screen.getByRole('complementary', { name: 'Resumo do cupom' });
    expect(within(resumo).getByText('Automático na primeira compra')).toBeInTheDocument();
    await user.click(within(resumo).getByRole('button', { name: 'Salvar cupom' }));
    expect(await screen.findByRole('form', { name: 'Editando PRIMEIRA10' })).toBeInTheDocument();

    // O "voltar" leva à tabela, e o "Novo cupom" pergunta por onde começar.
    await user.click(screen.getByRole('link', { name: 'Voltar para os cupons' }));
    const tabela = await screen.findByRole('table', { name: 'Cupons do cadastro' });
    expect(within(tabela).getByRole('link', { name: 'PRIMEIRA10' })).toBeInTheDocument();
    expect(within(tabela).getByText(/Automático ·/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Novo cupom/ }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Novo cupom' })).getByRole('link', { name: /Em branco/ }));
    const outro = await screen.findByRole('form', { name: 'Novo cupom' });
    await user.type(within(outro).getByLabelText('Código'), 'natal15');
    await user.type(within(outro).getByLabelText('Para que serve (uso interno)'), 'Repetido');
    await user.type(within(outro).getByLabelText('Percentual do desconto'), '15');
    await user.click(screen.getByRole('button', { name: 'Salvar cupom' }));
    expect(await within(outro).findByText('Outro cupom já usa este código')).toBeInTheDocument();
  });

  it('a lista filtra por situação na URL, e o voltar do editor devolve o mesmo filtro', async () => {
    const user = userEvent.setup();
    entrarComoAdmin();
    criarCupomDeTeste({ codigo: 'VALENDO' });
    criarCupomDeTeste({ codigo: 'DESLIGADO', ativo: false });
    criarCupomDeTeste({ codigo: 'FUTURO', valido_de: '2999-01-01' });
    renderApp('/admin/cupons');

    const tabela = await screen.findByRole('table', { name: 'Cupons do cadastro' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(4);
    const situacao = screen.getByRole('group', { name: 'Situação' });
    expect(within(situacao).getByRole('button', { name: /Inativos 1/ })).toBeInTheDocument();

    await user.click(within(situacao).getByRole('button', { name: /Inativos/ }));
    expect(within(tabela).getByRole('link', { name: 'DESLIGADO' })).toBeInTheDocument();
    expect(within(tabela).queryByRole('link', { name: 'VALENDO' })).not.toBeInTheDocument();

    await user.click(within(tabela).getByRole('link', { name: 'DESLIGADO' }));
    expect(await screen.findByRole('form', { name: 'Editando DESLIGADO' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Voltar para os cupons' }));
    const devolta = await screen.findByRole('table', { name: 'Cupons do cadastro' });
    expect(within(devolta).queryByRole('link', { name: 'FUTURO' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Inativos/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('o modelo abre um cupom novo preenchido, sem salvar nada antes do Salvar', async () => {
    const user = userEvent.setup();
    entrarComoAdmin();
    renderApp('/admin/cupons');

    await user.click(await screen.findByRole('button', { name: /Criar o primeiro cupom/ }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Novo cupom' })).getByRole('link', { name: /Promoção relâmpago/ }));
    const editor = await screen.findByRole('form', { name: 'Novo cupom' });
    expect(within(editor).getByLabelText('Código')).toHaveValue('RELAMPAGO');
    expect(within(editor).getByLabelText('Percentual do desconto')).toHaveValue('80');
    expect(within(editor).getByLabelText('Limite total de usos')).toHaveValue(50);
    expect(within(editor).getByLabelText('Usos por pessoa')).toHaveValue(1);

    await user.click(screen.getByRole('link', { name: 'Voltar para os cupons' }));
    expect(await screen.findByText('cupons.length === 0')).toBeInTheDocument();
  });
});
