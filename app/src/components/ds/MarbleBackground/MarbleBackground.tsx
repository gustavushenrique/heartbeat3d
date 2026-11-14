import styles from './MarbleBackground.module.css';

type Kind = 'halo' | 'vein' | 'fine';

// Veios em SVG vetorial. Traço constante (non-scaling-stroke); cores pelos tokens marble-*.
const VEINS: [Kind, string, number][] = [
  ['halo', 'M -40 200 C 230 150, 450 320, 700 285 S 1100 385, 1480 315', 16],
  ['halo', 'M -40 690 C 190 640, 450 760, 660 700 S 1010 600, 1190 665 S 1380 810, 1480 785', 14],
  ['vein', 'M -40 200 C 230 150, 450 320, 700 285 S 1100 385, 1480 315', 1.3],
  ['vein', 'M -40 690 C 190 640, 450 760, 660 700 S 1010 600, 1190 665 S 1380 810, 1480 785', 1.2],
  ['fine', 'M 700 285 C 760 350, 815 425, 955 470 S 1100 530, 1185 570', 0.9],
  ['fine', 'M 450 730 C 490 800, 425 850, 505 930', 0.8],
  ['fine', 'M 255 185 C 295 120, 270 55, 340 -30', 0.7],
  ['fine', 'M 910 -30 C 950 80, 855 160, 1000 240 S 1200 400, 1320 445 S 1415 520, 1480 530', 0.7],
  ['fine', 'M -40 445 C 300 470, 550 415, 850 480 S 1270 545, 1480 520', 0.6],
];

const stroke: Record<Kind, string> = {
  halo: 'var(--marble-halo)',
  vein: 'var(--marble-vein)',
  fine: 'var(--marble-fine)',
};

/**
 * Só no layout da loja, nunca no admin. Primeiro filho de um contêiner com
 * `position: relative; z-index: 0`. Decorativo.
 */
export function MarbleBackground({ fixed = true }: { fixed?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      className={fixed ? `${styles.marble} ${styles.fixed}` : styles.marble}
    >
      {VEINS.map(([kind, d, w], i) => (
        <path key={i} d={d} vectorEffect="non-scaling-stroke" strokeLinecap="round" style={{ stroke: stroke[kind], strokeWidth: w }} />
      ))}
    </svg>
  );
}
