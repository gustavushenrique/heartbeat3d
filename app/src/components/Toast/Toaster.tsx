import { useEffect, useRef } from 'react';
import { Toast } from './Toast';
import { classificarCodigo, textoDoChip, useAvisos, type Aviso } from './store';
import styles from './Toast.module.css';

/** O que o leitor de tela anuncia: o chip, o título e a descrição numa frase só. */
const anuncio = (a: Aviso) => [`${textoDoChip(a.code)}: ${a.title}${a.count > 1 ? ` (${a.count} vezes)` : ''}`, a.description].filter(Boolean).join('. ');

/**
 * Região dos avisos, no topo à direita, logo abaixo do cabeçalho; o mais novo fica em cima.
 * Montada uma vez em cada layout (loja, checkout e admin).
 *
 * O anúncio para leitor de tela sai por duas regiões aria-live que existem desde o início da
 * página, uma "polite" para status e uma "assertive" para alertas: região criada junto com o
 * texto nem sempre é lida. Os cards visíveis ficam fora delas, para a lista seguir a ordem
 * visual sem duplicar a leitura. Alt+T leva o foco ao aviso mais novo.
 */
export function Toaster() {
  const visiveis = useAvisos((s) => s.visiveis);
  const regiao = useRef<HTMLElement>(null);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      // e.code, e não e.key: no macOS, Option+T digita "†".
      if (e.altKey && e.code === 'KeyT') {
        e.preventDefault();
        const primeiro = regiao.current?.querySelector<HTMLElement>('[tabindex="-1"]');
        (primeiro ?? regiao.current)?.focus();
      }
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, []);

  const ativos = visiveis.filter((a) => !a.saindo);
  const status = ativos.filter((a) => classificarCodigo(a.code).papel === 'status');
  const alertas = ativos.filter((a) => classificarCodigo(a.code).papel === 'alert');

  return (
    <section ref={regiao} aria-label="Notificações" tabIndex={-1} className={styles.regiao}>
      <ol className={styles.lista} aria-label="Avisos">
        {[...visiveis].reverse().map((a) => (
          <Toast key={a.id} aviso={a} />
        ))}
      </ol>
      <div className="visually-hidden" aria-live="polite" aria-atomic="false">
        {status.map((a) => (
          <p key={`${a.id}-${a.versao}`}>{anuncio(a)}</p>
        ))}
      </div>
      <div className="visually-hidden" aria-live="assertive" aria-atomic="false">
        {alertas.map((a) => (
          <p key={`${a.id}-${a.versao}`}>{anuncio(a)}</p>
        ))}
      </div>
    </section>
  );
}
