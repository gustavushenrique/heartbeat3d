import { useQuery } from '@tanstack/react-query';
import * as api from '@/api/endpoints';
import { useSession } from './session';

export const accountKeys = {
  me: ['me'] as const,
  orders: ['me', 'orders'] as const,
  tickets: ['me', 'tickets'] as const,
  ticket: (id: string) => ['me', 'tickets', id] as const,
};

export function useMe() {
  const token = useSession((s) => s.token);
  return useQuery({ queryKey: accountKeys.me, queryFn: ({ signal }) => api.obterPerfil(signal), enabled: !!token, retry: false });
}

/** "Meus pedidos" (GET /sessao/pedidos). A primeira página basta à tela: 20 pedidos. */
export function useMyOrders() {
  const token = useSession((s) => s.token);
  return useQuery({ queryKey: accountKeys.orders, queryFn: ({ signal }) => api.listarMeusPedidos(1, signal).then((p) => p.itens), enabled: !!token });
}

export function useMyTickets() {
  const token = useSession((s) => s.token);
  return useQuery({ queryKey: accountKeys.tickets, queryFn: ({ signal }) => api.getMyTickets(signal), enabled: !!token });
}

export function useMyTicket(id: string) {
  const token = useSession((s) => s.token);
  return useQuery({ queryKey: accountKeys.ticket(id), queryFn: ({ signal }) => api.getMyTicket(id, signal), enabled: !!token });
}
