// Chave pública do widget do Turnstile (RN-158). A chave secreta fica só no servidor.
//
// No desenvolvimento, sem a variável, vale a chave de teste do Cloudflare que sempre passa.
// Para ver a recusa, use a que sempre falha: 2x00000000000000000000AB (docs/infra/cloudflare.md §8).
const CHAVE_DE_TESTE_QUE_PASSA = '1x00000000000000000000AA';

export const TURNSTILE_SITE_KEY: string = import.meta.env.VITE_TURNSTILE_SITE_KEY || (import.meta.env.PROD ? '' : CHAVE_DE_TESTE_QUE_PASSA);
