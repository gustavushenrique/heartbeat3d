import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { Icon } from '../Icon/Icon';
import styles from './Carrossel.module.css';

/**
 * A superfície do slide, para os tracinhos terem contraste com ela: `pagina` é o fundo da própria
 * loja (tinta normal), `invertida` é a tinta como fundo (inverte com o tema) e `marinho` é o painel
 * marinho, que não muda com o tema.
 */
export type SuperficieDoSlide = 'pagina' | 'invertida' | 'marinho';

export interface SlideDoCarrossel {
  id: string;
  /** Nome do slide para leitor de tela e para os tracinhos ("Black Friday"). */
  rotulo: string;
  conteudo: ReactNode;
  superficie?: SuperficieDoSlide;
}

/** Distância do arraste, em pixels, que troca de slide no celular. */
const ARRASTE_MINIMO = 50;

/**
 * Carrossel no padrão do WAI-ARIA (RN-174): passa sozinho no intervalo; para enquanto o ponteiro ou o
 * foco estão nele e retoma de onde parou; não passa sozinho quando o sistema pede menos movimento.
 * Os controles ficam por cima do banner: setas nas laterais e um tracinho por slide, no centro de
 * baixo, que enche no tempo do slide. Os slides ficam lado a lado numa faixa: a altura é a do slide
 * mais alto, e a página não pula ao trocar.
 */
export function Carrossel({ rotulo, slides, intervaloMs = 6000 }: { rotulo: string; slides: SlideDoCarrossel[]; intervaloMs?: number }) {
  const menosMovimento = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [atual, setAtual] = useState(0);
  const [emUso, setEmUso] = useState({ ponteiro: false, foco: false });
  const inicioDoArraste = useRef<number | null>(null);
  // Quanto falta para trocar o slide atual. Pausar guarda o que sobrou, e a passagem retoma dali em
  // vez de recomeçar os 6 segundos: é o que o tracinho mostra, e os dois precisam concordar.
  const restante = useRef({ indice: 0, ms: intervaloMs });
  const total = slides.length;
  const automatico = total > 1 && !menosMovimento;
  const passando = automatico && !emUso.ponteiro && !emUso.foco;

  // Lista que encolheu (banner saiu do ar) não deixa o índice apontando para o vazio.
  const indice = total ? atual % total : 0;

  useEffect(() => {
    if (restante.current.indice !== indice) restante.current = { indice, ms: intervaloMs };
    if (!passando) return;
    const inicio = Date.now();
    const relogio = window.setTimeout(() => setAtual((i) => (i + 1) % total), restante.current.ms);
    return () => {
      window.clearTimeout(relogio);
      // Só desconta se o slide ainda é o mesmo: trocado, o próximo começa com o intervalo inteiro.
      if (restante.current.indice === indice) restante.current.ms = Math.max(0, restante.current.ms - (Date.now() - inicio));
    };
  }, [passando, indice, total, intervaloMs]);

  if (total === 0) return null;
  if (total === 1) return <div className={styles.unico}>{slides[0]!.conteudo}</div>;

  const ir = (i: number) => setAtual(((i % total) + total) % total);
  const soltar = (e: PointerEvent) => {
    if (inicioDoArraste.current === null) return;
    const distancia = e.clientX - inicioDoArraste.current;
    inicioDoArraste.current = null;
    if (Math.abs(distancia) >= ARRASTE_MINIMO) ir(indice + (distancia < 0 ? 1 : -1));
  };

  return (
    <section
      className={styles.carrossel}
      aria-roledescription="carrossel"
      aria-label={rotulo}
      data-superficie={slides[indice]!.superficie ?? 'pagina'}
      style={{ '--duracao-do-slide': `${intervaloMs}ms` } as CSSProperties}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setEmUso((u) => ({ ...u, ponteiro: true }))}
      onPointerLeave={() => setEmUso((u) => ({ ...u, ponteiro: false }))}
      onFocus={() => setEmUso((u) => ({ ...u, foco: true }))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEmUso((u) => ({ ...u, foco: false }));
      }}
    >
      <div
        className={styles.janela}
        // Passando sozinho, o leitor de tela não anuncia cada troca; parado, anuncia.
        aria-live={passando ? 'off' : 'polite'}
        onPointerDown={(e) => {
          inicioDoArraste.current = e.clientX;
        }}
        onPointerUp={soltar}
        onPointerCancel={() => {
          inicioDoArraste.current = null;
        }}
      >
        <div className={[styles.faixa, menosMovimento && styles.semAnimacao].filter(Boolean).join(' ')} style={{ transform: `translateX(-${indice * 100}%)` }}>
          {slides.map((s, i) => (
            <div
              key={s.id}
              className={styles.slide}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} de ${total}: ${s.rotulo}`}
              // Fora da vista, o slide sai do foco e do leitor de tela: só o atual é navegável. O React
              // 18 não repassa `inert`, então a propriedade vai direto no elemento.
              ref={(el) => {
                if (el) el.inert = i !== indice;
              }}
              aria-hidden={i !== indice || undefined}
            >
              {s.conteudo}
            </div>
          ))}
        </div>
      </div>

      <button type="button" className={`${styles.seta} ${styles.anterior}`} onClick={() => ir(indice - 1)} aria-label="Destaque anterior">
        <Icon name="chevronLeft" size={18} />
      </button>
      <button type="button" className={`${styles.seta} ${styles.proxima}`} onClick={() => ir(indice + 1)} aria-label="Próximo destaque">
        <Icon name="chevronRight" size={18} />
      </button>

      <ul className={styles.tracinhos}>
        {slides.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              className={styles.tracinho}
              aria-label={`Ir para o destaque ${i + 1}: ${s.rotulo}`}
              aria-current={i === indice ? 'true' : undefined}
              onClick={() => ir(i)}
            >
              <span
                // A chave muda a cada troca de slide, e a animação recomeça do zero. Sem passagem
                // automática (menos movimento), o atual aparece cheio, sem contagem.
                key={i === indice ? `enchendo-${indice}` : 'parado'}
                className={[styles.trilho, i < indice && styles.cheio, i === indice && (automatico ? styles.enchendo : styles.cheio)].filter(Boolean).join(' ')}
                data-pausado={i === indice && !passando ? '' : undefined}
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
