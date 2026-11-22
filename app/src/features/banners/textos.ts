import type { CupomDoBanner, FundoDoBanner } from '@/api/endpoints';
import type { SuperficieDoSlide } from '@/components/ds';
import { formatMoney } from '@/lib/format';

/**
 * A superfície de cada fundo, para os controles do carrossel terem contraste com o slide: o escuro
 * usa a tinta como fundo e inverte com o tema; o marinho é fixo, e a imagem tem o véu marinho por
 * cima, então os controles ficam brancos como no marinho.
 */
const SUPERFICIE_DO_FUNDO: Record<FundoDoBanner, SuperficieDoSlide> = {
  CLARO: 'pagina',
  VERDE: 'pagina',
  ESCURO: 'invertida',
  MARINHO: 'marinho',
  IMAGEM: 'marinho',
};

export const superficieDoFundo = (fundo: FundoDoBanner): SuperficieDoSlide => SUPERFICIE_DO_FUNDO[fundo];

/** O desconto do cupom anunciado, como o cadastro dele diz (RN-173): "15% off", "R$ 10,00 off", "frete grátis". */
export function descontoDoCupom(c: CupomDoBanner): string {
  if (c.tipo === 'FRETE_GRATIS') return 'frete grátis';
  if (c.tipo === 'VALOR_FIXO') return `${formatMoney(c.valor_centavos ?? 0)} off`;
  const pct = `${(c.percentual ?? '0').replace('.', ',').replace(/,0+$/, '')}%`;
  return c.desconto_maximo_centavos ? `${pct} off, até ${formatMoney(c.desconto_maximo_centavos)}` : `${pct} off`;
}
