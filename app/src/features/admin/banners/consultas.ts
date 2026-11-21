import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listarBanners } from '@/api/endpoints';

/** A chave da lista no cache: o editor invalida a mesma que a tela de lista lê. */
export const CHAVE_DOS_BANNERS = ['admin', 'banners'] as const;

/**
 * Todos os banners, na ordem do carrossel. São poucos (no máximo 6 ativos, RN-170): a lista e o
 * editor leem daqui, e o editor acha o banner aberto nela.
 */
export const useBannersDoAdmin = () => useQuery({ queryKey: CHAVE_DOS_BANNERS, queryFn: ({ signal }) => listarBanners(signal) });

/** Depois de cada escrita: a lista do admin e o carrossel da home, que fica sob 'catalogo'. */
export function useRecarregarBanners() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: CHAVE_DOS_BANNERS });
    void qc.invalidateQueries({ queryKey: ['catalogo', 'banners'] });
  };
}
