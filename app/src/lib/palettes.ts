import { useMemo } from 'react';
import { usePaletas } from '@/api/queries';
import type { Paleta } from '@/api/endpoints';
import type { PlateColors } from '@/components/ds/PlatePreview/PlatePreview';

/** Slug da cor → token CSS. Os tokens fil-* só existem no preview e nos swatches. */
export const filVar = (slug: string) => `var(--fil-${slug})`;

/** Paleta do catálogo no formato que as prévias desenham: base, texto, borda e 1ª linha. */
export function coresDaPaleta(p: Paleta): PlateColors {
  return { name: p.nome, base: p.cor_base, text: p.cor_texto, accent: p.cor_destaque, highlight: p.cor_realce };
}

/** Mapa slug → paleta, a partir de GET /paletas (nunca fixo no código). */
export function usePaletteMap() {
  const q = usePaletas();
  const map = useMemo(() => new Map<string, Paleta>((q.data ?? []).map((p) => [p.slug, p])), [q.data]);
  return { map, palettes: q.data ?? [], isPending: q.isPending, isError: q.isError };
}

/** Cores para a prévia a partir do slug, ou nada enquanto as paletas não chegam. */
export function coresDoSlug(map: Map<string, Paleta>, slug?: string | null): PlateColors | undefined {
  const p = slug ? map.get(slug) : undefined;
  return p ? coresDaPaleta(p) : undefined;
}

/** As paletas dos slugs recebidos, na mesma ordem. O servidor já filtrou o que pode ser oferecido (RN-038). */
export function paletasDosSlugs(map: Map<string, Paleta>, slugs: string[]): Paleta[] {
  return slugs.map((s) => map.get(s)).filter((p): p is Paleta => !!p);
}
