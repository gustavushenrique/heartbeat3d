import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { cotarFrete, type ItemCalculado } from '@/api/endpoints';
import { Button, ButtonLink, CartSummary, Icon, ProductVisual, TextField } from '@/components/ds';
import { linePlate, lineVariant } from '@/features/cart/cartView';
import { CampoDeCupom } from '@/features/cart/CampoDeCupom';
import { faltaParaFreteGratis, menorEntrega } from '@/features/cart/frete';
import { countItems, MAX_QTY, type CartItem } from '@/features/cart/rules';
import { linhaDoServidor, paraItemDoCarrinho, resumoDoCarrinho, useCarrinhoCalculado } from '@/features/cart/servidor';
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
  // RN-070: o subtotal e o prazo são do servidor; a estimativa do navegador só cobre a espera.
  const cupom = useCart((s) => s.cupom);
  const calculo = useCarrinhoCalculado(items, { cupom }).data;
  const { subtotal, dias: days } = resumoDoCarrinho(calculo, items);
  // RN-066: o desconto é o do servidor, com o cupom que ele escolheu.
  const desconto = calculo?.desconto_centavos ?? 0;
  const [cep, setCep] = useState('');
  // O CEP do último cálculo: a linha "Entrega em…" só aparece depois do OK, e some ao editar.
  const [cepCalculado, setCepCalculado] = useState('');
  const quote = useMutation({ mutationFn: cotarFrete, onError: avisarErroDoFrete });
  // A cotação vale para os itens cotados (RN-160): mudou o carrinho, ela deixa de valer e some.
  const itens = items.map(paraItemDoCarrinho);
  const assinatura = JSON.stringify(itens);
  const [cotadoPara, setCotadoPara] = useState('');

  function calc(e: FormEvent) {
    e.preventDefault();
    setCepCalculado(onlyDigits(cep));
    setCotadoPara(assinatura);
    quote.mutate({ cep: onlyDigits(cep), itens });
  }

  const cotacao = cotadoPara === assinatura ? quote.data : undefined;
  const cheapest = menorEntrega(cotacao);
  const falta = faltaParaFreteGratis(cotacao, subtotal - desconto);
  const cepError = quote.error instanceof ApiError ? (quote.error.fieldErrors.cep?.[0] ?? quote.error.message) : undefined;

  return (
    <div className={styles.layout}>
      <section aria-label="Itens" className={styles.items}>
        <ul className={styles.list}>
          {items.map((it, i) => (
            <CartLine key={it.key} item={it} linha={linhaDoServidor(calculo, i)} />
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
          shipping={cheapest ? (cheapest.gratis ? 'grátis' : `a partir de ${formatMoney(cheapest.valor_centavos)}`) : 'informe o CEP'}
          production={`${days} dias úteis`}
          extraLines={desconto > 0 ? [{ label: `Desconto (${calculo?.cupom_aplicado?.codigo ?? 'cupom'})`, value: `− ${formatMoney(desconto)}` }] : []}
          total={cheapest ? `${formatMoney(subtotal - desconto + cheapest.valor_centavos)}*` : formatMoney(subtotal - desconto)}
          cta={{ label: 'Ir para o checkout', to: '/checkout' }}
          footer={
            <>
              {/* RN-086: o desconto do Pix sobre os itens, calculado pelo servidor; o frete entra cheio. */}
              {calculo && calculo.pagamento.pix_desconto_centavos > 0 && (
                <p className={styles.small}>
                  No Pix, {formatMoney(calculo.pagamento.pix_desconto_centavos)} a menos nos itens: {formatMoney(subtotal - desconto - calculo.pagamento.pix_desconto_centavos)} sem o frete.
                </p>
              )}
              {cheapest && <p className={styles.small}>* Com o frete mais barato. Você escolhe no checkout.</p>}
              {falta !== undefined && <p className={styles.small}>Faltam {formatMoney(falta)} para o frete grátis.</p>}
              <Link to="/catalogo" className={styles.continue}>
                Continuar comprando
              </Link>
            </>
          }
        >
          <CampoDeCupom calculo={calculo} />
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

/** Uma linha do carrinho. `linha` é o cálculo do servidor; sem ele, vale a estimativa guardada. */
function CartLine({ item, linha }: { item: CartItem; linha?: ItemCalculado }) {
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
        {linha && !linha.disponivel && (
          <p className={styles.problem}>
            <Icon name="alert" size={16} />
            {/* As mensagens da API não têm ponto final (docs/api/conventions.md); a frase de baixo tem. */}
            <span>{`${linha.problema?.mensagem ?? 'Este item não pode ser vendido agora'}. Fora do total.`}</span>
          </p>
        )}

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
          {linha && !linha.disponivel ? (
            // Fora de venda não tem preço: o servidor não o cobra, e a estimativa guardada já não vale.
            <span className={`${styles.price} ${styles.priceOff}`}>
              <span aria-hidden="true">—</span>
              <span className="visually-hidden">Sem preço: fora do total</span>
            </span>
          ) : (
            <>
              <span className={styles.price}>{formatMoney(linha ? linha.total_centavos : item.unitPriceCents * item.quantity)}</span>
              {item.quantity > 1 && <span className={styles.unit}>{formatMoney(linha ? linha.preco_unitario_centavos : item.unitPriceCents)} cada</span>}
            </>
          )}
          <button type="button" onClick={() => removerComAviso(item)} className={styles.remove}>
            Remover<span className="visually-hidden"> {item.title}</span>
          </button>
        </div>
      </div>
    </li>
  );
}
