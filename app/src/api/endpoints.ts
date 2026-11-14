import { request } from './client';
import type {
  AdminOrderRow,
  AuthSession,
  BuilderOptions,
  ChangelogEntry,
  Kit,
  NewsletterRequest,
  NewsletterResponse,
  PublicQueue,
  Quote,
  QuoteRequest,
  QuoteStatus,
  WaitlistResponse,
  WaitlistSummary,
  CodeSent,
  CodeVerified,
  Customer,
  CustomerOrderSummary,
  CustomerUpdate,
  NewTicketRequest,
  RegisterRequest,
  Ticket,
  TicketReplyRequest,
  TicketStatus,
  CostSettings,
  FilamentPurchase,
  FilamentPurchaseInput,
  SalesReport,
  StockAdjustment,
  StockAdjustmentInput,
  StockReport,
  FilamentColor,
  FilamentColorInput,
  PlateShape,
  PlateShapeInput,
  PlateTexture,
  PlateTextureInput,
  CategoryId,
  CreateOrderRequest,
  OrderDetail,
  OrderStatus,
  Palette,
  Profession,
  ProductDetail,
  ProductionBatch,
  ProductSummary,
  ShippingOption,
  ShippingQuoteRequest,
} from './types';

// Loja
export const getPalettes = (signal?: AbortSignal) => request<Palette[]>('/palettes', { signal });

export const getFilaments = (signal?: AbortSignal) => request<FilamentColor[]>('/filaments', { signal });

export const getBuilderOptions = (signal?: AbortSignal) => request<BuilderOptions>('/builder', { signal });

export const getProfessions = (signal?: AbortSignal) => request<Profession[]>('/professions', { signal });

export const getProducts = (params: { category?: CategoryId; q?: string; profession?: string } = {}, signal?: AbortSignal) =>
  request<ProductSummary[]>('/products', { query: params, signal });

export const getProduct = (slug: string, signal?: AbortSignal) =>
  request<ProductDetail>(`/products/${encodeURIComponent(slug)}`, { signal });

export const quoteShipping = (body: ShippingQuoteRequest) =>
  request<ShippingOption[]>('/shipping/quote', { method: 'POST', body });

export const createOrder = (body: CreateOrderRequest) =>
  request<OrderDetail>('/orders', { method: 'POST', body });

export const getOrder = (id: string, signal?: AbortSignal) =>
  request<OrderDetail>(`/orders/${encodeURIComponent(id)}`, { signal });

// Admin (sem autenticação por enquanto)
export const getAdminOrders = (status?: OrderStatus, signal?: AbortSignal) =>
  request<AdminOrderRow[]>('/admin/orders', { query: { status }, signal });

export const getAdminOrder = (id: string, signal?: AbortSignal) =>
  request<OrderDetail>(`/admin/orders/${encodeURIComponent(id)}`, { signal });

export const patchOrderStatus = (id: string, status: OrderStatus) =>
  request<void>(`/admin/orders/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } });

export const getProductionBatches = (signal?: AbortSignal) =>
  request<ProductionBatch[]>('/admin/production/batches', { signal });

export const requestSvg = (id: string) =>
  request<{ jobId: string }>(`/admin/orders/${encodeURIComponent(id)}/svg`, { method: 'POST' });

// Admin · cadastro de personalização (v0.4)
export type RegistryKind = 'filaments' | 'shapes' | 'finishes';
export interface RegistryTypes {
  filaments: { item: FilamentColor; input: FilamentColorInput };
  shapes: { item: PlateShape; input: PlateShapeInput };
  finishes: { item: PlateTexture; input: PlateTextureInput };
}

export const listRegistry = <K extends RegistryKind>(kind: K, signal?: AbortSignal) => request<RegistryTypes[K]['item'][]>(`/admin/${kind}`, { signal });
export const createRegistryItem = <K extends RegistryKind>(kind: K, body: RegistryTypes[K]['input']) =>
  request<RegistryTypes[K]['item']>(`/admin/${kind}`, { method: 'POST', body });
export const updateRegistryItem = <K extends RegistryKind>(kind: K, id: string, body: Partial<RegistryTypes[K]['input']>) =>
  request<RegistryTypes[K]['item']>(`/admin/${kind}/${encodeURIComponent(id)}`, { method: 'PATCH', body });
export const deleteRegistryItem = (kind: RegistryKind, id: string) => request<void>(`/admin/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE' });

// Admin · financeiro (v0.5)
export const getSalesReport = (from: string, to: string, signal?: AbortSignal) =>
  request<SalesReport>('/admin/reports/sales', { query: { from, to }, signal });
export const getStock = (signal?: AbortSignal) => request<StockReport>('/admin/stock', { signal });
export const getPurchases = (signal?: AbortSignal) => request<FilamentPurchase[]>('/admin/purchases', { signal });
export const addPurchase = (body: FilamentPurchaseInput) => request<FilamentPurchase>('/admin/purchases', { method: 'POST', body });
export const deletePurchase = (id: string) => request<void>(`/admin/purchases/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const getStockAdjustments = (signal?: AbortSignal) => request<StockAdjustment[]>('/admin/stock-adjustments', { signal });
export const addStockAdjustment = (body: StockAdjustmentInput) => request<StockAdjustment>('/admin/stock-adjustments', { method: 'POST', body });
export const getCostSettings = (signal?: AbortSignal) => request<CostSettings>('/admin/settings/costs', { signal });
export const saveCostSettings = (body: CostSettings) => request<CostSettings>('/admin/settings/costs', { method: 'PUT', body });

// Conta do cliente (v0.6)
export const register = (body: RegisterRequest) => request<AuthSession>('/auth/register', { method: 'POST', body });
export const login = (email: string, password: string) => request<AuthSession>('/auth/login', { method: 'POST', body: { email, password } });
export const logout = () => request<void>('/auth/logout', { method: 'POST' });
export const requestCode = (email: string) => request<CodeSent>('/auth/password/code', { method: 'POST', body: { email } });
export const verifyCode = (email: string, code: string) => request<CodeVerified>('/auth/password/verify', { method: 'POST', body: { email, code } });
export const getMe = (signal?: AbortSignal) => request<Customer>('/me', { signal });
export const updateMe = (body: CustomerUpdate) => request<Customer>('/me', { method: 'PUT', body });
export const setMyPassword = (password: string) => request<Customer>('/me/password', { method: 'PUT', body: { password } });
export const getMyOrders = (signal?: AbortSignal) => request<CustomerOrderSummary[]>('/me/orders', { signal });
export const getMyTickets = (signal?: AbortSignal) => request<Ticket[]>('/me/tickets', { signal });
export const getMyTicket = (id: string, signal?: AbortSignal) => request<Ticket>(`/me/tickets/${encodeURIComponent(id)}`, { signal });
export const openTicket = (body: NewTicketRequest) => request<Ticket>('/me/tickets', { method: 'POST', body });

// Suporte (admin)
export const getAdminTickets = (filters: { category?: string; status?: string } = {}, signal?: AbortSignal) =>
  request<Ticket[]>('/admin/tickets', { query: filters, signal });
export const replyTicket = (id: string, body: TicketReplyRequest) => request<Ticket>(`/admin/tickets/${encodeURIComponent(id)}/replies`, { method: 'POST', body });
export const setTicketStatus = (id: string, status: TicketStatus) => request<Ticket>(`/admin/tickets/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });

// v0.9 · Personalidade
export const getPublicQueue = (signal?: AbortSignal) => request<PublicQueue>('/queue/public', { signal });
export const getKits = (signal?: AbortSignal) => request<Kit[]>('/kits', { signal });
export const getKit = (slug: string, signal?: AbortSignal) => request<Kit>(`/kits/${encodeURIComponent(slug)}`, { signal });
export const getChangelog = (signal?: AbortSignal) => request<ChangelogEntry[]>('/changelog', { signal });
export const subscribeNewsletter = (body: NewsletterRequest) => request<NewsletterResponse>('/newsletter', { method: 'POST', body });
export const notifyMe = (slug: string, email: string) => request<WaitlistResponse>(`/products/${encodeURIComponent(slug)}/notify`, { method: 'POST', body: { email } });
export const getWaitlist = (signal?: AbortSignal) => request<WaitlistSummary[]>('/admin/waitlist', { signal });
export const sendQuote = (body: QuoteRequest) => request<Quote>('/b2b/quotes', { method: 'POST', body });
export const getQuotes = (signal?: AbortSignal) => request<Quote[]>('/admin/quotes', { signal });
export const setQuoteStatus = (id: string, status: QuoteStatus) => request<Quote>(`/admin/quotes/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });
