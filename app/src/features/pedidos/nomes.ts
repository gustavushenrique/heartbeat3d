import type { StatusDoPedido } from '@/api/endpoints';

/** Nome do status do pedido como o cliente lê (RN-077). */
export const nomeDoStatus: Record<StatusDoPedido, string> = {
  AGUARDANDO_PAGAMENTO: 'Aguardando pagamento',
  PAGO: 'Pago',
  NA_FILA: 'Na fila',
  IMPRIMINDO: 'Imprimindo',
  AGUARDANDO_POSTAGEM: 'Aguardando postagem',
  AGUARDANDO_RETIRADA: 'Pronto para retirada',
  ENVIADO: 'Enviado',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};
