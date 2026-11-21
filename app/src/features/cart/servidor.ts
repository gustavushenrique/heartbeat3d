import { useQuery } from '@tanstack/react-query';
import { calcularCarrinho, type CarrinhoCalculado, type ItemCalculado, type ItemDoCarrinho } from '@/api/endpoints';
import { CUSTOM_PHRASE_ID } from '@/api/types';
import { cleanLines } from '@/features/builder/builder';
import { maxProductionDays, subtotalCents, type CartItem } from './rules';

/**
 * O item do carrinho no formato do contrato v1 (docs/api/endpoints.md, "Item no corpo"). Vai só
 * o que a pessoa escolheu: o preço guardado no navegador é estimativa e nunca sai daqui (RN-070).
 */
export function paraItemDoCarrinho(i: CartItem): ItemDoCarrinho {
  const b = i.build;
  if (b) {
    const propria = b.phraseId === CUSTOM_PHRASE_ID;
    return {
      tipo: 'PLACA_MONTADA',
      quantidade: i.quantity,
      placa: {
        formato: b.shapeId,
        material: b.materialId,
        acabamento: b.textureId,
        cor_base: b.baseColor,
        cor_texto: b.textColor,
        cor_destaque: b.accentColor,
        ...(propria ? { linhas: cleanLines(b.customLines) } : { frase: b.phraseId }),
      },
    };
  }
  if (i.kitId) return { tipo: 'KIT', kit_id: i.kitId, paleta: i.paletteId, quantidade: i.quantity };
  return {
    tipo: 'PRODUTO',
    produto_opcao_id: i.optionId,
    material: i.materialId,
    paleta: i.paletteId,
    quantidade: i.quantity,
    ...(i.customText ? { texto_personalizado: i.customText } : {}),
  };
}

/**
 * O carrinho calculado pelo servidor. A chave é o que vai no corpo: mudou a quantidade, o texto
 * ou o embrulho, o cálculo é refeito. Enquanto a resposta não chega, a tela mostra a estimativa do
 * navegador e troca pela do servidor assim que ela chega (docs/api/conventions.md §7).
 */
export interface OpcoesDoCalculo {
  embrulho?: boolean;
  /** Código digitado (RN-065). */
  cupom?: string;
  /** CPF do checkout, só dígitos, quando já é válido: confere a primeira compra (RN-064). */
  cpf?: string;
  /** Cotação do checkout: dá valor ao cupom de frete grátis (RN-060). */
  cotacaoId?: string;
}

export function useCarrinhoCalculado(items: CartItem[], opcoes: OpcoesDoCalculo = {}) {
  const itens = items.map(paraItemDoCarrinho);
  const corpo = {
    itens,
    embrulho: !!opcoes.embrulho,
    ...(opcoes.cupom ? { cupom: opcoes.cupom } : {}),
    ...(opcoes.cpf ? { cpf: opcoes.cpf } : {}),
    ...(opcoes.cotacaoId ? { cotacao_id: opcoes.cotacaoId } : {}),
  };
  return useQuery({
    queryKey: ['carrinho', 'calculo', corpo] as const,
    queryFn: ({ signal }) => calcularCarrinho(corpo, signal),
    enabled: itens.length > 0,
    // O preço muda quando o admin muda o catálogo: sem tempo de "fresco", toda volta à tela confere.
    staleTime: 0,
  });
}

/** A linha calculada pelo servidor, pela posição do item no corpo enviado. */
export const linhaDoServidor = (calculo: CarrinhoCalculado | undefined, indice: number): ItemCalculado | undefined =>
  calculo?.itens.find((x) => x.indice === indice);

/** Subtotal e prazo para exibir: os do servidor, ou a estimativa enquanto ele não responde. */
export function resumoDoCarrinho(calculo: CarrinhoCalculado | undefined, items: CartItem[]) {
  return {
    subtotal: calculo?.subtotal_centavos ?? subtotalCents(items),
    dias: calculo?.dias_producao ?? maxProductionDays(items),
    estimado: !calculo,
  };
}
