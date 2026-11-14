import { Link } from 'react-router-dom';
import { brand } from '@/config/brand';
import styles from './Layout.module.css';

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className={styles.logo}>
      <span className={styles.mark} aria-hidden="true" data-logo-mark>
        {brand.mark}
      </span>
      <span>{brand.name}</span>
      <span className="visually-hidden"> — página inicial</span>
    </Link>
  );
}
