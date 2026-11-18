import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

/** localStorage com try/catch: modo privado ou storage bloqueado só deixam de lembrar a escolha. */
const armazenamento: StateStorage = {
  getItem: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* sem persistência */
    }
  },
  removeItem: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

interface MenuDoAdmin {
  /** Desktop: o menu lateral vira uma faixa só com os ícones. */
  recolhido: boolean;
  alternar: () => void;
}

/**
 * Estado do menu lateral do admin. É preferência de interface de quem usa o painel, e por isso fica
 * neste navegador: ao voltar, o menu abre como foi deixado.
 */
export const useMenuDoAdmin = create<MenuDoAdmin>()(
  persist((set) => ({ recolhido: false, alternar: () => set((s) => ({ recolhido: !s.recolhido })) }), {
    name: 'admin-menu',
    storage: createJSONStorage(() => armazenamento),
    partialize: ({ recolhido }) => ({ recolhido }),
  }),
);
