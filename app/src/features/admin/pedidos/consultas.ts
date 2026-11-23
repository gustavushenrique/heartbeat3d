import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  contadoresDoAdmin,
  definirNovaPrevisao,
  estornarPedido,
  listarPedidosDoAdmin,
  mudarStatusDoPedido,
  obterPedidoDoAdmin,
  resumoDosPagamentos,
  type FiltroDePedidosDoAdmin,
  type PedidoDoAdmin,
  type StatusDoPedido,
} from '@/api/endpoints';

/** Tudo do admin de pedidos fica sob a mesma chave: uma mudança recarrega a lista, o detalhe e o menu. */
export const CHAVE_DOS_PEDIDOS_DO_ADMIN = ['admin', 'pedidos'] as const;
const chaves = {
  lista: (f: FiltroDePedidosDoAdmin) => [...CHAVE_DOS_PEDIDOS_DO_ADMIN, 'lista', f] as const,
  pedido: (id: string) => [...CHAVE_DOS_PEDIDOS_DO_ADMIN, 'pedido', id] as const,
  pagamentos: (id: string) => [...CHAVE_DOS_PEDIDOS_DO_ADMIN, 'pagamentos', id] as const,
  contadores: [...CHAVE_DOS_PEDIDOS_DO_ADMIN, 'contadores'] as const,
};

/** A lista filtrada no servidor. A página anterior fica na tela enquanto a nova chega. */
export const useListaDePedidos = (f: FiltroDePedidosDoAdmin) =>
  useQuery({ queryKey: chaves.lista(f), queryFn: ({ signal }) => listarPedidosDoAdmin(f, signal), placeholderData: keepPreviousData });

export const usePedidoDoAdmin = (id: string) => useQuery({ queryKey: chaves.pedido(id), queryFn: ({ signal }) => obterPedidoDoAdmin(id, signal), retry: false });

export const usePagamentosDoPedido = (id: string) => useQuery({ queryKey: chaves.pagamentos(id), queryFn: ({ signal }) => resumoDosPagamentos(id, signal) });

/** Os números do menu (PT-038): recarregados a cada minuto, para o pedido pago aparecer sem recarregar a página. */
export const useContadoresDoAdmin = () => useQuery({ queryKey: chaves.contadores, queryFn: ({ signal }) => contadoresDoAdmin(signal), refetchInterval: 60_000 });

function useRecarregar() {
  const qc = useQueryClient();
  return (atualizado?: PedidoDoAdmin) => {
    if (atualizado) qc.setQueryData(chaves.pedido(atualizado.id), atualizado);
    void qc.invalidateQueries({ queryKey: CHAVE_DOS_PEDIDOS_DO_ADMIN });
    // A página do cliente do mesmo pedido, se estiver no cache, também muda.
    void qc.invalidateQueries({ queryKey: ['order'] });
  };
}

export function useMudarStatus(id: string) {
  const recarregar = useRecarregar();
  return useMutation({
    mutationFn: ({ status, observacao }: { status: StatusDoPedido; observacao: string }) => mudarStatusDoPedido(id, status, observacao),
    onSuccess: recarregar,
  });
}

export function useNovaPrevisao(id: string) {
  const recarregar = useRecarregar();
  return useMutation({ mutationFn: ({ data, motivo }: { data: string; motivo: string }) => definirNovaPrevisao(id, data, motivo), onSuccess: recarregar });
}

export function useEstornar(id: string) {
  const recarregar = useRecarregar();
  return useMutation({
    mutationFn: ({ chave, ...corpo }: { chave: string; valor_centavos: number; inclui_frete: boolean; motivo: string; comprovante?: string }) =>
      estornarPedido(id, corpo, chave),
    onSuccess: () => recarregar(),
  });
}
