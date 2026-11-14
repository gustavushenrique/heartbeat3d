import { useMemo } from 'react';
import { usePalettes } from '@/api/queries';
import type { Filament, Palette, PaletteId } from '@/api/types';

/** Filamento → token CSS. Os tokens fil-* só existem no preview e nos swatches. */
export const filVar = (f: Filament) => `var(--fil-${f})`;

/** Mapa id → paleta a partir de /api/palettes (nunca fixo no código). */
export function usePaletteMap() {
  const q = usePalettes();
  const map = useMemo(() => new Map<PaletteId, Palette>((q.data ?? []).map((p) => [p.id, p])), [q.data]);
  return { map, palettes: q.data ?? [], isPending: q.isPending, isError: q.isError };
}

/** Só paletas disponíveis (cores em estoque). Placa de porta não aceita allowedForDoor = false (Build Passing). */
export function palettesForProduct(all: Palette[], allowed: PaletteId[], isDoor: boolean): Palette[] {
  return allowed
    .map((id) => all.find((p) => p.id === id))
    .filter((p): p is Palette => !!p && p.available && (!isDoor || p.allowedForDoor));
}
