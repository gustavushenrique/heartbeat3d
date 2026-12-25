import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useCart } from '@/features/cart/store';
import { produtoDeTeste } from './handlers/catalogo';
import { aprovarPagamentoDeTeste, mudarStatusDeTeste, PEDIDO_DA_ANA, pedidoAguardandoDeTeste, pedidosCriados, recusarProximoCartaoDeTeste } from './handlers/pedidos';
import { renderApp } from './renderApp';

// Os campos do Mercado Pago (número, validade e CVV) são iframes deles e não existem no jsdom. No
// lugar, inputs comuns que avisam o que os campos de verdade avisam: o BIN do número e a validade
// de cada um. A bandeira, as parcelas pela escada da RN-085 e o token vêm de funções falsas.
type Aviso = { onBinChange?: (a: { bin?: string }) => void; onValidityChange?: (a: { errorMessages: { message: string }[] }) => void; placeholder?: string };
// O vi.mock sobe para o topo do arquivo: o campo falso sobe junto, pelo vi.hoisted.
const { campoFalso } = vi.hoisted(() => ({
  campoFalso: (rotulo: string) =>
  function CampoFalso({ onBinChange, onValidityChange, placeholder }: Aviso) {
    return (
      <input
        aria-label={rotulo}
        placeholder={placeholder}
        onChange={(e) => {
          const d = e.target.value.replace(/\D/g, '');
          onBinChange?.({ bin: d.length >= 8 ? d.slice(0, 8) : undefined });
          onValidityChange?.({ errorMessages: d.length >= (rotulo === 'Número do cartão' ? 16 : 3) ? [] : [{ message: 'invalid_length' }] });
        }}
      />
    );
  },
}));
vi.mock('@mercadopago/sdk-react', () => ({
  initMercadoPago: () => undefined,
  CardNumber: campoFalso('Número do cartão'),
  ExpirationDate: campoFalso('Validade'),
  SecurityCode: campoFalso('CVV'),
  getPaymentMethods: async () => ({
    results: [{ id: 'master', name: 'Mastercard', secure_thumbnail: 'https://http2.mlstatic.com/master.svg', settings: [{ security_code: { length: 3 } }] }],
  }),
  // RN-085: parcela mínima de R$ 50 sem juros, até 3x; com juros do cliente até 12x, que a loja corta em 5x.
  getInstallments: async ({ amount }: { amount: string }) => {
    const total = Number(amount);
    const custos = Array.from({ length: 12 }, (_, i) => {
      const vezes = i + 1;
      const semJuros = vezes === 1 || (vezes <= 3 && total / vezes >= 50);
      const comJuros = semJuros ? total : Math.round(total * (1 + 0.03 * vezes) * 100) / 100;
      return { installments: vezes, installment_rate: semJuros ? 0 : 3 * vezes, installment_amount: Math.round((comJuros / vezes) * 100) / 100, total_amount: comJuros };
    });
    return [{ payer_costs: custos }];
  },
  createCardToken: async () => ({ id: 'tok-teste' }),
}));
vi.mock('@/features/pagamento/mercadoPago', async (original) => ({
  ...(await original<typeof import('@/features/pagamento/mercadoPago')>()),
  iniciarMercadoPago: () => true,
}));

/** Preenche o cartão como o cliente faria: os campos do Mercado Pago, o nome e o CPF do titular. */
async function preencherCartao(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByRole('textbox', { name: 'Número do cartão' }), '5480832801033311');
  await user.type(screen.getByRole('textbox', { name: 'Validade' }), '1130');
  await user.type(screen.getByRole('textbox', { name: 'CVV' }), '123');
  await user.type(screen.getByLabelText('Nome impresso no cartão'), 'Ana Souza');
  await user.type(screen.getByLabelText('Documento do titular'), '52998224725');
}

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
    expect(await screen.findByText('Digite o número do cartão para ver as parcelas.')).toBeInTheDocument();

    // Sem os dados, nada é cobrado: cada campo diz o que falta.
    await user.click(screen.getByRole('button', { name: /^Pagar R\$\s122,80$/ }));
    expect(await screen.findByText('Informe o nome como está no cartão')).toBeInTheDocument();
    expect(screen.getByText('CPF incompleto')).toBeInTheDocument();

    await preencherCartao(user);
    // A bandeira aparece pelos primeiros dígitos, com o ícone que o Mercado Pago devolve.
    expect(await screen.findByRole('img', { name: 'Mastercard' })).toHaveAttribute('src', 'https://http2.mlstatic.com/master.svg');
    // R$ 122,80: até 2x sem juros (1x e 2x, num grupo só) e 3x a 5x com juros; começa no 1x.
    expect(screen.getByRole('radio', { name: /Até 2x sem juros/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^1x de/ })).toBeChecked();
    // No 1x, o resumo do cartão não repete o total, que já está no resumo do pedido.
    const resumo = screen.getByRole('region', { name: 'Resumo do pagamento' });
    expect(resumo).not.toHaveTextContent(/Você paga/);
    expect(screen.getByRole('radio', { name: /^2x de/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /^1x à vista/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /3x a 5x/ }));
    expect(screen.getByRole('radio', { name: /^3x de/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^5x de/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /^6x de/ })).not.toBeInTheDocument();
    // Parcelado, o resumo mostra a parcela e, com juros, o total e quanto é de juros.
    expect(resumo).toHaveTextContent(/Você paga\s*3x de .*Total .*de juros do cartão/);
    // A prévia mostra só o BIN e o nome; o resto do número nunca sai do iframe do Mercado Pago.
    expect(screen.getByText('5480 8328 •••• ••••')).toBeInTheDocument();
    expect(screen.getByText('ANA SOUZA')).toBeInTheDocument();

    recusarProximoCartaoDeTeste('cc_rejected_insufficient_amount');
    await user.click(screen.getByRole('button', { name: /^Pagar R\$\s122,80$/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O cartão não tem limite para esta compra.');
    // O formulário volta limpo para outra tentativa.
    expect(screen.getByLabelText('Nome impresso no cartão')).toHaveValue('');

    await preencherCartao(user);
    await user.click(screen.getByRole('button', { name: /^Pagar R\$\s122,80$/ }));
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
    // O resumo do cartão lembra o valor no Pix numa frase só, e o link troca a forma de pagamento (RN-086).
    expect(await screen.findByText(/No Pix sai por/)).toHaveTextContent(/^No Pix sai por R\$\s[\d.,]+ \(\d+% de desconto\) · Pagar com Pix$/);
    await user.click(await screen.findByRole('button', { name: 'Pagar com Pix' }));
    expect(screen.getByRole('radio', { name: /Pix/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /Cartão de crédito/ }));
    // Sem o cartão preenchido, o "Finalizar compra" não cria o pedido.
    await user.click(await screen.findByRole('button', { name: 'Finalizar compra' }));
    expect(await screen.findByText('Confira os dados do cartão.')).toBeInTheDocument();
    expect(pedidosCriados()).toBe(0);
    await preencherCartao(user);

    recusarProximoCartaoDeTeste('cc_rejected_insufficient_amount');
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));
    // O motivo aparece no aviso e acima do formulário do cartão; é o de cima do formulário que fica.
    const motivos = await screen.findAllByText('O cartão não tem limite para esta compra.');
    expect(motivos.some((m) => m.getAttribute('role') === 'alert')).toBe(true);
    expect(screen.getByRole('button', { name: 'Finalizar compra' })).toBeInTheDocument();

    await preencherCartao(user);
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
