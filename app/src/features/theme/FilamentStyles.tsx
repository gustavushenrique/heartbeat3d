import { useCores } from '@/api/queries';

const HEX = /^#[0-9a-f]{6}$/i;
const SAFE_ID = /^[a-z0-9-]+$/;

/**
 * Cores de filamento vêm do catálogo (GET /cores), inclusive as indisponíveis, que ainda
 * pintam pedidos antigos (RN-040). Viram variáveis --fil-<slug> no :root: mudar o hex no
 * admin muda a loja inteira sem deploy.
 * Os --fil-* de tokens.css ficam como valor inicial até a API responder.
 */
export function FilamentStyles() {
  const { data } = useCores();
  if (!data?.length) return null;
  const css = data
    .filter((f) => SAFE_ID.test(f.slug) && HEX.test(f.hex))
    .map((f) => `--fil-${f.slug}: ${f.hex};`)
    .join(' ');
  return <style data-filaments="">{`:root { ${css} }`}</style>;
}
