// Contas e chamados de suporte do mock (em memória). Acesso e dados do cliente já são da API real
// (módulos 1 e 2): a conta do mock é só o elo entre quem está logado e os pedidos e chamados
// que ainda são mock.
import type { CreateOrderRequest, Ticket, TicketCategory } from '@/api/types';
import { useSession } from '@/features/account/session';
import { adminRows } from './db';

interface Account {
  id: string;
  name: string;
  email: string;
}

let seq = 0;
const nid = (p: string) => `${p}_${(++seq).toString(36)}${Date.now().toString(36).slice(-3)}`;
export const emailOf = (name: string) => `${name.split(' ')[0]!.toLowerCase()}@exemplo.com`;

function seedAccounts(): Account[] {
  const names = [...new Set(adminRows.map((r) => r.customerName))];
  return names.map((name, i) => ({ id: `cli_${i + 1}`, name, email: emailOf(name) }));
}

function seedTickets(accounts: Account[]): Ticket[] {
  const ana = accounts.find((a) => a.name === 'Ana Souza');
  if (!ana) return [];
  return [
    {
      id: 'tkt_1',
      number: '0001',
      createdAt: '2026-11-10T14:20:00Z',
      updatedAt: '2026-11-10T18:05:00Z',
      category: 'danificado',
      status: 'respondido',
      orderId: 'ord_0006',
      orderNumber: '0006',
      message: 'A placa chegou com uma ponta quebrada. O que eu faço?',
      attachments: [],
      prefersWhatsapp: false,
      messages: [
        {
          id: 'msg_1',
          from: 'loja',
          channel: 'site',
          text: 'Oi, Ana! Sentimos muito. Já colocamos uma placa nova na fila de impressão, sem custo. Assim que for enviada, você recebe o rastreio.',
          at: '2026-11-10T18:05:00Z',
        },
      ],
      customer: { id: ana.id, name: ana.name, email: ana.email },
    },
  ];
}

// No navegador, o mock guarda contas e chamados no localStorage para sobreviver ao F5.
// (Nos testes, não persiste.) Para zerar: apague a chave "pn-mock-contas" no DevTools.
const MOCK_KEY = 'pn-mock-contas';
const canPersist = () => typeof window !== 'undefined' && import.meta.env.MODE !== 'test';

const fresh = () => {
  const accounts = seedAccounts();
  return {
    accounts,
    tickets: seedTickets(accounts),
  };
};

function load(): ReturnType<typeof fresh> {
  const base = fresh();
  if (!canPersist()) return base;
  try {
    const raw = localStorage.getItem(MOCK_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as { accounts: Account[]; tickets: Ticket[] };
    return { ...base, accounts: saved.accounts, tickets: saved.tickets };
  } catch {
    return base;
  }
}

export const store = load();

/** Salva o estado do mock no navegador (chamado depois de cada mudança). */
export function persistAccounts() {
  if (!canPersist()) return;
  try {
    localStorage.setItem(MOCK_KEY, JSON.stringify({ accounts: store.accounts, tickets: store.tickets }));
  } catch {
    /* sem espaço ou bloqueado: segue só em memória */
  }
}

export function resetAccounts() {
  Object.assign(store, fresh());
}

export const findByEmail = (email: string) => store.accounts.find((a) => a.email.toLowerCase() === email.trim().toLowerCase());

/**
 * Quem é o dono da requisição, para os mocks que ainda existem (pedidos e suporte). O login já
 * é da API real, e o mock não tem como conferir o token dela: ele aceita qualquer
 * `Authorization` e acha, pelo e-mail do usuário da sessão, a conta mock correspondente
 * (criando uma para quem se cadastrou agora). Os handlers do MSW rodam na própria página, e
 * por isso leem a store da sessão. Sai junto com o último mock que usa conta (módulo 10).
 */
export function accountFromRequest(request: Request): Account | undefined {
  if (!request.headers.get('Authorization')) return undefined;
  const usuario = useSession.getState().usuario;
  if (!usuario) return undefined;

  let a = findByEmail(usuario.email);
  if (!a) {
    a = { id: nid('cli'), name: usuario.nome, email: usuario.email.trim().toLowerCase() };
    store.accounts.push(a);
    persistAccounts();
  }
  return a;
}

/**
 * Compra sem cadastro: o pedido do mock cria a conta mock pelo e-mail, para o pedido aparecer em
 * "Meus pedidos". Telefone e endereço da compra só passam a entrar no perfil de verdade quando
 * o pedido migrar para a API (módulo 7).
 */
export function ensureAccountFromOrder(body: CreateOrderRequest): Account {
  let a = findByEmail(body.customer.email);
  if (!a) {
    a = { id: nid('cli'), name: body.customer.name, email: body.customer.email.trim().toLowerCase() };
    store.accounts.push(a);
    persistAccounts();
  }
  return a;
}

export function nextTicketNumber() {
  const max = store.tickets.reduce((m, t) => Math.max(m, Number(t.number) || 0), 0);
  return String(max + 1).padStart(4, '0');
}

export const TICKET_CATEGORIES: TicketCategory[] = ['pagamento_duplicado', 'nao_recebi', 'danificado', 'nao_corresponde_fotos', 'produto_errado', 'texto_errado', 'atraso', 'outro'];
export const newId = nid;
