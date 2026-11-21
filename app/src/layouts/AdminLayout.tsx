import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { conferirSessaoDeAdmin } from '@/api/endpoints';
import { brand } from '@/config/brand';
import { Icon, type IconName } from '@/components/ds';
import { useSession } from '@/features/account/session';
import { useMenuDoAdmin } from '@/features/admin/menu';
import { useSair } from '@/features/account/useSair';
import { useMediaQuery } from '@/lib/useMediaQuery';
import styles from './AdminLayout.module.css';
import { useTransicaoDeTela } from './useTransicaoDeTela';

interface ItemDoMenu {
  to: string;
  label: string;
  icon: IconName;
  ready: boolean;
}

/**
 * O menu em grupos, na ordem da dependência: primeiro o que se cadastra (e, dentro dos cadastros,
 * o que vem antes: o produto aponta para cor e profissão, o kit é feito de produtos, o cupom vale
 * para produtos e o banner aponta para os três); depois as vendas, que usam o cadastro; por fim a
 * gestão, que lê as vendas.
 */
const GRUPOS: { titulo: string; itens: ItemDoMenu[] }[] = [
  {
    titulo: 'Cadastros',
    itens: [
      {
        to: '/admin/personalizacao',
        label: 'Cores e materiais',
        icon: 'palette',
        ready: true,
      },
      {
        to: '/admin/profissoes',
        label: 'Profissões',
        icon: 'briefcase',
        ready: true,
      },
      { to: '/admin/produtos', label: 'Produtos', icon: 'box', ready: true },
      { to: '/admin/kits', label: 'Kits', icon: 'boxes', ready: true },
      { to: '/admin/cupons', label: 'Cupons', icon: 'tag', ready: true },
      {
        to: '/admin/banners',
        label: 'Banners da home',
        icon: 'image',
        ready: true,
      },
    ],
  },
  {
    titulo: 'Vendas',
    itens: [
      { to: '/admin/pedidos', label: 'Pedidos', icon: 'file', ready: true },
      {
        to: '/admin/orcamentos',
        label: 'Orçamentos e espera',
        icon: 'clipboard',
        ready: true,
      },
      { to: '/admin/suporte', label: 'Suporte', icon: 'chat', ready: true },
      // TODO(decisão): tela ainda não desenhada.
      {
        to: '/admin/fila',
        label: 'Fila de impressão',
        icon: 'printer',
        ready: false,
      },
    ],
  },
  {
    titulo: 'Gestão',
    itens: [
      {
        to: '/admin/faturamento',
        label: 'Faturamento',
        icon: 'chart',
        ready: true,
      },
      {
        to: '/admin/estoque',
        label: 'Estoque e compras',
        icon: 'spool',
        ready: true,
      },
      {
        to: '/admin/calculadora',
        label: 'Calculadora',
        icon: 'calculator',
        ready: true,
      },
    ],
  },
];

/** "Ana Souza" → "AS": a marca da conta no rodapé do menu. */
function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? '') : '')).toUpperCase();
}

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
  const saiuPorVontade = useSession((s) => s.saiuPorVontade);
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
  // No celular o menu é uma gaveta: começa fechada e fecha sozinha ao trocar de tela.
  const [celularAberto, setCelularAberto] = useState(false);
  const noCelular = useMediaQuery('(max-width: 879px)');
  const gavetaAberta = noCelular && celularAberto;
  const gaveta = useRef<HTMLDivElement>(null);
  const botaoDoCelular = useRef<HTMLButtonElement>(null);
  const sair = useSair();
  useEffect(() => {
    window.scrollTo(0, 0);
    setCelularAberto(false);
  }, [pathname]);
  // Gaveta aberta: o foco entra nela e a página por trás não rola.
  useEffect(() => {
    if (!gavetaAberta) return;
    gaveta.current?.querySelector<HTMLElement>('a, button')?.focus();
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = antes;
    };
  }, [gavetaAberta]);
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

  const fecharGaveta = () => {
    setCelularAberto(false);
    botaoDoCelular.current?.focus();
  };
  // Esc fecha a gaveta e o Tab circula dentro dela, como num diálogo.
  const teclaNaGaveta = (e: KeyboardEvent) => {
    if (!gavetaAberta) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      fecharGaveta();
      return;
    }
    if (e.key !== 'Tab') return;
    const focaveis = [...(gaveta.current?.querySelectorAll<HTMLElement>('a, button:not([disabled]), [tabindex="0"]') ?? [])];
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault();
      ultimo?.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primeiro?.focus();
    }
  };

  if (status === 'carregando') return <Aviso titulo="Carregando…" />;
  if (!usuario) {
    // Quem clicou em "Sair" vai para a home; quem perdeu a sessão, para o login, voltando depois.
    if (saiuPorVontade) return <Navigate to="/" replace />;
    return <Navigate to={`/conta/entrar?voltar=${encodeURIComponent(pathname + search)}`} replace />;
  }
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
            ref={botaoDoCelular}
            className={`${styles.toggle} ${styles.toggleCelular}`}
            onClick={() => setCelularAberto((v) => !v)}
            aria-expanded={celularAberto}
            aria-controls="menu-do-admin"
            aria-label={celularAberto ? 'Esconder menu' : 'Mostrar menu'}
          >
            <Icon name="sidebar" size={20} />
          </button>
        </div>
        <div
          id="menu-do-admin"
          ref={gaveta}
          className={styles.gaveta}
          role={gavetaAberta ? 'dialog' : undefined}
          aria-modal={gavetaAberta || undefined}
          aria-label={gavetaAberta ? 'Menu do admin' : undefined}
          onKeyDown={teclaNaGaveta}
        >
          {noCelular && (
            <button type="button" className={`${styles.toggle} ${styles.fecharGaveta}`} onClick={fecharGaveta} aria-label="Fechar menu">
              <Icon name="x" size={20} />
            </button>
          )}
          <div className={styles.menu}>
            {GRUPOS.map((g) => (
              // Cada grupo é uma lista com nome: o leitor de tela anuncia "Cadastros, lista de 6 itens".
              <div key={g.titulo} className={styles.grupo}>
                <span id={`menu-${g.titulo}`} className={styles.grupoTitulo}>
                  {g.titulo}
                </span>
                <ul className={styles.itens} aria-labelledby={`menu-${g.titulo}`}>
                  {g.itens.map((n) => (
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
              </div>
            ))}
          </div>
          {/* Rodapé: com que conta o admin está aberto, a loja e a saída. */}
          <div className={styles.rodape}>
            <div className={styles.conta} title={`${usuario.nome} · ${usuario.email}`}>
              <span className={styles.avatar} aria-hidden="true">
                {iniciais(usuario.nome)}
              </span>
              <span className={styles.contaTexto}>
                <span className={styles.contaNome}>{usuario.nome}</span>
                <span className={styles.contaEmail}>{usuario.email}</span>
              </span>
            </div>
            <Link to="/" className={styles.item}>
              <Icon name="arrowRight" size={18} />
              <span className={styles.label}>Ver loja</span>
            </Link>
            <button type="button" className={`${styles.item} ${styles.sair}`} onClick={() => void sair()}>
              <Icon name="logout" size={18} />
              <span className={styles.label}>Sair</span>
            </button>
          </div>
        </div>
      </nav>
      {/* Fundo escuro atrás da gaveta: clicar fora fecha. */}
      {gavetaAberta && <div className={styles.fundoDaGaveta} onClick={() => setCelularAberto(false)} aria-hidden="true" />}
      <div className={styles.main}>
        <div ref={conteudo} id="conteudo">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
