import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import styles from './MenuDeAcoes.module.css';

export interface ItemDoMenu {
  rotulo: string;
  onSelect: () => void;
  /** Ação destrutiva (excluir): em vermelho. */
  perigo?: boolean;
  /** Linha separando este item dos de cima. */
  separadorAntes?: boolean;
}

const LARGURA = 240;
const DISTANCIA = 4;

/**
 * Menu "⋯" de ações de uma linha de tabela. O menu é desenhado num portal, com posição fixa
 * calculada a partir do botão: a tabela rola na horizontal (`overflow-x: auto`), e todo contêiner
 * com overflow corta o que é absoluto dentro dele. Fora dele, o menu aparece inteiro mesmo na última
 * linha, e abre para cima quando falta espaço embaixo.
 */
export function MenuDeAcoes({ rotulo, titulo, itens }: { rotulo: string; titulo: string; itens: ItemDoMenu[] }) {
  const [aberto, setAberto] = useState(false);
  const [posicao, setPosicao] = useState<{ top: number; left: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // Mede antes de pintar: o menu nunca aparece um quadro no lugar errado.
  useLayoutEffect(() => {
    if (!aberto || !botao.current || !menu.current) return;
    const b = botao.current.getBoundingClientRect();
    const altura = menu.current.offsetHeight;
    const cabeEmbaixo = b.bottom + DISTANCIA + altura <= window.innerHeight;
    const cabeEmCima = b.top - DISTANCIA - altura >= 0;
    setPosicao({
      top: !cabeEmbaixo && cabeEmCima ? b.top - DISTANCIA - altura : b.bottom + DISTANCIA,
      // Alinhado pela direita do botão, sem sair pela esquerda da tela.
      left: Math.max(DISTANCIA, b.right - LARGURA),
    });
  }, [aberto]);

  useEffect(() => {
    if (!aberto) {
      setPosicao(null);
      return;
    }
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const fora = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !botao.current?.contains(e.target as Node)) setAberto(false);
    };
    // Posição fixa não acompanha a rolagem: rolar ou redimensionar fecha o menu, em vez de deixá-lo solto.
    const fechar = (e: Event) => {
      if (e.type === 'scroll' && menu.current?.contains(e.target as Node)) return;
      setAberto(false);
    };
    document.addEventListener('mousedown', fora);
    window.addEventListener('scroll', fechar, true);
    window.addEventListener('resize', fechar);
    return () => {
      document.removeEventListener('mousedown', fora);
      window.removeEventListener('scroll', fechar, true);
      window.removeEventListener('resize', fechar);
    };
  }, [aberto]);

  const escolher = (item: ItemDoMenu) => () => {
    setAberto(false);
    item.onSelect();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const lista = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const atual = lista.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      setAberto(false);
      botao.current?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const passo = e.key === 'ArrowDown' ? 1 : -1;
      lista[(atual + passo + lista.length) % lista.length]?.focus();
    }
  };

  return (
    <>
      <button
        ref={botao}
        type="button"
        className={styles.gatilho}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? menuId : undefined}
        aria-label={rotulo}
        onClick={() => setAberto((v) => !v)}
      >
        ⋯
      </button>
      {aberto &&
        createPortal(
          <div
            ref={menu}
            id={menuId}
            role="menu"
            aria-label={titulo}
            className={styles.menu}
            // Até medir, fica invisível no topo; o useLayoutEffect posiciona antes da pintura.
            style={posicao ? { top: posicao.top, left: posicao.left } : { top: 0, left: 0, visibility: 'hidden' }}
            onKeyDown={onKeyDown}
          >
            {itens.map((item) => (
              <div key={item.rotulo} className={styles.grupo}>
                {item.separadorAntes && <span className={styles.separador} role="separator" />}
                <button type="button" role="menuitem" className={item.perigo ? styles.perigo : undefined} onClick={escolher(item)}>
                  {item.rotulo}
                </button>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
