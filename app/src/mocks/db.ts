// "Banco" em memória do MSW, para os módulos que ainda não migraram. Valores FICTÍCIOS (ver
// _aviso em mocks/*.json). O catálogo da loja saiu daqui no módulo 3: vem da API.
import pedidosJson from '../../mocks/pedidos.json';
import type { AdminOrderRow } from '@/api/types';
import { resetFinance } from './finance';
import { produtoDoMockPorTitulo } from './produtosDoMock';

// Os pedidos de exemplo (pedidos.json) só pintam os lotes, a fila pública e as contas de exemplo,
// que ainda são do mock até a entrega 9.3. A lista e o detalhe do admin vêm da API desde a 9.1.
/** Linhas do admin com o acabamento do produto (o pedidos.json não traz). */
const seedRows = (): AdminOrderRow[] =>
  (pedidosJson.orders as AdminOrderRow[]).map((o) => {
    const finish = produtoDoMockPorTitulo(o.productTitle)?.finish;
    return { ...o, ...(finish ? { finish } : {}) };
  });

export const adminRows: AdminOrderRow[] = seedRows();

/** Restaura o estado inicial (usado nos testes). */
export function resetDb() {
  resetFinance();
  adminRows.splice(0, adminRows.length, ...seedRows());
}
