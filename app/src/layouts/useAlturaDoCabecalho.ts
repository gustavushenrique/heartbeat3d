import { useCallback, useRef } from 'react';

/**
 * Mede até onde vai o cabeçalho do layout (a borda de baixo dele na tela) e grava em
 * --altura-do-cabecalho, no :root. Os avisos usam a variável para aparecer logo abaixo, já que
 * cada layout tem uma altura: a loja tem o mega menu, o checkout não, e o admin só tem a barra
 * do tema e do sininho no canto.
 *
 * Devolve um callback ref, e não um useRef: o cabeçalho do admin só aparece depois que o papel é
 * conferido, e o callback é chamado quando o elemento entra (e sai) da página.
 */
export function useAlturaDoCabecalho() {
  const observador = useRef<ResizeObserver | null>(null);
  return useCallback((el: HTMLElement | null) => {
    observador.current?.disconnect();
    observador.current = null;
    const gravar = () =>
      document.documentElement.style.setProperty('--altura-do-cabecalho', `${el ? Math.max(el.getBoundingClientRect().bottom, 0) : 0}px`);
    gravar();
    if (!el || typeof ResizeObserver === 'undefined') return;
    observador.current = new ResizeObserver(gravar);
    observador.current.observe(el);
  }, []);
}
