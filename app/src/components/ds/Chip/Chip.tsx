import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import styles from './Chip.module.css';

/** Chip de filtro como link (filtro na URL). `active` marca com aria-current. */
export function ChipLink({ active, children, ...rest }: LinkProps & { active?: boolean; children: ReactNode }) {
  return (
    <Link className={styles.chip} aria-current={active ? 'true' : undefined} {...rest}>
      {children}
    </Link>
  );
}

/** Chip de filtro como botão de alternância (aria-pressed). */
export function ChipButton({ active, children, size, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; size?: 'sm' }) {
  return (
    <button type="button" className={[styles.chip, size === 'sm' && styles.sm].filter(Boolean).join(' ')} aria-pressed={!!active} {...rest}>
      {children}
    </button>
  );
}

export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={styles.group}>
      {children}
    </div>
  );
}
