// Handlers de teste do módulo 1 (acesso), no formato da API v1. Simulam a API real para os
// testes de tela: envelope, códigos ERR_* e campos em português. Não são o mock antigo, que foi
// apagado (docs/front/integracao-com-a-api.md). O comportamento de verdade é testado na API,
// contra o banco; aqui só existe o suficiente para as telas reagirem a cada resposta.
import { http, HttpResponse } from 'msw';
import type { Sessao, Usuario } from '@/api/endpoints';
import { useSession } from '@/features/account/session';

const V1 = '/api/v1';

/** Senha que atende à política (RN-002), usada nas contas de teste. */
export const SENHA_DE_TESTE = 'Senha@Forte1';
/** Token que o widget falso do Turnstile entrega (src/test/setup.ts). */
export const TOKEN_HUMANO_DE_TESTE = 'token-de-teste';

export interface Conta extends Usuario {
  senha?: string;
  pendente?: boolean;
}

interface Estado {
  contas: Conta[];
  /** token de acesso → e-mail */
  tokens: Map<string, string>;
  /** e-mail → código enviado */
  codigos: Map<string, { codigo: string; erros: number }>;
  /** e-mail da sessão que o cookie de refresh representa; null = sem cookie */
  refresh: string | null;
}

let sequencia = 0;
const id = () => `019a0000-0000-7000-8000-${String(++sequencia).padStart(12, '0')}`;

// Os e-mails batem com as contas do mock de clientes (src/mocks/accounts.ts), para "Meus dados",
// pedidos e suporte, que ainda são mock, acharem a pessoa.
const inicial = (): Estado => ({
  contas: [
    { id: id(), nome: 'Ana Souza', email: 'ana@exemplo.com', papel: 'CLIENTE', tem_senha: true, senha: SENHA_DE_TESTE },
    // Conta criada numa compra: ainda sem senha (RN-010).
    { id: id(), nome: 'Marina Lopes', email: 'marina@exemplo.com', papel: 'CLIENTE', tem_senha: false },
    { id: id(), nome: 'Carla Mendes', email: 'carla@exemplo.com', papel: 'ADMIN', tem_senha: true, senha: SENHA_DE_TESTE },
  ],
  tokens: new Map(),
  codigos: new Map(),
  refresh: null,
});

let estado = inicial();
/** Contas que acabaram de entrar com código: podem trocar a senha sem a atual (RN-009). */
const janelaDeCodigo = new Set<string>();

export function resetAcessoDeTeste() {
  estado = inicial();
  janelaDeCodigo.clear();
}

const achar = (email: string) => estado.contas.find((c) => c.email === email.trim().toLowerCase());

function ok(data: unknown, status = 200, message = 'ok') {
  return HttpResponse.json({ success: true, message, data, error: null }, { status });
}

function falha(status: number, error: string, message: string, campos?: Record<string, string>, headers?: Record<string, string>) {
  return HttpResponse.json({ success: false, message, data: campos ? { campos } : null, error }, { status, headers });
}

const publico = ({ id, nome, email, papel, tem_senha }: Conta): Usuario => ({ id, nome, email, papel, tem_senha });

function abrir(conta: Conta): Sessao {
  const token = `tok_${++sequencia}`;
  estado.tokens.set(token, conta.email);
  estado.refresh = conta.email;
  return { access_token: token, expira_em_segundos: 900, usuario: publico(conta) };
}

/** A conta dona do token da requisição. Os outros simuladores (clientes) usam para saber quem é. */
export function contaDoToken(request: Request): Conta | undefined {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const email = token ? estado.tokens.get(token) : undefined;
  return email ? achar(email) : undefined;
}

const ENVIO = { reenvio_em_segundos: 60, validade_em_minutos: 15 };

function enviarCodigo(email: string) {
  estado.codigos.set(email.trim().toLowerCase(), { codigo: String(100000 + ((sequencia++ * 7919) % 900000)), erros: 0 });
}

const humano = (token: unknown) => (token === TOKEN_HUMANO_DE_TESTE ? null : falha(422, 'ERR_VERIFICACAO_HUMANA', 'Não conseguimos confirmar que você é uma pessoa. Tente de novo'));

/** Confere o código como a API: errado conta tentativa, e o quinto erro mata o código (RN-005). */
function conferir(email: string, codigo: string) {
  const enviado = estado.codigos.get(email.trim().toLowerCase());
  if (!enviado) return falha(422, 'ERR_CODIGO_INVALIDO', 'Código incorreto. Confira o e-mail e tente de novo', { codigo: 'Código incorreto. Confira o e-mail e tente de novo' });
  if (enviado.erros >= 5) return falha(422, 'ERR_CODIGO_EXPIRADO', 'Este código não vale mais. Peça um novo', { codigo: 'Este código não vale mais. Peça um novo' });
  if (enviado.codigo !== codigo) {
    enviado.erros += 1;
    if (enviado.erros >= 5) return falha(422, 'ERR_CODIGO_EXPIRADO', 'Este código não vale mais. Peça um novo', { codigo: 'Este código não vale mais. Peça um novo' });
    return falha(422, 'ERR_CODIGO_INVALIDO', 'Código incorreto. Confira o e-mail e tente de novo', { codigo: 'Código incorreto. Confira o e-mail e tente de novo' });
  }
  estado.codigos.delete(email.trim().toLowerCase());
  return null;
}

function faltasDaSenha(senha: string): string[] {
  const faltas: string[] = [];
  if ([...senha].length < 8) faltas.push('pelo menos 8 caracteres');
  if (!/\p{Lu}/u.test(senha)) faltas.push('letra maiúscula');
  if (!/\p{Ll}/u.test(senha)) faltas.push('letra minúscula');
  if (!/\p{Nd}/u.test(senha)) faltas.push('número');
  if (!/[^\p{L}\p{Nd}]/u.test(senha)) faltas.push('caractere especial');
  return faltas;
}

type Corpo = Record<string, string | undefined>;

export const acessoDeTeste = [
  http.post(`${V1}/auth/cadastro`, async ({ request }) => {
    const b = (await request.json()) as Corpo;
    const recusa = humano(b.turnstile_token);
    if (recusa) return recusa;
    if ((b.nome ?? '').trim().split(/\s+/).length < 2) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { nome: 'Informe nome e sobrenome' });
    const faltas = faltasDaSenha(b.senha ?? '');
    if (faltas.length) return falha(422, 'ERR_SENHA_FRACA', 'A senha não atende aos requisitos', { senha: `Falta: ${faltas.join(', ')}` });
    const email = (b.email ?? '').trim().toLowerCase();
    // RN-006: a resposta é a mesma quando o e-mail já tem conta.
    if (!achar(email)) {
      estado.contas.push({ id: id(), nome: b.nome!.trim(), email, papel: 'CLIENTE', tem_senha: true, senha: b.senha, pendente: true });
      enviarCodigo(email);
    }
    return ok(ENVIO, 202);
  }),

  http.post(`${V1}/auth/cadastro/verificar`, async ({ request }) => {
    const b = (await request.json()) as Corpo;
    const conta = achar(b.email ?? '');
    if (!conta?.pendente) return falha(422, 'ERR_CODIGO_INVALIDO', 'Código incorreto. Confira o e-mail e tente de novo', { codigo: 'Código incorreto. Confira o e-mail e tente de novo' });
    const recusa = conferir(conta.email, b.codigo ?? '');
    if (recusa) return recusa;
    conta.pendente = false;
    return ok(abrir(conta));
  }),

  http.post(`${V1}/auth/cadastro/reenviar-codigo`, async ({ request }) => {
    const b = (await request.json()) as Corpo;
    const recusa = humano(b.turnstile_token);
    if (recusa) return recusa;
    if (achar(b.email ?? '')?.pendente) enviarCodigo(b.email!);
    return ok(ENVIO, 202);
  }),

  http.post(`${V1}/auth/login`, async ({ request }) => {
    const b = (await request.json()) as Corpo;
    const recusa = humano(b.turnstile_token);
    if (recusa) return recusa;
    const conta = achar(b.email ?? '');
    if (conta && !conta.tem_senha) return falha(409, 'ERR_CONTA_SEM_SENHA', 'Sua conta ainda não tem senha. Entre com um código enviado para o seu e-mail');
    if (!conta || conta.senha !== b.senha) return falha(401, 'ERR_CREDENCIAIS_INVALIDAS', 'E-mail ou senha incorretos');
    if (conta.pendente) return falha(403, 'ERR_EMAIL_NAO_VERIFICADO', 'Falta confirmar o seu e-mail com o código que enviamos');
    return ok(abrir(conta));
  }),

  http.post(`${V1}/auth/codigo`, async ({ request }) => {
    const b = (await request.json()) as Corpo;
    const recusa = humano(b.turnstile_token);
    if (recusa) return recusa;
    const conta = achar(b.email ?? '');
    if (conta && !conta.pendente) enviarCodigo(conta.email);
    return ok(ENVIO, 202);
  }),

  http.post(`${V1}/auth/codigo/verificar`, async ({ request }) => {
    const b = (await request.json()) as Corpo;
    const conta = achar(b.email ?? '');
    if (!conta || conta.pendente) return falha(422, 'ERR_CODIGO_INVALIDO', 'Código incorreto. Confira o e-mail e tente de novo', { codigo: 'Código incorreto. Confira o e-mail e tente de novo' });
    const recusa = conferir(conta.email, b.codigo ?? '');
    if (recusa) return recusa;
    janelaDeCodigo.add(conta.email);
    return ok(abrir(conta));
  }),

  http.post(`${V1}/auth/refresh`, () => {
    const conta = estado.refresh ? achar(estado.refresh) : undefined;
    if (!conta) return falha(401, 'ERR_NAO_AUTENTICADO', 'Entre na sua conta para continuar');
    return ok(abrir(conta));
  }),

  http.post(`${V1}/auth/logout`, ({ request }) => {
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (token) estado.tokens.delete(token);
    estado.refresh = null;
    return ok(null);
  }),

  http.put(`${V1}/sessao/senha`, async ({ request }) => {
    const conta = contaDoToken(request);
    if (!conta) return falha(401, 'ERR_NAO_AUTENTICADO', 'Entre na sua conta para continuar');
    const b = (await request.json()) as Corpo;
    const faltas = faltasDaSenha(b.nova_senha ?? '');
    if (faltas.length) return falha(422, 'ERR_SENHA_FRACA', 'A senha não atende aos requisitos', { nova_senha: `Falta: ${faltas.join(', ')}` });
    if (conta.tem_senha && !janelaDeCodigo.has(conta.email) && conta.senha !== b.senha_atual) {
      return falha(422, 'ERR_SENHA_ATUAL_INCORRETA', 'A senha atual não confere', { senha_atual: 'A senha atual não confere' });
    }
    janelaDeCodigo.delete(conta.email);
    conta.senha = b.nova_senha;
    conta.tem_senha = true;
    return ok(publico(conta));
  }),

  http.get(`${V1}/admin/sessao`, ({ request }) => {
    const conta = contaDoToken(request);
    if (!conta) return falha(401, 'ERR_NAO_AUTENTICADO', 'Entre na sua conta para continuar');
    if (conta.papel !== 'ADMIN') return falha(403, 'ERR_SEM_PERMISSAO', 'Você não tem permissão para acessar esta área');
    return ok(publico(conta));
  }),
];

// ---------- o que os testes usam para preparar e conferir ----------

/** O código que "chegou no e-mail": é assim que o teste lê a caixa de entrada. */
export function codigoEnviadoPara(email: string): string {
  const enviado = estado.codigos.get(email.trim().toLowerCase());
  if (!enviado) throw new Error(`nenhum código foi enviado para ${email}`);
  return enviado.codigo;
}

export const codigoFoiEnviadoPara = (email: string) => estado.codigos.has(email.trim().toLowerCase());

/** Fecha a janela de RN-009, como depois de 15 minutos. */
export function fecharJanelaDeCodigo(email: string) {
  janelaDeCodigo.delete(email.trim().toLowerCase());
}

/** Deixa a sessão pronta na store, sem passar pela tela de login. */
export function entrarComo(email: string): Sessao {
  const conta = achar(email);
  if (!conta) throw new Error(`conta de teste desconhecida: ${email}`);
  const sessao = abrir(conta);
  useSession.getState().signIn(sessao);
  return sessao;
}

export const entrarComoAdmin = () => entrarComo('carla@exemplo.com');

/** Muda o papel no "banco", com a pessoa logada (RN-014). */
export function definirPapel(email: string, papel: Usuario['papel']) {
  const conta = achar(email);
  if (conta) conta.papel = papel;
}

/** Diz qual sessão o cookie de refresh representa (null = navegador sem cookie). */
export function definirRefresh(email: string | null) {
  estado.refresh = email;
}

/** Faz o token de acesso atual parar de valer, como depois de 15 minutos. */
export function vencerTokens() {
  estado.tokens.clear();
}
