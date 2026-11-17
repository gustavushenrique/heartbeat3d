import { useEffect, useRef, useState, type CSSProperties, type FocusEvent } from 'react';
import { Link } from 'react-router-dom';
import { classificarCodigo, tempoDoAviso, textoDoChip, useAvisos, type Aviso } from './store';
import styles from './Toast.module.css';

/**
 * Um aviso. O tempo para com o mouse em cima ou com o foco dentro, e retoma de onde parou; a
 * barra da base mostra quanto falta. Esc fecha o aviso focado.
 */
export function Toast({ aviso }: { aviso: Aviso }) {
  const fechar = useAvisos((s) => s.fechar);
  const { tom, processando } = classificarCodigo(aviso.code);
  const tempo = tempoDoAviso(aviso);
  const [pausado, setPausado] = useState(false);
  const [focado, setFocado] = useState(false);

  // O que falta do tempo. Reinicia quando o aviso muda (agrupamento, resultado da promise).
  const restante = useRef(tempo ?? 0);
  const versao = useRef(aviso.versao);
  if (versao.current !== aviso.versao) {
    versao.current = aviso.versao;
    restante.current = tempo ?? 0;
  }

  const parado = pausado || focado;
  useEffect(() => {
    if (tempo === null || parado || aviso.saindo) return;
    const inicio = Date.now();
    const t = window.setTimeout(() => fechar(aviso.id), restante.current);
    return () => {
      window.clearTimeout(t);
      restante.current = Math.max(restante.current - (Date.now() - inicio), 0);
    };
  }, [tempo, parado, aviso.id, aviso.versao, aviso.saindo, fechar]);

  function aoSairDoFoco(e: FocusEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocado(false);
  }

  const acoes = aviso.actions?.slice(0, 2) ?? [];
  const barra = { '--duracao': `${tempo ?? 0}ms` } as CSSProperties;

  return (
    <li className={styles.item} data-saindo={aviso.saindo || undefined}>
      <div
        className={styles.toast}
        data-tom={tom}
        role="group"
        tabIndex={-1}
        aria-label={`${textoDoChip(aviso.code)}: ${aviso.title}`}
        onMouseEnter={() => setPausado(true)}
        onMouseLeave={() => setPausado(false)}
        onFocus={() => setFocado(true)}
        onBlur={aoSairDoFoco}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            fechar(aviso.id);
          }
        }}
      >
        <span className={styles.chip}>
          {processando && <span className={styles.spinner} aria-hidden="true" />}
          {textoDoChip(aviso.code)}
        </span>
        <div className={styles.corpo}>
          <p className={styles.titulo}>
            {aviso.title}
            {aviso.count > 1 && <span className={styles.contador}> ×{aviso.count}</span>}
          </p>
          {aviso.description && <p className={styles.descricao}>{aviso.description}</p>}
          {acoes.length > 0 && (
            <div className={styles.acoes}>
              {acoes.map((a, i) => {
                const classe = i === 0 ? styles.acaoPrincipal : styles.acaoSecundaria;
                const aoClicar = () => {
                  a.onClick?.();
                  fechar(aviso.id);
                };
                return a.to ? (
                  <Link key={a.label} to={a.to} className={classe} onClick={aoClicar}>
                    {a.label}
                  </Link>
                ) : (
                  <button key={a.label} type="button" className={classe} onClick={aoClicar}>
                    {a.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <button type="button" className={styles.fechar} aria-label="Fechar" onClick={() => fechar(aviso.id)}>
          <span aria-hidden="true">×</span>
        </button>
        <span
          key={aviso.versao}
          className={styles.barra}
          data-correndo={tempo !== null || undefined}
          data-parada={parado || undefined}
          style={barra}
          aria-hidden="true"
        />
      </div>
    </li>
  );
}
