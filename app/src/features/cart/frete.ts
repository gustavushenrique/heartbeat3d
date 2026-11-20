import type { CotacaoDeFrete, OpcaoDeFrete } from '@/api/endpoints';
import { formatMoney, plural } from '@/lib/format';

/** A entrega mais barata da cotação, que é a que pode sair grátis (RN-159). A retirada não conta. */
export const menorEntrega = (c: CotacaoDeFrete | undefined): OpcaoDeFrete | undefined => c?.opcoes.find((o) => o.servico === 'ENTREGA');

/** Valor como a tela mostra: "grátis" quando é zero, na entrega com frete grátis e na retirada. */
export const valorDoFrete = (o: OpcaoDeFrete) => (o.valor_centavos === 0 ? 'grátis' : formatMoney(o.valor_centavos));

/** A opção como o grupo de escolha mostra: nome, prazo e valor (RN-091: o prazo conta depois da produção). */
export function descreverOpcao(o: OpcaoDeFrete) {
  if (o.servico === 'RETIRADA') return { label: o.nome, detail: 'Combinamos o local pelo WhatsApp', aside: valorDoFrete(o) };
  const prazo = o.prazo_dias ?? 0;
  return {
    label: o.transportadora ? `${o.nome} · ${o.transportadora}` : o.nome,
    detail: `Entrega em ${plural(prazo, 'dia útil', 'dias úteis')} após a produção${o.gratis ? ` · frete grátis (era ${formatMoney(o.valor_original_centavos)})` : ''}`,
    aside: valorDoFrete(o),
  };
}

/** Quanto falta para o frete grátis, ou nada quando ele já vale (RN-159). */
export function faltaParaFreteGratis(c: CotacaoDeFrete | undefined, subtotal: number): number | undefined {
  if (!c || !menorEntrega(c)) return undefined;
  const falta = c.frete_gratis_a_partir_de_centavos - subtotal;
  return falta > 0 ? falta : undefined;
}
