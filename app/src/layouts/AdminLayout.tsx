import { useEffect, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { conferirSessaoDeAdmin } from '@/api/endpoints';
import { brand } from '@/config/brand';
import { Icon, type IconName } from '@/components/ds';
import { useSession } from '@/features/account/session';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import { NotificationBell } from '@/components/Toast';
import { useAlturaDoCabecalho } from './useAlturaDoCabecalho';
import styles from './AdminLayout.module.css';

const NAV: { to: string; label: string; icon: IconName; ready: boolean }[] = [
  { to: '/admin/pedidos', label: 'Pedidos', icon: 'file', ready: true },
  { to: '/admin/suporte', label: 'Suporte', icon: 'chat', ready: true },
  { to: '/admin/orcamentos', label: 'Orçamentos e espera', icon: 'file', ready: true },
  { to: '/admin/faturamento', label: 'Faturamento', icon: 'cart', ready: true },
  { to: '/admin/estoque', label: 'Estoque e compras', icon: 'box', ready: true },
  { to: '/admin/calculadora', label: 'Calculadora', icon: 'info', ready: true },
  { to: '/admin/personalizacao', label: 'Personalização', icon: 'pencil', ready: true },
  // TODO(decisão): telas ainda não desenhadas.
  { to: '/admin/fila', label: 'Fila de impressão', icon: 'clock', ready: false },
  { to: '/admin/produtos', label: 'Produtos', icon: 'box', ready: false },
];

function Aviso({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <main className={styles.aviso}>
      <h1 className={styles.avisoTitulo}>{titulo}</h1>
      {children}
    </main>
  );
}

/**
 * Layout do admin: liso (sem mármore), menu lateral em marinho-fill com texto branco. Desktop.
 *
 * Só entra quem tem o papel ADMIN (RN-014). O front confere para mostrar a tela certa; quem
 * protege os dados é a API, que lê o papel do banco a cada requisição. Por isso a conferência
 * é refeita a cada tela: tirar o papel de alguém vale no próximo clique.
 */
export function AdminLayout() {
  const { pathname, search } = useLocation();
  // O admin não tem cabeçalho fixo: os avisos ficam logo abaixo da barra do tema e do sininho.
  const barraDoTopo = useAlturaDoCabecalho();
  const status = useSession((s) => s.status);
  const usuario = useSession((s) => s.usuario);
  const setUsuario = useSession((s) => s.setUsuario);
  const pareceAdmin = usuario?.papel === 'ADMIN';

  const conferencia = useQuery({
    queryKey: ['admin', 'sessao', pathname],
    queryFn: ({ signal }) => conferirSessaoDeAdmin(signal),
    enabled: pareceAdmin,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    // Entre uma tela e outra o painel continua na tela, sem piscar, até a resposta chegar.
    placeholderData: keepPreviousData,
  });
  const recusado = conferencia.error instanceof ApiError && conferencia.error.status === 403;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    // O servidor disse que a pessoa não é mais admin: a sessão local passa a refletir isso.
    if (recusado && usuario?.papel === 'ADMIN') setUsuario({ ...usuario, papel: 'CLIENTE' });
  }, [recusado, usuario, setUsuario]);

  if (status === 'carregando') return <Aviso titulo="Carregando…" />;
  if (!usuario) return <Navigate to={`/conta/entrar?voltar=${encodeURIComponent(pathname + search)}`} replace />;
  if (!pareceAdmin || recusado) {
    return (
      <Aviso titulo="Você não tem permissão para acessar esta área">
        <p>Esta parte da loja é só para quem cuida dela.</p>
        <Link to="/">Voltar para a loja</Link>
      </Aviso>
    );
  }
  if (!conferencia.data) {
    if (conferencia.isError) {
      return (
        <Aviso titulo="Não foi possível abrir o painel">
          <p>{conferencia.error.message}</p>
          <button type="button" className={styles.avisoBotao} onClick={() => void conferencia.refetch()}>
            Tentar de novo
          </button>
        </Aviso>
      );
    }
    return <Aviso titulo="Carregando…" />;
  }

  return (
    <div className={styles.shell}>
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <nav aria-label="Admin" className={styles.side}>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            {brand.mark}
          </span>
          <span className={styles.name}>{brand.name}</span>
          <span className={styles.tag}>admin</span>
        </div>
        <ul className={styles.menu}>
          {NAV.map((n) => (
            <li key={n.to}>
              {n.ready ? (
                <NavLink to={n.to} className={styles.item}>
                  <Icon name={n.icon} size={18} />
                  {n.label}
                </NavLink>
              ) : (
                <span className={`${styles.item} ${styles.soon}`} aria-disabled="true">
                  <Icon name={n.icon} size={18} />
                  {n.label}
                  <span className={styles.soonTag}>em breve</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        <Link to="/" className={`${styles.item} ${styles.store}`}>
          Ver loja
          <Icon name="arrowRight" size={16} />
        </Link>
      </nav>
      <div className={styles.main}>
        <div ref={barraDoTopo} className={styles.topbar}>
          <ThemeToggle />
          <NotificationBell />
        </div>
        <div id="conteudo">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
