import { useQuery } from '@tanstack/react-query';
import { listarCupons } from '@/api/endpoints';
import { CHAVE_DOS_CUPONS } from './resumo';

/**
 * A lista inteira do cadastro, compartilhada pela tela de lista e pelo editor. São poucos cupons:
 * filtro e contagem rodam sobre ela no front, e o editor acha o cupom aberto nela, sem rota própria.
 */
export const useCupons = () => useQuery({ queryKey: CHAVE_DOS_CUPONS, queryFn: ({ signal }) => listarCupons({}, signal) });
