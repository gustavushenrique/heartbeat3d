import { useSyncExternalStore } from "react";

/**
 * Diz se a media query vale agora e acompanha a mudança (girar o celular, redimensionar a
 * janela). Serve quando o layout muda de estrutura, e não só de estilo: com CSS, o mesmo
 * bloco teria de existir duas vezes no HTML, com dois botões iguais para leitor de tela e testes.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const lista = window.matchMedia(query);
      lista.addEventListener("change", avisar);
      return () => lista.removeEventListener("change", avisar);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
