import { useEffect, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { conferirSessaoDeAdmin } from '@/api/endpoints';
import { brand } from '@/config/brand';
import { Icon, type IconName } from '@/components/ds';
import { useSession } from '@/features/account/session';
import { useMenuDoAdmin } from '@/features/admin/menu';
import styles from './AdminLayout.module.css';
import { useTransicaoDeTela } from './useTransicaoDeTela';

const NAV: { to: string; label: string; icon: IconName; ready: boolean }[] = [
  { to: '/admin/pedidos', label: 'Pedidos', icon: 'file', ready: true },
  { to: '/admin/suporte', label: 'Suporte', icon: 'chat', ready: true },
  { to: '/admin/orcamentos', label: 'Orçamentos e espera', icon: 'file', ready: true },
  { to: '/admin/faturamento', label: 'Faturamento', icon: 'cart', ready: true },
  { to: '/admin/estoque', label: 'Estoque e compras', icon: 'box', ready: true },
  { to: '/admin/calculadora', label: 'Calculadora', icon: 'info', ready: true },
  { to: '/admin/produtos', label: 'Produtos', icon: 'box', ready: true },
  { to: '/admin/kits', label: 'Kits', icon: 'box', ready: true },
  { to: '/admin/profissoes', label: 'Profissões', icon: 'user', ready: true },
  { to: '/admin/cupons', label: 'Cupons', icon: 'tag', ready: true },
  { to: '/admin/banners', label: 'Banners da home', icon: 'image', ready: true },
  { to: '/admin/personalizacao', label: 'Personalização', icon: 'pencil', ready: true },
  // TODO(decisão): tela ainda não desenhada.
  { to: '/admin/fila', label: 'Fila de impressão', icon: 'clock', ready: false },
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

  const conteudo = useTransicaoDeTela<HTMLDivElement>(pathname);
  const recolhido = useMenuDoAdmin((s) => s.recolhido);
  const alternar = useMenuDoAdmin((s) => s.alternar);
  // No celular o menu começa fechado e fecha sozinho ao trocar de tela.
  const [celularAberto, setCelularAberto] = useState(false);
  useEffect(() => {
    window.scrollTo(0, 0);
    setCelularAberto(false);
  }, [pathname]);
  // Sem o efeito elástico do macOS no admin: ao rolar além do fim, o navegador mostrava o fundo
  // por baixo da página e o menu lateral parava antes, deixando uma faixa vazia. A loja mantém o
  // comportamento do sistema; o estilo sai ao deixar o admin.
  useEffect(() => {
    const raiz = document.documentElement;
    const antes = raiz.style.overscrollBehaviorY;
    raiz.style.overscrollBehaviorY = 'none';
    document.body.style.overscrollBehaviorY = 'none';
    return () => {
      raiz.style.overscrollBehaviorY = antes;
      document.body.style.overscrollBehaviorY = '';
    };
  }, []);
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
      <nav aria-label="Admin" className={[styles.side, recolhido && styles.recolhido, !celularAberto && styles.fechadoNoCelular].filter(Boolean).join(' ')}>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            {brand.mark}
          </span>
          <span className={styles.name} title={brand.name}>
            {brand.name}
          </span>
          <span className={styles.tag}>admin</span>
          {/* Um botão para cada tamanho de tela: no desktop recolhe em faixa de ícones; no celular
              mostra ou esconde a lista. Cada um diz o próprio estado. */}
          <button
            type="button"
            className={`${styles.toggle} ${styles.toggleDesktop}`}
            onClick={alternar}
            aria-expanded={!recolhido}
            aria-controls="menu-do-admin"
            aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
            title={recolhido ? 'Expandir menu' : 'Recolher menu'}
          >
            <Icon name="sidebar" size={20} />
          </button>
          <button
            type="button"
            className={`${styles.toggle} ${styles.toggleCelular}`}
            onClick={() => setCelularAberto((v) => !v)}
            aria-expanded={celularAberto}
            aria-controls="menu-do-admin"
            aria-label={celularAberto ? 'Esconder menu' : 'Mostrar menu'}
          >
            <Icon name="sidebar" size={20} />
          </button>
        </div>
        <ul id="menu-do-admin" className={styles.menu}>
          {NAV.map((n) => (
            <li key={n.to}>
              {n.ready ? (
                <NavLink to={n.to} className={styles.item}>
                  <Icon name={n.icon} size={18} />
                  <span className={styles.label}>{n.label}</span>
                </NavLink>
              ) : (
                <span className={`${styles.item} ${styles.soon}`} aria-disabled="true" tabIndex={recolhido ? 0 : undefined}>
                  <Icon name={n.icon} size={18} />
                  <span className={styles.label}>
                    {n.label}
                    <span className={styles.soonTag}>em breve</span>
                  </span>
                </span>
              )}
            </li>
          ))}
        </ul>
        <Link to="/" className={`${styles.item} ${styles.store}`}>
          <span className={styles.label}>Ver loja</span>
          <Icon name="arrowRight" size={16} />
        </Link>
      </nav>
      <div className={styles.main}>
        <div ref={conteudo} id="conteudo">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
