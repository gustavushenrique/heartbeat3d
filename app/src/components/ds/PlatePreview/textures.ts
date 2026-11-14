// Geometria das texturas de placa de impressão (PEI). Gerada uma vez, determinística (sem Math.random),
// para a prévia não "piscar" entre renders. Unidades em mm (a placa retangular tem 240 mm de largura).

/** PRNG pequeno e determinístico (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Facet {
  d: string;
  /** -1 (sombra) … 1 (reflexo) */
  shade: number;
}

/**
 * Diamante: triangulação de uma grade com pontos deslocados (low-poly).
 * A borda do ladrilho repete o deslocamento do lado oposto, então o padrão emenda sem costura.
 */
export const DIAMOND_TILE = 64;
const N = 6;
export const DIAMOND_FACETS: Facet[] = (() => {
  const r = rng(20261112);
  const cell = DIAMOND_TILE / N;
  const jitter: [number, number][][] = Array.from({ length: N }, () =>
    Array.from({ length: N }, () => [(r() - 0.5) * cell * 0.85, (r() - 0.5) * cell * 0.85] as [number, number]),
  );
  const pt = (i: number, j: number): [number, number] => {
    const [jx, jy] = jitter[i % N]![j % N]!;
    return [i * cell + jx, j * cell + jy];
  };
  const facets: Facet[] = [];
  const tri = (a: [number, number], b: [number, number], c: [number, number]) => {
    // Poucas facetas muito claras, muitas escuras (como na foto da placa).
    const x = r();
    const shade = x > 0.82 ? 0.55 + r() * 0.45 : x > 0.5 ? r() * 0.35 : -(0.15 + r() * 0.85);
    facets.push({ d: `M${a[0].toFixed(2)} ${a[1].toFixed(2)}L${b[0].toFixed(2)} ${b[1].toFixed(2)}L${c[0].toFixed(2)} ${c[1].toFixed(2)}Z`, shade });
  };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const p00 = pt(i, j);
      const p10 = pt(i + 1, j);
      const p01 = pt(i, j + 1);
      const p11 = pt(i + 1, j + 1);
      if (r() > 0.5) {
        tri(p00, p10, p11);
        tri(p00, p11, p01);
      } else {
        tri(p00, p10, p01);
        tri(p10, p11, p01);
      }
    }
  }
  return facets;
})();

/**
 * Efeito fibra de carbono: sarja 2/2. Célula clara quando (coluna − linha) mod 4 < 2,
 * o que forma degraus em diagonal "\" (como na placa).
 */
export const CARBON_CELL = 2.4;
export const CARBON_TILE = CARBON_CELL * 4;
export const CARBON_CELLS: { x: number; y: number; light: boolean }[] = (() => {
  const out: { x: number; y: number; light: boolean }[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      out.push({ x: col * CARBON_CELL, y: row * CARBON_CELL, light: (((col - row) % 4) + 4) % 4 < 2 });
    }
  }
  return out;
})();
