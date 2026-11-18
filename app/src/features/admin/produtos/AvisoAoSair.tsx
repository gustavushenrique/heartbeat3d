import { useContext, useEffect } from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router-dom';
import { Button, Modal } from '@/components/ds';
import styles from './admin.module.css';

interface Props {
  /** Há alteração não salva. */
  sujo: boolean;
  /** O que se perde, na frase do diálogo ("deste produto", "deste kit"). */
  doQue: string;
}

/**
 * Avisa antes de sair com alteração não salva: ao fechar ou recarregar a aba e ao navegar dentro do
 * app. A navegação interna usa o useBlocker, que só existe no roteador de dados (o do app,
 * createBrowserRouter); fora dele, como nos testes de tela com MemoryRouter, fica só o aviso da aba.
 */
export function AvisoAoSair(props: Props) {
  const roteadorDeDados = useContext(UNSAFE_DataRouterContext);
  useEffect(() => {
    if (!props.sujo) return;
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [props.sujo]);
  return roteadorDeDados ? <Bloqueio {...props} /> : null;
}

function Bloqueio({ sujo, doQue }: Props) {
  const bloqueio = useBlocker(({ currentLocation, nextLocation }) => sujo && currentLocation.pathname !== nextLocation.pathname);
  if (bloqueio.state !== 'blocked') return null;
  return (
    <Modal open onClose={() => bloqueio.reset()} title="Sair sem salvar?" description={`As alterações ${doQue} ainda não foram salvas e se perdem se você sair agora.`}>
      <div className={styles.dialogActions}>
        <Button variant="ghost" onClick={() => bloqueio.reset()} data-autofocus>
          Continuar editando
        </Button>
        <button type="button" className={styles.dangerBtn} onClick={() => bloqueio.proceed()}>
          Sair sem salvar
        </button>
      </div>
    </Modal>
  );
}
