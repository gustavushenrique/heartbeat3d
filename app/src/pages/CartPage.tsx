import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { quoteShipping } from '@/api/endpoints';
import { Button, ButtonLink, CartSummary, Icon, ProductVisual, TextField } from '@/components/ds';
import { linePlate, lineVariant } from '@/features/cart/cartView';
import { countItems, MAX_QTY, maxProductionDays, subtotalCents, toInput, type CartItem } from '@/features/cart/rules';
import { DestinoDoCep } from '@/features/cep/DestinoDoCep';
import { avisarErroDoFrete, removerComAviso } from '@/features/cart/avisos';
import { useCart } from '@/features/cart/store';
import { formatMoney, plural } from '@/lib/format';
import { maskCep, onlyDigits } from '@/lib/masks';
import { usePaletteMap } from '@/lib/palettes';
import { customTextMessage, validateCustomText } from '@/lib/personalization';
import styles from './CartPage.module.css';

export function CartPage() {
  const items = useCart((s) => s.items);
  const count = countItems(items);

  return (
    <main className={`container ${styles.page}`}>
      <div className={styles.titleRow}>
        <h1 className={styles.title}>Carrinho</h1>
        <span className={styles.count}>{plural(count, 'item', 'itens')}</span>
      </div>
      {items.length === 0 ? <EmptyCart /> : <FilledCart items={items} />}
    </main>
  );
}

function EmptyCart() {
  return (
    <section className={styles.empty} aria-labelledby="vazio">
      <code className={styles.emptyCode}>cart.length === 0</code>
      <h2 id="vazio" className={styles.emptyTitle}>
        Bora resolver isso?
      </h2>
      <p className={styles.emptyText}>Seu carrinho está vazio. Que tal começar pela placa de porta mais pedida?</p>
      <div className={styles.emptyActions}>
        <ButtonLink to="/catalogo">Ver catálogo</ButtonLink>
        <ButtonLink to="/produto/http-200-ok" variant="secondary">
          HTTP/1.1 200 OK
        </ButtonLink>
      </div>
    </section>
  );
}

function FilledCart({ items }: { items: CartItem[] }) {
  const count = countItems(items);
  const days = maxProductionDays(items);
  const [cep, setCep] = useState('');
  // O CEP do último cálculo: a linha "Entrega em…" só aparece depois do OK, e some ao editar.
  const [cepCalculado, setCepCalculado] = useState('');
  const quote = useMutation({ mutationFn: quoteShipping, onError: avisarErroDoFrete });

  function calc(e: FormEvent) {
    e.preventDefault();
    setCepCalculado(onlyDigits(cep));
    quote.mutate({ cep, items: items.map(toInput) });
  }

  const cheapest = quote.data?.filter((o) => o.priceCents > 0).sort((a, b) => a.priceCents - b.priceCents)[0];
  const subtotal = subtotalCents(items);
  const cepError = quote.error instanceof ApiError ? (quote.error.fieldErrors.cep?.[0] ?? quote.error.message) : undefined;

  return (
    <div className={styles.layout}>
      <section aria-label="Itens" className={styles.items}>
        <ul className={styles.list}>
          {items.map((it) => (
            <CartLine key={it.key} item={it} />
          ))}
        </ul>
        <div className={styles.notice}>
          <Icon name="box" className={styles.noticeIcon} />
          <span>
            <strong>Feito sob demanda.</strong> Cada placa é impressa depois da confirmação do pagamento. Produção em {days} dias úteis, mais o prazo do frete.
          </span>
        </div>
      </section>

      <aside className={styles.aside}>
        <CartSummary
          title="Resumo"
          subtotalLabel={`Subtotal (${plural(count, 'item', 'itens')})`}
          subtotal={formatMoney(subtotal)}
          shipping={cheapest ? `a partir de ${formatMoney(cheapest.priceCents)}` : 'informe o CEP'}
          production={`${days} dias úteis`}
          total={cheapest ? `${formatMoney(subtotal + cheapest.priceCents)}*` : formatMoney(subtotal)}
          cta={{ label: 'Ir para o checkout', to: '/checkout' }}
          footer={
            <>
              {cheapest && <p className={styles.small}>* Com o frete mais barato. Você escolhe no checkout.</p>}
              <Link to="/catalogo" className={styles.continue}>
                Continuar comprando
              </Link>
            </>
          }
        >
          <form onSubmit={calc} className={styles.cepForm} noValidate>
            <TextField
              label="Calcular frete"
              value={cep}
              onChange={(e) => {
                setCep(maskCep(e.target.value));
                setCepCalculado('');
              }}
              placeholder="00000-000"
              inputMode="numeric"
              autoComplete="postal-code"
              mono
              error={cepError}
              className={styles.cepField}
            />
            <Button type="submit" variant="secondary" loading={quote.isPending} className={styles.cepBtn}>
              OK
            </Button>
          </form>
          <DestinoDoCep cep={cepCalculado} />
        </CartSummary>
      </aside>
    </div>
  );
}

function CartLine({ item }: { item: CartItem }) {
  const { map } = usePaletteMap();
  const setQty = useCart((s) => s.setQty);
  const setText = useCart((s) => s.setText);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.customText ?? '');

  const perso = item.personalization;
  const max = item.maxChars ?? perso?.max_caracteres ?? 0;
  const draftError = perso ? validateCustomText(draft, perso, max) : null;

  function save(e: FormEvent) {
    e.preventDefault();
    if (draftError) return;
    setText(item.key, draft);
    setEditing(false);
  }

  return (
    <li className={styles.line}>
      <div className={styles.thumb}>
        <ProductVisual bare size="sm" {...linePlate(item, map)} />
      </div>
      <div className={styles.lineInfo}>
        <span className="eyebrow">{item.typeLabel}</span>
        <Link to={item.buildView ? '/monte-sua-placa' : item.kitId ? `/kit/${item.slug}` : `/produto/${item.slug}`} className={styles.lineTitle}>
          {item.title}
        </Link>
        <span className={styles.lineVar}>{lineVariant(item, map)}</span>

        {perso &&
          (editing ? (
            <form onSubmit={save} className={styles.editForm}>
              <TextField
                label={perso.rotulo ?? 'Seu texto'}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={perso.exemplo ?? undefined}
                mono
                autoFocus
                error={draftError ? customTextMessage(draftError, max) : undefined}
                meta={`${draft.trim().length}/${max}`}
              />
              <div className={styles.editActions}>
                <Button type="submit" variant="secondary" size="sm">
                  Salvar texto
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDraft(item.customText ?? '');
                    setEditing(false);
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          ) : (
            <span className={styles.custom}>
              texto: {item.customText ? <code className={styles.customCode}>{item.customText}</code> : <span>padrão do modelo</span>}
              <button type="button" className={styles.linkBtn} onClick={() => setEditing(true)}>
                <Icon name="pencil" size={14} />
                Editar<span className="visually-hidden"> texto de {item.title}</span>
              </button>
            </span>
          ))}
      </div>

      <div className={styles.lineEnd}>
        <div role="group" aria-label={`Quantidade de ${item.title}`} className={styles.qty}>
          <button type="button" aria-label="Diminuir" onClick={() => setQty(item.key, item.quantity - 1)} disabled={item.quantity <= 1} className={styles.qtyBtn}>
            <Icon name="minus" size={16} />
          </button>
          <span aria-live="polite" className={styles.qtyValue}>
            {item.quantity}
          </span>
          <button type="button" aria-label="Aumentar" onClick={() => setQty(item.key, item.quantity + 1)} disabled={item.quantity >= MAX_QTY} className={styles.qtyBtn}>
            <Icon name="plus" size={16} />
          </button>
        </div>
        <div className={styles.priceCol}>
          <span className={styles.price}>{formatMoney(item.unitPriceCents * item.quantity)}</span>
          {item.quantity > 1 && <span className={styles.unit}>{formatMoney(item.unitPriceCents)} cada</span>}
          <button type="button" onClick={() => removerComAviso(item)} className={styles.remove}>
            Remover<span className="visually-hidden"> {item.title}</span>
          </button>
        </div>
      </div>
    </li>
  );
}
