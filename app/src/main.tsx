import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Providers } from '@/app/providers';
import { routes } from '@/app/routes';
import { brand } from '@/config/brand';
import { restaurarSessao } from '@/features/account/session';
import '@/styles/fonts';
import '@/styles/global.css';

async function enableMocks() {
  if (import.meta.env.VITE_USE_MOCKS !== 'true') return;
  const { worker } = await import('@/mocks/browser');
  await worker.start({ onUnhandledRequest: 'bypass', quiet: true });
}

document.title = brand.name;

enableMocks().then(() => {
  // Não espera a resposta: a loja aparece na hora, e só as telas que exigem login aguardam.
  void restaurarSessao();
  const router = createBrowserRouter(routes);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Providers>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>,
  );
});
