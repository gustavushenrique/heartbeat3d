import { z } from 'zod';
import type { ItemDoCarrinho, NovoPedido } from '@/api/endpoints';
import { onlyDigits } from '@/lib/masks';
import { isValidCep, isValidCpf, isValidPhone, UFS } from '@/lib/validators';

/** Retirada no local não pede endereço. */
export const PICKUP_ID = 'retirada';

const req = (msg: string) => z.string().trim().min(1, msg);

export const checkoutSchema = z
  .object({
    name: req('Informe seu nome completo.').refine((v) => v.split(/\s+/).length >= 2, 'Informe nome e sobrenome.'),
    email: req('Informe seu e-mail.').email('E-mail inválido. Confira o endereço.'),
    cpf: req('Informe o CPF.').refine(isValidCpf, 'CPF inválido. Confira os números.'),
    phone: req('Informe o WhatsApp.').refine(isValidPhone, 'WhatsApp inválido. Use DDD + número.'),
    cep: req('Informe o CEP.').refine(isValidCep, 'CEP inválido: são 8 números.'),
    street: z.string().trim(),
    number: z.string().trim(),
    complement: z.string().trim().optional(),
    district: z.string().trim(),
    city: z.string().trim(),
    state: z.string().trim(),
    shippingOptionId: req('Calcule o frete e escolha uma opção.'),
    // RN-080: só Pix e cartão.
    paymentMethod: z.enum(['pix', 'cartao'], { errorMap: () => ({ message: 'Escolha a forma de pagamento.' }) }),
  })
  .superRefine((v, ctx) => {
    if (v.shippingOptionId === PICKUP_ID) return;
    const need = (field: 'street' | 'number' | 'district' | 'city', msg: string) => {
      if (!v[field]) ctx.addIssue({ code: 'custom', path: [field], message: msg });
    };
    need('street', 'Informe a rua.');
    need('number', 'Informe o número (ou "s/n").');
    need('district', 'Informe o bairro.');
    need('city', 'Informe a cidade.');
    if (!(UFS as readonly string[]).includes(v.state.toUpperCase())) ctx.addIssue({ code: 'custom', path: ['state'], message: 'Escolha o estado.' });
  });

export type CheckoutForm = z.infer<typeof checkoutSchema>;

export const emptyCheckout: CheckoutForm = {
  name: '',
  email: '',
  cpf: '',
  phone: '',
  cep: '',
  street: '',
  number: '',
  complement: '',
  district: '',
  city: '',
  state: '',
  shippingOptionId: '',
  paymentMethod: 'pix',
};

/** O pedido com a cotação do servidor: o valor do frete é o que ele cotou (RN-160). */
/** O pedido no contrato v1: só o que a pessoa escolheu e digitou (RN-070). */
export function paraNovoPedido(
  f: CheckoutForm,
  itens: ItemDoCarrinho[],
  extras: { cotacaoId: string; cupom?: string; presente?: { mensagem: string; embrulho: boolean }; textoConferido: boolean },
): NovoPedido {
  return {
    cliente: { nome: f.name.trim(), email: f.email.trim(), cpf: onlyDigits(f.cpf), telefone: onlyDigits(f.phone) },
    ...(f.shippingOptionId !== PICKUP_ID
      ? {
          entrega: {
            cep: onlyDigits(f.cep),
            logradouro: f.street,
            numero: f.number,
            ...(f.complement ? { complemento: f.complement } : {}),
            bairro: f.district,
            cidade: f.city,
            uf: f.state.toUpperCase(),
          },
        }
      : {}),
    cotacao_id: extras.cotacaoId,
    frete_opcao_id: f.shippingOptionId,
    forma_pagamento: f.paymentMethod.toUpperCase() as NovoPedido['forma_pagamento'],
    itens,
    ...(extras.presente ? { presente: { embrulho: extras.presente.embrulho, ...(extras.presente.mensagem ? { mensagem: extras.presente.mensagem } : {}) } } : {}),
    texto_conferido: extras.textoConferido,
    ...(extras.cupom ? { cupom: extras.cupom } : {}),
  };
}

/** Erros do servidor (422, chaves do contrato) → campos do formulário. */
export const serverFieldMap: Record<string, keyof CheckoutForm> = {
  'cliente.nome': 'name',
  'cliente.email': 'email',
  'cliente.cpf': 'cpf',
  'cliente.telefone': 'phone',
  'entrega.cep': 'cep',
  'entrega.logradouro': 'street',
  'entrega.numero': 'number',
  'entrega.bairro': 'district',
  'entrega.cidade': 'city',
  'entrega.uf': 'state',
  frete_opcao_id: 'shippingOptionId',
  forma_pagamento: 'paymentMethod',
};
