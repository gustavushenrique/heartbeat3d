// O catálogo, para os mocks que ainda não migraram (pedidos, frete, produção, comunidade,
// personalização). Desde o módulo 3 o catálogo é da API, e quem migra passa a ser a fonte
// (docs/front/integracao-com-a-api.md): o mock pergunta à rota v1 em vez de ler o JSON antigo.
//
// A chamada é um fetch comum para /api/v1. No navegador nenhum handler do MSW responde /api/v1,
// e ela segue para a API real; nos testes, quem responde é o simulador de src/test/handlers.
import type { Cor, CotacaoDeFrete, Kit, Montador, Paleta, Pedido, Produto, ProdutoResumo } from '@/api/endpoints';
import { opcoesDaPlaca, type OpcoesDaPlaca } from '@/features/builder/builder';

const V1 = '/api/v1';

/** Lê o `data` do envelope; erro da API vira undefined, e o mock decide o que responder. */
async function lerDaApi<T>(caminho: string, origem: string): Promise<T | undefined> {
  const resposta = await fetch(new URL(`${V1}${caminho}`, origem));
  if (!resposta.ok) return undefined;
  return ((await resposta.json()) as { data: T }).data;
}

const lista = async <T>(caminho: string, origem: string) => (await lerDaApi<{ itens: T[] }>(caminho, origem))?.itens ?? [];

export const produtosDaApi = (origem: string) => lista<ProdutoResumo>('/produtos', origem);
export const produtoDaApi = (slug: string, origem: string) => lerDaApi<Produto>(`/produtos/${encodeURIComponent(slug)}`, origem);
export const kitsDaApi = (origem: string) => lista<Kit>('/kits', origem);
export const paletasDaApi = (origem: string) => lista<Paleta>('/paletas', origem);
export const coresDaApi = (origem: string) => lista<Cor>('/cores', origem);

/**
 * O produto completo pelo id que o carrinho guarda. A API busca pelo slug, então o mock acha o
 * slug na vitrine primeiro. Limitação aceita até o módulo 7: produto oculto, que não está na
 * vitrine, não é achado pelo mock de pedidos.
 */
export async function produtoDaApiPorId(id: string, origem: string): Promise<Produto | undefined> {
  const resumo = (await produtosDaApi(origem)).find((p) => p.id === id);
  return resumo ? produtoDaApi(resumo.slug, origem) : undefined;
}

/** Montador e cores disponíveis, no formato que a regra da placa montada usa. */
export async function opcoesDaPlacaDaApi(origem: string): Promise<OpcoesDaPlaca | undefined> {
  const [montador, cores] = await Promise.all([lerDaApi<Montador>('/montador', origem), lista<Cor>('/cores', origem)]);
  return montador ? opcoesDaPlaca(montador, cores) : undefined;
}

/**
 * A cotação de frete do servidor (módulo 6), para o mock de pedidos usar o valor cotado e não o
 * que o checkout mandar (RN-160). Devolve o código do erro da API quando ela recusa, para o mock
 * repetir a resposta de verdade (cotação vencida ou inexistente).
 */
export async function cotacaoDaApi(id: string, origem: string): Promise<{ cotacao?: CotacaoDeFrete; erro?: string }> {
  const resposta = await fetch(new URL(`${V1}/frete/cotacao/${encodeURIComponent(id)}`, origem));
  const corpo = (await resposta.json().catch(() => null)) as { data?: CotacaoDeFrete; error?: string } | null;
  return resposta.ok && corpo?.data ? { cotacao: corpo.data } : { erro: corpo?.error ?? 'ERR_SERVICO_INDISPONIVEL' };
}

/**
 * O pedido da API (módulo 7), para o mock do suporte ligar o chamado ao pedido. Repassa a sessão
 * de quem pediu: a API só devolve o pedido ao dono (RN-016), e o mock não precisa conferir.
 */
export async function pedidoDaApi(id: string, request: Request): Promise<Pedido | undefined> {
  const autorizacao = request.headers.get('Authorization');
  const resposta = await fetch(new URL(`${V1}/pedidos/${encodeURIComponent(id)}`, request.url), {
    headers: autorizacao ? { Authorization: autorizacao } : {},
  });
  if (!resposta.ok) return undefined;
  return ((await resposta.json()) as { data: Pedido }).data;
}
