import type { ReactNode } from 'react';
import { NotificationBell } from '@/components/Toast';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import { useAlturaDoCabecalho } from './useAlturaDoCabecalho';
import styles from './AdminHeader.module.css';

interface Props {
  /** Etiqueta pequena acima do título ("cadastro", "dados de exemplo"). */
  eyebrow?: ReactNode;
  title: ReactNode;
  /** Texto de apoio abaixo do título. */
  lead?: ReactNode;
  /** Botões de ação da tela, à direita, antes das ferramentas do painel. */
  children?: ReactNode;
}

/**
 * Cabeçalho de toda tela do admin: título à esquerda; à direita, na mesma linha, as ações da tela e
 * as ferramentas do painel (tema e sininho), separadas por um divisor. As ferramentas moram aqui,
 * e não numa barra própria do layout, para não sobrar uma faixa vazia acima do título nem
 * encavalar nos botões. Em tela estreita, ações e ferramentas descem para baixo do título.
 */
export function AdminHeader({ eyebrow, title, lead, children }: Props) {
  // O admin não tem cabeçalho fixo: os avisos aparecem logo abaixo deste.
  const medir = useAlturaDoCabecalho();
  return (
    <header ref={medir} className={styles.head}>
      <div className={styles.titleBlock}>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1 className={styles.title}>{title}</h1>
        {lead && <p className={styles.lead}>{lead}</p>}
      </div>
      <div className={styles.side}>
        {children && <div className={styles.actions}>{children}</div>}
        {children && <span className={styles.divider} aria-hidden="true" />}
        <AdminTools />
      </div>
    </header>
  );
}

/** Tema e sininho, também usados na barra fixa do editor de produto. */
export function AdminTools() {
  return (
    <div className={styles.tools}>
      <ThemeToggle />
      <NotificationBell />
    </div>
  );
}

/** O divisor entre as ações da tela e as ferramentas do painel, para quem monta a própria barra. */
export const AdminDivider = () => <span className={styles.divider} aria-hidden="true" />;
