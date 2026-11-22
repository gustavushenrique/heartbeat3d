import { queryOptions, useQuery } from '@tanstack/react-query';
import * as api from './endpoints';
import type { FiltroDaVitrine, FiltroDoAdmin } from './endpoints';
import type { OrderStatus } from './types';

/**
 * O catálogo muda pouco: a vitrine considera o dado fresco por um minuto dentro da mesma aba,
 * para não refazer a leitura a cada troca de tela. Ao buscar de novo, a API sempre confere o
 * ETag (Cache-Control: no-cache) e, se nada mudou, responde 304 sem corpo. O admin invalida as
 * chaves do catálogo ao salvar, e por isso a própria aba dele vê a mudança na hora.
 */
const FRESCO_DO_CATALOGO = 60_000;

export const queryKeys = {
  categorias: ['catalogo', 'categorias'] as const,
  paletas: ['catalogo', 'paletas'] as const,
  cores: ['catalogo', 'cores'] as const,
  montador: ['catalogo', 'montador'] as const,
  profissoes: ['catalogo', 'profissoes'] as const,
  produtos: (filtro: FiltroDaVitrine) => ['catalogo', 'produtos', filtro] as const,
  produto: (slug: string) => ['catalogo', 'produto', slug] as const,
  kits: ['catalogo', 'kits'] as const,
  banners: ['catalogo', 'banners'] as const,
  kit: (slug: string) => ['catalogo', 'kit', slug] as const,
  cadastro: (k: 'cores' | 'formatos' | 'acabamentos' | 'paletas') => ['admin', 'personalizacao', k] as const,
  montadorDoAdmin: ['admin', 'personalizacao', 'montador'] as const,
  // A raiz ['admin', 'produtos'] é invalidada inteira depois de cada escrita: lista e editor.
  produtosDoAdmin: (filtro: FiltroDoAdmin) => ['admin', 'produtos', 'lista', filtro] as const,
  produtoDoAdmin: (id: string) => ['admin', 'produtos', 'item', id] as const,
  kitsDoAdmin: ['admin', 'kits'] as const,
  profissoesDoAdmin: ['admin', 'profissoes'] as const,
  order: (id: string) => ['order', id] as const,
  pagamento: (id: string) => ['order', id, 'pagamento'] as const,
  adminOrders: (status?: OrderStatus) => ['admin', 'orders', status ?? 'todos'] as const,
  batches: ['admin', 'batches'] as const,
};

export const useCategorias = () =>
  useQuery({ queryKey: queryKeys.categorias, queryFn: ({ signal }) => api.listarCategorias(signal), staleTime: FRESCO_DO_CATALOGO });

export const useCores = () => useQuery({ queryKey: queryKeys.cores, queryFn: ({ signal }) => api.listarCores(signal), staleTime: FRESCO_DO_CATALOGO });

export const usePaletas = () =>
  useQuery({ queryKey: queryKeys.paletas, queryFn: ({ signal }) => api.listarPaletas(signal), staleTime: FRESCO_DO_CATALOGO });

export const useMontador = () =>
  useQuery({ queryKey: queryKeys.montador, queryFn: ({ signal }) => api.obterMontador(signal), staleTime: FRESCO_DO_CATALOGO });

export const useProfissoes = () =>
  useQuery({ queryKey: queryKeys.profissoes, queryFn: ({ signal }) => api.listarProfissoes(signal), staleTime: FRESCO_DO_CATALOGO });

export const useProdutos = (filtro: FiltroDaVitrine = {}) =>
  useQuery({ queryKey: queryKeys.produtos(filtro), queryFn: ({ signal }) => api.listarProdutos(filtro, signal), staleTime: FRESCO_DO_CATALOGO });

export const useProduto = (slug: string) =>
  useQuery({ queryKey: queryKeys.produto(slug), queryFn: ({ signal }) => api.obterProduto(slug, signal), staleTime: FRESCO_DO_CATALOGO });

export const useKits = () => useQuery({ queryKey: queryKeys.kits, queryFn: ({ signal }) => api.listarKits(signal), staleTime: FRESCO_DO_CATALOGO });

/** O carrossel da home (RN-170). Fica sob 'catalogo': o que muda produto ou cupom invalida junto. */
export const useBanners = () =>
  useQuery({ queryKey: queryKeys.banners, queryFn: ({ signal }) => api.listarBannersNoAr(signal), staleTime: FRESCO_DO_CATALOGO });

export const useKit = (slug: string) =>
  useQuery({ queryKey: queryKeys.kit(slug), queryFn: ({ signal }) => api.obterKit(slug, signal), staleTime: FRESCO_DO_CATALOGO });

/** O pedido pelo dono logado ou pelo token do link do e-mail (RN-078). */
export const usePedido = (id: string, token?: string) =>
  useQuery({ queryKey: queryKeys.order(id), queryFn: ({ signal }) => api.obterPedido(id, token, signal), retry: false });

/**
 * A situação do pagamento, consultada a cada 5 segundos enquanto o pedido espera (RN-081): só o
 * aviso do gateway muda o pedido, e a página precisa ver quando isso acontece.
 */
export const useSituacaoDoPagamento = (id: string, token: string | undefined, esperando: boolean) =>
  useQuery({
    queryKey: queryKeys.pagamento(id),
    queryFn: ({ signal }) => api.situacaoDoPagamento(id, token, signal),
    refetchInterval: esperando ? 5_000 : false,
    retry: false,
  });

export const useAdminOrders = (status?: OrderStatus) =>
  useQuery({ queryKey: queryKeys.adminOrders(status), queryFn: ({ signal }) => api.getAdminOrders(status, signal) });

export const useProductionBatches = () =>
  useQuery({ queryKey: queryKeys.batches, queryFn: ({ signal }) => api.getProductionBatches(signal) });

export const usePublicQueue = () =>
  useQuery({ queryKey: ['queue', 'public'], queryFn: ({ signal }) => api.getPublicQueue(signal), refetchInterval: 60_000, staleTime: 30_000 });


/**
 * Consulta de endereço pelo CEP (RN-025). O servidor guarda a resposta por 24 horas; a tela
 * também, para o carrinho, o checkout e o formulário de endereços não perguntarem duas vezes o
 * mesmo CEP. Sem nova tentativa: CEP não achado não muda com a repetição.
 */
export const consultaDeCep = (cep: string) =>
  queryOptions({ queryKey: ['cep', cep] as const, queryFn: ({ signal }) => api.consultarCep(cep, signal), staleTime: 24 * 60 * 60 * 1000, retry: false });
