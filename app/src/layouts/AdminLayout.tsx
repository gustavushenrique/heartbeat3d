import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { conferirSessaoDeAdmin } from '@/api/endpoints';
import { brand } from '@/config/brand';
import { Icon, MenuDeAcoes, type IconName } from '@/components/ds';
import { useSession } from '@/features/account/session';
import { useMenuDoAdmin } from '@/features/admin/menu';
import { useContadoresDoAdmin } from '@/features/admin/pedidos/consultas';
import { useSair } from '@/features/account/useSair';
import { useMediaQuery } from '@/lib/useMediaQuery';
import styles from './AdminLayout.module.css';
import { useTransicaoDeTela } from './useTransicaoDeTela';

interface ItemDoMenu {
  to: string;
  label: string;
  icon: IconName;
  ready: boolean;
  /** O item mostra os contadores do que espera o admin (PT-038). */
  contadores?: boolean;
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
      { to: '/admin/pedidos', label: 'Pedidos', icon: 'file', ready: true, contadores: true },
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
      // Módulo 9.2: o remetente das etiquetas e as embalagens.
      { to: '/admin/configuracao', label: 'Configurações da loja', icon: 'sliders', ready: true },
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
  // No celular, o menu é uma faixa no topo que rola de lado, e a conta abre num menu pelas iniciais.
  const noCelular = useMediaQuery('(max-width: 879px)');
  const menu = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const sair = useSair();
  // Recolhido, o nome da tela aparece numa etiqueta de posição fixa, fora do menu: o menu pode
  // rolar quando a janela é baixa, e a etiqueta não é cortada por ele.
  const [dica, setDica] = useState<{ texto: string; top: number; left: number } | null>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    setDica(null);
    // Na faixa do celular, a tela aberta fica à vista, mesmo que esteja no fim da faixa.
    if (noCelular) menu.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [pathname, noCelular]);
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

  const mostrarDica = (e: SyntheticEvent) => {
    if (!recolhido || noCelular) return;
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-dica]');
    if (!item) return setDica(null);
    const r = item.getBoundingClientRect();
    setDica({ texto: item.dataset.dica!, top: r.top + r.height / 2, left: r.right + 12 });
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
      <nav
        aria-label="Admin"
        className={[styles.side, recolhido && !noCelular && styles.recolhido].filter(Boolean).join(' ')}
        onMouseOver={mostrarDica}
        onFocus={mostrarDica}
        onMouseLeave={() => setDica(null)}
        onBlur={() => setDica(null)}
      >
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            {brand.mark}
          </span>
          <span className={styles.name} title={brand.name}>
            {brand.name}
          </span>
          <span className={styles.tag}>admin</span>
          {noCelular ? (
            // No celular, a conta, "Ver loja" e "Sair" ficam num menu pelas iniciais, no canto da barra.
            <MenuDeAcoes
              rotulo={`Conta de ${usuario.nome}`}
              titulo="Sua conta"
              gatilho={iniciais(usuario.nome)}
              classeDoGatilho={styles.contaNoTopo}
              cabecalho={
                <>
                  <strong>{usuario.nome}</strong>
                  {usuario.email}
                </>
              }
              itens={[
                { rotulo: 'Ver loja', onSelect: () => navigate('/') },
                { rotulo: 'Sair', onSelect: () => void sair(), separadorAntes: true },
              ]}
            />
          ) : (
            <button
              type="button"
              className={styles.toggle}
              onClick={alternar}
              aria-expanded={!recolhido}
              aria-controls="menu-do-admin"
              aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
              title={recolhido ? 'Expandir menu' : 'Recolher menu'}
            >
              <Icon name="sidebar" size={20} />
            </button>
          )}
        </div>
        <div id="menu-do-admin" ref={menu} className={styles.menu} onScroll={() => setDica(null)}>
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
                      <NavLink to={n.to} className={styles.item} data-dica={n.label}>
                        <Icon name={n.icon} size={18} />
                        <span className={styles.label}>{n.label}</span>
                        {n.contadores && <ContadoresDosPedidos />}
                      </NavLink>
                    ) : (
                      <span className={`${styles.item} ${styles.soon}`} aria-disabled="true" tabIndex={recolhido ? 0 : undefined} data-dica={`${n.label} · em breve`}>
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
        {!noCelular && (
          // Rodapé: com que conta o admin está aberto, a loja e a saída.
          <div className={styles.rodape}>
            <div className={styles.conta} title={`${usuario.nome} · ${usuario.email}`} data-dica={`${usuario.nome} · ${usuario.email}`}>
              <span className={styles.avatar} aria-hidden="true">
                {iniciais(usuario.nome)}
              </span>
              <span className={styles.contaTexto}>
                <span className={styles.contaNome}>{usuario.nome}</span>
                <span className={styles.contaEmail}>{usuario.email}</span>
              </span>
            </div>
            <Link to="/" className={styles.item} data-dica="Ver loja">
              <Icon name="store" size={18} />
              <span className={styles.label}>Ver loja</span>
            </Link>
            <button type="button" className={`${styles.item} ${styles.sair}`} onClick={() => void sair()} data-dica="Sair">
              <Icon name="logout" size={18} />
              <span className={styles.label}>Sair</span>
            </button>
          </div>
        )}
      </nav>
      {/* A etiqueta do menu recolhido: só visual, o nome já está no próprio item para o leitor de tela. */}
      {recolhido && !noCelular && dica && (
        <span className={styles.dica} style={{ top: dica.top, left: dica.left }} aria-hidden="true">
          {dica.texto}
        </span>
      )}
      <div className={styles.main}>
        <div ref={conteudo} id="conteudo">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

/**
 * Os números ao lado de "Pedidos" (PT-038): quantos esperam produção e, à parte, quantos passaram da
 * previsão de envio. O número fica no nome do link, para o leitor de tela também ouvir.
 */
function ContadoresDosPedidos() {
  const { data } = useContadoresDoAdmin();
  if (!data || (data.a_produzir === 0 && data.atrasados === 0)) return null;
  return (
    <span className={styles.contadores}>
      {data.a_produzir > 0 && (
        <span className={styles.contador}>
          {data.a_produzir}
          <span className="visually-hidden"> a produzir</span>
        </span>
      )}
      {data.atrasados > 0 && (
        <span className={`${styles.contador} ${styles.contadorAtrasado}`}>
          {data.atrasados}
          <span className="visually-hidden">{data.atrasados === 1 ? ' atrasado' : ' atrasados'}</span>
        </span>
      )}
    </span>
  );
}
