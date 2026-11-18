import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { atualizarVitrineDoProduto, duplicarProduto, excluirProduto, inativarProduto, type AlteracaoDaVitrine, type ProdutoDoAdmin } from '@/api/endpoints';
import { notify, notifyFromProblem } from '@/components/Toast';

/**
 * Depois de qualquer escrita, a lista e o editor do admin e a vitrine da loja são recarregados:
 * o que se salva aqui aparece na loja na hora (a API revalida o ETag a cada leitura).
 */
export function useRecarregarCatalogo() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['admin', 'produtos'] });
    void qc.invalidateQueries({ queryKey: ['admin', 'kits'] });
    void qc.invalidateQueries({ queryKey: ['admin', 'profissoes'] });
    void qc.invalidateQueries({ queryKey: ['catalogo'] });
  };
}

/** O link da página do produto na loja. */
export const linkNaLoja = (slug: string) => `/produto/${encodeURIComponent(slug)}`;

/** Duplicar: cria o rascunho e abre o editor dele (decisão do cadastro). */
export function useDuplicar() {
  const recarregar = useRecarregarCatalogo();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (id: string) => duplicarProduto(id),
    onSuccess: (copia) => {
      notify.created('Cópia criada', {
        description: `${copia.titulo} · rascunho, fora da loja.`,
      });
      recarregar();
      navigate(`/admin/produtos/${copia.id}`);
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para duplicar.' }),
  });
}

/** Mostrar ou ocultar e marcar em breve ou disponível, os atalhos da lista (RN-031, RN-032). */
export function useVitrine() {
  const recarregar = useRecarregarCatalogo();
  return useMutation({
    mutationFn: ({ id, alteracao }: { id: string; alteracao: AlteracaoDaVitrine }) => atualizarVitrineDoProduto(id, alteracao),
    onSuccess: (p) => {
      notify.ok('Vitrine atualizada', {
        description: `${p.titulo}: ${p.visivel ? 'nas listas' : 'só pelo link'}, ${p.disponibilidade === 'EM_BREVE' ? `em breve (${p.previsao_texto})` : 'disponível'}.`,
      });
      recarregar();
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para mudar a vitrine.' }),
  });
}

/** Inativar: sai da loja sem apagar nada (RN-030). */
export function useInativar(depois?: (p: ProdutoDoAdmin) => void) {
  const recarregar = useRecarregarCatalogo();
  return useMutation({
    mutationFn: (id: string) => inativarProduto(id),
    onSuccess: (p) => {
      notify.ok('Produto inativado', {
        description: `${p.titulo} saiu da loja. Pedidos antigos não mudam.`,
      });
      recarregar();
      depois?.(p);
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para inativar.' }),
  });
}

/** Excluir de vez, só o que nunca foi vendido (RN-039). */
export function useExcluir(depois?: () => void) {
  const recarregar = useRecarregarCatalogo();
  return useMutation({
    mutationFn: (p: Pick<ProdutoDoAdmin, 'id' | 'titulo'>) => excluirProduto(p.id),
    onSuccess: (_, p) => {
      notify.ok('Produto excluído', { description: p.titulo });
      recarregar();
      depois?.();
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para excluir.' }),
  });
}
