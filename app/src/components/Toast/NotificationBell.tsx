import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/ds';
import { classificarCodigo, textoDoChip, useAvisos } from './store';
import styles from './NotificationBell.module.css';

const hora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

/**
 * Sininho do cabeçalho: o histórico dos avisos desta sessão (os últimos 20), com o número dos
 * que ainda não foram vistos. Fica só na memória da aba: é o registro do que já apareceu, não
 * uma caixa de entrada. TODO(decisão): notificações do servidor (pedido pago, enviado, chamado
 * respondido) entram aqui depois dos módulos 7, 9 e 10 (PT-029).
 */
export function NotificationBell() {
  const historico = useAvisos((s) => s.historico);
  const naoLidos = useAvisos((s) => s.naoLidos);
  const marcarComoLidos = useAvisos((s) => s.marcarComoLidos);
  const limpar = useAvisos((s) => s.limparHistorico);
  const [aberto, setAberto] = useState(false);
  const painelId = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  // Abrir mostra tudo: os avisos passam a contar como vistos.
  useEffect(() => {
    if (aberto && naoLidos > 0) marcarComoLidos();
  }, [aberto, naoLidos, marcarComoLidos]);

  // Clique fora fecha.
  useEffect(() => {
    if (!aberto) return;
    const aoTocar = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('pointerdown', aoTocar);
    return () => document.removeEventListener('pointerdown', aoTocar);
  }, [aberto]);

  const rotulo = naoLidos > 0 ? `Notificações, ${naoLidos} ${naoLidos === 1 ? 'nova' : 'novas'}` : 'Notificações';

  return (
    <div
      ref={raiz}
      className={styles.raiz}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && aberto) {
          e.stopPropagation();
          setAberto(false);
          botao.current?.focus();
        }
      }}
    >
      <button ref={botao} type="button" className={styles.botao} aria-label={rotulo} aria-expanded={aberto} aria-controls={aberto ? painelId : undefined} onClick={() => setAberto((v) => !v)}>
        <Icon name="bell" />
        {naoLidos > 0 && (
          <span className={styles.contador} aria-hidden="true">
            {naoLidos > 9 ? '9+' : naoLidos}
          </span>
        )}
      </button>
      {/* O painel só existe aberto: fechado, o histórico não fica no HTML repetindo os avisos. */}
      {aberto && (
      <div id={painelId} className={styles.painel}>
        <div className={styles.cabeca}>
          <h2 className={styles.titulo}>Notificações</h2>
          {historico.length > 0 && (
            <button type="button" className={styles.limpar} onClick={limpar}>
              Limpar
            </button>
          )}
        </div>
        {historico.length === 0 ? (
          <p className={styles.vazio}>
            <code>notifications.length === 0</code>
            <span>Os avisos desta visita aparecem aqui.</span>
          </p>
        ) : (
          <ol className={styles.lista}>
            {historico.map((h) => (
              <li key={h.id} className={styles.item} data-tom={classificarCodigo(h.code).tom}>
                <span className={styles.chip}>{textoDoChip(h.code)}</span>
                <span className={styles.texto}>
                  <span className={styles.itemTitulo}>
                    {h.title}
                    {h.count > 1 && <span className={styles.vezes}> ×{h.count}</span>}
                  </span>
                  {h.description && <span className={styles.itemDescricao}>{h.description}</span>}
                </span>
                <time className={styles.hora} dateTime={new Date(h.em).toISOString()}>
                  {hora.format(h.em)}
                </time>
              </li>
            ))}
          </ol>
        )}
      </div>
      )}
    </div>
  );
}
