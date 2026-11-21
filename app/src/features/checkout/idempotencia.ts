// RN-079: uma chave por intenção de compra. Criada no primeiro clique em "Finalizar compra" e
// reaproveitada em toda nova tentativa (rede lenta, clique repetido, página recarregada), até o
// pedido dar certo. Fica na aba (sessionStorage): outra aba é outra intenção, e o servidor
// ainda barra a segunda pela cotação de frete.
const CHAVE = 'hb3d-checkout-chave';

function ler(): string | null {
  try {
    return sessionStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}

let naMemoria: string | null = null;

/** A chave da tentativa atual; cria uma quando ainda não há. */
export function chaveDoCheckout(): string {
  const existente = ler() ?? naMemoria;
  if (existente) return existente;
  const nova = crypto.randomUUID();
  naMemoria = nova;
  try {
    sessionStorage.setItem(CHAVE, nova);
  } catch {
    /* sem storage: a chave vale enquanto a página estiver aberta */
  }
  return nova;
}

/** Encerra a intenção: depois do pedido criado, ou quando o servidor pede para recomeçar. */
export function esquecerChaveDoCheckout() {
  naMemoria = null;
  try {
    sessionStorage.removeItem(CHAVE);
  } catch {
    /* ignore */
  }
}
