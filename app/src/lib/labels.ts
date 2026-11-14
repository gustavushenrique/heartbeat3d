import type { CategoryId, ContactChannel, Material, OrderStatus, PaymentMethod, TicketCategory, TicketStatus, QuoteKind, QuoteStatus } from '@/api/types';

export const CATEGORIES: CategoryId[] = ['decoracao', 'personalizaveis', 'chaveiros', 'escritorio', 'gamer', 'utilidades'];

/** Rótulo no singular (eyebrow do card quando não há tipo). */
export const categoryLabel: Record<CategoryId, string> = {
  decoracao: 'Decoração',
  personalizaveis: 'Personalizável',
  chaveiros: 'Chaveiro',
  escritorio: 'Escritório',
  gamer: 'Setup gamer',
  utilidades: 'Utilidades',
};

/** Rótulos curtos (menu, chips). */
export const categoryChip: Record<CategoryId, string> = {
  decoracao: 'Decoração',
  personalizaveis: 'Personalizáveis',
  chaveiros: 'Chaveiros',
  escritorio: 'Escritório',
  gamer: 'Gamer',
  utilidades: 'Utilidades',
};

/** Cabeçalho de cada seção: humor no título, descrição normal ao lado (quem não programa também entende). */
export const categoryInfo: Record<CategoryId, { title: string; command: string; lead: string }> = {
  decoracao: {
    title: 'Placas decorativas',
    command: 'cd ./decoracao',
    lead: 'Placas prontas para a porta e para a mesa: respostas HTTP, profissões e piadas internas de quem vive de tecnologia.',
  },
  personalizaveis: {
    title: 'Placas personalizáveis',
    command: 'echo $SEU_NOME',
    lead: 'Você digita o nome ou monta a placa do zero. A gente imprime do jeito que você vê na prévia.',
  },
  chaveiros: {
    title: 'Chaveiros personalizados',
    command: 'ls ./chaveiros',
    lead: 'Pequenos e leves, com as mesmas cores e acabamentos das placas. Bons para presente.',
  },
  escritorio: {
    title: 'Escritório e produtividade',
    command: 'make mesa-organizada',
    lead: 'Suportes e organizadores para a mesa de trabalho. Cada um em 3 opções: essencial, padrão e premium.',
  },
  gamer: {
    title: 'Setup gamer',
    command: './setup --gamer',
    lead: 'Headset, controle, teclado e mouse no lugar certo. Cada peça em 3 opções.',
  },
  utilidades: {
    title: 'Utilidades do dia a dia',
    command: 'apt install casa',
    lead: 'Abridor, porta-copos, prendedor de embalagem e porta-chaves: impressos em PETG para o uso de todo dia.',
  },
};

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
