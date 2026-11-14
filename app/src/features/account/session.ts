import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { configureAuth } from '@/api/client';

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

interface SessionState {
  token: string | null;
  /** Primeiro nome, para o header ("Oi, Ana"). */
  firstName: string | null;
  signIn: (token: string, name: string) => void;
  signOut: () => void;
}

export const SESSION_KEY = 'pn-session';

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      token: null,
      firstName: null,
      signIn: (token, name) => set({ token, firstName: name.split(' ')[0] ?? name }),
      signOut: () => set({ token: null, firstName: null }),
    }),
    { name: SESSION_KEY, version: 1, storage: createJSONStorage(() => safeStorage) },
  ),
);

configureAuth({ getToken: () => useSession.getState().token, onUnauthorized: () => useSession.getState().signOut() });
