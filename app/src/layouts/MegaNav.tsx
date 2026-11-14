import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useProducts, useProfessions } from '@/api/queries';
import type { CategoryId, ProductSummary } from '@/api/types';
import { Icon, PlatePreview, ProductVisual } from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { CATEGORIES, categoryChip, categoryInfo } from '@/lib/labels';
import { usePaletteMap } from '@/lib/palettes';
import styles from './MegaNav.module.css';

const MAX_ITEMS = 8;

/** Menus: as categorias + "Profissões" (classificação transversal). */
type MenuId = CategoryId | 'profissoes';
const MENUS: MenuId[] = [...CATEGORIES, 'profissoes'];
const menuLabel = (m: MenuId) => (m === 'profissoes' ? 'Profissões' : categoryChip[m]);
const OPEN_DELAY = 120;
const CLOSE_DELAY = 220;

/**
 * Barra de categorias com mega menu.
 * Abre no hover (com atraso, para não piscar) e no clique (toque); Esc fecha e devolve o foco;
 * setas ←/→ andam entre as categorias. Fecha ao trocar de página.
 */
export function MegaNav() {
  const [open, setOpen] = useState<MenuId | null>(null);
  const timer = useRef<number>();
  const triggers = useRef<Partial<Record<MenuId, HTMLButtonElement | null>>>({});
  const navRef = useRef<HTMLElement>(null);
  const { pathname, search } = useLocation();
  const baseId = useId();
  const products = useProducts();
  const current = pathname.startsWith('/categoria/') ? pathname.split('/')[2] : pathname.startsWith('/profiss') ? 'profissoes' : null;

  /**
   * Muda o menu na hora, por ação direta da pessoa (clique, teclado, troca de página).
   * Cancela antes a abertura agendada pelo hover: sem isso, passar o mouse, clicar e fechar
   * com Esc em menos de OPEN_DELAY fazia o agendamento disparar depois e reabrir o menu.
   */
  const openNow = (next: MenuId | null) => {
    window.clearTimeout(timer.current);
    setOpen(next);
  };

  useEffect(() => {
    openNow(null);
  }, [pathname, search]);

  // clique fora fecha
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) openNow(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** Abertura e fechamento pelo hover, com atraso para o menu não piscar. */
  const schedule = (next: MenuId | null, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(next), delay);
  };

  function onTriggerKey(e: KeyboardEvent<HTMLButtonElement>, c: MenuId) {
    const i = MENUS.indexOf(c);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = MENUS[(i + (e.key === 'ArrowRight' ? 1 : MENUS.length - 1)) % MENUS.length]!;
      triggers.current[next]?.focus();
      if (open) openNow(next);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      openNow(c);
      window.setTimeout(() => document.getElementById(`${baseId}-${c}`)?.querySelector<HTMLAnchorElement>('a')?.focus(), 0);
    }
  }

  function onPanelKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      const c = open;
      openNow(null);
      triggers.current[c]?.focus();
    }
  }

  return (
    <nav ref={navRef} aria-label="Categorias" className={styles.bar} onKeyDown={onPanelKey} onMouseLeave={() => schedule(null, CLOSE_DELAY)}>
      <div className={`container ${styles.inner}`}>
        <ul className={styles.list}>
          {MENUS.map((c) => {
            const isOpen = open === c;
            return (
              <li key={c} onMouseEnter={() => schedule(c, open ? 0 : OPEN_DELAY)}>
                <button
                  ref={(el) => {
                    triggers.current[c] = el;
                  }}
                  type="button"
                  className={styles.trigger}
                  aria-expanded={isOpen}
                  aria-controls={`${baseId}-${c}`}
                  data-current={current === c || undefined}
                  onClick={() => openNow(isOpen ? null : c)}
                  onKeyDown={(e) => onTriggerKey(e, c)}
                >
                  {menuLabel(c)}
                  <Icon name="arrowRight" size={14} className={styles.chevron} />
                </button>
              </li>
            );
          })}
        </ul>
        <NavLink to="/monte-sua-placa" className={styles.build} onMouseEnter={() => schedule(null, 0)}>
          <span className={styles.buildPlus} aria-hidden="true">
            +
          </span>
          Monte a sua placa
        </NavLink>
      </div>

      {MENUS.map((c) => (
        <div
          key={c}
          id={`${baseId}-${c}`}
          className={styles.panel}
          hidden={open !== c}
          onMouseEnter={() => schedule(c, 0)}
        >
          {open === c &&
            (c === 'profissoes' ? (
              <ProfessionsPanel products={products.data ?? []} />
            ) : (
              <Panel category={c} products={(products.data ?? []).filter((p) => p.category === c)} loading={products.isPending} />
            ))}
        </div>
      ))}
    </nav>
  );
}

function Panel({ category, products, loading }: { category: CategoryId; products: ProductSummary[]; loading: boolean }) {
  const { map } = usePaletteMap();
  const info = categoryInfo[category];
  const subs = [...new Map(products.filter((p) => p.subcategory).map((p) => [p.subcategory!.id, p.subcategory!])).values()];
  const shown = products.slice(0, MAX_ITEMS);

  return (
    <div className={`container ${styles.panelInner}`}>
      <div className={styles.intro}>
        <span className="eyebrow">{info.command}</span>
        <p className={styles.introTitle}>{info.title}</p>
        <p className={styles.introLead}>{info.lead}</p>
        <ul className={styles.quick}>
          <li>
            <Link to={`/categoria/${category}`} className={styles.quickAll}>
              Ver todos{products.length ? ` (${products.length})` : ''}
              <Icon name="arrowRight" size={16} />
            </Link>
          </li>
          {subs.map((s) => (
            <li key={s.id}>
              <Link to={`/categoria/${category}?tipo=${s.id}`} className={styles.quickLink}>
                Para a {s.name.toLowerCase()} · {products.filter((p) => p.subcategory?.id === s.id).length}
              </Link>
            </li>
          ))}
          {category === 'personalizaveis' && (
            <li>
              <Link to="/monte-sua-placa" className={styles.quickLink}>
                Monte sua placa do zero
              </Link>
            </li>
          )}
        </ul>
      </div>

      {loading ? (
        <p className={styles.loading}>Carregando…</p>
      ) : (
        <ul className={styles.items}>
          {category === 'personalizaveis' && (
            <li>
              <Link to="/monte-sua-placa" className={`${styles.item} ${styles.itemBuild}`}>
                <span className={styles.thumb} aria-hidden="true">
                  <PlatePreview bare size="xs" palette={map.get('build')} texture="fibra-carbono" shape={{ aspectRatio: 1, rounded: true }} lines={['+']} />
                </span>
                <span className={styles.itemText}>
                  <span className={styles.itemName}>Monte sua placa</span>
                  <span className={styles.itemMeta}>formato, cores, frase e acabamento</span>
                </span>
              </Link>
            </li>
          )}
          {shown.map((p) => (
            <li key={p.id}>
              <Link to={`/produto/${p.slug}`} className={styles.item}>
                <span className={styles.thumb} aria-hidden="true">
                  <ProductVisual
                    bare
                    size="xs"
                    kind={p.kind}
                    art={p.art}
                    palette={map.get(p.defaultPalette)}
                    texture={p.finish?.id}
                    lines={p.previewLines}
                  />
                </span>
                <span className={styles.itemText}>
                  <span className={styles.itemName}>{p.title}</span>
                  <span className={styles.itemMeta}>
                    {p.tierCount ? 'a partir de ' : ''}
                    {formatMoney(p.basePriceCents)}
                    {p.finish ? ` · ${p.finish.name}` : ''}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProfessionsPanel({ products }: { products: ProductSummary[] }) {
  const professions = useProfessions();
  const { map } = usePaletteMap();
  return (
    <div className={`container ${styles.panelInner}`}>
      <div className={styles.intro}>
        <span className="eyebrow">grep -r profissao ./</span>
        <p className={styles.introTitle}>Profissões</p>
        <p className={styles.introLead}>Chaveiros, placas de porta e de mesa da sua profissão, num lugar só. Bom para presentear o time.</p>
        <ul className={styles.quick}>
          <li>
            <Link to="/profissoes" className={styles.quickAll}>
              Ver todas as profissões
              <Icon name="arrowRight" size={16} />
            </Link>
          </li>
        </ul>
      </div>
      {professions.isPending ? (
        <p className={styles.loading}>Carregando…</p>
      ) : (
        <ul className={styles.items}>
          {(professions.data ?? []).map((pr) => {
            const first = products.find((p) => p.professions?.includes(pr.id));
            return (
              <li key={pr.id}>
                <Link to={`/profissao/${pr.id}`} className={styles.item}>
                  <span className={styles.thumb} aria-hidden="true">
                    {first && (
                      <ProductVisual bare size="xs" kind={first.kind} art={first.art} palette={map.get(first.defaultPalette)} texture={first.finish?.id} lines={first.previewLines} />
                    )}
                  </span>
                  <span className={styles.itemText}>
                    <span className={styles.itemName}>{pr.name}</span>
                    <span className={styles.itemMeta}>
                      {pr.count} produto{pr.count === 1 ? '' : 's'}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
