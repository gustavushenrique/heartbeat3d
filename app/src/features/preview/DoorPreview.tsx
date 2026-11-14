import { useId, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Button, Icon, Modal } from '@/components/ds';
import styles from './DoorPreview.module.css';

interface Props {
  /** Desenho da placa (ProductVisual ou PlatePreview "bare"). */
  plate: ReactNode;
  /** Largura real da peça em cm (para a dica de escala). */
  widthCm?: number;
  label?: string;
}

/**
 * "Ver na minha porta": a pessoa escolhe uma foto da porta ou da mesa e posiciona a placa por cima.
 * Tudo acontece no navegador: a foto não é enviada para lugar nenhum.
 */
export function DoorPreview({ plate, widthCm, label = 'Ver na minha porta' }: Props) {
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: 50, y: 45 });
  const [size, setSize] = useState(30);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const fileId = useId();
  const sizeId = useId();

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f || !f.type.startsWith('image/')) return;
    if (photo) URL.revokeObjectURL(photo);
    setPhoto(URL.createObjectURL(f));
  }

  const toPct = (clientX: number, clientY: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * 100, y: ((clientY - r.top) / r.height) * 100 };
  };
  const clamp = (v: number) => Math.max(0, Math.min(100, v));

  function onDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toPct(e.clientX, e.clientY);
    drag.current = { dx: p.x - pos.x, dy: p.y - pos.y };
  }
  function onMove(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const p = toPct(e.clientX, e.clientY);
    setPos({ x: clamp(p.x - drag.current.dx), y: clamp(p.y - drag.current.dy) });
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 5 : 1;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key]!;
      setPos((p) => ({ x: clamp(p.x + dx), y: clamp(p.y + dy) }));
    } else if (e.key === '+' || e.key === '=') setSize((s) => Math.min(90, s + 2));
    else if (e.key === '-') setSize((s) => Math.max(5, s - 2));
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Icon name="image" size={18} /> {label}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        title={label}
        description="Tire uma foto da porta ou da mesa, de frente. Arraste a placa até o lugar e ajuste o tamanho. A foto não sai do seu aparelho."
      >
        {!photo ? (
          <label htmlFor={fileId} className={styles.drop}>
            <Icon name="image" size={28} />
            <strong>Escolher foto</strong>
            <span>JPG ou PNG. Fica só no seu navegador.</span>
            <input id={fileId} type="file" accept="image/*" capture="environment" onChange={onFile} className="visually-hidden" data-autofocus />
          </label>
        ) : (
          <>
            <div ref={stage} className={styles.stage}>
              <img src={photo} alt="Sua foto" className={styles.photo} />
              <div
                className={styles.plate}
                style={{ left: `${pos.x}%`, top: `${pos.y}%`, width: `${size}%` }}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={() => (drag.current = null)}
                onKeyDown={onKey}
                tabIndex={0}
                role="group"
                aria-label="Placa: arraste ou use as setas para mover, + e − para o tamanho"
                data-autofocus
              >
                {plate}
              </div>
            </div>
            <div className={styles.controls}>
              <label htmlFor={sizeId} className={styles.sizeLabel}>
                Tamanho na foto
              </label>
              <input id={sizeId} type="range" min={5} max={90} value={size} onChange={(e) => setSize(Number(e.target.value))} className={styles.range} />
              {widthCm && (
                <span className={styles.hint}>
                  A peça tem {widthCm} cm de largura. Dica: uma porta comum tem uns 80 cm; a placa ocupa cerca de {Math.round((widthCm / 80) * 100)}% dela.
                </span>
              )}
              <label className={styles.change}>
                <span>Trocar foto</span>
                <input type="file" accept="image/*" onChange={onFile} className="visually-hidden" />
              </label>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
