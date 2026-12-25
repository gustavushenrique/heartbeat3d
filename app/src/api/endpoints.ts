import { request } from './client';
import type { components } from './v1.gerado';
import type {
  ChangelogEntry,
  NewsletterRequest,
  NewsletterResponse,
  Quote,
  QuoteRequest,
  QuoteStatus,
  WaitlistResponse,
  WaitlistSummary,
  NewTicketRequest,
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
} from './types';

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

// Acesso (módulo 1): rotas v1 da API real. Os tipos saem do contrato (npm run api:tipos).
type Esquemas = components['schemas'];
export type Sessao = Esquemas['Sessao'];
export type Usuario = Esquemas['Usuario'];
export type EnvioDeCodigo = Esquemas['EnvioDeCodigo'];

export const cadastrar = (body: Esquemas['Cadastro']) => request<EnvioDeCodigo>('/v1/auth/cadastro', { method: 'POST', body });
export const verificarCadastro = (body: Esquemas['VerificacaoDeCodigo']) => request<Sessao>('/v1/auth/cadastro/verificar', { method: 'POST', body });
export const reenviarCodigoDeCadastro = (body: Esquemas['PedidoDeCodigo']) => request<EnvioDeCodigo>('/v1/auth/cadastro/reenviar-codigo', { method: 'POST', body });
export const entrar = (body: Esquemas['Login']) => request<Sessao>('/v1/auth/login', { method: 'POST', body });
export const pedirCodigo = (body: Esquemas['PedidoDeCodigo']) => request<EnvioDeCodigo>('/v1/auth/codigo', { method: 'POST', body });
export const entrarComCodigo = (body: Esquemas['VerificacaoDeCodigo']) => request<Sessao>('/v1/auth/codigo/verificar', { method: 'POST', body });
/** Sem corpo: as credenciais são os cookies HttpOnly, que o navegador manda sozinho. */
export const renovarSessao = () => request<Sessao>('/v1/auth/refresh', { method: 'POST' });
export const sair = () => request<null>('/v1/auth/logout', { method: 'POST' });
export const trocarSenha = (body: Esquemas['TrocaDeSenha']) => request<Usuario>('/v1/sessao/senha', { method: 'PUT', body });
/** O painel confere o papel a cada tela: ele é lido do banco na requisição (RN-014). */
export const conferirSessaoDeAdmin = (signal?: AbortSignal) => request<Usuario>('/v1/admin/sessao', { signal });

// Dados do cliente (módulo 2): rotas v1. Números (CPF, telefone, CEP) trafegam só com dígitos;
// a máscara é da tela.
export type Perfil = Esquemas['Perfil'];
export type Telefone = Esquemas['Telefone'];
export type Endereco = Esquemas['Endereco'];
export type EdicaoDoPerfil = Esquemas['EdicaoDoPerfil'];
export type EnderecoDoCep = Esquemas['EnderecoDoCep'];

export const obterPerfil = (signal?: AbortSignal) => request<Perfil>('/v1/sessao', { signal });
export const atualizarPerfil = (body: EdicaoDoPerfil) => request<Perfil>('/v1/sessao', { method: 'PUT', body });
/** Ajuda de preenchimento (RN-025): 404 e 503 daqui não impedem salvar o endereço. */
export const consultarCep = (cep: string, signal?: AbortSignal) => request<EnderecoDoCep>(`/v1/ceps/${encodeURIComponent(cep)}`, { signal });

// Carrinho e frete (módulo 6): o preço e o frete são do servidor (RN-070, RN-159 a RN-161). O
// carrinho do navegador manda só o que a pessoa escolheu, nunca o preço.
export type ItemDoCarrinho = Esquemas['ItemDoCarrinho'];
export type CarrinhoCalculado = Esquemas['CarrinhoCalculado'];
export type ItemCalculado = Esquemas['ItemCalculado'];
export type CotacaoDeFrete = Esquemas['CotacaoDeFrete'];
export type OpcaoDeFrete = Esquemas['OpcaoDeFrete'];

export const calcularCarrinho = (body: Esquemas['CalculoDoCarrinho'], signal?: AbortSignal) =>
  request<CarrinhoCalculado>('/v1/carrinho/calcular', { method: 'POST', body, signal });
export const cotarFrete = (body: Esquemas['PedidoDeCotacao']) => request<CotacaoDeFrete>('/v1/frete/cotacao', { method: 'POST', body });

// Cupons do admin (módulo 7.2). O percentual trafega como decimal em texto ("15.00").
export type CupomDoAdmin = Esquemas['CupomDoAdmin'];
export type EdicaoDeCupom = Esquemas['EdicaoDeCupom'];
export type UsoDoCupom = Esquemas['UsoDoCupom'];
export interface FiltroDeCupons {
  ativo?: 'true' | 'false';
  aplicacao?: 'CODIGO' | 'AUTOMATICA';
  busca?: string;
}
const CUPONS = '/v1/admin/cupons';
const doCupom = (id: string, resto = '') => `${CUPONS}/${encodeURIComponent(id)}${resto}`;
export const listarCupons = (filtro: FiltroDeCupons = {}, signal?: AbortSignal) =>
  request<Lista<CupomDoAdmin>>(CUPONS, { query: { ...filtro }, signal }).then(itens);
export const criarCupom = (body: EdicaoDeCupom) => request<CupomDoAdmin>(CUPONS, { method: 'POST', body });
export const atualizarCupom = (id: string, body: EdicaoDeCupom) => request<CupomDoAdmin>(doCupom(id), { method: 'PUT', body });
export const desativarCupom = (id: string) => request<CupomDoAdmin>(doCupom(id, '/desativar'), { method: 'POST' });
export const excluirCupom = (id: string) => request<null>(doCupom(id), { method: 'DELETE' });
export const listarUsosDoCupom = (id: string, signal?: AbortSignal) =>
  request<{ itens: UsoDoCupom[]; total: number }>(doCupom(id, '/usos'), { signal });

// Banners da home (entrega 7.3, RN-170 a RN-175). A home recebe só os banners no ar, já resolvidos:
// o href de cada botão, o card do produto com o preço do servidor e o cupom vigente.
export type BannerNoAr = Esquemas['BannerNoAr'];
export type BannerDoAdmin = Esquemas['BannerDoAdmin'];
export type EdicaoDeBanner = Esquemas['EdicaoDeBanner'];
export type DestinoDoBanner = Esquemas['DestinoDoBanner'];
export type FundoDoBanner = Esquemas['FundoDoBanner'];
export type CupomDoBanner = Esquemas['CupomDoBanner'];
export type ImagemDoBanner = Esquemas['ImagemDoBanner'];
export type ImagemEnviada = Esquemas['ImagemEnviada'];
const BANNERS = '/v1/admin/banners';
const doBanner = (id: string) => `${BANNERS}/${encodeURIComponent(id)}`;
export const listarBannersNoAr = (signal?: AbortSignal) => request<Lista<BannerNoAr>>('/v1/banners', { signal }).then(itens);
export const listarBanners = (signal?: AbortSignal) => request<Lista<BannerDoAdmin>>(BANNERS, { signal }).then(itens);
export const criarBanner = (body: EdicaoDeBanner) => request<BannerDoAdmin>(BANNERS, { method: 'POST', body });
export const atualizarBanner = (id: string, body: EdicaoDeBanner) => request<BannerDoAdmin>(doBanner(id), { method: 'PUT', body });
export const ordenarBanners = (ids: string[]) => request<Lista<BannerDoAdmin>>(`${BANNERS}/ordem`, { method: 'PUT', body: { ids } }).then(itens);
export const excluirBanner = (id: string) => request<null>(doBanner(id), { method: 'DELETE' });
/** Envia a imagem de fundo (RN-172); o banner a usa quando é salvo com o id devolvido. */
export function enviarImagemDeBanner(arquivo: File) {
  const corpo = new FormData();
  corpo.append('arquivo', arquivo);
  return request<ImagemEnviada>(`${BANNERS}/imagens`, { method: 'POST', body: corpo });
}
/**
 * Lê a imagem pela rota do admin, que pede o token: uma `<img>` não manda o token, então a prévia do
 * editor busca o arquivo e mostra por um endereço local. `url` é o que a API devolveu (`/api/v1/…`).
 */
export const lerImagemDoAdmin = (url: string, signal?: AbortSignal) => request<Blob>(url.replace(/^\/api/, ''), { resposta: 'blob', signal });

// Pedidos (módulo 7.1). O checkout manda só o que a pessoa escolheu; preço, frete e total são do
// servidor (RN-070). A chave de idempotência vai no cabeçalho, igual em toda nova tentativa (RN-079).
export type NovoPedido = Esquemas['NovoPedido'];
export type Pedido = Esquemas['Pedido'];
export type PedidoCriado = Esquemas['PedidoCriado'];
export type ItemDoPedido = Esquemas['ItemDoPedido'];
export type StatusDoPedido = Esquemas['StatusDoPedido'];
export type PaginaDePedidos = Esquemas['PaginaDePedidos'];

export const criarPedido = (body: NovoPedido, chave: string) =>
  request<PedidoCriado>('/v1/pedidos', { method: 'POST', body, headers: { 'Idempotency-Key': chave } });
/** O pedido pelo dono logado ou pelo token do link do e-mail (RN-078). */
export const obterPedido = (id: string, token?: string, signal?: AbortSignal) =>
  request<Pedido>(`/v1/pedidos/${encodeURIComponent(id)}`, { query: { token }, signal });
export const corrigirTexto = (pedidoId: string, itemId: string, texto: string, token?: string) =>
  request<Pedido>(`/v1/pedidos/${encodeURIComponent(pedidoId)}/itens/${encodeURIComponent(itemId)}/texto`, { method: 'PUT', body: { texto }, query: { token } });
export const listarMeusPedidos = (pagina = 1, signal?: AbortSignal) =>
  request<PaginaDePedidos>('/v1/sessao/pedidos', { query: { pagina: String(pagina) }, signal });

// Pagamento (módulo 8). A cobrança e o cancelamento usam o mesmo acesso do pedido: o dono logado
// ou o token do link do e-mail (RN-078). O servidor decide valor, parcelas e situação (RN-150).
export type Cobranca = Esquemas['Cobranca'];
export type PagamentoDoPedido = Esquemas['PagamentoDoPedido'];
export type SituacaoDoPagamento = Esquemas['SituacaoDoPagamento'];
export type Parcelas = Esquemas['Parcelas'];

/** Cria a cobrança na forma do pedido. A chave fica igual nas novas tentativas do mesmo clique. */
export const cobrarPedido = (pedidoId: string, body: Cobranca, chave: string, token?: string) =>
  request<PagamentoDoPedido>(`/v1/pedidos/${encodeURIComponent(pedidoId)}/pagamento`, { method: 'POST', body, query: { token }, headers: { 'Idempotency-Key': chave } });
export const situacaoDoPagamento = (pedidoId: string, token?: string, signal?: AbortSignal) =>
  request<SituacaoDoPagamento>(`/v1/pedidos/${encodeURIComponent(pedidoId)}/pagamento`, { query: { token }, signal });
// Admin de pedidos (módulo 9.1). As ações de status vêm do servidor (RN-077), e a tela só oferece
// as que ele devolve.
export type ListaDePedidosDoAdmin = Esquemas['ListaDePedidosDoAdmin'];
export type PedidoNaListaDoAdmin = ListaDePedidosDoAdmin['itens'][number];
export type PedidoDoAdmin = Esquemas['PedidoDoAdmin'];
export type ResumoDosPagamentos = Esquemas['ResumoDosPagamentos'];
export type Estorno = Esquemas['Estorno'];
export interface FiltroDePedidosDoAdmin {
  status?: StatusDoPedido;
  busca?: string;
  atrasado?: boolean;
  pagina?: number;
}

export const listarPedidosDoAdmin = (f: FiltroDePedidosDoAdmin, signal?: AbortSignal) =>
  request<ListaDePedidosDoAdmin>('/v1/admin/pedidos', {
    query: { status: f.status, busca: f.busca || undefined, atrasado: f.atrasado ? 'true' : undefined, pagina: f.pagina ? String(f.pagina) : undefined },
    signal,
  });
export const obterPedidoDoAdmin = (id: string, signal?: AbortSignal) => request<PedidoDoAdmin>(`/v1/admin/pedidos/${encodeURIComponent(id)}`, { signal });
export const mudarStatusDoPedido = (id: string, status: StatusDoPedido, observacao: string) =>
  request<PedidoDoAdmin>(`/v1/admin/pedidos/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status, observacao } });
export const definirNovaPrevisao = (id: string, data: string, motivo: string) =>
  request<PedidoDoAdmin>(`/v1/admin/pedidos/${encodeURIComponent(id)}/previsao`, { method: 'PUT', body: { data, motivo } });
export const contadoresDoAdmin = (signal?: AbortSignal) => request<{ a_produzir: number; atrasados: number }>('/v1/admin/contadores', { signal });
export const resumoDosPagamentos = (id: string, signal?: AbortSignal) =>
  request<ResumoDosPagamentos>(`/v1/admin/pedidos/${encodeURIComponent(id)}/pagamentos`, { signal });
// Módulo 9.2: a etiqueta, a configuração da loja e as embalagens.
export type Remetente = Esquemas['Remetente'];
export type ConfiguracaoDaLoja = Esquemas['ConfiguracaoDaLoja'];
export type Embalagem = Esquemas['Embalagem'];
export type EmbalagemEntrada = Esquemas['EmbalagemEntrada'];
export type Etiqueta = Esquemas['Etiqueta'];
export type DadosDaEtiqueta = Esquemas['DadosDaEtiqueta'];
export type Rastreio = Esquemas['Rastreio'];
export const configuracaoDaLoja = (signal?: AbortSignal) => request<ConfiguracaoDaLoja>('/v1/admin/configuracao', { signal });
export const salvarConfiguracaoDaLoja = (remetente: Remetente) => request<ConfiguracaoDaLoja>('/v1/admin/configuracao', { method: 'PUT', body: { remetente } });
export const listarEmbalagens = (signal?: AbortSignal) => request<Embalagem[]>('/v1/admin/embalagens', { signal });
export const criarEmbalagem = (corpo: EmbalagemEntrada) => request<Embalagem>('/v1/admin/embalagens', { method: 'POST', body: corpo });
export const atualizarEmbalagem = (id: string, corpo: EmbalagemEntrada) =>
  request<Embalagem>(`/v1/admin/embalagens/${encodeURIComponent(id)}`, { method: 'PUT', body: corpo });
export const excluirEmbalagem = (id: string) => request<null>(`/v1/admin/embalagens/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const etiquetaDoPedido = (id: string, signal?: AbortSignal) => request<DadosDaEtiqueta>(`/v1/admin/pedidos/${encodeURIComponent(id)}/etiqueta`, { signal });
export const gerarEtiqueta = (id: string, corpo: { embalagem_id: string; peso_conteudo_g: number }) =>
  request<PedidoDoAdmin>(`/v1/admin/pedidos/${encodeURIComponent(id)}/etiqueta`, { method: 'POST', body: corpo });
export const linkDaEtiqueta = (id: string) => request<{ url: string }>(`/v1/admin/pedidos/${encodeURIComponent(id)}/etiqueta/impressao`);
// Módulo 9.3: os lotes de impressão (RN-090), o andamento por item (RN-179), a capacidade e o prazo
// base (RN-091) e a fila pública (RN-092).
export type Lote = Esquemas['Lote'];
export type ItemDoLote = Lote['itens'][number];
export type ConfiguracaoDeProducao = Esquemas['ConfiguracaoDeProducao'];
export type FilaPublica = Esquemas['FilaPublica'];
export const lotesDeImpressao = (signal?: AbortSignal) => request<Lote[]>('/v1/admin/producao/lotes', { signal });
const rotaDaImpressao = (pedidoId: string, itemId: string) =>
  `/v1/admin/pedidos/${encodeURIComponent(pedidoId)}/itens/${encodeURIComponent(itemId)}/impressao`;
export const marcarItemImpresso = (pedidoId: string, itemId: string) => request<PedidoDoAdmin>(rotaDaImpressao(pedidoId, itemId), { method: 'PUT' });
export const desmarcarItemImpresso = (pedidoId: string, itemId: string) => request<PedidoDoAdmin>(rotaDaImpressao(pedidoId, itemId), { method: 'DELETE' });
export const configuracaoDeProducao = (signal?: AbortSignal) => request<ConfiguracaoDeProducao>('/v1/admin/configuracao/producao', { signal });
export const salvarConfiguracaoDeProducao = (corpo: ConfiguracaoDeProducao) =>
  request<ConfiguracaoDeProducao>('/v1/admin/configuracao/producao', { method: 'PUT', body: corpo });
export const filaPublica = (signal?: AbortSignal) => request<FilaPublica>('/v1/fila', { signal });
/** RN-083: a chave de idempotência evita estornar duas vezes no clique repetido. */
export const estornarPedido = (id: string, corpo: { valor_centavos: number; inclui_frete: boolean; motivo: string; comprovante?: string }, chave: string) =>
  request<Estorno>(`/v1/admin/pedidos/${encodeURIComponent(id)}/estornos${corpo.comprovante ? '/manual' : ''}`, {
    method: 'POST',
    body: corpo,
    headers: { 'Idempotency-Key': chave },
  });

/** RN-087: até a fila; pago, o estorno total é do servidor. */
export const cancelarPedido = (pedidoId: string, motivo: string, token?: string) =>
  request<Pedido>(`/v1/pedidos/${encodeURIComponent(pedidoId)}/cancelamento`, { method: 'POST', body: { motivo }, query: { token } });

// Catálogo (módulo 3): vitrine pública. Toda coleção chega como { itens }, e a função já
// entrega a lista. Paleta, cor, material, formato, acabamento e frase são identificados pelo
// slug; produto, opção e kit, pelo id.
export type Categoria = Esquemas['Categoria'];
export type Subcategoria = Esquemas['Subcategoria'];
export type TipoDeProduto = Esquemas['TipoDeProduto'];
export type ProdutoResumo = Esquemas['ProdutoResumo'];
export type Produto = Esquemas['Produto'];
export type OpcaoDoProduto = Esquemas['OpcaoDoProduto'];
export type MaterialDoProduto = Esquemas['MaterialDoProduto'];
export type Personalizacao = Esquemas['Personalizacao'];
export type Paleta = Esquemas['Paleta'];
export type Cor = Esquemas['Cor'];
export type Profissao = Esquemas['Profissao'];
export type Montador = Esquemas['Montador'];
export type Formato = Esquemas['Formato'];
export type Acabamento = Esquemas['Acabamento'];
export type MaterialDoMontador = Esquemas['MaterialDoMontador'];
export type FrasePronta = Esquemas['FrasePronta'];
export type Kit = Esquemas['Kit'];
export type ItemDoKit = Esquemas['ItemDoKit'];

/** Filtros opcionais da vitrine. A busca tem de 2 a 60 caracteres e ignora acento. */
export interface FiltroDaVitrine {
  categoria?: string;
  subcategoria?: string;
  profissao?: string;
  busca?: string;
}

interface Lista<T> {
  itens: T[];
}
const itens = <T,>(lista: Lista<T>) => lista.itens;

export const listarCategorias = (signal?: AbortSignal) => request<Lista<Categoria>>('/v1/categorias', { signal }).then(itens);
export const listarProdutos = (filtro: FiltroDaVitrine = {}, signal?: AbortSignal) =>
  request<Lista<ProdutoResumo>>('/v1/produtos', { query: { ...filtro }, signal }).then(itens);
export const obterProduto = (slug: string, signal?: AbortSignal) => request<Produto>(`/v1/produtos/${encodeURIComponent(slug)}`, { signal });
export const listarPaletas = (signal?: AbortSignal) => request<Lista<Paleta>>('/v1/paletas', { signal }).then(itens);
export const listarCores = (signal?: AbortSignal) => request<Lista<Cor>>('/v1/cores', { signal }).then(itens);
export const listarProfissoes = (signal?: AbortSignal) => request<Lista<Profissao>>('/v1/profissoes', { signal }).then(itens);
export const obterMontador = (signal?: AbortSignal) => request<Montador>('/v1/montador', { signal });
export const listarKits = (signal?: AbortSignal) => request<Lista<Kit>>('/v1/kits', { signal }).then(itens);
export const obterKit = (slug: string, signal?: AbortSignal) => request<Kit>(`/v1/kits/${encodeURIComponent(slug)}`, { signal });

// Admin · cadastro de personalização (módulo 4). Exige o papel ADMIN; toda escrita entra na
// trilha de auditoria. O slug nasce do nome e não muda (RN-048).
export type UsoNoCatalogo = Esquemas['UsoNoCatalogo'];
export type CorDoAdmin = Esquemas['CorDoAdmin'];
export type EdicaoDeCor = Esquemas['EdicaoDeCor'];
export type FormatoDoAdmin = Esquemas['FormatoDoAdmin'];
export type EdicaoDeFormato = Esquemas['EdicaoDeFormato'];
export type AcabamentoDoAdmin = Esquemas['AcabamentoDoAdmin'];
export type EdicaoDeAcabamento = Esquemas['EdicaoDeAcabamento'];
export type PaletaDoAdmin = Esquemas['PaletaDoAdmin'];
export type EdicaoDePaleta = Esquemas['EdicaoDePaleta'];
export type MontadorDoAdmin = Esquemas['MontadorDoAdmin'];
export type EdicaoDoMontador = Esquemas['EdicaoDoMontador'];

/** As quatro operações de um cadastro do admin, sobre /v1/admin/{caminho}. */
export interface Cadastro<Item, Edicao> {
  listar: (signal?: AbortSignal) => Promise<Item[]>;
  criar: (body: Edicao) => Promise<Item>;
  atualizar: (id: string, body: Edicao) => Promise<Item>;
  excluir: (id: string) => Promise<null>;
}

function cadastro<Item, Edicao>(caminho: string): Cadastro<Item, Edicao> {
  const base = `/v1/admin/${caminho}`;
  return {
    listar: (signal) => request<Lista<Item>>(base, { signal }).then(itens),
    criar: (body) => request<Item>(base, { method: 'POST', body }),
    atualizar: (id, body) => request<Item>(`${base}/${encodeURIComponent(id)}`, { method: 'PUT', body }),
    excluir: (id) => request<null>(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  };
}

export const cadastroDeCores = cadastro<CorDoAdmin, EdicaoDeCor>('cores');
export const cadastroDeFormatos = cadastro<FormatoDoAdmin, EdicaoDeFormato>('formatos');
export const cadastroDeAcabamentos = cadastro<AcabamentoDoAdmin, EdicaoDeAcabamento>('acabamentos');
export const cadastroDePaletas = cadastro<PaletaDoAdmin, EdicaoDePaleta>('paletas');
export const obterMontadorDoAdmin = (signal?: AbortSignal) => request<MontadorDoAdmin>('/v1/admin/montador', { signal });
export const salvarMontador = (body: EdicaoDoMontador) => request<MontadorDoAdmin>('/v1/admin/montador', { method: 'PUT', body });

// Admin · cadastro de produtos, kits e profissões (módulo 5). Exige o papel ADMIN; toda escrita
// entra na trilha. Status muda só por publicar e inativar, que têm pré-condição (RN-033).
export type StatusDoCadastro = Esquemas['StatusDoCadastro'];
export type ProdutoDoAdmin = Esquemas['ProdutoDoAdmin'];
export type ProdutoNaLista = Esquemas['ProdutoNaLista'];
export type ListaDeProdutosDoAdmin = Esquemas['ListaDeProdutosDoAdmin'];
export type NovoProduto = Esquemas['NovoProduto'];
export type EdicaoDoProduto = Esquemas['EdicaoDoProduto'];
export type EdicaoDeOpcao = Esquemas['EdicaoDeOpcao'];
export type OpcaoDoAdmin = Esquemas['OpcaoDoAdmin'];
export type MaterialDaEdicao = Esquemas['MaterialDaEdicao'];
export type AlteracaoDaVitrine = Esquemas['AlteracaoDaVitrine'];
export type KitDoAdmin = Esquemas['KitDoAdmin'];
export type ItemDoKitDoAdmin = Esquemas['ItemDoKitDoAdmin'];
export type EdicaoDoKit = Esquemas['EdicaoDoKit'];
export type ProfissaoDoAdmin = Esquemas['ProfissaoDoAdmin'];
export type EdicaoDeProfissao = Esquemas['EdicaoDeProfissao'];

/** Filtros da lista do admin, os mesmos da query string da tela. */
export interface FiltroDoAdmin {
  status?: StatusDoCadastro;
  tipo?: TipoDeProduto;
  categoria?: string;
  disponibilidade?: 'DISPONIVEL' | 'EM_BREVE';
  visivel?: 'true' | 'false';
  busca?: string;
  /** Slug da profissão: o "N produtos" do cadastro de profissões abre a lista filtrada assim. */
  profissao?: string;
}

const PRODUTOS = '/v1/admin/produtos';
const doProduto = (id: string, resto = '') => `${PRODUTOS}/${encodeURIComponent(id)}${resto}`;

export const listarProdutosDoAdmin = (filtro: FiltroDoAdmin = {}, signal?: AbortSignal) =>
  request<ListaDeProdutosDoAdmin>(PRODUTOS, { query: { ...filtro }, signal });
export const obterProdutoDoAdmin = (id: string, signal?: AbortSignal) => request<ProdutoDoAdmin>(doProduto(id), { signal });
export const criarProduto = (body: NovoProduto) => request<ProdutoDoAdmin>(PRODUTOS, { method: 'POST', body });
export const atualizarProduto = (id: string, body: EdicaoDoProduto) => request<ProdutoDoAdmin>(doProduto(id), { method: 'PUT', body });
export const publicarProduto = (id: string) => request<ProdutoDoAdmin>(doProduto(id, '/publicar'), { method: 'POST' });
export const inativarProduto = (id: string) => request<ProdutoDoAdmin>(doProduto(id, '/inativar'), { method: 'POST' });
export const atualizarVitrineDoProduto = (id: string, body: AlteracaoDaVitrine) => request<ProdutoDoAdmin>(doProduto(id, '/vitrine'), { method: 'PATCH', body });
export const duplicarProduto = (id: string) => request<ProdutoDoAdmin>(doProduto(id, '/duplicar'), { method: 'POST' });
export const excluirProduto = (id: string) => request<null>(doProduto(id), { method: 'DELETE' });

export const listarKitsDoAdmin = (signal?: AbortSignal) => request<Lista<KitDoAdmin>>('/v1/admin/kits', { signal }).then(itens);
export const criarKit = (body: EdicaoDoKit) => request<KitDoAdmin>('/v1/admin/kits', { method: 'POST', body });
export const atualizarKit = (id: string, body: EdicaoDoKit) => request<KitDoAdmin>(`/v1/admin/kits/${encodeURIComponent(id)}`, { method: 'PUT', body });
export const excluirKit = (id: string) => request<null>(`/v1/admin/kits/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const cadastroDeProfissoes = cadastro<ProfissaoDoAdmin, EdicaoDeProfissao>('profissoes');

// Suporte do cliente (mock até o módulo 10)
export const getMyTickets = (signal?: AbortSignal) => request<Ticket[]>('/me/tickets', { signal });
export const getMyTicket = (id: string, signal?: AbortSignal) => request<Ticket>(`/me/tickets/${encodeURIComponent(id)}`, { signal });
export const openTicket = (body: NewTicketRequest) => request<Ticket>('/me/tickets', { method: 'POST', body });

// Suporte (admin)
export const getAdminTickets = (filters: { category?: string; status?: string } = {}, signal?: AbortSignal) =>
  request<Ticket[]>('/admin/tickets', { query: filters, signal });
export const replyTicket = (id: string, body: TicketReplyRequest) => request<Ticket>(`/admin/tickets/${encodeURIComponent(id)}/replies`, { method: 'POST', body });
export const setTicketStatus = (id: string, status: TicketStatus) => request<Ticket>(`/admin/tickets/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });

// v0.9 · Personalidade
export const getChangelog = (signal?: AbortSignal) => request<ChangelogEntry[]>('/changelog', { signal });
export const subscribeNewsletter = (body: NewsletterRequest) => request<NewsletterResponse>('/newsletter', { method: 'POST', body });
export const notifyMe = (slug: string, email: string) => request<WaitlistResponse>(`/products/${encodeURIComponent(slug)}/notify`, { method: 'POST', body: { email } });
export const getWaitlist = (signal?: AbortSignal) => request<WaitlistSummary[]>('/admin/waitlist', { signal });
export const sendQuote = (body: QuoteRequest) => request<Quote>('/b2b/quotes', { method: 'POST', body });
export const getQuotes = (signal?: AbortSignal) => request<Quote[]>('/admin/quotes', { signal });
export const setQuoteStatus = (id: string, status: QuoteStatus) => request<Quote>(`/admin/quotes/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });
