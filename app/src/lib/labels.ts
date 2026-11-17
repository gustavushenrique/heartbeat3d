import type { ContactChannel, Material, OrderStatus, PaymentMethod, TicketCategory, TicketStatus, QuoteKind, QuoteStatus } from '@/api/types';

// As categorias (nome, título, comando e descrição) vêm de GET /categorias desde o módulo 3.

export const statusLabel: Record<OrderStatus, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  pago: 'Pago',
  fila: 'Na fila',
  imprimindo: 'Imprimindo',
  enviado: 'Enviado',
  entregue: 'Entregue',
  atrasado: 'Atrasado',
  cancelado: 'Cancelado',
};

export const paymentLabel: Record<PaymentMethod, string> = {
  pix: 'Pix',
  cartao: 'Cartão de crédito',
  boleto: 'Boleto',
};

export const materialShort: Record<Material, string> = { pla: 'PLA', petg: 'PETG' };

export const ticketCategoryLabel: Record<TicketCategory, string> = {
  pagamento_duplicado: 'Pagamento duplicado',
  nao_recebi: 'Não recebi meu pedido',
  danificado: 'Chegou danificado',
  nao_corresponde_fotos: 'Não corresponde às fotos',
  produto_errado: 'Veio o produto errado',
  texto_errado: 'Texto personalizado errado',
  atraso: 'Atraso na produção ou entrega',
  outro: 'Outro assunto',
};

export const ticketStatusLabel: Record<TicketStatus, string> = {
  aberto: 'Aberto',
  em_analise: 'Em análise',
  respondido: 'Respondido',
  resolvido: 'Resolvido',
};

export const channelLabel: Record<ContactChannel, string> = {
  site: 'pelo site',
  whatsapp: 'pelo WhatsApp',
  telefone: 'por ligação',
  email: 'por e-mail',
};

export const quoteKindLabel: Record<QuoteKind, string> = {
  sala_reuniao: 'Placas de sala de reunião',
  brinde_time: 'Brindes para o time',
  porta_escritorio: 'Placas de porta do escritório',
  evento: 'Evento ou meetup',
  outro: 'Outra coisa',
};

export const quoteStatusLabel: Record<QuoteStatus, string> = {
  novo: 'Novo',
  em_contato: 'Em contato',
  proposta_enviada: 'Proposta enviada',
  fechado: 'Fechado',
  perdido: 'Não rolou',
};
