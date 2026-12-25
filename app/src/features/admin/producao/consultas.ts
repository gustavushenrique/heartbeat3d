import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  configuracaoDeProducao,
  desmarcarItemImpresso,
  lotesDeImpressao,
  marcarItemImpresso,
  salvarConfiguracaoDeProducao,
  type ConfiguracaoDeProducao,
  type PedidoDoAdmin,
} from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import { CHAVE_DOS_PEDIDOS_DO_ADMIN } from '@/features/admin/pedidos/consultas';

const chaves = {
  // Os lotes ficam sob a chave dos pedidos: marcar um item no detalhe também recarrega a fila de impressão.
  lotes: [...CHAVE_DOS_PEDIDOS_DO_ADMIN, 'lotes'] as const,
  pedido: (id: string) => [...CHAVE_DOS_PEDIDOS_DO_ADMIN, 'pedido', id] as const,
  configuracao: ['admin', 'configuracao', 'producao'] as const,
};

/** Os lotes de impressão (RN-090), montados pelo servidor com os itens ainda não impressos. */
export const useLotesDeImpressao = () => useQuery({ queryKey: chaves.lotes, queryFn: ({ signal }) => lotesDeImpressao(signal) });

/**
 * Marca ou desmarca um item como impresso (RN-179). O servidor decide o status do pedido (a primeira
 * peça o leva a IMPRIMINDO) e devolve o pedido atualizado; a lista, os lotes, os contadores e a fila
 * pública, que contam as peças, são recarregados.
 */
export function useImpressaoDoItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ pedidoId, itemId, impresso }: { pedidoId: string; itemId: string; impresso: boolean }) =>
      impresso ? marcarItemImpresso(pedidoId, itemId) : desmarcarItemImpresso(pedidoId, itemId),
    onSuccess: (atualizado: PedidoDoAdmin) => {
      qc.setQueryData(chaves.pedido(atualizado.id), atualizado);
      void qc.invalidateQueries({ queryKey: CHAVE_DOS_PEDIDOS_DO_ADMIN });
      void qc.invalidateQueries({ queryKey: queryKeys.filaPublica });
      void qc.invalidateQueries({ queryKey: ['order'] });
    },
  });
}

export const useConfiguracaoDeProducao = () => useQuery({ queryKey: chaves.configuracao, queryFn: ({ signal }) => configuracaoDeProducao(signal) });

/** Salva a capacidade e o prazo base (RN-091); o prazo da vitrine muda junto. */
export function useSalvarConfiguracaoDeProducao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: ConfiguracaoDeProducao) => salvarConfiguracaoDeProducao(c),
    onSuccess: (salva) => {
      qc.setQueryData(chaves.configuracao, salva);
      void qc.invalidateQueries({ queryKey: queryKeys.filaPublica });
    },
  });
}
