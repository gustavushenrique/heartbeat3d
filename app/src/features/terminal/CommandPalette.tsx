import { useEffect, useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProducts } from '@/api/queries';
import { Modal } from '@/components/ds';
import { useTheme } from '@/features/theme/ThemeProvider';
import { CATEGORIES, categoryChip } from '@/lib/labels';
import styles from './CommandPalette.module.css';

interface Entry {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

const PAGES: [string, string, string][] = [
  ['catalogo', 'Catálogo', '/catalogo'],
  ['monte', 'Monte sua placa', '/monte-sua-placa'],
  ['kits', 'Kits', '/kits'],
  ['profissoes', 'Profissões', '/profissoes'],
  ['carrinho', 'Carrinho', '/carrinho'],
  ['conta', 'Minha conta', '/conta'],
  ['quem-faz', 'Quem faz', '/quem-faz'],
  ['empresas', 'Pedidos para empresas', '/empresas'],
  ['changelog', 'Changelog', '/changelog'],
];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "Terminal" da loja: Ctrl/⌘+K ou "/" abre; busca produtos e páginas e entende alguns comandos. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const { setTheme } = useTheme();
  const products = useProducts();
  const listId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName));
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    const onOpen = () => setOpen(true);
    window.addEventListener('pn:terminal', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pn:terminal', onOpen);
    };
  }, []);

  const close = () => {
    setOpen(false);
    setQ('');
    setActive(0);
  };
  const go = (to: string) => () => {
    close();
    navigate(to);
  };

  const entries = useMemo<Entry[]>(() => {
    const raw = q.trim();
    const t = norm(raw.replace(/^\$\s*/, ''));
    const cmd = t.split(/\s+/);
    const out: Entry[] = [];

    // comandos
    if (cmd[0] === 'help' || cmd[0] === 'ajuda' || t === '') {
      out.push({ id: 'help', label: 'help', hint: 'cd <página> · tema claro|escuro · grep <texto> · ou só digite o que procura', run: () => setQ('') });
    }
    if (cmd[0] === 'tema' || cmd[0] === 'theme') {
      out.push({ id: 'dark', label: 'tema escuro', hint: 'muda o tema', run: () => (setTheme('dark'), close()) });
      out.push({ id: 'light', label: 'tema claro', hint: 'muda o tema', run: () => (setTheme('light'), close()) });
    }
    if (cmd[0] === 'sudo') out.push({ id: 'sudo', label: 'sudo: permissão negada', hint: 'mas o chaveiro sudo você pode ter', run: go('/produto/chaveiro-sudo') });
    if (cmd[0] === 'rm') out.push({ id: 'rm', label: 'rm -rf: aqui não', hint: 'que tal o carrinho?', run: go('/carrinho') });

    const term = cmd[0] === 'cd' || cmd[0] === 'grep' || cmd[0] === 'open' ? cmd.slice(1).join(' ') : t;
    // páginas e categorias
    for (const [id, label, to] of PAGES) if (!term || norm(label).includes(term) || id.includes(term)) out.push({ id: `p-${id}`, label: `cd ${id}`, hint: label, run: go(to) });
    for (const c of CATEGORIES) if (!term || norm(categoryChip[c]).includes(term) || c.includes(term)) out.push({ id: `c-${c}`, label: `cd ${c}`, hint: categoryChip[c], run: go(`/categoria/${c}`) });
    // produtos
    if (term)
      for (const p of products.data ?? [])
        if (norm(`${p.title} ${p.typeLabel ?? ''} ${p.previewLines.join(' ')}`).includes(term))
          out.push({ id: `pr-${p.id}`, label: p.title, hint: p.typeLabel ?? 'produto', run: go(`/produto/${p.slug}`) });
    if (term && out.length === 0) out.push({ id: 'nf', label: `comando não encontrado: ${raw}`, hint: 'buscar no catálogo', run: go(`/catalogo?q=${encodeURIComponent(term)}`) });
    return out.slice(0, 12);
  }, [q, products.data, navigate, setTheme]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = entries[Math.min(active, entries.length - 1)];

  return (
    <Modal open={open} onClose={close} title="Terminal da loja" bare>
      <div className={styles.term}>
        <div className={styles.prompt}>
          <span aria-hidden="true">visitante@loja:~$</span>
          <input
            className={styles.input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => Math.min(entries.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && current) {
                e.preventDefault();
                current.run();
              }
            }}
            placeholder="digite help, cd carrinho ou o nome de uma placa"
            aria-label="Comando ou busca"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={current ? `${listId}-${current.id}` : undefined}
            autoComplete="off"
            spellCheck={false}
            data-autofocus
          />
        </div>
        <ul id={listId} role="listbox" aria-label="Resultados" className={styles.list}>
          {entries.map((e, i) => (
            <li
              key={e.id}
              id={`${listId}-${e.id}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? `${styles.item} ${styles.active}` : styles.item}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(ev) => {
                ev.preventDefault();
                e.run();
              }}
            >
              <span className={styles.label}>{e.label}</span>
              <span className={styles.hint}>{e.hint}</span>
            </li>
          ))}
        </ul>
        <p className={styles.foot}>↑↓ navegar · Enter abrir · Esc fechar</p>
      </div>
    </Modal>
  );
}
