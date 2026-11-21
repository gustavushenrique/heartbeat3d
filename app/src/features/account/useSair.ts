import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { sair } from '@/api/endpoints';
import { notify } from '@/components/Toast';
import { useSession } from './session';

/** Sair da conta, igual na loja e no admin: encerra no servidor, limpa a sessão e volta para a home. */
export function useSair() {
  const signOut = useSession((s) => s.signOut);
  const qc = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    // O servidor encerra só esta sessão (RN-013). Se a chamada falhar, a sessão local sai do
    // mesmo jeito: a pessoa pediu para sair.
    await sair().catch(() => undefined);
    signOut();
    qc.removeQueries({ queryKey: ['me'] });
    notify.ok('Você saiu da conta.');
    navigate('/');
  };
}
