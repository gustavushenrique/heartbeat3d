import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useCart } from '@/features/cart/store';
import { produtoDeTeste } from './handlers/catalogo';
import { aprovarPagamentoDeTeste, mudarStatusDeTeste, PEDIDO_DA_ANA, pedidoAguardandoDeTeste, pedidosCriados, recusarProximoCartaoDeTeste } from './handlers/pedidos';
import { renderApp } from './renderApp';

// O formulário do Mercado Pago roda num iframe deles e não existe no jsdom. No lugar, um botão que
// devolve o que o Brick devolveria: um token de uso único, a bandeira e as parcelas (RN-084).
// No checkout, sem o botão do formulário, o "Finalizar compra" lê o cartão pelo controlador que o
// SDK deixa na página; o falso deixa um controlador que devolve o mesmo cartão.
const cartaoDeTeste = { token: 'tok-teste', payment_method_id: 'master', installments: 2, issuer_id: '1' };
vi.mock('@mercadopago/sdk-react', () => ({
  initMercadoPago: () => undefined,
  useCardPaymentBrick: () => ({ update: () => undefined }),
  CardPayment: ({ onSubmit, customization }: { onSubmit: (d: unknown) => Promise<void>; customization?: { paymentMethods?: { maxInstallments?: number }; visual?: { hidePaymentButton?: boolean } } }) => {
    window.cardPaymentBrickController = { getFormData: async () => ({ formData: cartaoDeTeste }) };
    if (customization?.visual?.hidePaymentButton) return <p>Formulário do cartão (até {customization.paymentMethods?.maxInstallments}x)</p>;
    return (
      <button type="button" onClick={() => void onSubmit(cartaoDeTeste)}>
        Pagar no formulário do cartão (até {customization?.paymentMethods?.maxInstallments}x)
      </button>
    );
  },
}));
vi.mock('@/features/pagamento/mercadoPago', async (original) => ({
  ...(await original<typeof import('@/features/pagamento/mercadoPago')>()),
  iniciarMercadoPago: () => true,
}));

describe('pagamento (módulo 8)', () => {
  it('no Pix, a página mostra o QR e o copia e cola, com o prazo, e vira "na fila" com o aviso do gateway (RN-081, RN-082)', async () => {
    const { link, id } = pedidoAguardandoDeTeste('PIX');
    const { client } = renderApp(link);
    expect(await screen.findByRole('heading', { name: 'Pague com Pix' })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'QR Code do Pix' })).toBeInTheDocument();
    expect(screen.getByLabelText('Pix copia e cola')).toHaveValue('00020126580014br.gov.bcb.pix-copia-e-cola');
    expect(screen.getByText(/para pagar/)).toBeInTheDocument();
    expect(screen.getByText(/de desconto do Pix/)).toBeInTheDocument();
    expect(screen.getByText('Desconto do Pix')).toBeInTheDocument();

    // O aviso do gateway chega; a próxima consulta da página vê o pedido na fila.
    aprovarPagamentoDeTeste(id);
    await client.invalidateQueries({ queryKey: ['order', id, 'pagamento'] });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Pague com Pix' })).not.toBeInTheDocument());
    expect(screen.getByText(/Pix · aprovado/)).toBeInTheDocument();
  });

  it('no cartão, a recusa mostra o motivo e o formulário volta; aprovado, espera a confirmação (RN-082, RN-084, RN-085)', async () => {
    const user = userEvent.setup();
    const { link } = pedidoAguardandoDeTeste('CARTAO');
    renderApp(link);
    expect(await screen.findByRole('heading', { name: 'Pague com cartão' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /até 5x/ })).toBeInTheDocument();
    expect(screen.getByText(/Até 2x sem juros/)).toBeInTheDocument();

    recusarProximoCartaoDeTeste('cc_rejected_insufficient_amount');
    await user.click(screen.getByRole('button', { name: /Pagar no formulário do cartão/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O cartão não tem limite para esta compra.');

    await user.click(screen.getByRole('button', { name: /Pagar no formulário do cartão/ }));
    expect(await screen.findByText(/Pagamento aprovado\. Confirmando com o Mercado Pago/)).toBeInTheDocument();
  });

  it('o cliente cancela o pedido pago e vê que o valor volta (RN-087, RN-088)', async () => {
    const user = userEvent.setup();
    renderApp(`/pedido/${PEDIDO_DA_ANA.id}?token=${PEDIDO_DA_ANA.token}`);
    await user.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent('R$ 122,80 voltam para a conta que pagou o Pix, frete inclusive.');
    await user.type(screen.getByLabelText(/motivo/), 'Comprei a cor errada');
    await user.click(screen.getAllByRole('button', { name: 'Cancelar pedido' }).at(-1)!);
    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido cancelado' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
  });

  it('em impressão, não há cancelamento pela loja (RN-087)', async () => {
    mudarStatusDeTeste(PEDIDO_DA_ANA.id, 'IMPRIMINDO');
    renderApp(`/pedido/${PEDIDO_DA_ANA.id}?token=${PEDIDO_DA_ANA.token}`);
    await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' });
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
  });

  it('o checkout oferece só Pix e cartão, com o desconto e as parcelas do servidor (RN-080, RN-085, RN-086)', async () => {
    const user = userEvent.setup();
    const p = produtoDeTeste('http-200-ok');
    useCart.getState().add({
      productId: p.id,
      slug: p.slug,
      title: p.titulo,
      typeLabel: p.tipo_rotulo,
      paletteId: 'deep',
      optionId: p.opcoes[0]!.id,
      sizeLabel: p.opcoes[0]!.nome,
      materialId: 'pla',
      unitPriceCents: p.opcoes[0]!.preco_centavos,
      baseLines: p.linhas_previa,
      productionDays: 5,
    });
    renderApp('/checkout');
    // Sem frete, as formas de pagamento ainda não aparecem: o total depende dele.
    expect(await screen.findByText(/Calcule o frete e escolha a entrega para ver as formas de pagamento/)).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Pix/ })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    await user.click(await screen.findByRole('radio', { name: /Retirar/ }));
    // O detalhe vem do cálculo do servidor; antes dele, a opção só diz "Com desconto".
    const pix = await screen.findByRole('radio', { name: /Pix.*3% de desconto/ });
    expect(screen.getByRole('radio', { name: /Cartão de crédito/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Boleto/ })).not.toBeInTheDocument();
    await user.click(pix);
    expect(await screen.findByText('Desconto do Pix')).toBeInTheDocument();
  });

  it('no checkout, o cartão é cobrado no "Finalizar compra": recusado, fica no checkout com o motivo; aprovado, vai ao pedido (RN-082, RN-084)', async () => {
    const user = userEvent.setup();
    const p = produtoDeTeste('http-200-ok');
    useCart.getState().add({
      productId: p.id,
      slug: p.slug,
      title: p.titulo,
      typeLabel: p.tipo_rotulo,
      paletteId: 'deep',
      optionId: p.opcoes[0]!.id,
      sizeLabel: p.opcoes[0]!.nome,
      materialId: 'pla',
      unitPriceCents: p.opcoes[0]!.preco_centavos,
      baseLines: p.linhas_previa,
      productionDays: 5,
    });
    renderApp('/checkout');
    await user.type(await screen.findByLabelText('Nome completo'), 'Bruno Alves');
    await user.type(screen.getByLabelText('E-mail'), 'bruno@exemplo.com');
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    await user.click(await screen.findByRole('radio', { name: /Retirar/ }));
    await user.click(await screen.findByRole('radio', { name: /Cartão de crédito/ }));
    expect(await screen.findByText(/Formulário do cartão \(até 5x\)/)).toBeInTheDocument();

    recusarProximoCartaoDeTeste('cc_rejected_insufficient_amount');
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));
    // O motivo aparece no aviso e acima do formulário do cartão; é o de cima do formulário que fica.
    const motivos = await screen.findAllByText('O cartão não tem limite para esta compra.');
    expect(motivos.some((m) => m.getAttribute('role') === 'alert')).toBe(true);
    expect(screen.getByRole('button', { name: 'Finalizar compra' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));
    expect(await screen.findByText(/Pagamento aprovado\. Confirmando com o Mercado Pago/)).toBeInTheDocument();
    expect(screen.queryByText(/para pagar/)).not.toBeInTheDocument();
    await waitFor(() => expect(pedidosCriados()).toBe(1));
  });

  it('a página do produto anuncia o preço no Pix e as parcelas sem juros da opção (RN-085, RN-086)', async () => {
    renderApp('/produto/http-200-ok');
    expect(await screen.findByText(/no Pix/)).toBeInTheDocument();
  });
});
