import { Fragment, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Icon, MarbleBackground } from '@/components/ds';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import { NotificationBell } from '@/components/Toast';
import { useAlturaDoCabecalho } from './useAlturaDoCabecalho';
import { useTransicaoDeTela } from './useTransicaoDeTela';
import styles from './Layout.module.css';
import { Logo } from './Logo';

const STEPS = ['carrinho', 'entrega e pagamento', 'confirmação'];

function Steps({ current }: { current: number }) {
  return (
    <ol aria-label="Etapas da compra" className={styles.steps}>
      {STEPS.map((s, i) => (
        <Fragment key={s}>
          {i > 0 && (
            <li aria-hidden="true" className={styles.stepSep}>
              →
            </li>
          )}
          <li aria-current={i === current ? 'step' : undefined} className={i < current ? styles.stepDone : i === current ? styles.stepNow : styles.stepNext}>
            {String(i + 1).padStart(2, '0')} {s}
            {i < current && (
              <>
                <Icon name="check" size={14} strokeWidth={2.5} className={styles.stepIcon} />
                <span className="visually-hidden"> (concluída)</span>
              </>
            )}
          </li>
        </Fragment>
      ))}
    </ol>
  );
}

/** Layout do checkout e da confirmação: mármore, header enxuto com etapas, sem navegação de categorias. */
export function FlowLayout() {
  const { pathname } = useLocation();
  const current = pathname.startsWith('/pedido') ? 2 : 1;
  const cabecalho = useAlturaDoCabecalho();
  const conteudo = useTransicaoDeTela<HTMLDivElement>(pathname);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className={styles.shell}>
      <MarbleBackground />
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <header ref={cabecalho} className={styles.header}>
        <div className={`container ${styles.headerInner} ${styles.headerFlow}`}>
          <Logo />
          <Steps current={current} />
          <div className={styles.tools}>
            {current === 1 && (
              <span className={styles.secure}>
                <Icon name="lock" size={16} />
                Pagamento seguro
              </span>
            )}
            <ThemeToggle />
            <NotificationBell />
          </div>
        </div>
      </header>
      <div ref={conteudo} id="conteudo" className={styles.content}>
        <Outlet />
      </div>
    </div>
  );
}
