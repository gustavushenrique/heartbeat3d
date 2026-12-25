import { Navigate, type RouteObject } from 'react-router-dom';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AccountLayout, AddressesPage, MyOrdersPage, ProfilePage } from '@/pages/account/AccountPages';
import { CodePage, ForgotPage, LoginPage, NewPasswordPage, RegisterPage } from '@/pages/account/AuthPages';
import { NewTicketPage, SupportListPage, TicketPage } from '@/pages/account/SupportPages';
import { AdminSupportPage } from '@/pages/admin/AdminSupportPage';
import { AdminPedidoPage } from '@/pages/admin/pedidos/AdminPedidoPage';
import { AdminPedidosPage } from '@/pages/admin/pedidos/AdminPedidosPage';
import { AdminConfiguracaoPage } from '@/pages/admin/configuracao/AdminConfiguracaoPage';
import { AdminProducaoPage } from '@/pages/admin/producao/AdminProducaoPage';
import { AdminPersonalizationPage } from '@/pages/admin/AdminPersonalizationPage';
import { AdminRevenuePage } from '@/pages/admin/AdminRevenuePage';
import { AdminStockPage } from '@/pages/admin/AdminStockPage';
import { AdminCalculatorPage } from '@/pages/admin/AdminCalculatorPage';
import { FlowLayout } from '@/layouts/FlowLayout';
import { StoreLayout } from '@/layouts/StoreLayout';
import { Raiz } from './Raiz';
import { BuilderPage } from '@/pages/BuilderPage';
import { CartPage } from '@/pages/CartPage';
import { CatalogPage } from '@/pages/CatalogPage';
import { ProfessionsPage } from '@/pages/ProfessionsPage';
import { CheckoutPage } from '@/pages/CheckoutPage';
import { ComponentsPage } from '@/pages/dev/ComponentsPage';
import { HomePage } from '@/pages/HomePage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { OrderPage } from '@/pages/OrderPage';
import { ProductPage } from '@/pages/ProductPage';
import { AboutPage, BusinessPage, ChangelogPage } from '@/pages/InfoPages';
import { KitPage, KitsPage } from '@/pages/KitsPages';
import { AdminQuotesPage } from '@/pages/admin/AdminQuotesPage';
import { AdminProductsPage } from '@/pages/admin/produtos/AdminProductsPage';
import { AdminProductEditorPage } from '@/pages/admin/produtos/AdminProductEditorPage';
import { AdminKitsPage } from '@/pages/admin/kits/AdminKitsPage';
import { AdminKitEditorPage } from '@/pages/admin/kits/AdminKitEditorPage';
import { AdminCuponsPage } from '@/pages/admin/cupons/AdminCuponsPage';
import { AdminCupomEditorPage } from '@/pages/admin/cupons/AdminCupomEditorPage';
import { AdminBannersPage } from '@/pages/admin/banners/AdminBannersPage';
import { AdminBannerEditorPage } from '@/pages/admin/banners/AdminBannerEditorPage';
import { AdminProfessionsPage } from '@/pages/admin/profissoes/AdminProfessionsPage';

const telas: RouteObject[] = [
  {
    element: <StoreLayout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/catalogo', element: <CatalogPage /> },
      { path: '/categoria/:slug', element: <CatalogPage /> },
      { path: '/profissoes', element: <ProfessionsPage /> },
      { path: '/profissao/:slug', element: <ProfessionsPage /> },
      { path: '/produto/:slug', element: <ProductPage /> },
      { path: '/monte-sua-placa', element: <BuilderPage /> },
      { path: '/kits', element: <KitsPage /> },
      { path: '/kit/:slug', element: <KitPage /> },
      { path: '/quem-faz', element: <AboutPage /> },
      { path: '/changelog', element: <ChangelogPage /> },
      { path: '/empresas', element: <BusinessPage /> },
      { path: '/carrinho', element: <CartPage /> },
      { path: '/conta/entrar', element: <LoginPage /> },
      { path: '/conta/cadastro', element: <RegisterPage /> },
      { path: '/conta/esqueci', element: <ForgotPage /> },
      { path: '/conta/codigo', element: <CodePage /> },
      { path: '/conta/nova-senha', element: <NewPasswordPage /> },
      {
        path: '/conta',
        element: <AccountLayout />,
        children: [
          { index: true, element: <MyOrdersPage /> },
          { path: 'dados', element: <ProfilePage /> },
          { path: 'enderecos', element: <AddressesPage /> },
          { path: 'suporte', element: <SupportListPage /> },
          { path: 'suporte/novo', element: <NewTicketPage /> },
          { path: 'suporte/:id', element: <TicketPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <FlowLayout />,
    children: [
      { path: '/checkout', element: <CheckoutPage /> },
      { path: '/pedido/:id', element: <OrderPage /> },
    ],
  },
  {
    path: '/admin',
    element: <AdminLayout />,
    children: [
      { index: true, element: <Navigate to="/admin/pedidos" replace /> },
      { path: 'pedidos', element: <AdminPedidosPage /> },
      { path: 'pedidos/:id', element: <AdminPedidoPage /> },
      { path: 'producao', element: <AdminProducaoPage /> },
      { path: 'configuracao', element: <AdminConfiguracaoPage /> },
      { path: 'faturamento', element: <AdminRevenuePage /> },
      { path: 'estoque', element: <AdminStockPage /> },
      { path: 'calculadora', element: <AdminCalculatorPage /> },
      { path: 'personalizacao', element: <AdminPersonalizationPage /> },
      { path: 'produtos', element: <AdminProductsPage /> },
      { path: 'produtos/novo', element: <AdminProductsPage novo /> },
      { path: 'produtos/:id', element: <AdminProductEditorPage /> },
      { path: 'kits', element: <AdminKitsPage /> },
      { path: 'kits/:id', element: <AdminKitEditorPage /> },
      { path: 'cupons', element: <AdminCuponsPage /> },
      { path: 'cupons/:id', element: <AdminCupomEditorPage /> },
      { path: 'banners', element: <AdminBannersPage /> },
      { path: 'banners/:id', element: <AdminBannerEditorPage /> },
      { path: 'profissoes', element: <AdminProfessionsPage /> },
      { path: 'suporte', element: <AdminSupportPage /> },
      { path: 'orcamentos', element: <AdminQuotesPage /> },
    ],
  },
  { path: '/dev/componentes', element: <ComponentsPage /> },
];

/** Todas as telas sob a rota raiz, que monta os avisos uma vez (app/Raiz.tsx). */
export const routes: RouteObject[] = [{ element: <Raiz />, children: telas }];
