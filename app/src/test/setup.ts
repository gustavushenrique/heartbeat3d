import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from '@/mocks/server';
import { resetDb } from '@/mocks/db';
import { resetAccounts } from '@/mocks/accounts';
import { resetExtras } from '@/mocks/extras';
import { useCart } from '@/features/cart/store';
import { useToasts } from '@/features/toast/toast';

// jsdom não tem matchMedia
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

// jsdom não implementa rolagem
window.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

// O AbortSignal do jsdom não é aceito pelo fetch nativo do Node: remove o signal só nos testes.
// Instalado DEPOIS do server.listen, que também troca o fetch global (e resolve URL relativa pelo location do jsdom).
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  const mswFetch = globalThis.fetch;
  globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const { signal: _signal, ...rest } = init ?? {};
    void _signal;
    return mswFetch(input, rest);
  };
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetDb();
  resetAccounts();
  resetExtras();
  useCart.setState({ items: [] });
  useToasts.setState({ toasts: [] });
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterAll(() => server.close());
