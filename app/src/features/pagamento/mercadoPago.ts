import { initMercadoPago } from '@mercadopago/sdk-react';

/**
 * Chave pública do Mercado Pago (RN-084). É pública por desenho: só serve para o formulário do
 * cartão gerar o token no navegador. A chave secreta fica só na API.
 */
export const chavePublicaDoMercadoPago = import.meta.env.VITE_MERCADOPAGO_PUBLIC_KEY ?? '';

let iniciado = false;

/**
 * Carrega o SDK do Mercado Pago uma vez só, na primeira tela que mostra o formulário do cartão, e
 * não na abertura da loja: quem paga no Pix não baixa o script de cartão.
 */
export function iniciarMercadoPago(): boolean {
  if (!chavePublicaDoMercadoPago) return false;
  if (!iniciado) {
    initMercadoPago(chavePublicaDoMercadoPago, { locale: 'pt-BR' });
    iniciado = true;
  }
  return true;
}

/**
 * O motivo da recusa do cartão, como o gateway informa, em português. O que não está na lista
 * cai na mensagem geral: o cliente tenta outro cartão.
 */
const MOTIVOS: Record<string, string> = {
  insufficient_amount: 'O cartão não tem limite para esta compra.',
  cc_rejected_insufficient_amount: 'O cartão não tem limite para esta compra.',
  bad_filled_security_code: 'O código de segurança não confere.',
  cc_rejected_bad_filled_security_code: 'O código de segurança não confere.',
  bad_filled_date: 'A validade do cartão não confere.',
  cc_rejected_bad_filled_date: 'A validade do cartão não confere.',
  bad_filled_other: 'Algum dado do cartão não confere.',
  cc_rejected_bad_filled_other: 'Algum dado do cartão não confere.',
  call_for_authorize: 'O banco pede que você autorize a compra com ele antes.',
  cc_rejected_call_for_authorize: 'O banco pede que você autorize a compra com ele antes.',
  card_disabled: 'O cartão está bloqueado. Fale com o banco ou use outro.',
  cc_rejected_card_disabled: 'O cartão está bloqueado. Fale com o banco ou use outro.',
  duplicated_payment: 'Este pagamento parece repetido. Confira a fatura antes de tentar de novo.',
  cc_rejected_duplicated_payment: 'Este pagamento parece repetido. Confira a fatura antes de tentar de novo.',
  max_attempts: 'Foram muitas tentativas com este cartão. Use outro.',
  cc_rejected_max_attempts: 'Foram muitas tentativas com este cartão. Use outro.',
  high_risk: 'O pagamento não passou na análise de segurança. Tente outro cartão.',
  cc_rejected_high_risk: 'O pagamento não passou na análise de segurança. Tente outro cartão.',
};

export function motivoDaRecusa(detalhe: string | null | undefined): string {
  return (detalhe && MOTIVOS[detalhe]) || 'O banco emissor recusou o pagamento. Confira os dados ou use outro cartão.';
}
