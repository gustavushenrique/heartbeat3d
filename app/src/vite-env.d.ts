/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_MOCKS?: string;
  readonly VITE_API_URL?: string;
  /** Chave pública do widget do Turnstile (RN-158). */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
  /** Chave pública do Mercado Pago, para o formulário do cartão (RN-084). */
  readonly VITE_MERCADOPAGO_PUBLIC_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
