import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { brand } from '@/config/brand';
import { Icon, MarbleBackground } from '@/components/ds';
import { useCart } from '@/features/cart/store';
import { countItems } from '@/features/cart/rules';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import { plural } from '@/lib/format';
import { NotificationBell } from '@/components/Toast';
import { useAlturaDoCabecalho } from './useAlturaDoCabecalho';
import styles from './Layout.module.css';
import { Logo } from './Logo';
import { MegaNav } from './MegaNav';
import { useSession } from '@/features/account/session';
import { CommandPalette } from '@/features/terminal/CommandPalette';
import { greetConsole, useKonami } from '@/features/terminal/easterEggs';
import { NewsletterForm } from '@/pages/InfoPages';


export function CartLink() {
  const count = useCart((s) => countItems(s.items));
  return (
    <NavLink to="/carrinho" className={styles.cart} aria-label={`Carrinho, ${plural(count, 'item', 'itens')}`}>
      <Icon name="cart" />
      {count > 0 && (
        <span className={styles.cartCount} aria-hidden="true">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </NavLink>
  );
}

function SearchBox() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [q, setQ] = useState(params.get('q') ?? '');
  useEffect(() => {
    setQ(params.get('q') ?? '');
  }, [params]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const v = q.trim();
    navigate(v ? `/catalogo?q=${encodeURIComponent(v)}` : '/catalogo');
  }

  return (
    <form role="search" aria-label="Buscar no site" onSubmit={submit} className={styles.search}>
      <label htmlFor="busca" className="visually-hidden">
        Buscar placa
      </label>
      <Icon name="search" size={16} className={styles.searchIcon} />
      <input id="busca" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="grep placa…" className={styles.searchInput} />
    </form>
  );
}

function AccountLink() {
  const firstName = useSession((s) => s.firstName);
  return (
    <NavLink to={firstName ? '/conta' : '/conta/entrar'} className={styles.account}>
      <Icon name="user" size={18} />
      <span className={styles.accountText}>{firstName ? `Oi, ${firstName}` : 'Entrar'}</span>
      {firstName && <span className="visually-hidden"> (minha conta)</span>}
    </NavLink>
  );
}

export function StoreHeader() {
  const cabecalho = useAlturaDoCabecalho();
  return (
    <header ref={cabecalho} className={styles.header}>
      <div className={`container ${styles.headerInner} ${styles.headerTop}`}>
        <Logo />
        <div className={styles.tools}>
          <SearchBox />
          <ThemeToggle />
          <NotificationBell />
          <CartLink />
          <AccountLink />
        </div>
      </div>
      <MegaNav />
    </header>
  );
}

export function StoreFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.footerInner}`}>
        <div className={styles.footerBrand}>
          <strong>{brand.name}</strong>
          <span>Feito sob demanda em {brand.city}.</span>
          <span className={styles.footerHint}>
            Dica: aperte <kbd>Ctrl</kbd> + <kbd>K</kbd>.
          </span>
        </div>
        <nav aria-label="Rodapé" className={styles.footerNav}>
          <span className={styles.footerHead}>A loja</span>
          <Link to="/quem-faz">Quem faz</Link>
          <Link to="/kits">Kits para presente</Link>
          <Link to="/empresas">Pedidos para empresas</Link>
          <Link to="/changelog">Changelog</Link>
          {/* TODO(decisão): telas institucionais (prazos e envio, trocas, contato) ficam para a etapa de obrigatoriedades. */}
        </nav>
        <div className={styles.footerNews}>
          <span className={styles.footerHead}>Novidades por e-mail</span>
          <NewsletterForm compact />
        </div>
      </div>
    </footer>
  );
}

function ScrollManager() {
  const { pathname, hash, search } = useLocation();
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1));
      if (el) {
        el.scrollIntoView({ block: 'start' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash, search]);
  return null;
}

/** Layout da loja: mármore atrás, header com carrinho, footer. */
export function StoreLayout() {
  useKonami();
  useEffect(greetConsole, []);
  return (
    <div className={styles.shell}>
      <MarbleBackground />
      <ScrollManager />
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <StoreHeader />
      <div id="conteudo" className={styles.content}>
        <Outlet />
      </div>
      <StoreFooter />
      <CommandPalette />
    </div>
  );
}
