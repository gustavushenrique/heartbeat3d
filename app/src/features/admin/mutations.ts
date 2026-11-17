import { useMutation, useQueryClient } from '@tanstack/react-query';
import { patchOrderStatus, requestSvg } from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import type { AdminOrderRow, OrderStatus } from '@/api/types';
import { statusLabel } from '@/lib/labels';
import { notify, notifyFromProblem } from '@/components/Toast';

type Snapshot = [readonly unknown[], AdminOrderRow[] | undefined][];
type MudancaDeStatus = { id: string; number: string; status: OrderStatus };

/** PATCH de status com atualização otimista: a tabela muda na hora e volta se o servidor recusar. */
export function useChangeStatus() {
  const qc = useQueryClient();
  const mutation = useMutation<void, Error, MudancaDeStatus, { snapshot: Snapshot; anterior?: OrderStatus }>({
    mutationFn: ({ id, status }) => patchOrderStatus(id, status),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ['admin', 'orders'] });
      const snapshot = qc.getQueriesData<AdminOrderRow[]>({ queryKey: ['admin', 'orders'] });
      // O status de antes, para o "Desfazer" do aviso.
      const anterior = snapshot.flatMap(([, rows]) => rows ?? []).find((r) => r.id === id)?.status;
      qc.setQueriesData<AdminOrderRow[]>({ queryKey: ['admin', 'orders'] }, (rows) => rows?.map((r) => (r.id === id ? { ...r, status } : r)));
      return { snapshot, anterior };
    },
    onError: (err, { number }, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data));
      notifyFromProblem(err, { title: `Não deu para mudar o status do #${number}.` });
    },
    onSuccess: (_, { id, number, status }, ctx) => {
      const anterior = ctx?.anterior;
      notify({
        code: 204,
        title: 'Status atualizado',
        description: `#${number} agora está "${statusLabel[status]}".`,
        ...(anterior && anterior !== status
          ? { actions: [{ label: 'Desfazer', desfazer: true, onClick: () => mutation.mutate({ id, number, status: anterior }) }] }
          : {}),
      });
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'orders'] });
      void qc.invalidateQueries({ queryKey: queryKeys.batches });
    },
  });
  return mutation;
}

/** POST /svg → 202 { jobId }. No futuro chama o gerador Python. */
export function useGenerateSvg() {
  return useMutation({
    mutationFn: async (rows: Pick<AdminOrderRow, 'id' | 'number'>[]) => Promise.all(rows.map(async (r) => ({ ...r, ...(await requestSvg(r.id)) }))),
    onSuccess: (jobs) => {
      if (jobs.length === 1) {
        notify.accepted('SVG na fila de geração', { description: `#${jobs[0]!.number} · job ${jobs[0]!.jobId}` });
      } else {
        notify.accepted(`${jobs.length} SVGs na fila de geração`, { description: jobs.map((j) => `#${j.number}`).join(' ') });
      }
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para enfileirar o SVG.' }),
  });
}
