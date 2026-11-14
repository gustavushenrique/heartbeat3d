import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { brand } from '@/config/brand';
import { Icon, type IconName } from '@/components/ds';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import { Toaster } from '@/features/toast/Toaster';
import styles from './AdminLayout.module.css';

const NAV: { to: string; label: string; icon: IconName; ready: boolean }[] = [
  { to: '/admin/pedidos', label: 'Pedidos', icon: 'file', ready: true },
  { to: '/admin/suporte', label: 'Suporte', icon: 'chat', ready: true },
  { to: '/admin/orcamentos', label: 'Orçamentos e espera', icon: 'file', ready: true },
  { to: '/admin/faturamento', label: 'Faturamento', icon: 'cart', ready: true },
  { to: '/admin/estoque', label: 'Estoque e compras', icon: 'box', ready: true },
  { to: '/admin/calculadora', label: 'Calculadora', icon: 'info', ready: true },
  { to: '/admin/personalizacao', label: 'Personalização', icon: 'pencil', ready: true },
  // TODO(decisão): telas ainda não desenhadas.
  { to: '/admin/fila', label: 'Fila de impressão', icon: 'clock', ready: false },
  { to: '/admin/produtos', label: 'Produtos', icon: 'box', ready: false },
];

/** Layout do admin: liso (sem mármore), menu lateral em marinho-fill com texto branco. Desktop. */
export function AdminLayout() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className={styles.shell}>
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <nav aria-label="Admin" className={styles.side}>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            {brand.mark}
          </span>
          <span className={styles.name}>{brand.name}</span>
          <span className={styles.tag}>admin</span>
        </div>
        <ul className={styles.menu}>
          {NAV.map((n) => (
            <li key={n.to}>
              {n.ready ? (
                <NavLink to={n.to} className={styles.item}>
                  <Icon name={n.icon} size={18} />
                  {n.label}
                </NavLink>
              ) : (
                <span className={`${styles.item} ${styles.soon}`} aria-disabled="true">
                  <Icon name={n.icon} size={18} />
                  {n.label}
                  <span className={styles.soonTag}>em breve</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        <Link to="/" className={`${styles.item} ${styles.store}`}>
          Ver loja
          <Icon name="arrowRight" size={16} />
        </Link>
      </nav>
      <div className={styles.main}>
        <div className={styles.topbar}>
          <ThemeToggle />
        </div>
        <div id="conteudo">
          <Outlet />
        </div>
      </div>
      <Toaster />
    </div>
  );
}
