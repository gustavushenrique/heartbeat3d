import { useFilaments } from '@/api/queries';

const HEX = /^#[0-9a-f]{6}$/i;
const SAFE_ID = /^[a-z0-9-]+$/;

/**
 * Cores de filamento vêm do cadastro do admin (/api/filaments).
 * Viram variáveis --fil-<id> no :root, então prévias e amostras funcionam para qualquer cor cadastrada.
 * Os --fil-* de tokens.css ficam como valor inicial até a API responder.
 */
export function FilamentStyles() {
  const { data } = useFilaments();
  if (!data?.length) return null;
  const css = data
    .filter((f) => SAFE_ID.test(f.id) && HEX.test(f.hex))
    .map((f) => `--fil-${f.id}: ${f.hex};`)
    .join(' ');
  return <style data-filaments="">{`:root { ${css} }`}</style>;
}
