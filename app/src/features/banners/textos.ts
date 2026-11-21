import type { CupomDoBanner } from '@/api/endpoints';
import { formatMoney } from '@/lib/format';

/** O desconto do cupom anunciado, como o cadastro dele diz (RN-173): "15% off", "R$ 10,00 off", "frete grátis". */
export function descontoDoCupom(c: CupomDoBanner): string {
  if (c.tipo === 'FRETE_GRATIS') return 'frete grátis';
  if (c.tipo === 'VALOR_FIXO') return `${formatMoney(c.valor_centavos ?? 0)} off`;
  const pct = `${(c.percentual ?? '0').replace('.', ',').replace(/,0+$/, '')}%`;
  return c.desconto_maximo_centavos ? `${pct} off, até ${formatMoney(c.desconto_maximo_centavos)}` : `${pct} off`;
}
