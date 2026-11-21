import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from './renderApp';

describe('monte sua placa (MSW)', () => {
  it('monta, vê ao vivo, compra e confirma', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/monte-sua-placa');

    await screen.findByRole('heading', { level: 1, name: 'Monte a sua placa.' });
    const stage = () => screen.getAllByRole('img', { name: /Prévia da placa \(base/ })[0]!;
    await screen.findAllByRole('img', { name: /Prévia da placa \(base/ });
    expect(stage()).toHaveAccessibleName(/Home sweet \/ localhost/);

    // formato
    await user.click(screen.getByRole('radio', { name: /Círculo/ }));
    // cores
    const base = screen.getByRole('group', { name: 'Cor da base' });
    await user.click(within(base).getByRole('radio', { name: 'Preto' }));
    const font = screen.getByRole('group', { name: 'Cor da fonte' });
    await user.click(within(font).getByRole('radio', { name: 'Preto' }));
    expect(screen.getByText(/O texto some/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar ao carrinho' })).toBeDisabled();
    await user.click(within(font).getByRole('radio', { name: 'Branco' }));
    expect(screen.getByRole('button', { name: 'Adicionar ao carrinho' })).toBeEnabled();

    // frase: "Na minha máquina funciona!" não cabe no círculo
    expect(screen.getByRole('radio', { name: /Na minha máquina/ })).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: /Ctrl\+S/ }));
    expect(stage()).toHaveAccessibleName(/base Preto, texto Branco.*Ctrl\+S \/ na vida/);

    // textura
    await user.click(screen.getByRole('radio', { name: /Efeito fibra de carbono/ }));
    expect(stage()).toHaveAttribute('data-texture', 'fibra-carbono');
    // 79,90 − 10,00 (círculo) + 10,00 (fibra)
    expect(screen.getByText((_, el) => el?.getAttribute('aria-live') === 'polite' && /79,90/.test(el.textContent ?? ''))).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Adicionar ao carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ver carrinho' }));

    // carrinho
    expect(await screen.findByRole('heading', { level: 1, name: 'Carrinho' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Placa montada' })).toHaveAttribute('href', '/monte-sua-placa');
    // Na linha do carrinho (o aviso de "Adicionada ao carrinho" repete a descrição).
    expect(within(screen.getByRole('main')).getByText('Círculo · Efeito fibra de carbono · PLA · Preto/Branco/Verde')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Ir para o checkout' }));
    await screen.findByRole('heading', { level: 1, name: 'Finalizar compra' });
    await user.type(screen.getByLabelText('Nome completo'), 'Lucas Prado');
    await user.type(screen.getByLabelText('E-mail'), 'lucas@exemplo.com');
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    await user.click(await screen.findByRole('radio', { name: /Retirar/ }));
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' })).toBeInTheDocument();
    expect(location.pathname).toMatch(/^\/pedido\//);
    expect(await screen.findByText(/Círculo · Efeito fibra de carbono/)).toBeInTheDocument();
  });

  it('frase própria: digita, vê na prévia e o texto chega ao admin', async () => {
    const user = userEvent.setup();
    renderApp('/monte-sua-placa');
    await screen.findAllByRole('img', { name: /Prévia da placa \(base/ });
    await user.click(screen.getByRole('radio', { name: /Escrever a minha/ }));
    expect(screen.getByRole('button', { name: 'Adicionar ao carrinho' })).toBeDisabled();
    await user.type(screen.getByLabelText('Linha 1 (destaque)'), 'Rafael');
    await user.type(screen.getByLabelText('Linha 2 (opcional)'), 'em reunião');
    expect(screen.getAllByRole('img', { name: /Prévia da placa \(base/ })[0]).toHaveAccessibleName(/Rafael \/ em reunião/);
    expect(screen.getByLabelText('Linha 1 (destaque)')).toHaveAttribute('maxLength', '20');

    await user.click(screen.getByRole('button', { name: 'Adicionar ao carrinho' }));
    await user.click(await screen.findByRole('link', { name: 'Ver carrinho' }));
    await screen.findByRole('heading', { level: 1, name: 'Carrinho' });
    await user.click(screen.getByRole('link', { name: 'Ir para o checkout' }));
    await screen.findByRole('heading', { level: 1, name: 'Finalizar compra' });
    await user.type(screen.getByLabelText('Nome completo'), 'Rafael Dias');
    await user.type(screen.getByLabelText('E-mail'), 'rafael@exemplo.com');
    await user.type(screen.getByLabelText('CPF (para a nota fiscal)'), '52998224725');
    await user.type(screen.getByLabelText('WhatsApp'), '34991234567');
    await user.type(screen.getByLabelText('CEP'), '38400000');
    await user.click(screen.getByRole('button', { name: 'Calcular frete' }));
    await user.click(await screen.findByRole('radio', { name: /Retirar/ }));
    // RN-165: a frase própria aparece para conferir, e o pedido só sai com a confirmação.
    expect(screen.getByText('Rafael / em reunião', { selector: 'code' })).toBeInTheDocument();
    await user.click(screen.getByLabelText('Conferi o texto e está como eu quero'));
    await user.click(screen.getByRole('button', { name: 'Finalizar compra' }));
    await screen.findByRole('heading', { level: 1, name: 'Pedido confirmado!' });
    // O texto vai no pedido, linha por linha, e aparece na confirmação.
    expect(screen.getByText(/Rafael \/ em reunião/)).toBeInTheDocument();
  });
});
