import { useId, useState } from 'react';
import type { ProdutoDoAdmin } from '@/api/endpoints';
import { Button, Modal } from '@/components/ds';
import { plural } from '@/lib/format';
import { useExcluir, useInativar, useVitrine } from './mutacoes';
import styles from './admin.module.css';

type ProdutoDoDialogo = Pick<ProdutoDoAdmin, 'id' | 'titulo' | 'tipo_rotulo' | 'status' | 'kits' | 'pode_excluir' | 'opcoes'>;

/** Os kits em que o produto está e o que acontece com eles: saem da loja até o item ser trocado (RN-051). */
function KitsAfetados({ produto }: { produto: ProdutoDoDialogo }) {
  if (!produto.kits.length) return null;
  return (
    <p className={styles.dialogText}>
      <strong>Está em {plural(produto.kits.length, 'kit', 'kits')}: </strong>
      {produto.kits.map((k) => k.titulo).join(', ')}. {produto.kits.length === 1 ? 'Ele sai' : 'Eles saem'} da loja até você trocar o item.
    </p>
  );
}

/**
 * Inativar e excluir no mesmo diálogo (decisão 16). Nunca vendido: "Excluir de vez", com
 * "Inativar em vez disso". Já vendido: excluir não aparece, e o texto explica por quê (RN-039).
 * O servidor confere de novo (RN-150); se recusar, o aviso diz o motivo.
 */
export function DialogoDeRemocao({
  produto,
  modo,
  onClose,
  onExcluido,
}: {
  produto: ProdutoDoDialogo;
  modo: 'excluir' | 'inativar';
  onClose: () => void;
  onExcluido?: () => void;
}) {
  const inativar = useInativar(onClose);
  const excluir = useExcluir(() => {
    onClose();
    onExcluido?.();
  });
  const podeExcluir = modo === 'excluir' && produto.pode_excluir;
  const ativo = produto.status === 'ATIVO';
  const opcoes = produto.opcoes.length;

  return (
    <Modal
      open
      onClose={onClose}
      title={podeExcluir ? `Excluir “${produto.titulo}”?` : `Inativar “${produto.titulo}”?`}
      description={
        podeExcluir
          ? `Ele nunca foi vendido, então dá para excluir. Somem o produto, ${opcoes === 1 ? 'a opção' : `as ${opcoes} opções`} e a ficha técnica. Não tem Ctrl+Z para isso.`
          : modo === 'excluir'
            ? 'Este produto já foi vendido: os pedidos dependem dele, então ele não sai de vez. Inativado, some da loja e dos kits, e os pedidos antigos continuam com a cópia do que foi comprado.'
            : 'Some da loja e dos kits sem apagar nada. Pedidos antigos continuam com a cópia do que foi comprado, e dá para publicar de novo depois.'
      }
    >
      <KitsAfetados produto={produto} />
      {podeExcluir && ativo && (
        <p className={styles.dialogText}>
          <strong>Prefere manter o histórico?</strong> Inativar tira da loja e dos kits sem apagar nada. Dá para reativar depois.
        </p>
      )}
      <div className={styles.dialogActions}>
        <Button variant="ghost" onClick={onClose} data-autofocus>
          Cancelar
        </Button>
        {podeExcluir ? (
          <>
            {ativo && (
              <Button variant="secondary" onClick={() => inativar.mutate(produto.id)} loading={inativar.isPending}>
                Inativar em vez disso
              </Button>
            )}
            <button type="button" className={styles.dangerBtn} onClick={() => excluir.mutate(produto)} disabled={excluir.isPending}>
              {excluir.isPending && <span className={styles.spin} aria-hidden="true" />}
              Excluir de vez
            </button>
          </>
        ) : (
          ativo && (
            <button type="button" className={styles.dangerBtn} onClick={() => inativar.mutate(produto.id)} disabled={inativar.isPending}>
              {inativar.isPending && <span className={styles.spin} aria-hidden="true" />}
              Inativar
            </button>
          )
        )}
      </div>
    </Modal>
  );
}

/** "Marcar como em breve…": pede a previsão, que aparece na loja (RN-032). */
export function DialogoEmBreve({ produto, onClose }: { produto: Pick<ProdutoDoAdmin, 'id' | 'titulo'>; onClose: () => void }) {
  const [previsao, setPrevisao] = useState('');
  const [erro, setErro] = useState('');
  const vitrine = useVitrine();
  const id = useId();
  const salvar = () => {
    if (!previsao.trim()) {
      setErro('Informe a previsão (ex.: dezembro)');
      return;
    }
    vitrine.mutate(
      {
        id: produto.id,
        alteracao: {
          disponibilidade: 'EM_BREVE',
          previsao_texto: previsao.trim(),
        },
      },
      { onSuccess: onClose },
    );
  };
  return (
    <Modal open onClose={onClose} title={`Marcar “${produto.titulo}” como em breve`} description="Aparece na loja com a previsão, não vende e aceita “me avise quando sair”.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
        className={styles.field}
        noValidate
      >
        <label htmlFor={id} className={styles.label}>
          Previsão
        </label>
        <input
          id={id}
          className={styles.input}
          value={previsao}
          maxLength={40}
          placeholder="dezembro"
          onChange={(e) => setPrevisao(e.target.value)}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          data-autofocus
        />
        {erro && (
          <span id={`${id}-erro`} className={styles.err}>
            {erro}
          </span>
        )}
        <div className={styles.dialogActions}>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={vitrine.isPending}>
            Marcar como em breve
          </Button>
        </div>
      </form>
    </Modal>
  );
}
