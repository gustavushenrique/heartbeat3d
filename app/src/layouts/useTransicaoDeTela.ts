import { useEffect, useRef } from 'react';

/**
 * Esmaece o conteúdo ao trocar de tela, sem remontar nada: a animação roda sobre o próprio elemento
 * (Web Animations API), então estado, foco e rolagem da tela nova não são afetados. Só opacidade, sem
 * deslocamento, para a página não "pular". Quem pede "reduzir movimento" no sistema não vê nada; sem
 * suporte à API (como nos testes), também não.
 *
 * `chave` decide quando é "outra tela": o layout passa o caminho, ou uma parte dele quando um layout
 * de dentro cuida da própria troca (a conta, dentro da loja).
 */
export function useTransicaoDeTela<T extends HTMLElement>(chave: string) {
  const ref = useRef<T>(null);
  const primeira = useRef(true);
  useEffect(() => {
    // A primeira tela já chega com a página: não há o que suavizar.
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }, [chave]);
  return ref;
}
