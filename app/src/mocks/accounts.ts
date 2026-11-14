// Contas de cliente, sessões, códigos de 6 dígitos e chamados de suporte (mock, em memória).
// Senhas em texto puro SÓ no mock. A API real guarda hash (ASP.NET Identity ou similar).
import type { Address, CreateOrderRequest, Customer, Phone, SavedAddress, Ticket, TicketCategory } from '@/api/types';
import { adminRows } from './db';

interface Account extends Customer {
  password?: string;
}

const CODE_TTL = 10 * 60; // segundos
const MAX_ATTEMPTS = 5;

let seq = 0;
const nid = (p: string) => `${p}_${(++seq).toString(36)}${Date.now().toString(36).slice(-3)}`;
export const emailOf = (name: string) => `${name.split(' ')[0]!.toLowerCase()}@exemplo.com`;

function seedAccounts(): Account[] {
  const names = [...new Set(adminRows.map((r) => r.customerName))];
  return names.map((name, i) => ({
    id: `cli_${i + 1}`,
    name,
    email: emailOf(name),
    phones:
      name === 'Ana Souza'
        ? [
            { id: 'tel_1', number: '(34) 99123-4567', label: 'Celular', whatsapp: true, primary: true },
            { id: 'tel_2', number: '(34) 3211-0000', label: 'Trabalho', whatsapp: false, primary: false },
          ]
        : [],
    addresses:
      name === 'Ana Souza'
        ? [
            { id: 'end_1', label: 'Casa', recipient: 'Ana Souza', cep: '38400-000', street: 'Rua dos Testes', number: '42', district: 'Centro', city: 'Uberlândia', state: 'MG', primary: true },
            { id: 'end_2', label: 'Trabalho', recipient: 'Ana Souza', cep: '38408-100', street: 'Av. Exemplo', number: '1000', complement: 'Sala 3', district: 'Santa Mônica', city: 'Uberlândia', state: 'MG', primary: false },
          ]
        : [],
    hasPassword: name === 'Ana Souza',
    ...(name === 'Ana Souza' ? { password: 'senha123', cpf: '529.982.247-25' } : {}),
    createdAt: '2026-10-01T12:00:00Z',
  }));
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

// No navegador, o mock guarda contas, sessões e chamados no localStorage para sobreviver ao F5.
// (Nos testes, não persiste.) Para zerar: apague a chave "pn-mock-contas" no DevTools.
const MOCK_KEY = 'pn-mock-contas';
const canPersist = () => typeof window !== 'undefined' && import.meta.env.MODE !== 'test';

const fresh = () => {
  const accounts = seedAccounts();
  return {
    accounts,
    sessions: new Map<string, string>(),
    codes: new Map<string, { code: string; expiresAt: number; attempts: number }>(),
    tickets: seedTickets(accounts),
  };
};

function load(): ReturnType<typeof fresh> {
  const base = fresh();
  if (!canPersist()) return base;
  try {
    const raw = localStorage.getItem(MOCK_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as { accounts: Account[]; tickets: Ticket[]; sessions: [string, string][] };
    return { ...base, accounts: saved.accounts, tickets: saved.tickets, sessions: new Map(saved.sessions) };
  } catch {
    return base;
  }
}

export const store = load();

/** Salva o estado do mock no navegador (chamado depois de cada mudança). */
export function persistAccounts() {
  if (!canPersist()) return;
  try {
    localStorage.setItem(MOCK_KEY, JSON.stringify({ accounts: store.accounts, tickets: store.tickets, sessions: [...store.sessions] }));
  } catch {
    /* sem espaço ou bloqueado: segue só em memória */
  }
}

export function resetAccounts() {
  Object.assign(store, fresh());
}

export const publicCustomer = (a: Account): Customer => {
  const { password: _p, ...c } = a;
  void _p;
  return c;
};

export const findByEmail = (email: string) => store.accounts.find((a) => a.email.toLowerCase() === email.trim().toLowerCase());

export function startSession(a: Account) {
  const token = `tok_${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
  store.sessions.set(token, a.id);
  persistAccounts();
  return { token, customer: publicCustomer(a) };
}

export function accountFromRequest(request: Request): Account | undefined {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const id = token ? store.sessions.get(token) : undefined;
  return id ? store.accounts.find((a) => a.id === id) : undefined;
}

export function endSession(request: Request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (token) store.sessions.delete(token);
  persistAccounts();
}

export function register(name: string, email: string, password: string): Account {
  const a: Account = { id: nid('cli'), name: name.trim(), email: email.trim().toLowerCase(), phones: [], addresses: [], hasPassword: true, password, createdAt: new Date().toISOString() };
  store.accounts.push(a);
  persistAccounts();
  return a;
}

export function setPassword(a: Account, password: string) {
  a.password = password;
  a.hasPassword = true;
  persistAccounts();
}

/** Gera o código de 6 dígitos (no mock, devolvido na resposta como devCode). */
export function issueCode(email: string): string {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  store.codes.set(email.trim().toLowerCase(), { code, expiresAt: Date.now() + CODE_TTL * 1000, attempts: 0 });
  return code;
}

export function checkCode(email: string, code: string): 'ok' | 'invalid' | 'expired' | 'blocked' {
  const key = email.trim().toLowerCase();
  const c = store.codes.get(key);
  if (!c || Date.now() > c.expiresAt) return 'expired';
  if (c.attempts >= MAX_ATTEMPTS) return 'blocked';
  if (c.code !== code.trim()) {
    c.attempts += 1;
    return c.attempts >= MAX_ATTEMPTS ? 'blocked' : 'invalid';
  }
  store.codes.delete(key);
  return 'ok';
}

export const CODE_TTL_SECONDS = CODE_TTL;

/**
 * Compra sem cadastro: o pedido pago cria (ou completa) a conta pelo e-mail, sem senha.
 * Telefone e endereço novos entram na lista do cliente.
 */
export function ensureAccountFromOrder(body: CreateOrderRequest): Account {
  let a = findByEmail(body.customer.email);
  if (!a) {
    a = { id: nid('cli'), name: body.customer.name, email: body.customer.email.trim().toLowerCase(), phones: [], addresses: [], hasPassword: false, createdAt: new Date().toISOString() };
    store.accounts.push(a);
  }
  if (!a.cpf && body.customer.cpf) a.cpf = body.customer.cpf;
  const digits = (s: string) => s.replace(/\D/g, '');
  if (body.customer.phone && !a.phones.some((p) => digits(p.number) === digits(body.customer.phone))) {
    const phone: Phone = { id: nid('tel'), number: body.customer.phone, label: 'Celular', whatsapp: true, primary: a.phones.length === 0 };
    a.phones.push(phone);
  }
  const addr: Address | undefined = body.address;
  if (addr && !a.addresses.some((x) => digits(x.cep) === digits(addr.cep) && x.number === addr.number)) {
    const saved: SavedAddress = { ...addr, id: nid('end'), label: a.addresses.length ? 'Outro' : 'Casa', recipient: body.customer.name, primary: a.addresses.length === 0 };
    a.addresses.push(saved);
  }
  persistAccounts();
  return a;
}

export function nextTicketNumber() {
  const max = store.tickets.reduce((m, t) => Math.max(m, Number(t.number) || 0), 0);
  return String(max + 1).padStart(4, '0');
}

export const TICKET_CATEGORIES: TicketCategory[] = ['pagamento_duplicado', 'nao_recebi', 'danificado', 'nao_corresponde_fotos', 'produto_errado', 'texto_errado', 'atraso', 'outro'];
export const newId = nid;
