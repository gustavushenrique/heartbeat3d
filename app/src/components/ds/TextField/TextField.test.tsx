import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TextField } from './TextField';

describe('TextField de senha', () => {
  it('o olho mostra e esconde o que foi digitado, e diz o estado', async () => {
    const user = userEvent.setup();
    render(<TextField label="Senha" type="password" defaultValue="segredo-forte" />);
    const campo = screen.getByLabelText('Senha');
    expect(campo).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(campo).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Esconder senha' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Esconder senha' }));
    expect(campo).toHaveAttribute('type', 'password');
  });

  it('campo que não é de senha não tem o botão', () => {
    render(<TextField label="E-mail" type="email" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
