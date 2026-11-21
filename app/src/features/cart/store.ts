import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { addItem, removeItem, setQuantity, updateCustomText, type CartItem, type NewCartItem } from './rules';

/** localStorage com try/catch: modo privado ou storage bloqueado não quebra a loja. */
const safeStorage: StateStorage = {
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

export const CART_KEY = 'pn-cart';

interface CartState {
  items: CartItem[];
  /** O código de cupom digitado (RN-065). Fica com o carrinho até o checkout; o servidor decide se vale. */
  cupom: string;
  setCupom: (codigo: string) => void;
  add: (item: NewCartItem) => void;
  setQty: (key: string, qty: number) => void;
  remove: (key: string) => void;
  setText: (key: string, text: string) => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      cupom: '',
      setCupom: (codigo) => set({ cupom: codigo.trim().toUpperCase() }),
      add: (item) => set((s) => ({ items: addItem(s.items, item) })),
      setQty: (key, qty) => set((s) => ({ items: setQuantity(s.items, key, qty) })),
      remove: (key) => set((s) => ({ items: removeItem(s.items, key) })),
      setText: (key, text) => set((s) => ({ items: updateCustomText(s.items, key, text) })),
      // O cupom sai junto: o pedido feito já o usou.
      clear: () => set({ items: [], cupom: '' }),
    }),
    {
      name: CART_KEY,
      // Versão 2 (módulo 3): os itens passaram a guardar o id da opção e os slugs do catálogo
      // real. Um carrinho antigo aponta para produtos do mock, que não existem na API, e por
      // isso é descartado em vez de convertido.
      version: 2,
      storage: createJSONStorage(() => safeStorage),
      migrate: (_antigo, versao) => (versao < 2 ? { items: [] } : (_antigo as CartState)) as CartState,
    },
  ),
);
