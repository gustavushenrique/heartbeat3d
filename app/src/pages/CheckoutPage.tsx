import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { cobrarPedido, cotarFrete, criarPedido, type CarrinhoCalculado, type CotacaoDeFrete, type PagamentoDoPedido, type PedidoCriado } from '@/api/endpoints';
import { CartaoDoCheckout } from '@/features/pagamento/CartaoDoCheckout';
import { iniciarMercadoPago, lerCartaoDoFormulario, motivoDaRecusa, type DadosDoCartao } from '@/features/pagamento/mercadoPago';
import { queryKeys } from '@/api/queries';
import type { PaymentMethod } from '@/api/types';
import { Button, CartSummary, Icon, OptionGroup, TextField } from '@/components/ds';
import { toSummaryItems } from '@/features/cart/cartView';
import { CampoDeCupom } from '@/features/cart/CampoDeCupom';
import { descreverOpcao, valorDoFrete } from '@/features/cart/frete';
import type { CartItem } from '@/features/cart/rules';
import { paraItemDoCarrinho, resumoDoCarrinho, useCarrinhoCalculado } from '@/features/cart/servidor';
import { DestinoDoCep } from '@/features/cep/DestinoDoCep';
import { avisarErroDoFrete } from '@/features/cart/avisos';
import { useCart } from '@/features/cart/store';
import { notify } from '@/components/Toast';
import { checkoutSchema, emptyCheckout, PICKUP_ID, paraNovoPedido, serverFieldMap, type CheckoutForm } from '@/features/checkout/schema';
import { chaveDoCheckout, esquecerChaveDoCheckout } from '@/features/checkout/idempotencia';
import { formatMoney } from '@/lib/format';
import { maskCep, maskCpf, maskPhone, onlyDigits } from '@/lib/masks';
import { isValidCpf } from '@/lib/validators';
import { usePaletteMap } from '@/lib/palettes';
import { UFS } from '@/lib/validators';
import { useMe } from '@/features/account/queries';
import { useSession } from '@/features/account/session';
import styles from './CheckoutPage.module.css';

const FORM_ID = 'checkout-form';

/** O texto que a pessoa digitou num item, como vai ser impresso; vazio quando não há (RN-165). */
function textoDoItem(i: CartItem): string {
  if (i.build) return i.build.phraseId === 'custom' ? (i.build.customLines ?? []).map((l) => l.trim()).filter(Boolean).join(' / ') : '';
  return i.customText?.trim() ?? '';
}

/**
 * As formas de pagamento com as condições do servidor (RN-085, RN-086): o desconto do Pix e a
 * escada do sem juros vêm do cálculo do carrinho. O total com frete só fecha aqui, e a escada é
 * aplicada sobre ele, como o servidor faz no pedido.
 */
function formasDePagamento(calculo: CarrinhoCalculado | undefined, totalCartao: number): { value: PaymentMethod; label: string; detail: string }[] {
  const pagamento = calculo?.pagamento;
  if (!pagamento) {
    return [
      { value: 'pix', label: 'Pix', detail: 'Com desconto' },
      { value: 'cartao', label: 'Cartão de crédito', detail: 'Em parcelas' },
    ];
  }
  const semJuros = pagamento.parcelas.sem_juros.filter((f) => totalCartao >= f.a_partir_de_centavos).at(-1)?.parcelas ?? 1;
  const percentual = Number(pagamento.pix_desconto_percentual).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return [
    { value: 'pix', label: 'Pix', detail: `${percentual}% de desconto · ${formatMoney(totalCartao - pagamento.pix_desconto_centavos)}` },
    {
      value: 'cartao',
      label: 'Cartão de crédito',
      detail: semJuros > 1 ? `Até ${semJuros}x sem juros · até ${pagamento.parcelas.maximo}x` : `À vista · até ${pagamento.parcelas.maximo}x com juros`,
    },
  ];
}

export function CheckoutPage() {
  const items = useCart((s) => s.items);
  const clear = useCart((s) => s.clear);
  const { map } = usePaletteMap();
  const navigate = useNavigate();
  const qc = useQueryClient();
  // A compra feita é marcada numa ref, e não num estado: esvaziar o carrinho (Zustand) redesenha
  // o checkout na hora, antes de um estado novo e da navegação para o pedido valerem. Com estado,
  // o checkout se via vazio e sem compra, e mandava para o carrinho em vez do pedido.
  const concluido = useRef(false);
  // A cotação do servidor (RN-160): o pedido manda o id dela e o da opção, nunca o valor.
  const [cotacao, setCotacao] = useState<CotacaoDeFrete | null>(null);
  const options = cotacao?.opcoes ?? null;
  const [gift, setGift] = useState({ on: false, message: '', wrap: false });
  const embrulho = gift.on && gift.wrap;
  // RN-165: com texto personalizado, a pessoa confirma que conferiu antes de finalizar.
  const comTexto = items.filter((i) => textoDoItem(i) !== '');
  const [conferido, setConferido] = useState(false);
  const [erroDaConferencia, setErroDaConferencia] = useState(false);
  const [pedidoJaFeito, setPedidoJaFeito] = useState<string | null>(null);
  const [erroDoCupom, setErroDoCupom] = useState<string | null>(null);
  // O cartão é cobrado aqui mesmo (RN-084): recusado, o formulário volta limpo e o motivo aparece.
  const [tentativaDoCartao, setTentativaDoCartao] = useState(0);
  const [erroDoCartao, setErroDoCartao] = useState<string | null>(null);
  // RN-070: subtotal, embrulho e prazo vêm do servidor; a estimativa só cobre a espera.
  const cupom = useCart((s) => s.cupom);
  // O CPF entra no cálculo assim que fica válido: confere a primeira compra do visitante (RN-064).
  const [cpfValido, setCpfValido] = useState('');
  const calculo = useCarrinhoCalculado(items, { embrulho, cupom, cpf: cpfValido, cotacaoId: cotacao?.cotacao_id }).data;
  const desconto = calculo?.desconto_centavos ?? 0;

  // O script do Mercado Pago começa a carregar quando o checkout abre: ao marcar o cartão, o
  // formulário já não espera o download.
  useEffect(() => {
    iniciarMercadoPago();
  }, []);

  const me = useMe();
  const token = useSession((s) => s.token);
  const prefilled = useRef(false);
  const {
    register,
    control,
    reset,
    getFieldState,
    handleSubmit,
    setValue,
    setError,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<CheckoutForm>({ resolver: zodResolver(checkoutSchema), defaultValues: emptyCheckout, mode: 'onTouched' });

  // Cliente logado: preenche contato e endereço principal (só uma vez, sem apagar o que já foi digitado).
  useEffect(() => {
    const c = me.data;
    if (!c || prefilled.current || getFieldState('name').isDirty) return;
    prefilled.current = true;
    // A API manda os números só com dígitos; o formulário trabalha com a máscara.
    const phone = c.telefones.find((p) => p.whatsapp && p.principal) ?? c.telefones.find((p) => p.whatsapp) ?? c.telefones[0];
    const addr = c.enderecos.find((a) => a.principal) ?? c.enderecos[0];
    reset({
      ...emptyCheckout,
      name: c.nome,
      email: c.email,
      cpf: c.cpf ? maskCpf(c.cpf) : '',
      phone: phone ? maskPhone(phone.numero) : '',
      ...(addr
        ? { cep: maskCep(addr.cep), street: addr.logradouro, number: addr.numero, complement: addr.complemento ?? '', district: addr.bairro, city: addr.cidade, state: addr.uf }
        : {}),
    });
  }, [me.data, reset, getFieldState]);

  const shippingId = useWatch({ control, name: 'shippingOptionId' });
  const cepDigitado = useWatch({ control, name: 'cep' });
  const formaEscolhida = useWatch({ control, name: 'paymentMethod' });
  const selected = options?.find((o) => o.id === shippingId);
  const needsAddress = !!selected && selected.id !== PICKUP_ID;

  const quote = useMutation({
    mutationFn: cotarFrete,
    onSuccess: (c) => {
      setCotacao(c);
      if (!c.opcoes.some((o) => o.id === getValues('shippingOptionId'))) setValue('shippingOptionId', c.opcoes[0]?.id ?? '', { shouldValidate: true });
    },
    onError: (err) => {
      setCotacao(null);
      setError('cep', { message: err instanceof ApiError ? (err.fieldErrors.cep?.[0] ?? err.message) : 'Não deu para calcular o frete agora.' });
      avisarErroDoFrete(err);
    },
  });

  const order = useMutation({
    // No cartão, o pedido é criado e cobrado em sequência. A recusa não desfaz o pedido: a nova
    // tentativa usa a mesma chave do checkout, recebe o mesmo pedido (RN-079) e cobra de novo.
    mutationFn: async ({ pedido, chave, cartao }: { pedido: Parameters<typeof criarPedido>[0]; chave: string; cartao: DadosDoCartao | null }) => {
      const o = await criarPedido(pedido, chave);
      if (!cartao) return { pedido: o, recusa: null };
      try {
        const pagamento = await cobrarPedido(o.id, { token_cartao: cartao.token, meio: cartao.payment_method_id, parcelas: cartao.installments }, crypto.randomUUID(), o.token_acompanhamento);
        return { pedido: o, recusa: pagamento.situacao === 'RECUSADO' ? motivoDaRecusa(pagamento.situacao_detalhe) : null, pagamento };
      } catch (erro) {
        return { pedido: o, recusa: erro instanceof ApiError ? erro.message : 'Não deu para cobrar o cartão. Tente de novo.' };
      }
    },
    onSuccess: ({ pedido: o, recusa, pagamento }: { pedido: PedidoCriado; recusa: string | null; pagamento?: PagamentoDoPedido }) => {
      if (recusa) {
        setErroDoCartao(recusa);
        setTentativaDoCartao((n) => n + 1);
        return;
      }
      if (pagamento) qc.setQueryData(queryKeys.pagamento(o.id), { status: o.status, pagamento_expira_em: o.pagamento_expira_em, pagamento });
      concluido.current = true;
      esquecerChaveDoCheckout();
      qc.setQueryData(queryKeys.order(o.id), o);
      // O token vai na URL: quem comprou sem conta continua vendo o pedido (RN-078).
      navigate(`/pedido/${o.id}?token=${encodeURIComponent(o.token_acompanhamento)}`, { replace: true });
      clear();
    },
    onError: (err) => {
      if (!(err instanceof ApiError)) return;
      // RN-079: a cotação já virou pedido (outra aba, ou a resposta do primeiro clique se perdeu).
      if (err.code === 'ERR_PEDIDO_DUPLICADO') {
        esquecerChaveDoCheckout();
        setPedidoJaFeito((err.data as { pedido_id?: string } | undefined)?.pedido_id ?? null);
        return;
      }
      // Cotação vencida, ou chave usada com outro carrinho: recomeça com frete e chave novos.
      if (err.code === 'ERR_COTACAO_EXPIRADA' || err.code === 'ERR_COTACAO_NAO_ENCONTRADA' || err.code === 'ERR_IDEMPOTENCIA_CONFLITO') {
        esquecerChaveDoCheckout();
        setCotacao(null);
        setValue('shippingOptionId', '');
        setError('shippingOptionId', { message: err.message });
      }
      if (err.fieldErrors.texto_conferido) setErroDaConferencia(true);
      // RN-060 a RN-066: o cupom deixou de valer entre a tela e o pedido (esgotou, por exemplo).
      if (err.code?.startsWith('ERR_CUPOM_')) setErroDoCupom(err.message);
      for (const [k, msgs] of Object.entries(err.fieldErrors)) {
        const f = serverFieldMap[k];
        if (f && msgs[0]) setError(f, { message: msgs[0] });
      }
    },
  });

  if (items.length === 0 && !concluido.current) return <Navigate to="/carrinho" replace />;

  async function calcShipping() {
    if (await trigger('cep')) quote.mutate({ cep: onlyDigits(getValues('cep')), itens: items.map(paraItemDoCarrinho) });
  }

  // O aviso acompanha o pedido: 102 enquanto o servidor confere, depois 201 ou o erro dele, no
  // mesmo aviso. O erro de campo continua aparecendo no formulário (onError da mutação).
  // O pagamento é feito na página do pedido, depois de criado (módulo 8): aqui o 102 é só do pedido.
  const onSubmit = handleSubmit(async (f) => {
    // O botão fica desabilitado durante o envio; isto barra o Enter repetido no meio do caminho.
    if (order.isPending) return;
    setErroDoCupom(null);
    setErroDoCartao(null);
    if (comTexto.length > 0 && !conferido) {
      setErroDaConferencia(true);
      return;
    }
    // O cartão é lido antes de criar o pedido: com algum campo errado, o formulário marca o erro e
    // nada é criado.
    const cartao = f.paymentMethod === 'cartao' ? await lerCartaoDoFormulario() : null;
    if (f.paymentMethod === 'cartao' && !cartao) {
      setErroDoCartao('Confira os dados do cartão.');
      return;
    }
    const pedido = order.mutateAsync({
      cartao,
      chave: chaveDoCheckout(),
      pedido: paraNovoPedido(f, items.map(paraItemDoCarrinho), {
        cotacaoId: cotacao?.cotacao_id ?? '',
        cupom,
        ...(gift.on ? { presente: { mensagem: gift.message.trim(), embrulho: gift.wrap } } : {}),
        textoConferido: comTexto.length > 0 && conferido,
      }),
    });
    notify
      .promise(pedido, {
        loading: cartao ? 'Processing… criando o pedido e cobrando o cartão' : 'Processing… criando o pedido',
        success: ({ pedido: o, recusa }) =>
          recusa ? { code: 402, title: 'Cartão recusado', description: recusa } : { code: 201, title: 'Pedido criado', description: `Pedido ${o.numero_exibido}` },
      })
      // A falha já virou aviso e erro de campo; aqui só não deixa a promise sem tratamento.
      .catch(() => {});
  });

  const { subtotal, dias } = resumoDoCarrinho(calculo, items);
  const embrulhoCentavos = calculo?.embrulho_centavos ?? 0;
  const precoDoEmbrulho = calculo?.embrulho_preco_centavos;
  const shippingCents = selected?.valor_centavos;
  const totalSemPix = subtotal - desconto + (shippingCents ?? 0) + (embrulho ? embrulhoCentavos || (precoDoEmbrulho ?? 0) : 0);
  // RN-086: no Pix, o desconto sobre os itens entra no resumo; o valor é o do servidor.
  const descontoPix = formaEscolhida === 'pix' ? (calculo?.pagamento.pix_desconto_centavos ?? 0) : 0;
  const PAYMENTS = formasDePagamento(calculo, totalSemPix);
  const generalError = order.error && !(order.error instanceof ApiError && Object.keys(order.error.fieldErrors).length) ? order.error.message : null;

  return (
    <main className={`container ${styles.page}`}>
      <form id={FORM_ID} className={styles.form} onSubmit={onSubmit} noValidate>
        <h1 className={styles.title}>Finalizar compra</h1>
        {!token && (
          <p className={styles.muted}>
            Já comprou com a gente? <Link to="/conta/entrar?voltar=/checkout">Entre</Link> para preencher seus dados. Sem conta? Tudo bem: ela é criada com este pedido.
          </p>
        )}

        {pedidoJaFeito && (
          <div className={styles.alert} role="alert">
            <Icon name="alert" />
            <span>
              Este pedido já foi feito: confira o e-mail de confirmação.{' '}
              {token && <Link to={`/pedido/${pedidoJaFeito}`}>Ver o pedido</Link>} Para comprar de novo, calcule o frete outra vez.
            </span>
          </div>
        )}

        {erroDoCupom && order.isError && (
          <div className={styles.alert} role="alert">
            <Icon name="alert" />
            <span>{erroDoCupom}. Remova o cupom ou troque por outro para finalizar.</span>
          </div>
        )}

        {!pedidoJaFeito && !erroDoCupom && (generalError || Object.keys(errors).length > 0) && order.isError && (
          <div className={styles.alert} role="alert">
            <Icon name="alert" />
            <span>{generalError ?? 'Confira os campos destacados.'}</span>
          </div>
        )}

        <section className={styles.panel} aria-labelledby="contato">
          <h2 id="contato" className={styles.h2}>
            Contato
          </h2>
          <div className={styles.grid}>
            <TextField label="Nome completo" autoComplete="name" error={errors.name?.message} {...register('name')} />
            <TextField label="E-mail" type="email" autoComplete="email" placeholder="voce@exemplo.com" error={errors.email?.message} {...register('email')} />
            <TextField
              label="CPF (para a nota fiscal)"
              inputMode="numeric"
              placeholder="000.000.000-00"
              mono
              error={errors.cpf?.message}
              {...register('cpf', {
                onChange: (e) => {
                  const mascara = maskCpf(e.target.value);
                  setValue('cpf', mascara);
                  setCpfValido(isValidCpf(mascara) ? onlyDigits(mascara) : '');
                },
              })}
            />
            <TextField
              label="WhatsApp"
              type="tel"
              autoComplete="tel-national"
              placeholder="(34) 90000-0000"
              mono
              hint="Avisamos cada etapa do pedido por aqui."
              error={errors.phone?.message}
              {...register('phone', { onChange: (e) => setValue('phone', maskPhone(e.target.value)) })}
            />
          </div>
        </section>

        <section className={styles.panel} aria-labelledby="entrega">
          <h2 id="entrega" className={styles.h2}>
            Entrega
          </h2>
          <div className={styles.cepRow}>
            <TextField
              label="CEP"
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="00000-000"
              mono
              className={styles.cep}
              error={errors.cep?.message}
              {...register('cep', {
                onChange: (e) => {
                  setValue('cep', maskCep(e.target.value));
                  if (options) {
                    setCotacao(null);
                    setValue('shippingOptionId', '');
                  }
                },
              })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void calcShipping();
                }
              }}
            />
            <Button variant="secondary" onClick={calcShipping} loading={quote.isPending} className={styles.cepBtn}>
              Calcular frete
            </Button>
          </div>
          {/* Junto das opções de frete: as duas somem quando o CEP muda. */}
          {options && <DestinoDoCep cep={onlyDigits(cepDigitado ?? '')} />}

          {options ? (
            <Controller
              control={control}
              name="shippingOptionId"
              render={({ field }) => (
                <OptionGroup
                  legend="Opções de frete"
                  hideLegend
                  variant="card"
                  layout="column"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.shippingOptionId?.message}
                  options={options.map((o) => ({ value: o.id, ...descreverOpcao(o) }))}
                />
              )}
            />
          ) : (
            <p className={errors.shippingOptionId ? styles.fieldError : styles.muted}>
              {errors.shippingOptionId?.message ?? 'Informe o CEP para ver as opções de entrega e retirada.'}
            </p>
          )}

          {needsAddress && (
            <div className={styles.address}>
              <TextField label="Rua" autoComplete="address-line1" className={styles.span2} error={errors.street?.message} {...register('street')} />
              <TextField label="Número" error={errors.number?.message} {...register('number')} />
              <TextField label="Complemento (opcional)" autoComplete="address-line2" {...register('complement')} />
              <TextField label="Bairro" error={errors.district?.message} {...register('district')} />
              <TextField label="Cidade" autoComplete="address-level2" error={errors.city?.message} {...register('city')} />
              <div className={styles.selectField}>
                <label htmlFor="uf" className={styles.label}>
                  Estado
                </label>
                <select
                  id="uf"
                  className={styles.select}
                  aria-invalid={errors.state ? true : undefined}
                  aria-describedby={errors.state ? 'uf-err' : undefined}
                  autoComplete="address-level1"
                  {...register('state')}
                >
                  <option value="">Selecione</option>
                  {UFS.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
                {errors.state && (
                  <span id="uf-err" className={styles.fieldError}>
                    {errors.state.message}
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="pagamento">
          <h2 id="pagamento" className={styles.h2}>
            Pagamento
          </h2>
          {/* O pagamento depende do total com frete (as parcelas, o desconto do Pix): as formas só
              aparecem com o frete escolhido, e o formulário do cartão já nasce com o valor certo. */}
          {selected ? (
            <>
              <Controller
                control={control}
                name="paymentMethod"
                render={({ field }) => (
                  <OptionGroup
                    legend="Forma de pagamento"
                    hideLegend
                    variant="card"
                    layout="grid"
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.paymentMethod?.message}
                    options={PAYMENTS}
                  />
                )}
              />
              {formaEscolhida === 'cartao' && (
                <CartaoDoCheckout
                  totalCentavos={totalSemPix}
                  maxParcelas={calculo?.pagamento.parcelas.maximo ?? 5}
                  tentativa={tentativaDoCartao}
                  erro={erroDoCartao}
                  // RN-086: o resumo do cartão lembra o valor no Pix, que vem do cálculo do servidor.
                  pix={
                    calculo
                      ? {
                          totalCentavos: totalSemPix - calculo.pagamento.pix_desconto_centavos,
                          percentual: calculo.pagamento.pix_desconto_percentual,
                          aoEscolher: () => setValue('paymentMethod', 'pix', { shouldValidate: true }),
                        }
                      : undefined
                  }
                />
              )}
            </>
          ) : (
            <p className={styles.muted}>Calcule o frete e escolha a entrega para ver as formas de pagamento.</p>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="presente">
          <h2 id="presente" className={styles.h2}>
            É presente?
          </h2>
          <label className={styles.check}>
            <input type="checkbox" checked={gift.on} onChange={(e) => setGift({ ...gift, on: e.target.checked })} />
            Sim, é presente <span className={styles.muted}>(dá para mandar um cartão com mensagem)</span>
            {/* TODO(decisão): presente vai sem preço na caixa? E a nota fiscal, vai junto ou por e-mail? */}
          </label>
          {gift.on && (
            <>
              <label className={styles.giftField}>
                <span className={styles.label}>Mensagem no cartão (opcional)</span>
                <textarea
                  className={styles.textarea}
                  rows={3}
                  maxLength={200}
                  value={gift.message}
                  onChange={(e) => setGift({ ...gift, message: e.target.value })}
                  placeholder="Parabéns pelo primeiro deploy em produção!"
                />
                <span className={styles.muted}>{gift.message.length}/200 · impressa num cartão junto da peça</span>
              </label>
              <label className={styles.check}>
                <input type="checkbox" checked={gift.wrap} onChange={(e) => setGift({ ...gift, wrap: e.target.checked })} />
                Embrulho de presente {precoDoEmbrulho !== undefined && <span className={styles.muted}>+{formatMoney(precoDoEmbrulho)}</span>}
              </label>
            </>
          )}
        </section>

        {comTexto.length > 0 && (
          <section className={styles.panel} aria-labelledby="conferencia">
            <h2 id="conferencia" className={styles.h2}>
              Confira o texto da sua placa
            </h2>
            <p className={styles.muted}>A placa é feita exatamente como está aqui, letra por letra.</p>
            <ul className={styles.textos}>
              {comTexto.map((i) => (
                <li key={i.key}>
                  <span className={styles.muted}>{i.title}</span>
                  <code className={styles.textoConferido}>{textoDoItem(i)}</code>
                </li>
              ))}
            </ul>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={conferido}
                aria-invalid={erroDaConferencia && !conferido ? true : undefined}
                aria-describedby={erroDaConferencia && !conferido ? 'conferencia-err' : undefined}
                onChange={(e) => {
                  setConferido(e.target.checked);
                  setErroDaConferencia(false);
                }}
              />
              Conferi o texto e está como eu quero
            </label>
            {erroDaConferencia && !conferido && (
              <span id="conferencia-err" className={styles.fieldError}>
                Marque que conferiu o texto para finalizar.
              </span>
            )}
            <p className={styles.small}>
              Algo errado? <Link to="/carrinho">Corrija no carrinho</Link>. Depois da compra, dá para corrigir na página do pedido até a impressão começar.
            </p>
          </section>
        )}

        <section className={styles.warn}>
          <Icon name="info" className={styles.warnIcon} />
          {/* TODO(decisão): política de trocas de personalizados. */}
          <span>Política de trocas de personalizados: [DEFINIR].</span>
        </section>
      </form>

      <aside className={styles.aside}>
        <CartSummary
          items={toSummaryItems(items, map, calculo)}
          subtotal={formatMoney(subtotal)}
          shipping={selected ? valorDoFrete(selected) : 'calcule pelo CEP'}
          production={`${dias} dias úteis`}
          extraLines={[
            ...(desconto > 0 ? [{ label: `Desconto (${calculo?.cupom_aplicado?.codigo ?? 'cupom'})`, value: `− ${formatMoney(desconto)}` }] : []),
            ...(embrulho && precoDoEmbrulho !== undefined ? [{ label: 'Embrulho de presente', value: formatMoney(embrulhoCentavos || precoDoEmbrulho) }] : []),
            ...(descontoPix > 0 ? [{ label: 'Desconto do Pix', value: `− ${formatMoney(descontoPix)}` }] : []),
          ]}
          total={formatMoney(totalSemPix - descontoPix)}
          cta={{ label: 'Finalizar compra', type: 'submit', form: FORM_ID, loading: order.isPending }}
          children={<CampoDeCupom calculo={calculo} />}
          footer={
            <>
              <p className={styles.small}>Valores estimados. O total final é confirmado pelo servidor no pedido.</p>
              <Link to="/carrinho" className={styles.back}>
                Voltar para o carrinho
              </Link>
            </>
          }
        />
      </aside>
    </main>
  );
}
