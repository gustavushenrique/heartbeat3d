import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { server } from '@/mocks/server';
import { resetDb } from '@/mocks/db';
import { resetAccounts } from '@/mocks/accounts';
import { resetExtras } from '@/mocks/extras';
import { useSession } from '@/features/account/session';
import { useCart } from '@/features/cart/store';
import { useMenuDoAdmin } from '@/features/admin/menu';
import { resetAvisos } from '@/components/Toast';
import { acessoDeTeste, resetAcessoDeTeste, TOKEN_HUMANO_DE_TESTE } from './handlers/acesso';
import { carrinhoDeTeste, resetCarrinhoDeTeste } from './handlers/carrinho';
import { pedidosDeTeste, resetPedidosDeTeste } from './handlers/pedidos';
import { cuponsDeTeste, resetCuponsDeTeste } from './handlers/cupons';
import { bannersDeTeste, resetBannersDeTeste } from './handlers/banners';
import { catalogoDeTeste, resetCatalogoDeTeste } from './handlers/catalogo';
import { clientesDeTeste, resetClientesDeTeste } from './handlers/clientes';
import { personalizacaoDeTeste } from './handlers/personalizacao';
import { produtosDeTesteDoAdmin, resetProdutosDeTeste } from './handlers/produtos';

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

// Widget falso do Turnstile: entrega um token na hora, sem carregar o script do Cloudflare. A
// conferência de verdade é do servidor (RN-158) e é testada na API.
window.turnstile = {
  render: (_caixa, opcoes) => {
    queueMicrotask(() => opcoes.callback(TOKEN_HUMANO_DE_TESTE));
    return 'widget-de-teste';
  },
  reset: () => {},
  remove: () => {},
};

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
// Acesso, dados do cliente, catálogo, carrinho, frete, pedidos e admin de personalização já são da API real: nos testes de tela, quem responde
// /api/v1 são os simuladores de src/test/handlers. Eles entram a cada teste porque o
// resetHandlers os remove.
beforeEach(() => server.use(...acessoDeTeste, ...clientesDeTeste, ...catalogoDeTeste, ...carrinhoDeTeste, ...pedidosDeTeste, ...cuponsDeTeste, ...bannersDeTeste, ...personalizacaoDeTeste, ...produtosDeTesteDoAdmin));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetAcessoDeTeste();
  resetClientesDeTeste();
  resetCatalogoDeTeste();
  resetCarrinhoDeTeste();
  resetPedidosDeTeste();
  resetCuponsDeTeste();
  resetBannersDeTeste();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  resetProdutosDeTeste();
  useSession.getState().signOut();
  resetDb();
  resetAccounts();
  resetExtras();
  useCart.setState({ items: [] });
  useMenuDoAdmin.setState({ recolhido: false });
  resetAvisos();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterAll(() => server.close());
