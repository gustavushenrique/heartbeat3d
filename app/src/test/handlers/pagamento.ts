// Regras de pagamento dos simuladores de teste (módulo 8), no formato da API v1. São as da API, de
// forma simples, só para as telas reagirem: as de verdade estão no domínio do back-end
// (api/internal/domain/pagamento.go) e são testadas lá e pela cadeia inteira.
import type { CarrinhoCalculado, Parcelas } from '@/api/endpoints';

/** RN-086: 3% no Pix, para baixo, item por item. */
export const descontoPixDeTeste = (centavos: number) => (centavos > 0 ? Math.floor((centavos * 3) / 100) : 0);
export const precoNoPixDeTeste = (centavos: number) => centavos - descontoPixDeTeste(centavos);

const ESCADA = [
  { parcelas: 1, a_partir_de_centavos: 0 },
  { parcelas: 2, a_partir_de_centavos: 10000 },
  { parcelas: 3, a_partir_de_centavos: 15000 },
];

/** RN-085: a parcela mínima de R$ 50 sem juros, até 3x; o máximo é 5x. */
export const semJurosDeTeste = (total: number) => ESCADA.filter((f) => total >= f.a_partir_de_centavos).at(-1)!.parcelas;
export const parcelasDeTeste = (total: number): Parcelas => ({ maximo: 5, sem_juros_ate: semJurosDeTeste(total), sem_juros: ESCADA });

/** O bloco "pagamento" do carrinho calculado, depois do cupom. */
export function comCondicoesDeTeste(c: Omit<CarrinhoCalculado, 'pagamento'>): CarrinhoCalculado {
  const desconto = c.itens.filter((i) => i.disponivel).reduce((s, i) => s + descontoPixDeTeste(i.total_centavos - i.desconto_centavos), 0);
  return {
    ...c,
    pagamento: {
      pix_desconto_percentual: '3.00',
      pix_desconto_centavos: desconto,
      pix_total_estimado_centavos: c.total_estimado_centavos - desconto,
      parcelas: parcelasDeTeste(c.total_estimado_centavos),
    },
  };
}
