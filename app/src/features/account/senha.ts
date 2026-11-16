/**
 * Política de senha (RN-002), **espelho exato** de `ValidarSenha` em
 * `api/internal/domain/senha.go`: mesmos itens, mesma ordem, mesmos nomes. O servidor é quem
 * decide (RN-150); esta lista existe para a pessoa ver o que falta enquanto digita. Mudou lá,
 * muda aqui.
 */
export const TAMANHO_MINIMO_SENHA = 8;
export const TAMANHO_MAXIMO_SENHA = 128;

export interface RequisitoDeSenha {
  id: 'tamanho' | 'maiuscula' | 'minuscula' | 'numero' | 'especial';
  /** Texto do item, igual ao que o servidor devolve em "Falta: ...". */
  rotulo: string;
  atendido: boolean;
}

export function requisitosDaSenha(senha: string): RequisitoDeSenha[] {
  // Conta caracteres, e não unidades UTF-16: um emoji vale um, como no servidor.
  const tamanho = [...senha].length;
  return [
    { id: 'tamanho', rotulo: 'pelo menos 8 caracteres', atendido: tamanho >= TAMANHO_MINIMO_SENHA },
    { id: 'maiuscula', rotulo: 'letra maiúscula', atendido: /\p{Lu}/u.test(senha) },
    { id: 'minuscula', rotulo: 'letra minúscula', atendido: /\p{Ll}/u.test(senha) },
    { id: 'numero', rotulo: 'número', atendido: /\p{Nd}/u.test(senha) },
    // Especial é qualquer caractere que não seja letra nem número, inclusive o espaço.
    { id: 'especial', rotulo: 'caractere especial', atendido: /[^\p{L}\p{Nd}]/u.test(senha) },
  ];
}

export const senhaLongaDemais = (senha: string) => [...senha].length > TAMANHO_MAXIMO_SENHA;

export const senhaAtendeAPolitica = (senha: string) => !senhaLongaDemais(senha) && requisitosDaSenha(senha).every((r) => r.atendido);
