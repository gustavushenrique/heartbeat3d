import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  atualizarEmbalagem,
  configuracaoDaLoja,
  criarEmbalagem,
  etiquetaDoPedido,
  excluirEmbalagem,
  gerarEtiqueta,
  linkDaEtiqueta,
  listarEmbalagens,
  salvarConfiguracaoDaLoja,
  type EmbalagemEntrada,
  type Remetente,
} from '@/api/endpoints';
import { CHAVE_DOS_PEDIDOS_DO_ADMIN } from '@/features/admin/pedidos/consultas';

const chaves = {
  configuracao: ['admin', 'configuracao'] as const,
  embalagens: ['admin', 'embalagens'] as const,
  etiqueta: (id: string) => [...CHAVE_DOS_PEDIDOS_DO_ADMIN, 'etiqueta', id] as const,
};

export const useConfiguracaoDaLoja = () => useQuery({ queryKey: chaves.configuracao, queryFn: ({ signal }) => configuracaoDaLoja(signal) });

export function useSalvarConfiguracao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (r: Remetente) => salvarConfiguracaoDaLoja(r),
    onSuccess: (salva) => qc.setQueryData(chaves.configuracao, salva),
  });
}

export const useEmbalagens = () => useQuery({ queryKey: chaves.embalagens, queryFn: ({ signal }) => listarEmbalagens(signal) });

/** Cria ou salva a embalagem, conforme venha o id. */
export function useSalvarEmbalagem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, corpo }: { id?: string; corpo: EmbalagemEntrada }) => (id ? atualizarEmbalagem(id, corpo) : criarEmbalagem(corpo)),
    onSuccess: () => qc.invalidateQueries({ queryKey: chaves.embalagens }),
  });
}

export function useExcluirEmbalagem() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => excluirEmbalagem(id), onSuccess: () => qc.invalidateQueries({ queryKey: chaves.embalagens }) });
}

/**
 * A etiqueta do pedido e o peso de referência dos itens. Paga e ainda sem código, a geração é uma
 * fila do Melhor Envio (RN-162): a tela consulta de novo a cada 20 segundos até o worker terminar.
 */
export const useEtiquetaDoPedido = (id: string, ativa: boolean) =>
  useQuery({
    queryKey: chaves.etiqueta(id),
    queryFn: ({ signal }) => etiquetaDoPedido(id, signal),
    enabled: ativa,
    refetchInterval: (q) => (q.state.data?.etiqueta?.situacao === 'PAGA' ? 20_000 : false),
  });

export function useGerarEtiqueta(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (corpo: { embalagem_id: string; peso_conteudo_g: number }) => gerarEtiqueta(id, corpo),
    // A falha também recarrega: a etiqueta pode ter ficado no carrinho ou paga (RN-162, RN-178).
    onSettled: () => qc.invalidateQueries({ queryKey: CHAVE_DOS_PEDIDOS_DO_ADMIN }),
  });
}

/** O link do PDF da etiqueta gerada. Vira um link comum na tela, que o navegador não bloqueia. */
export const useLinkDaEtiqueta = (id: string, ativa: boolean) =>
  useQuery({ queryKey: [...CHAVE_DOS_PEDIDOS_DO_ADMIN, 'etiqueta', id, 'impressao'], queryFn: () => linkDaEtiqueta(id), enabled: ativa, staleTime: 5 * 60_000 });
