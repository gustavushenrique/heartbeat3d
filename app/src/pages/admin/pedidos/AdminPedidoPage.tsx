import { useId, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { PedidoDoAdmin, ResumoDosPagamentos, StatusDoPedido } from '@/api/endpoints';
import { Badge, Button, CampoDeData, Icon, Modal, ProductVisual } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { useEstornar, useMudarStatus, useNovaPrevisao, usePagamentosDoPedido, usePedidoDoAdmin } from '@/features/admin/pedidos/consultas';
import { dataCurta, diaPorExtenso, hojeEmBrasilia } from '@/lib/datas';
import { StatusDoPedidoBadge } from '@/features/pedidos/status';
import { formatMoney } from '@/lib/format';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import { AdminHeader } from '@/layouts/AdminHeader';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminPedidoPage.module.css';

/** O texto do botão de cada ação do admin (RN-077). O cancelamento abre a confirmação. */
const ACAO: Partial<Record<StatusDoPedido, string>> = {
  IMPRIMINDO: 'Iniciar impressão',
  ENTREGUE: 'Marcar como entregue',
  CANCELADO: 'Cancelar pedido…',
};
const NAO_ENVIADO: StatusDoPedido[] = ['PAGO', 'NA_FILA', 'IMPRIMINDO', 'AGUARDANDO_POSTAGEM'];
const formatarCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
const formatarTelefone = (t: string) => t.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

export function AdminPedidoPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const voltar = `/admin/pedidos${(location.state as { voltar?: string } | null)?.voltar ?? ''}`;
  const pedido = usePedidoDoAdmin(id);

  if (pedido.isError || pedido.isPending) {
    const naoExiste = pedido.error instanceof ApiError && pedido.error.status === 404;
    return (
      <main className={styles.page}>
        <Link to={voltar} className={own.voltar}>
          ← Pedidos
        </Link>
        <p className={styles.muted} role={pedido.isError ? 'alert' : undefined}>
          {pedido.isPending ? 'Carregando…' : naoExiste ? 'Pedido não encontrado.' : 'Não foi possível carregar o pedido.'}
        </p>
      </main>
    );
  }
  return <Detalhe pedido={pedido.data} voltar={voltar} />;
}

function Detalhe({ pedido: p, voltar }: { pedido: PedidoDoAdmin; voltar: string }) {
  const { map } = usePaletteMap();
  const pagamentos = usePagamentosDoPedido(p.id);
  const mudar = useMudarStatus(p.id);
  const [cancelando, setCancelando] = useState(false);
  const [prevendo, setPrevendo] = useState(false);
  const [estornando, setEstornando] = useState(false);
  const previsao = p.nova_previsao_envio_em ?? p.envio_previsto_em;
  const entregaEm = p.entrega;

  function executar(status: StatusDoPedido) {
    if (status === 'CANCELADO') return setCancelando(true);
    mudar.mutate(
      { status, observacao: '' },
      { onSuccess: (r) => notify.ok('Status atualizado', { description: `${r.numero_exibido} · ${ACAO[status]?.toLowerCase()}` }), onError: (e) => notifyFromProblem(e) },
    );
  }

  return (
    <main className={styles.page}>
      <Link to={voltar} className={own.voltar}>
        ← Pedidos
      </Link>
      <AdminHeader eyebrow={`pedido de ${dataCurta(p.criado_em)}`} title={`Pedido ${p.numero_exibido}`}>
        {NAO_ENVIADO.includes(p.status) && (
          <Button variant="secondary" onClick={() => setPrevendo(true)}>
            <Icon name="calendar" size={18} /> Nova previsão
          </Button>
        )}
        {p.acoes.map((s) => (
          <Button key={s} variant={s === 'CANCELADO' ? 'ghost' : 'primary'} onClick={() => executar(s)} loading={mudar.isPending && mudar.variables?.status === s}>
            {s === 'CANCELADO' ? <span className={own.perigo}>{ACAO[s]}</span> : ACAO[s]}
          </Button>
        ))}
      </AdminHeader>

      <div className={own.selos}>
        <StatusDoPedidoBadge status={p.status} />
        {p.atrasado && (
          <Badge tone="danger" icon="alert">
            Atrasado
          </Badge>
        )}
        {p.presente && <Badge tone="marinho">Presente</Badge>}
        {p.cpf_em_outra_conta && (
          <Badge tone="warn" icon="alert">
            CPF já cadastrado em outra conta
          </Badge>
        )}
      </div>

      <div className={own.colunas}>
        <section className={styles.panel} aria-labelledby="itens">
          <h2 id="itens" className={styles.h2}>
            Itens
          </h2>
          <ul className={own.itens}>
            {p.itens.map((i) => {
              const cores = i.placa
                ? { name: '', base: i.placa.cor_base, text: i.placa.cor_texto, accent: i.placa.cor_destaque, highlight: i.placa.cor_destaque }
                : coresDoSlug(map, i.paleta);
              const linhas = i.placa ? (i.placa.linhas.length ? i.placa.linhas : i.linhas_previa) : i.texto_personalizado ? [...i.linhas_previa.slice(0, -1), i.texto_personalizado] : i.linhas_previa;
              return (
                <li key={i.id} className={own.item}>
                  <span className={own.miniatura}>
                    <ProductVisual bare size="sm" palette={cores} lines={linhas} texture={i.placa?.acabamento} />
                  </span>
                  <span className={own.itemTexto}>
                    <strong>
                      {i.quantidade}× {i.titulo}
                    </strong>
                    <span className={styles.help}>{[i.descricao, i.paleta && map.get(i.paleta)?.nome, i.acabamento].filter(Boolean).join(' · ')}</span>
                    {i.texto_personalizado && <code className={own.texto}>{i.texto_personalizado.replaceAll('\n', ' / ')}</code>}
                    {i.pecas.length > 0 && <span className={styles.help}>{i.pecas.map((x) => `${x.quantidade}× ${x.titulo}`).join(' · ')}</span>}
                  </span>
                  <span className={styles.mono}>{formatMoney(i.total_centavos - i.desconto_centavos)}</span>
                </li>
              );
            })}
          </ul>
          {p.presente?.mensagem && <p className={own.mensagem}>Cartão: “{p.presente.mensagem}”</p>}
        </section>

        <div className={own.lateral}>
          <section className={styles.panel} aria-labelledby="cliente">
            <h2 id="cliente" className={styles.h2}>
              Cliente
            </h2>
            <dl className={own.dados}>
              <dt>Nome</dt>
              <dd>{p.cliente.nome}</dd>
              <dt>E-mail</dt>
              <dd>{p.cliente.email}</dd>
              <dt>CPF</dt>
              <dd className={styles.mono}>{formatarCpf(p.cliente_cpf)}</dd>
              <dt>WhatsApp</dt>
              <dd>
                <a href={`https://wa.me/55${p.cliente_telefone}`} target="_blank" rel="noreferrer">
                  {formatarTelefone(p.cliente_telefone)}
                </a>
              </dd>
            </dl>
          </section>

          <section className={styles.panel} aria-labelledby="entrega">
            <h2 id="entrega" className={styles.h2}>
              Entrega
            </h2>
            <dl className={own.dados}>
              <dt>Frete</dt>
              <dd>
                {p.frete.transportadora ? `${p.frete.nome} · ${p.frete.transportadora}` : p.frete.nome} · {p.frete_centavos === 0 ? 'grátis' : formatMoney(p.frete_centavos)}
              </dd>
              {entregaEm && (
                <>
                  <dt>Endereço</dt>
                  <dd>
                    {entregaEm.destinatario} · {entregaEm.logradouro}, {entregaEm.numero}
                    {entregaEm.complemento ? ` · ${entregaEm.complemento}` : ''} · {entregaEm.bairro} · {entregaEm.cidade}/{entregaEm.uf} · {entregaEm.cep}
                  </dd>
                </>
              )}
              <dt>Envio previsto</dt>
              <dd>
                {previsao ? diaPorExtenso(previsao) : 'depois do pagamento'}
                {p.nova_previsao_envio_em && p.envio_previsto_em && <span className={styles.help}> (era {diaPorExtenso(p.envio_previsto_em)})</span>}
              </dd>
            </dl>
          </section>

          <Pagamento pedido={p} resumo={pagamentos.data} carregando={pagamentos.isPending} onEstornar={() => setEstornando(true)} />
        </div>
      </div>

      <section className={styles.panel} aria-labelledby="historico">
        <h2 id="historico" className={styles.h2}>
          Histórico
        </h2>
        <ol className={own.historico}>
          {[...p.historico].reverse().map((h, n) => (
            <li key={`${h.criado_em}-${n}`}>
              <span className={styles.mono}>{dataCurta(h.criado_em)}</span>
              <span>
                {h.status_anterior !== h.status_novo && <StatusDoPedidoBadge status={h.status_novo as StatusDoPedido} />} {h.observacao}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {cancelando && <DialogoDeCancelamento pedido={p} onClose={() => setCancelando(false)} />}
      {prevendo && <DialogoDePrevisao pedido={p} onClose={() => setPrevendo(false)} />}
      {estornando && pagamentos.data && <DialogoDeEstorno pedido={p} resumo={pagamentos.data} onClose={() => setEstornando(false)} />}
    </main>
  );
}

function Pagamento({ pedido: p, resumo, carregando, onEstornar }: { pedido: PedidoDoAdmin; resumo?: ResumoDosPagamentos; carregando: boolean; onEstornar: () => void }) {
  const aprovado = resumo?.pagamentos.find((x) => x.situacao === 'APROVADO' || x.situacao === 'ESTORNADO_PARCIAL' || x.situacao === 'ESTORNADO');
  return (
    <section className={styles.panel} aria-labelledby="pagamento">
      <h2 id="pagamento" className={styles.h2}>
        Pagamento
      </h2>
      <dl className={own.dados}>
        <dt>Total</dt>
        <dd className={styles.mono}>{formatMoney(p.total_centavos)}</dd>
        {p.desconto_centavos > 0 && (
          <>
            <dt>Cupom {p.cupom_codigo}</dt>
            <dd className={styles.mono}>− {formatMoney(p.desconto_centavos)}</dd>
          </>
        )}
        {p.desconto_pagamento_centavos > 0 && (
          <>
            <dt>Desconto do Pix</dt>
            <dd className={styles.mono}>− {formatMoney(p.desconto_pagamento_centavos)}</dd>
          </>
        )}
        <dt>Forma</dt>
        <dd>
          {p.forma_pagamento === 'PIX' ? 'Pix' : 'Cartão'}
          {aprovado?.parcelas ? ` em ${aprovado.parcelas}x` : ''} · {carregando ? '…' : (aprovado?.situacao.toLowerCase().replace('_', ' ') ?? 'sem pagamento aprovado')}
        </dd>
        {aprovado?.taxa_centavos != null && (
          <>
            <dt>Taxa do gateway</dt>
            <dd className={styles.mono}>
              {formatMoney(aprovado.taxa_centavos)} · líquido {formatMoney(aprovado.liquido_centavos ?? 0)}
            </dd>
          </>
        )}
      </dl>
      {!!resumo?.estornos.length && (
        <>
          <h3 className={styles.h3}>Estornos</h3>
          <ul className={own.estornos}>
            {resumo.estornos.map((e) => (
              <li key={e.id}>
                <span className={styles.mono}>{formatMoney(e.valor_centavos)}</span>
                <span>
                  {e.motivo} <span className={styles.help}>· {e.situacao === 'FALHOU' ? 'recusado pelo gateway' : e.situacao === 'MANUAL' ? 'manual' : e.origem.toLowerCase()}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {!!resumo && resumo.valor_estornavel_centavos > 0 && (
        <Button variant="secondary" onClick={onEstornar}>
          Estornar…
        </Button>
      )}
    </section>
  );
}

function DialogoDeCancelamento({ pedido: p, onClose }: { pedido: PedidoDoAdmin; onClose: () => void }) {
  const id = useId();
  const [motivo, setMotivo] = useState('');
  const mudar = useMudarStatus(p.id);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Cancelar o pedido ${p.numero_exibido}?`}
      description={`${formatMoney(p.total_centavos)} voltam para o cliente pelo mesmo meio do pagamento, frete inclusive, e o cupom volta a valer. O cliente recebe um e-mail com o motivo.`}
    >
      <label htmlFor={id} className={styles.label}>
        Motivo (vai no e-mail)
      </label>
      <textarea id={id} className={`${styles.input} ${own.areaDeTexto}`} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <div className={own.acoesDoDialogo}>
        <Button variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button
          loading={mudar.isPending}
          onClick={() =>
            mudar.mutate(
              { status: 'CANCELADO', observacao: motivo.trim() },
              {
                onSuccess: () => {
                  notify.ok('Pedido cancelado', { description: 'O estorno foi pedido ao gateway, e o cliente foi avisado.' });
                  onClose();
                },
                onError: (e) => notifyFromProblem(e, { title: 'Não deu para cancelar o pedido.' }),
              },
            )
          }
        >
          Cancelar pedido
        </Button>
      </div>
    </Modal>
  );
}

function DialogoDePrevisao({ pedido: p, onClose }: { pedido: PedidoDoAdmin; onClose: () => void }) {
  const id = useId();
  const hoje = hojeEmBrasilia();
  const [data, setData] = useState(hoje);
  const [motivo, setMotivo] = useState('');
  const prever = useNovaPrevisao(p.id);
  const erro = prever.error instanceof ApiError ? prever.error.fieldErrors.data?.[0] : undefined;
  return (
    <Modal open onClose={onClose} title="Nova previsão de envio" description="O cliente recebe um e-mail com a nova data e a vê na página do pedido, no lugar do aviso de atraso.">
      <CampoDeData label="Nova data de envio" value={data} onChange={setData} min={hoje} obrigatorio error={erro} />
      <label htmlFor={id} className={styles.label}>
        Motivo (opcional, vai no e-mail)
      </label>
      <textarea id={id} className={`${styles.input} ${own.areaDeTexto}`} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <div className={own.acoesDoDialogo}>
        <Button variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button
          loading={prever.isPending}
          onClick={() =>
            prever.mutate(
              { data, motivo: motivo.trim() },
              {
                onSuccess: () => {
                  notify.ok('Nova previsão registrada', { description: `Envio previsto para ${diaPorExtenso(data)}. O cliente foi avisado.` });
                  onClose();
                },
              },
            )
          }
        >
          Salvar previsão
        </Button>
      </div>
    </Modal>
  );
}

/**
 * O estorno pelo admin (RN-083): total ou parcial, nunca acima do que resta. A sugestão por item é
 * o que o cliente pagou por ele, já sem o cupom e o Pix. "Já devolvi por fora" registra o estorno
 * manual, com o comprovante.
 */
function DialogoDeEstorno({ pedido: p, resumo, onClose }: { pedido: PedidoDoAdmin; resumo: ResumoDosPagamentos; onClose: () => void }) {
  const uid = useId();
  const [chave] = useState(() => crypto.randomUUID());
  const [valor, setValor] = useState(resumo.valor_estornavel_centavos);
  const [incluiFrete, setIncluiFrete] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [manual, setManual] = useState(false);
  const [comprovante, setComprovante] = useState('');
  const estornar = useEstornar(p.id);
  const campos = estornar.error instanceof ApiError ? estornar.error.fieldErrors : {};

  return (
    <Modal open onClose={onClose} title={`Estornar o pedido ${p.numero_exibido}`} description={`Ainda cabe devolver ${formatMoney(resumo.valor_estornavel_centavos)}. O status do pedido não muda.`} size="lg">
      <div className={own.sugestoes}>
        <span className={styles.label}>Sugestões</span>
        <Button variant="secondary" size="sm" onClick={() => setValor(resumo.valor_estornavel_centavos)}>
          Tudo · {formatMoney(resumo.valor_estornavel_centavos)}
        </Button>
        {resumo.sugestao_por_item.map((s) => (
          <Button key={s.item_id} variant="secondary" size="sm" onClick={() => setValor(Math.min(s.valor_pago_centavos, resumo.valor_estornavel_centavos))}>
            {s.titulo} · {formatMoney(s.valor_pago_centavos)}
          </Button>
        ))}
      </div>
      <label htmlFor={`${uid}-valor`} className={styles.label}>
        Valor a devolver
      </label>
      <span className={styles.affix}>
        <span>R$</span>
        <input
          id={`${uid}-valor`}
          type="number"
          min={0.01}
          step="0.01"
          className={`${styles.input} ${styles.mono}`}
          value={valor ? valor / 100 : ''}
          onChange={(e) => setValor(e.target.value === '' ? 0 : Math.round(Number(e.target.value) * 100))}
          aria-invalid={campos.valor_centavos ? true : undefined}
          aria-describedby={campos.valor_centavos ? `${uid}-valor-erro` : undefined}
        />
      </span>
      {campos.valor_centavos && (
        <span id={`${uid}-valor-erro`} className={styles.err}>
          {campos.valor_centavos[0]}
        </span>
      )}
      <label className={styles.check}>
        <input type="checkbox" checked={incluiFrete} onChange={(e) => setIncluiFrete(e.target.checked)} /> Inclui o frete ({formatMoney(p.frete_centavos)})
      </label>
      <label htmlFor={`${uid}-motivo`} className={styles.label}>
        Motivo
      </label>
      <textarea
        id={`${uid}-motivo`}
        className={`${styles.input} ${own.areaDeTexto}`}
        maxLength={500}
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        aria-invalid={campos.motivo ? true : undefined}
      />
      {campos.motivo && <span className={styles.err}>{campos.motivo[0]}</span>}
      <label className={styles.check}>
        <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /> Já devolvi por fora (estorno manual)
      </label>
      {manual && (
        <>
          <label htmlFor={`${uid}-comprovante`} className={styles.label}>
            Como foi devolvido
          </label>
          <textarea id={`${uid}-comprovante`} className={`${styles.input} ${own.areaDeTexto}`} maxLength={500} value={comprovante} onChange={(e) => setComprovante(e.target.value)} placeholder="Ex.: Pix pelo banco em 22/11, comprovante 1234" />
          {campos.comprovante && <span className={styles.err}>{campos.comprovante[0]}</span>}
        </>
      )}
      <div className={own.acoesDoDialogo}>
        <Button variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button
          loading={estornar.isPending}
          disabled={!valor}
          onClick={() =>
            estornar.mutate(
              { chave, valor_centavos: valor, inclui_frete: incluiFrete, motivo: motivo.trim(), ...(manual ? { comprovante: comprovante.trim() } : {}) },
              {
                onSuccess: (e) => {
                  if (e.situacao === 'FALHOU') {
                    notify({ code: 'ERR', title: 'O gateway recusou o estorno', description: 'Devolva por fora e registre como estorno manual.' });
                  } else {
                    notify.ok('Estorno registrado', { description: `${formatMoney(e.valor_centavos)} · o cliente foi avisado.` });
                  }
                  onClose();
                },
              },
            )
          }
        >
          {manual ? 'Registrar estorno manual' : `Estornar ${formatMoney(valor)}`}
        </Button>
      </div>
    </Modal>
  );
}
