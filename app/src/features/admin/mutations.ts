import { useMutation, useQueryClient } from '@tanstack/react-query';
import { patchOrderStatus, requestSvg } from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import type { AdminOrderRow, OrderStatus } from '@/api/types';
import { statusLabel } from '@/lib/labels';
import { toast } from '@/features/toast/toast';

type Snapshot = [readonly unknown[], AdminOrderRow[] | undefined][];

/** PATCH de status com atualização otimista: a tabela muda na hora e volta se o servidor recusar. */
export function useChangeStatus() {
  const qc = useQueryClient();
  return useMutation<void, Error, { id: string; number: string; status: OrderStatus }, { snapshot: Snapshot }>({
    mutationFn: ({ id, status }) => patchOrderStatus(id, status),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ['admin', 'orders'] });
      const snapshot = qc.getQueriesData<AdminOrderRow[]>({ queryKey: ['admin', 'orders'] });
      qc.setQueriesData<AdminOrderRow[]>({ queryKey: ['admin', 'orders'] }, (rows) => rows?.map((r) => (r.id === id ? { ...r, status } : r)));
      return { snapshot };
    },
    onError: (err, { number }, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data));
      toast({ tone: 'error', title: `Não deu para mudar o status do #${number}.`, detail: err.message });
    },
    onSuccess: (_, { number, status }) => {
      toast({ tone: 'success', title: `#${number} agora está "${statusLabel[status]}".` });
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'orders'] });
      void qc.invalidateQueries({ queryKey: queryKeys.batches });
    },
  });
}

/** POST /svg → 202 { jobId }. No futuro chama o gerador Python. */
export function useGenerateSvg() {
  return useMutation({
    mutationFn: async (rows: Pick<AdminOrderRow, 'id' | 'number'>[]) => Promise.all(rows.map(async (r) => ({ ...r, ...(await requestSvg(r.id)) }))),
    onSuccess: (jobs) => {
      if (jobs.length === 1) {
        toast({ tone: 'info', title: `SVG do #${jobs[0]!.number} entrou na fila.`, detail: `job ${jobs[0]!.jobId}` });
      } else {
        toast({ tone: 'info', title: `${jobs.length} SVGs entraram na fila.`, detail: jobs.map((j) => `#${j.number}`).join(' ') });
      }
    },
    onError: (err) => toast({ tone: 'error', title: 'Não deu para enfileirar o SVG.', detail: err.message }),
  });
}
