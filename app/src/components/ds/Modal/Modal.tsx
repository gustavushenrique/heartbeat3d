import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icon/Icon';
import styles from './Modal.module.css';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Texto curto abaixo do título. */
  description?: ReactNode;
  children: ReactNode;
  size?: 'md' | 'lg';
  /** Sem cabeçalho visível (ex.: paleta de comandos); o título continua para leitor de tela. */
  bare?: boolean;
}

/** Duração da saída, a mesma de --duration-rapida no CSS. */
const SAIDA_MS = 150;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Diálogo modal: foco preso dentro, Esc fecha, devolve o foco para quem abriu, trava a rolagem da página. */
export function Modal({ open, onClose, title, description, children, size = 'md', bare }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Fechar não some na hora: a caixa sai em 150 ms. Nesse intervalo o diálogo já não existe para o
  // leitor de tela nem para o mouse (aria-hidden, sem eventos); só a imagem esmaece. Com "reduzir
  // movimento", ou quando quem usa tira o Modal da tela, ele sai de imediato.
  const [montado, setMontado] = useState(open);
  const [saindo, setSaindo] = useState(false);
  useEffect(() => {
    if (open) {
      setMontado(true);
      setSaindo(false);
      return;
    }
    if (!montado) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setMontado(false);
      return;
    }
    setSaindo(true);
    const fim = setTimeout(() => {
      setMontado(false);
      setSaindo(false);
    }, SAIDA_MS);
    return () => clearTimeout(fim);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reage só à abertura e ao fechamento.
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const box = ref.current;
    const first = box?.querySelector<HTMLElement>('[data-autofocus]') ?? box?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? box)?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
      if (e.key === 'Tab' && box) {
        const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (!items.length) return;
        const a = items[0]!;
        const z = items[items.length - 1]!;
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  if (!open && !montado) return null;
  return createPortal(
    <div
      className={[styles.overlay, saindo && styles.saindo].filter(Boolean).join(' ')}
      aria-hidden={saindo || undefined}
      onMouseDown={(e) => !saindo && e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={[styles.box, size === 'lg' && styles.lg, bare && styles.bare].filter(Boolean).join(' ')}
      >
        <div className={bare ? 'visually-hidden' : styles.head}>
          <div>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            {description && (
              <p id={descId} className={styles.desc}>
                {description}
              </p>
            )}
          </div>
          {!bare && (
            <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar">
              <Icon name="x" size={18} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
