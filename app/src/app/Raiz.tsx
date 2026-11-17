import { Outlet } from 'react-router-dom';
import { Toaster } from '@/components/Toast';

/**
 * Rota raiz: envolve todas as telas (loja, checkout, admin e /dev). Os avisos são montados aqui,
 * uma vez só, dentro do roteador, porque as ações deles ("Ver carrinho") são links.
 */
export function Raiz() {
  return (
    <>
      <Outlet />
      <Toaster />
    </>
  );
}
