import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { cancelarPedido, type Pedido } from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import { Button, Modal } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { formatMoney } from '@/lib/format';
import styles from './pagamento.module.css';

/**
 * "Cancelar pedido" na página do pedido (RN-087): até a fila. Pago, o servidor devolve tudo,
 * frete inclusive, e o cupom volta (RN-088). A tela só confirma e mostra o que a API respondeu.
 */
export function CancelarPedido({ pedido, token }: { pedido: Pedido; token?: string }) {
  const [aberto, setAberto] = useState(false);
  if (!pedido.pode_cancelar) return null;
  return (
    // Um link discreto no fim do resumo: o cancelamento existe, mas não compete com o pedido.
    <p className={styles.cancelar}>
      Mudou de ideia?{' '}
      <button type="button" className={styles.linkPerigo} onClick={() => setAberto(true)}>
        Cancelar pedido
      </button>
      {aberto && <DialogoDeCancelamento pedido={pedido} token={token} onClose={() => setAberto(false)} />}
    </p>
  );
}

function DialogoDeCancelamento({ pedido, token, onClose }: { pedido: Pedido; token?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [motivo, setMotivo] = useState('');
  const pago = pedido.status !== 'AGUARDANDO_PAGAMENTO';
  const cancelar = useMutation({
    mutationFn: () => cancelarPedido(pedido.id, motivo.trim(), token),
    onSuccess: (atualizado) => {
      qc.setQueryData(queryKeys.order(pedido.id), atualizado);
      notify.ok('Pedido cancelado', pago ? { description: 'O valor volta pelo mesmo meio do pagamento. Mandamos os detalhes por e-mail.' } : {});
      onClose();
    },
    onError: (erro) => notifyFromProblem(erro, { title: 'Não deu para cancelar o pedido.' }),
  });

  const descricao = pago
    ? `${formatMoney(pedido.total_centavos)} voltam ${pedido.forma_pagamento === 'PIX' ? 'para a conta que pagou o Pix' : 'no cartão'}, frete inclusive. Se usou cupom, ele volta a valer.`
    : 'Nada foi cobrado ainda. Se usou cupom, ele volta a valer.';

  return (
    <Modal open onClose={onClose} title={`Cancelar o pedido ${pedido.numero_exibido}?`} description={descricao}>
      <label className={styles.rotulo} htmlFor={`motivo-${pedido.id}`}>
        Quer contar o motivo? (opcional)
      </label>
      <textarea id={`motivo-${pedido.id}`} className={styles.motivo} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <div className={styles.acoesDoDialogo}>
        <Button variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button onClick={() => cancelar.mutate()} loading={cancelar.isPending}>
          Cancelar pedido
        </Button>
      </div>
    </Modal>
  );
}
