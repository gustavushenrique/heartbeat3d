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
 * O visual do formulário do cartão, compacto e com as cores da loja. O formulário roda num iframe do
 * Mercado Pago, que não enxerga as variáveis CSS da página: as cores são lidas dos tokens na hora,
 * já resolvidas para o tema ativo, e nenhuma cor fica escrita no código (docs/front/orientacoes.md).
 */
export function visualDoCartao({ comBotao = false }: { comBotao?: boolean } = {}) {
  const estilo = getComputedStyle(document.documentElement);
  const token = (nome: string) => estilo.getPropertyValue(nome).trim() || undefined;
  return {
    hideFormTitle: true,
    // No checkout quem cobra é o "Finalizar compra"; na página do pedido o formulário está sozinho
    // e usa o próprio botão.
    hidePaymentButton: !comBotao,
    style: {
      theme: 'default' as const,
      customVariables: {
        textPrimaryColor: token('--ink'),
        textSecondaryColor: token('--ink-muted'),
        inputBackgroundColor: token('--surface'),
        formBackgroundColor: token('--surface'),
        baseColor: token('--verde'),
        buttonTextColor: token('--on-verde'),
        errorColor: token('--danger'),
        outlinePrimaryColor: token('--line-strong'),
        outlineSecondaryColor: token('--line'),
        fontSizeExtraSmall: '12px',
        fontSizeSmall: '13px',
        fontSizeMedium: '14px',
        fontSizeLarge: '15px',
        fontSizeExtraLarge: '16px',
        inputVerticalPadding: '9px',
        inputHorizontalPadding: '12px',
        borderRadiusSmall: '6px',
        borderRadiusMedium: '8px',
        borderRadiusLarge: '8px',
        // Sem mexer no espaço interno do formulário: zerá-lo colava o botão de opção no texto na
        // lista de parcelas.
      },
    },
  };
}

/** O que o formulário do cartão entrega: o token de uso único, a bandeira e as parcelas (RN-084). */
export interface DadosDoCartao {
  token: string;
  payment_method_id: string;
  installments: number;
}

declare global {
  interface Window {
    /** O controlador que o SDK deixa na página quando o formulário do cartão está montado. */
    cardPaymentBrickController?: { getFormData: () => Promise<unknown> };
  }
}

/**
 * Lê o cartão do formulário sem o botão dele: o "Finalizar compra" do checkout é quem cobra. Com
 * algum campo inválido, o próprio formulário marca o erro, e a leitura volta vazia.
 */
export async function lerCartaoDoFormulario(): Promise<DadosDoCartao | null> {
  const controlador = window.cardPaymentBrickController;
  if (!controlador) return null;
  try {
    const lido = (await controlador.getFormData()) as { formData?: DadosDoCartao } | DadosDoCartao | null;
    const dados = lido && 'formData' in lido ? lido.formData : (lido as DadosDoCartao | null);
    return dados?.token ? dados : null;
  } catch {
    return null;
  }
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
