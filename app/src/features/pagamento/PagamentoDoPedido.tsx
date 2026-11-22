import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CardPayment } from '@mercadopago/sdk-react';
import { ApiError } from '@/api/client';
import { cobrarPedido, type Cobranca, type PagamentoDoPedido as Pagamento, type Pedido, type SituacaoDoPagamento } from '@/api/endpoints';
import { queryKeys, useSituacaoDoPagamento } from '@/api/queries';
import { Button, Icon } from '@/components/ds';
import { notify } from '@/components/Toast';
import { formatMoney } from '@/lib/format';
import { iniciarMercadoPago, motivoDaRecusa, visualDoCartao } from './mercadoPago';
import styles from './pagamento.module.css';

/**
 * O pagamento na página do pedido (RN-080 a RN-085). Tudo o que muda o pedido vem do servidor: a
 * tela consulta a situação a cada 5 segundos enquanto espera, porque só o aviso do gateway confirma
 * o pagamento (RN-081).
 */
export function PagamentoDoPedido({ pedido, token }: { pedido: Pedido; token?: string }) {
  const qc = useQueryClient();
  const esperando = pedido.status === 'AGUARDANDO_PAGAMENTO';
  const situacao = useSituacaoDoPagamento(pedido.id, token, esperando);
  const statusNoServidor = situacao.data?.status;

  // Quando o servidor diz que o pedido mudou (pago, vencido), a página recarrega o pedido inteiro.
  useEffect(() => {
    if (statusNoServidor && statusNoServidor !== pedido.status) {
      void qc.invalidateQueries({ queryKey: queryKeys.order(pedido.id), exact: true });
    }
  }, [statusNoServidor, pedido.status, pedido.id, qc]);

  if (!esperando) return null;
  const ultimo = situacao.data?.pagamento ?? null;
  // Pago no cartão e esperando a confirmação do gateway, o cliente não tem mais o que fazer: a
  // contagem do prazo só confundiria.
  const confirmando = pedido.forma_pagamento === 'CARTAO' && (ultimo?.situacao === 'APROVADO' || ultimo?.situacao === 'PENDENTE');

  return (
    <section aria-labelledby="pagamento" className={styles.bloco}>
      <div className={styles.cabeca}>
        <h2 id="pagamento" className={styles.titulo}>
          {pedido.forma_pagamento === 'PIX' ? 'Pague com Pix' : 'Pague com cartão'}
        </h2>
        {!confirmando && <Prazo ate={pedido.pagamento_expira_em} aoVencer={() => void qc.invalidateQueries({ queryKey: queryKeys.order(pedido.id) })} />}
      </div>
      <p className={styles.valor}>
        Total: <strong>{formatMoney(pedido.total_centavos)}</strong>
        {pedido.desconto_pagamento_centavos > 0 && <span className={styles.nota}> · já com {formatMoney(pedido.desconto_pagamento_centavos)} de desconto do Pix</span>}
      </p>
      {situacao.isPending ? (
        <p className={styles.nota} aria-busy="true">
          Carregando o pagamento…
        </p>
      ) : pedido.forma_pagamento === 'PIX' ? (
        <PagarComPix pedido={pedido} token={token} pendente={ultimo?.situacao === 'PENDENTE' ? ultimo : null} />
      ) : (
        <PagarComCartao pedido={pedido} token={token} ultimo={ultimo} />
      )}
    </section>
  );
}

/** Quanto falta para o prazo de pagamento (RN-082), atualizado a cada segundo. */
function Prazo({ ate, aoVencer }: { ate: string; aoVencer: () => void }) {
  const fim = new Date(ate).getTime();
  const [agora, setAgora] = useState(() => Date.now());
  const restante = Math.max(0, Math.floor((fim - agora) / 1000));
  const avisou = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (restante === 0 && !avisou.current) {
      avisou.current = true;
      aoVencer();
    }
  }, [restante, aoVencer]);

  if (restante === 0) {
    return (
      <span className={styles.prazo} role="status">
        Prazo vencido
      </span>
    );
  }
  const minutos = Math.floor(restante / 60);
  const segundos = String(restante % 60).padStart(2, '0');
  return (
    <span className={styles.prazo}>
      <Icon name="clock" size={16} /> {minutos}:{segundos}
      <span className="visually-hidden"> para pagar</span>
    </span>
  );
}

/**
 * O Pix é gerado ao abrir a página: o QR e o copia e cola vencem com o prazo do pedido. A chave
 * fica igual enquanto a página está aberta, e o servidor devolve o mesmo Pix se ele já existe.
 */
function PagarComPix({ pedido, token, pendente }: { pedido: Pedido; token?: string; pendente: Pagamento | null }) {
  const chave = useRef(crypto.randomUUID());
  const { mutate, data, error, isError } = useMutation({ mutationFn: () => cobrarPedido(pedido.id, {}, chave.current, token) });
  const pediu = useRef(false);

  useEffect(() => {
    if (!pendente && !pediu.current) {
      pediu.current = true;
      mutate();
    }
  }, [pendente, mutate]);

  const pix = (pendente ?? data)?.pix;
  if (isError) {
    return (
      <div className={styles.erro} role="alert">
        <p>{error instanceof ApiError ? error.message : 'Não foi possível gerar o Pix.'}</p>
        <Button variant="secondary" size="sm" onClick={() => mutate()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (!pix) {
    return (
      <p className={styles.nota} aria-busy="true">
        Gerando o Pix…
      </p>
    );
  }
  const copiaECola = pix.copia_cola;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(copiaECola);
      notify.ok('Código Pix copiado');
    } catch {
      notify({ code: 'ERR', title: 'Não deu para copiar', description: 'Selecione o código e copie à mão.' });
    }
  }

  return (
    <div className={styles.pix}>
      <img className={styles.qr} src={`data:image/png;base64,${pix.qr_base64}`} alt="QR Code do Pix" width={200} height={200} />
      <div className={styles.copia}>
        <label className={styles.rotulo} htmlFor={`pix-${pedido.id}`}>
          Pix copia e cola
        </label>
        <input id={`pix-${pedido.id}`} className={styles.codigo} readOnly value={copiaECola} onFocus={(e) => e.currentTarget.select()} />
        <Button variant="secondary" size="sm" onClick={copiar}>
          <Icon name="copy" size={16} /> Copiar código
        </Button>
        <p className={styles.nota}>Abra o app do banco, escolha Pix e cole o código ou leia o QR. A confirmação aparece aqui sozinha.</p>
      </div>
    </div>
  );
}

/**
 * O cartão é digitado no formulário do Mercado Pago, dentro da página (RN-084): a loja recebe só
 * o token. O formulário mostra as parcelas e os juros do gateway até 5x (RN-085). Recusado, o
 * formulário volta limpo para outra tentativa (RN-082).
 */
function PagarComCartao({ pedido, token, ultimo }: { pedido: Pedido; token?: string; ultimo: Pagamento | null }) {
  const qc = useQueryClient();
  const [tentativa, setTentativa] = useState(0);
  const [disponivel] = useState(iniciarMercadoPago);
  // O componente do Mercado Pago recria o formulário (e apaga o que foi digitado) sempre que recebe
  // configuração ou função novas, e esta página se redesenha a cada consulta da situação: tudo o
  // que vai para ele fica fixo. O total do pedido não muda depois de criado (RN-075).
  const [inicializacao] = useState(() => ({ amount: pedido.total_centavos / 100, payer: { email: pedido.cliente.email } }));
  const [personalizacao] = useState(() => ({
    paymentMethods: { maxInstallments: pedido.parcelas.maximo, types: { included: ['credit_card' as const] } },
    visual: visualDoCartao({ comBotao: true }),
  }));
  const cobrar = useMutation({
    // Cada envio do formulário é uma tentativa nova, com chave própria.
    mutationFn: (corpo: Cobranca) => cobrarPedido(pedido.id, corpo, crypto.randomUUID(), token),
    onSuccess: (pagamento) => {
      qc.setQueryData<SituacaoDoPagamento>(queryKeys.pagamento(pedido.id), (antes) => (antes ? { ...antes, pagamento } : antes));
      if (pagamento.situacao === 'RECUSADO') setTentativa((n) => n + 1);
    },
  });
  const atual = cobrar.data ?? ultimo;
  const { mutateAsync } = cobrar;
  const aoEnviar = useCallback(
    async (dados: { token: string; payment_method_id: string; installments: number }) => {
      // O erro fica na mutação e aparece acima do formulário; o Brick só precisa saber que acabou.
      await mutateAsync({ token_cartao: dados.token, meio: dados.payment_method_id, parcelas: dados.installments }).catch(() => undefined);
    },
    [mutateAsync],
  );

  if (atual?.situacao === 'APROVADO' || atual?.situacao === 'PENDENTE') {
    return (
      <p className={styles.confirmando} role="status">
        <Icon name="hourglass" size={18} /> Pagamento {atual.situacao === 'APROVADO' ? 'aprovado' : 'em análise'}. Confirmando com o Mercado Pago…
      </p>
    );
  }
  if (!disponivel) {
    return (
      <p className={styles.erro} role="alert">
        O pagamento com cartão está indisponível agora. Tente de novo em alguns minutos.
      </p>
    );
  }
  const recusa = atual?.situacao === 'RECUSADO' ? motivoDaRecusa(atual.situacao_detalhe) : null;
  const erro = cobrar.error instanceof ApiError ? cobrar.error.message : null;

  return (
    <div className={styles.cartao}>
      {(recusa || erro) && (
        <p className={styles.erro} role="alert">
          {recusa ?? erro}
        </p>
      )}
      <CardPayment
        key={tentativa}
        // O formulário do gateway recebe o valor em reais só para mostrar as parcelas; quem cobra é
        // o servidor, em centavos, pelo total do pedido (RN-070).
        initialization={inicializacao}
        customization={personalizacao}
        locale="pt-BR"
        onSubmit={aoEnviar}
      />
      <p className={styles.nota}>
        {pedido.parcelas.sem_juros_ate > 1 ? `Até ${pedido.parcelas.sem_juros_ate}x sem juros. ` : 'À vista sem juros. '}
        Os dados do cartão vão direto para o Mercado Pago: a loja não os recebe.
      </p>
    </div>
  );
}
