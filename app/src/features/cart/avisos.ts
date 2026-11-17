import { ApiError } from '@/api/client';
import { notify, notifyFromProblem } from '@/components/Toast';
import { itemKey, type CartItem, type NewCartItem } from './rules';
import { useCart } from './store';

/**
 * Põe no carrinho e avisa, sem tirar a pessoa da página: o aviso oferece "Ver carrinho" e
 * "Desfazer". Adições seguidas viram um aviso só, com o contador (×N).
 */
export function adicionarComAviso(item: NewCartItem, descricao: string) {
  const quantidade = item.quantity ?? 1;
  const chave = itemKey({ ...item, customText: item.customText?.trim() || undefined });
  useCart.getState().add(item);
  notify({
    code: 200,
    title: 'Adicionada ao carrinho',
    description: descricao,
    key: 'cart-add',
    actions: [
      { label: 'Ver carrinho', to: '/carrinho' },
      // Desfaz só esta adição: tira a quantidade que entrou, e não volta o carrinho inteiro.
      { label: 'Desfazer', desfazer: true, onClick: () => tirarQuantidade(chave, quantidade) },
    ],
  });
}

function tirarQuantidade(chave: string, quantidade: number) {
  const linha = useCart.getState().items.find((i) => i.key === chave);
  if (linha) useCart.getState().setQty(chave, linha.quantity - quantidade);
}

/** Tira a linha do carrinho e avisa, com "Desfazer" que devolve a linha ao mesmo lugar. */
export function removerComAviso(item: CartItem) {
  const posicao = useCart.getState().items.findIndex((i) => i.key === item.key);
  useCart.getState().remove(item.key);
  notify.ok(`${item.title} saiu do carrinho`, {
    actions: [
      {
        label: 'Desfazer',
        desfazer: true,
        onClick: () =>
          useCart.setState((s) => (s.items.some((i) => i.key === item.key) ? s : { items: [...s.items.slice(0, posicao), item, ...s.items.slice(posicao)] })),
      },
    ],
  });
}

/**
 * Erro da cotação de frete. CEP recusado (422) ganha o aviso próprio; o campo continua marcado
 * pela tela, e o aviso só resume.
 */
export function avisarErroDoFrete(erro: unknown) {
  if (erro instanceof ApiError && erro.status === 422) {
    notify({ code: 422, title: 'CEP não encontrado', description: 'Confira os 8 dígitos.', key: 'frete-cep' });
    return;
  }
  notifyFromProblem(erro, { title: 'Não deu para calcular o frete.' });
}
