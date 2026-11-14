import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'md' | 'sm';

interface Common {
  variant?: ButtonVariant;
  /** `sm` (36px) só dentro da tabela do admin. */
  size?: ButtonSize;
  /** Ocupa a largura toda (checkout e carrinho). */
  block?: boolean;
  children?: ReactNode;
}

function buttonClass({ variant = 'primary', size = 'md', block }: Common, extra?: string) {
  return [styles.btn, styles[variant], size === 'sm' && styles.sm, block && styles.block, extra].filter(Boolean).join(' ');
}

export interface ButtonProps extends Common, ButtonHTMLAttributes<HTMLButtonElement> {
  /** Mostra estado de carregamento e desabilita o botão. */
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, block, loading, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClass({ variant, size, block }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  );
});

export type ButtonLinkProps = Common & LinkProps;

/** Mesmo visual do Button, mas é um link de verdade (navegação). */
export function ButtonLink({ variant, size, block, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClass({ variant, size, block }, className)} {...rest}>
      {children}
    </Link>
  );
}
