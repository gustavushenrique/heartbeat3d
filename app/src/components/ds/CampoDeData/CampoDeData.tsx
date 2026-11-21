import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../Button/Button';
import { Icon } from '../Icon/Icon';
import campo from '../TextField/TextField.module.css';
import {
  DIAS_DA_SEMANA,
  diaDaSemana,
  foraDoLimite,
  hoje,
  lerIso,
  lerTexto,
  mascararData,
  MESES,
  nomeDoDia,
  paraIso,
  paraTexto,
  semanasDoMes,
  somarDias,
  somarMeses,
  type Dia,
} from './datas';
import styles from './CampoDeData.module.css';

export interface EntradaDeDataProps {
  /** "AAAA-MM-DD", ou "" sem data. É o formato da API. */
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  /** Sem "Limpar" no calendário: o campo não pode ficar vazio. */
  obrigatorio?: boolean;
  /** 36px de altura, para barras de filtro. */
  compacto?: boolean;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  /** Classe do campo de texto, para acompanhar os campos vizinhos do formulário. */
  inputClassName?: string;
}

const LARGURA = 304;
const DISTANCIA = 4;

/**
 * Data digitada ou escolhida num calendário com o visual da loja. O calendário nativo do navegador
 * não aceita estilo; este usa os tokens do DS, segue o padrão de grade de datas do WAI-ARIA e abre
 * num portal (como o MenuDeAcoes), para nenhum contêiner com overflow cortá-lo.
 */
export function EntradaDeData({
  value,
  onChange,
  min,
  max,
  obrigatorio,
  compacto,
  disabled,
  id,
  inputClassName,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedby,
}: EntradaDeDataProps) {
  const [texto, setTexto] = useState(() => paraTexto(value));
  const [aberto, setAberto] = useState(false);
  const controle = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const painelId = useId();

  // Valor mudado de fora (modelo, "Descartar", filtro): o texto acompanha. Digitação pela metade
  // não muda o valor, então não é apagada aqui.
  useEffect(() => {
    if ((lerTexto(texto) ?? '') !== value) setTexto(paraTexto(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando o valor de fora muda.
  }, [value]);

  const digitar = (bruto: string) => {
    const mascarado = mascararData(bruto);
    setTexto(mascarado);
    if (mascarado === '') onChange('');
    else {
      const iso = lerTexto(mascarado);
      if (iso) onChange(iso);
    }
  };

  const fechar = (devolverFoco: boolean) => {
    setAberto(false);
    if (devolverFoco) botao.current?.focus();
  };

  return (
    <div ref={controle} className={[styles.controle, compacto && styles.compacto].filter(Boolean).join(' ')}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/aaaa"
        maxLength={10}
        disabled={disabled}
        className={[styles.entrada, inputClassName ?? campo.input].join(' ')}
        value={texto}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedby}
        onChange={(e) => digitar(e.target.value)}
        // Data incompleta ao sair do campo volta à última data válida, em vez de ficar meio digitada.
        onBlur={() => {
          if (texto && !lerTexto(texto)) setTexto(paraTexto(value));
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && e.altKey) {
            e.preventDefault();
            setAberto(true);
          }
        }}
      />
      <button
        ref={botao}
        type="button"
        className={styles.abrir}
        disabled={disabled}
        aria-label={value ? `Escolher no calendário, data escolhida ${paraTexto(value)}` : 'Escolher no calendário'}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-controls={aberto ? painelId : undefined}
        onClick={() => setAberto((v) => !v)}
      >
        <Icon name="calendar" size={18} />
      </button>
      {aberto && (
        <Calendario
          id={painelId}
          ancora={controle}
          value={value}
          min={min}
          max={max}
          obrigatorio={obrigatorio}
          onEscolher={(iso) => {
            onChange(iso);
            setTexto(paraTexto(iso));
            fechar(true);
          }}
          onFechar={fechar}
        />
      )}
    </div>
  );
}

/** O primeiro dia que pode ser escolhido a partir de `d`, respeitando o mínimo e o máximo. */
function dentroDoLimite(d: Dia, min?: string, max?: string): Dia {
  const iso = paraIso(d);
  if (min && iso < min) return lerIso(min)!;
  if (max && iso > max) return lerIso(max)!;
  return d;
}

function Calendario({
  id,
  ancora,
  value,
  min,
  max,
  obrigatorio,
  onEscolher,
  onFechar,
}: {
  id: string;
  ancora: React.RefObject<HTMLDivElement>;
  value: string;
  min?: string;
  max?: string;
  obrigatorio?: boolean;
  onEscolher: (iso: string) => void;
  onFechar: (devolverFoco: boolean) => void;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const tituloId = useId();
  const [posicao, setPosicao] = useState<{ top: number; left: number } | null>(null);
  const hojeDia = hoje();
  const hojeIso = paraIso(hojeDia);
  const [foco, setFoco] = useState<Dia>(() => dentroDoLimite(lerIso(value) ?? hojeDia, min, max));
  // Só o teclado na grade (e a abertura) move o foco para o dia; as setas de mês deixam o foco nelas.
  const focarDia = useRef(true);
  const focoIso = paraIso(foco);

  useLayoutEffect(() => {
    if (!ancora.current || !painel.current) return;
    const a = ancora.current.getBoundingClientRect();
    const altura = painel.current.offsetHeight;
    const cabeEmbaixo = a.bottom + DISTANCIA + altura <= window.innerHeight;
    const cabeEmCima = a.top - DISTANCIA - altura >= 0;
    setPosicao({
      top: !cabeEmbaixo && cabeEmCima ? a.top - DISTANCIA - altura : a.bottom + DISTANCIA,
      // Alinhado pela direita do campo, logo abaixo do ícone do calendário, sem sair da tela.
      left: Math.max(DISTANCIA, Math.min(a.right - LARGURA, window.innerWidth - LARGURA - DISTANCIA)),
    });
  }, [ancora]);

  useEffect(() => {
    if (!focarDia.current) return;
    painel.current?.querySelector<HTMLElement>(`[data-iso="${focoIso}"]`)?.focus();
  }, [focoIso, posicao]);

  useEffect(() => {
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!painel.current?.contains(alvo) && !ancora.current?.contains(alvo)) onFechar(false);
    };
    // Posição fixa não acompanha a rolagem: rolar ou redimensionar fecha, em vez de deixar o painel solto.
    const fechar = (e: Event) => {
      if (e.type === 'scroll' && painel.current?.contains(e.target as Node)) return;
      onFechar(false);
    };
    document.addEventListener('mousedown', fora);
    window.addEventListener('scroll', fechar, true);
    window.addEventListener('resize', fechar);
    return () => {
      document.removeEventListener('mousedown', fora);
      window.removeEventListener('scroll', fechar, true);
      window.removeEventListener('resize', fechar);
    };
  }, [ancora, onFechar]);

  const mudarMes = (n: number) => {
    focarDia.current = false;
    setFoco((f) => somarMeses(f, n));
  };

  const teclaNaGrade = (e: KeyboardEvent) => {
    const passos: Record<string, () => Dia> = {
      ArrowLeft: () => somarDias(foco, -1),
      ArrowRight: () => somarDias(foco, 1),
      ArrowUp: () => somarDias(foco, -7),
      ArrowDown: () => somarDias(foco, 7),
      Home: () => somarDias(foco, -diaDaSemana(foco)),
      End: () => somarDias(foco, 6 - diaDaSemana(foco)),
      PageUp: () => somarMeses(foco, e.shiftKey ? -12 : -1),
      PageDown: () => somarMeses(foco, e.shiftKey ? 12 : 1),
    };
    const passo = passos[e.key];
    if (!passo) return;
    e.preventDefault();
    focarDia.current = true;
    setFoco(passo());
  };

  // Diálogo: Esc fecha e Tab circula dentro dele, como no padrão de seletor de data do WAI-ARIA.
  const teclaNoPainel = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onFechar(true);
      return;
    }
    if (e.key !== 'Tab') return;
    const focaveis = [...(painel.current?.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"])') ?? [])];
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault();
      ultimo?.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primeiro?.focus();
    }
  };

  const titulo = `${MESES[foco.mes - 1]} de ${foco.ano}`;
  const hojeBloqueado = foraDoLimite(hojeIso, min, max);

  return createPortal(
    <div
      ref={painel}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-label="Escolher data"
      className={styles.painel}
      style={posicao ? { top: posicao.top, left: posicao.left } : { top: 0, left: 0, visibility: 'hidden' }}
      onKeyDown={teclaNoPainel}
    >
      <div className={styles.topo}>
        <button type="button" className={styles.navegar} aria-label="Mês anterior" onClick={() => mudarMes(-1)}>
          <Icon name="arrowLeft" size={18} />
        </button>
        <p id={tituloId} className={styles.titulo} aria-live="polite">
          {titulo}
        </p>
        <button type="button" className={styles.navegar} aria-label="Próximo mês" onClick={() => mudarMes(1)}>
          <Icon name="arrowRight" size={18} />
        </button>
      </div>

      <table role="grid" aria-labelledby={tituloId} className={styles.grade} onKeyDown={teclaNaGrade}>
        <thead>
          <tr>
            {DIAS_DA_SEMANA.map((d) => (
              <th key={d.nome} scope="col" abbr={d.nome}>
                {d.curto}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semanasDoMes(foco.ano, foco.mes).map((semana) => (
            <tr key={paraIso(semana[0]!)}>
              {semana.map((d) => {
                const iso = paraIso(d);
                const escolhido = iso === value;
                const bloqueado = foraDoLimite(iso, min, max);
                return (
                  <td key={iso} aria-selected={escolhido}>
                    <button
                      type="button"
                      data-iso={iso}
                      tabIndex={iso === focoIso ? 0 : -1}
                      aria-label={nomeDoDia(d)}
                      aria-current={iso === hojeIso ? 'date' : undefined}
                      aria-disabled={bloqueado || undefined}
                      className={[styles.dia, d.mes !== foco.mes && styles.foraDoMes, escolhido && styles.escolhido].filter(Boolean).join(' ')}
                      onClick={() => {
                        if (bloqueado) return;
                        onEscolher(iso);
                      }}
                    >
                      {d.dia}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className={styles.rodape}>
        {!obrigatorio && (
          <Button variant="ghost" size="sm" onClick={() => onEscolher('')}>
            Limpar
          </Button>
        )}
        <Button variant="secondary" size="sm" className={styles.hoje} disabled={hojeBloqueado} onClick={() => onEscolher(hojeIso)}>
          Hoje
        </Button>
      </div>
    </div>,
    document.body,
  );
}

export interface CampoDeDataProps extends Omit<EntradaDeDataProps, 'id' | 'aria-describedby' | 'aria-invalid'> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  className?: string;
}

/** O campo de data com rótulo, ajuda e erro, no mesmo desenho do TextField. */
export function CampoDeData({ label, hint, error, className, ...rest }: CampoDeDataProps) {
  const id = useId();
  const metaId = `${id}-meta`;
  return (
    <div className={[campo.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={id} className={campo.label}>
        {label}
      </label>
      <EntradaDeData id={id} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? metaId : undefined} {...rest} />
      {(hint || error) && (
        <div className={campo.meta} id={metaId}>
          {error ? (
            <span className={campo.error}>
              <Icon name="alert" size={14} />
              {error}
            </span>
          ) : (
            <span>{hint}</span>
          )}
        </div>
      )}
    </div>
  );
}
