import { render } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useRoutes } from 'react-router-dom';
import { Providers } from '@/app/providers';
import { routes } from '@/app/routes';

// MemoryRouter + useRoutes (mesmas rotas do app). O roteador de dados (createMemoryRouter)
// cria Request com o AbortSignal do jsdom, que o fetch nativo do Node rejeita.
const loc = { pathname: '', search: '' };

function App() {
  const l = useLocation();
  loc.pathname = l.pathname;
  loc.search = l.search;
  return useRoutes(routes);
}

export function renderApp(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const utils = render(
    <Providers client={client}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    </Providers>,
  );
  return { ...utils, client, location: loc };
}
