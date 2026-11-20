import { z } from 'zod';
import type { CartItemInput, CreateOrderRequest } from '@/api/types';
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
    paymentMethod: z.enum(['pix', 'cartao', 'boleto'], { errorMap: () => ({ message: 'Escolha a forma de pagamento.' }) }),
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
export function toOrderRequest(f: CheckoutForm, items: CartItemInput[], quoteId: string): CreateOrderRequest {
  return {
    customer: { name: f.name.trim(), email: f.email.trim(), cpf: onlyDigits(f.cpf), phone: onlyDigits(f.phone) },
    ...(f.shippingOptionId !== PICKUP_ID
      ? {
          address: {
            cep: onlyDigits(f.cep),
            street: f.street,
            number: f.number,
            ...(f.complement ? { complement: f.complement } : {}),
            district: f.district,
            city: f.city,
            state: f.state.toUpperCase(),
          },
        }
      : {}),
    quoteId,
    shippingOptionId: f.shippingOptionId,
    paymentMethod: f.paymentMethod,
    items,
  };
}

/** Erros do servidor (422, chaves do contrato) → campos do formulário. */
export const serverFieldMap: Record<string, keyof CheckoutForm> = {
  'customer.name': 'name',
  'customer.email': 'email',
  'customer.cpf': 'cpf',
  'customer.phone': 'phone',
  'address.cep': 'cep',
  'address.street': 'street',
  'address.number': 'number',
  'address.district': 'district',
  'address.city': 'city',
  'address.state': 'state',
  shippingOptionId: 'shippingOptionId',
  quoteId: 'shippingOptionId',
  paymentMethod: 'paymentMethod',
};
