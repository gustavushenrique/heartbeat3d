import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { TURNSTILE_SITE_KEY } from '@/config/turnstile';
import styles from './Turnstile.module.css';

/** O pedaço da API do widget que o app usa (script oficial do Cloudflare). */
interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      language: string;
      appearance: 'always' | 'execute' | 'interaction-only';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let carregamento: Promise<void> | null = null;

/** Carrega o script uma vez por página, só quando um formulário que o usa aparece. */
function carregarScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  carregamento ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      carregamento = null;
      script.remove();
      reject(new Error('turnstile indisponível'));
    };
    document.head.append(script);
  });
  return carregamento;
}

/**
 * Verificação humana dos formulários públicos (RN-158). O widget resolve sozinho na maior
 * parte das vezes e só aparece quando precisa de um clique. O token vai no corpo da
 * requisição (`turnstile_token`) e **é o servidor quem confere**; aqui ele só é obtido.
 *
 * O token é de uso único: depois de cada envio, com ou sem erro, chame `reset` para pedir outro.
 * `acao` é o nome do formulário, que o servidor confere na volta.
 */
export function useTurnstile(acao: 'cadastro' | 'reenvio' | 'login' | 'codigo'): { token: string | null; reset: () => void; widget: ReactNode } {
  const [token, setToken] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    let montado = true;
    carregarScript()
      .then(() => {
        if (!montado || !caixa.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(caixa.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action: acao,
          language: 'pt-BR',
          appearance: 'interaction-only',
          callback: (novo) => {
            if (!montado) return;
            setFalhou(false);
            setToken(novo);
          },
          // O token vale 5 minutos; o widget pede outro sozinho.
          'expired-callback': () => montado && setToken(null),
          'error-callback': () => {
            if (!montado) return;
            setToken(null);
            setFalhou(true);
          },
        });
      })
      .catch(() => montado && setFalhou(true));
    return () => {
      montado = false;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [acao]);

  const reset = useCallback(() => {
    setToken(null);
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, []);

  const widget = (
    <div className={styles.turnstile}>
      <div ref={caixa} />
      {falhou && (
        <p className={styles.erro} role="alert">
          Não conseguimos carregar a verificação de segurança. Desative bloqueadores para este site ou recarregue a página.
        </p>
      )}
    </div>
  );
  return { token, reset, widget };
}
