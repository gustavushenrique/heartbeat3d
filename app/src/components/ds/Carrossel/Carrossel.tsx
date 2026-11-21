import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { Icon } from '../Icon/Icon';
import styles from './Carrossel.module.css';

export interface SlideDoCarrossel {
  id: string;
  /** Nome do slide para leitor de tela e para os pontos ("Black Friday"). */
  rotulo: string;
  conteudo: ReactNode;
}

/** Distância do arraste, em pixels, que troca de slide no celular. */
const ARRASTE_MINIMO = 50;

/**
 * Carrossel no padrão do WAI-ARIA (RN-174): passa sozinho no intervalo, com botão de pausa sempre
 * visível; para enquanto o ponteiro ou o foco estão nele; não passa sozinho quando o sistema pede
 * menos movimento. Os slides ficam lado a lado numa faixa: a altura é a do slide mais alto, e a
 * página não pula ao trocar.
 */
export function Carrossel({ rotulo, slides, intervaloMs = 6000 }: { rotulo: string; slides: SlideDoCarrossel[]; intervaloMs?: number }) {
  const menosMovimento = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [atual, setAtual] = useState(0);
  // Pausa escolhida pela pessoa; sem ela, quem pede menos movimento começa parado.
  const [pausadoPelaPessoa, setPausadoPelaPessoa] = useState<boolean | null>(null);
  const [emUso, setEmUso] = useState({ ponteiro: false, foco: false });
  const inicioDoArraste = useRef<number | null>(null);
  const total = slides.length;
  const pausado = pausadoPelaPessoa ?? menosMovimento;
  const passando = total > 1 && !pausado && !emUso.ponteiro && !emUso.foco;

  // Lista que encolheu (banner saiu do ar) não deixa o índice apontando para o vazio.
  const indice = total ? atual % total : 0;

  useEffect(() => {
    if (!passando) return;
    const relogio = window.setInterval(() => setAtual((i) => (i + 1) % total), intervaloMs);
    return () => window.clearInterval(relogio);
  }, [passando, total, intervaloMs]);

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

      <div className={styles.controles}>
        <button
          type="button"
          className={styles.controle}
          onClick={() => setPausadoPelaPessoa(!pausado)}
          aria-label={pausado ? 'Voltar a passar os destaques' : 'Pausar os destaques'}
        >
          <Icon name={pausado ? 'play' : 'pause'} size={16} />
        </button>
        <button type="button" className={styles.controle} onClick={() => ir(indice - 1)} aria-label="Destaque anterior">
          <Icon name="arrowLeft" size={16} />
        </button>
        <ul className={styles.pontos}>
          {slides.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className={styles.ponto}
                aria-label={`Ir para o destaque ${i + 1}: ${s.rotulo}`}
                aria-current={i === indice ? 'true' : undefined}
                onClick={() => ir(i)}
              />
            </li>
          ))}
        </ul>
        <button type="button" className={styles.controle} onClick={() => ir(indice + 1)} aria-label="Próximo destaque">
          <Icon name="arrowRight" size={16} />
        </button>
      </div>
    </section>
  );
}
