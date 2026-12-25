import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CardNumber, createCardToken, ExpirationDate, getInstallments, getPaymentMethods, SecurityCode } from '@mercadopago/sdk-react';
import { Button, Icon } from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { estiloDosCampos, registrarLeitorDoCartao, type DadosDoCartao } from './mercadoPago';
import styles from './FormularioDoCartao.module.css';

/** Uma opção de parcelamento, como o Mercado Pago calcula para o cartão digitado (RN-085). */
interface Parcela {
  vezes: number;
  valorCentavos: number;
  totalCentavos: number;
  semJuros: boolean;
}

/** O 1x também é sem juros: ele fica no mesmo grupo das outras parcelas sem juros. */
type Grupo = 'semJuros' | 'comJuros';
type CampoSeguro = 'cardNumber' | 'expirationDate' | 'securityCode';
type Documento = 'CPF' | 'CNPJ';

const ROTULO_DO_CAMPO: Record<CampoSeguro, string> = { cardNumber: 'Número do cartão', expirationDate: 'Validade', securityCode: 'CVV' };
const centavos = (reais: number) => Math.round(reais * 100);
const soDigitos = (s: string) => s.replace(/\D/g, '');

/** CPF 000.000.000-00 e CNPJ 00.000.000/0000-00, enquanto a pessoa digita. */
function mascararDocumento(tipo: Documento, valor: string) {
  const d = soDigitos(valor).slice(0, tipo === 'CPF' ? 11 : 14);
  if (tipo === 'CPF') return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2');
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export interface PropsDoFormularioDoCartao {
  /** O total que a tela mostra, só para listar as parcelas: quem cobra é o servidor (RN-070). */
  totalCentavos: number;
  /** O máximo de parcelas da loja (RN-085). O Mercado Pago pode oferecer mais; a tela corta. */
  maxParcelas: number;
  /** Na página do pedido o formulário tem o próprio botão; no checkout, quem cobra é o "Finalizar compra". */
  botao?: { rotulo: string; carregando: boolean; aoPagar: (dados: DadosDoCartao) => void };
  /** No checkout, o resumo lembra o valor no Pix e troca a forma de pagamento (RN-086). */
  pix?: { totalCentavos: number; percentual: string; aoEscolher: () => void };
}

/** O número na prévia: só o BIN que o Mercado Pago avisa; o resto nunca sai do iframe deles. */
function numeroDaPrevia(bin: string | null) {
  return bin ? `${bin.slice(0, 4)} ${bin.slice(4, 8).padEnd(4, '•')} •••• ••••` : '•••• •••• •••• ••••';
}

/**
 * O formulário do cartão montado pela loja (RN-084, PT-069). Número, validade e CVV são os Secure
 * Fields do Mercado Pago: cada um é um iframe deles, e o dado do cartão vai direto para lá. A loja
 * monta a grade, pede o nome e o documento do titular e recebe só o token. A bandeira e as parcelas
 * vêm do Mercado Pago pelos primeiros dígitos do cartão.
 */
export function FormularioDoCartao({ totalCentavos, maxParcelas, botao, pix }: PropsDoFormularioDoCartao) {
  const uid = useId();
  // Os campos do Mercado Pago rodam em iframe e não enxergam as variáveis CSS: o estilo é lido dos
  // tokens uma vez, quando o formulário nasce, e fica fixo para os campos não serem recriados.
  const [estilo] = useState(estiloDosCampos);
  const [bin, setBin] = useState<string | null>(null);
  const [bandeira, setBandeira] = useState<{ id: string; nome: string; icone: string } | null>(null);
  const [tamanhoDoCVV, setTamanhoDoCVV] = useState(3);
  const [parcelas, setParcelas] = useState<Parcela[] | null>(null);
  const [grupo, setGrupo] = useState<Grupo>('semJuros');
  const [vezes, setVezes] = useState(1);
  const [nome, setNome] = useState('');
  const [tipoDoDocumento, setTipoDoDocumento] = useState<Documento>('CPF');
  const [documento, setDocumento] = useState('');
  // A validade é do iframe do Mercado Pago: a loja não lê o valor, só sabe se ficou válida.
  const [validadeValida, setValidadeValida] = useState(false);
  const [erros, setErros] = useState<Partial<Record<CampoSeguro | 'nome' | 'documento' | 'geral', string>>>({});
  // A validade de cada iframe chega por evento; um campo que nunca foi tocado não avisa nada.
  const validos = useRef<Record<CampoSeguro, boolean>>({ cardNumber: false, expirationDate: false, securityCode: false });

  // RN-085: a bandeira e o tamanho do CVV saem do BIN, como o formulário do próprio Mercado Pago faz.
  useEffect(() => {
    if (!bin) {
      setBandeira(null);
      setParcelas(null);
      return;
    }
    let vivo = true;
    void getPaymentMethods({ bin })
      .then((r) => {
        const metodo = r?.results[0];
        if (!vivo || !metodo) return;
        setBandeira({ id: metodo.id, nome: metodo.name, icone: metodo.secure_thumbnail });
        setTamanhoDoCVV(metodo.settings[0]?.security_code.length ?? 3);
      })
      .catch(() => vivo && setBandeira(null));
    return () => {
      vivo = false;
    };
  }, [bin]);

  // As parcelas dependem do BIN e do total; o total muda no checkout com o frete e o cupom.
  useEffect(() => {
    if (!bin || totalCentavos <= 0) return;
    let vivo = true;
    void getInstallments({ amount: (totalCentavos / 100).toFixed(2), bin, paymentTypeId: 'credit_card', locale: 'pt-BR' })
      .then((r) => {
        if (!vivo) return;
        const custos = r?.[0]?.payer_costs ?? [];
        setParcelas(
          custos
            .filter((c) => c.installments <= maxParcelas)
            .map((c) => ({ vezes: c.installments, valorCentavos: centavos(c.installment_amount), totalCentavos: centavos(c.total_amount), semJuros: c.installment_rate === 0 })),
        );
      })
      .catch(() => vivo && setParcelas([]));
    return () => {
      vivo = false;
    };
  }, [bin, totalCentavos, maxParcelas]);

  const aVista = parcelas?.find((p) => p.vezes === 1);
  const semJuros = parcelas?.filter((p) => p.semJuros) ?? [];
  const comJuros = parcelas?.filter((p) => !p.semJuros) ?? [];
  // A escolha volta a "1x" quando a lista muda e a opção escolhida deixa de existir.
  const escolhida = parcelas?.find((p) => p.vezes === vezes) ?? aVista;

  function escolherGrupo(g: Grupo) {
    setGrupo(g);
    // Cada grupo começa na primeira opção dele: o 1x no sem juros (puxa o à vista), o menor no com juros.
    const p = (g === 'semJuros' ? semJuros : comJuros)[0];
    if (p) setVezes(p.vezes);
  }

  function marcarCampo(campo: CampoSeguro, mensagens: { message: string }[]) {
    validos.current[campo] = mensagens.length === 0;
    if (campo === 'expirationDate') setValidadeValida(mensagens.length === 0);
    setErros((e) => ({ ...e, [campo]: mensagens.length ? `${ROTULO_DO_CAMPO[campo]} inválido` : undefined }));
  }

  /**
   * Confere o que está na tela e pede o token ao Mercado Pago. Devolve nulo com os erros nos campos:
   * no checkout, nada é criado; na página do pedido, nada é cobrado.
   */
  async function lerCartao(): Promise<DadosDoCartao | null> {
    const novos: typeof erros = {};
    for (const campo of Object.keys(validos.current) as CampoSeguro[]) if (!validos.current[campo]) novos[campo] = `Confira: ${ROTULO_DO_CAMPO[campo].toLowerCase()}`;
    if (nome.trim().length < 3) novos.nome = 'Informe o nome como está no cartão';
    const digitos = soDigitos(documento);
    if (digitos.length !== (tipoDoDocumento === 'CPF' ? 11 : 14)) novos.documento = `${tipoDoDocumento} incompleto`;
    if (!bandeira || !escolhida) novos.geral = 'Digite o número do cartão para ver as parcelas.';
    setErros(novos);
    if (Object.keys(novos).length > 0 || !bandeira || !escolhida) return null;
    try {
      const token = await createCardToken({ cardholderName: nome.trim(), identificationType: tipoDoDocumento, identificationNumber: digitos });
      if (!token?.id) throw new Error('sem token');
      return { token: token.id, payment_method_id: bandeira.id, installments: escolhida.vezes };
    } catch {
      setErros({ geral: 'O Mercado Pago não aceitou os dados do cartão. Confira e tente de novo.' });
      return null;
    }
  }

  // No checkout, o "Finalizar compra" lê o cartão por aqui (RN-084).
  const leitor = useRef(lerCartao);
  leitor.current = lerCartao;
  useEffect(() => (botao ? undefined : registrarLeitorDoCartao(() => leitor.current())), [botao]);

  async function pagar(e: FormEvent) {
    e.preventDefault();
    const dados = await lerCartao();
    if (dados) botao?.aoPagar(dados);
  }

  const erro = (campo: keyof typeof erros) =>
    erros[campo] && (
      <span id={`${uid}-${campo}-erro`} className={styles.erro}>
        {erros[campo]}
      </span>
    );
  const opcao = (p: Parcela) => (
    <label key={p.vezes} className={`${styles.subopcao} ${vezes === p.vezes ? styles.marcada : ''}`}>
      <input type="radio" name={`${uid}-vezes`} checked={vezes === p.vezes} onChange={() => setVezes(p.vezes)} />
      <span className={styles.subopcaoTexto}>
        {p.vezes}x de {formatMoney(p.valorCentavos)}
      </span>
      <span className={styles.total}>total {formatMoney(p.totalCentavos)}</span>
    </label>
  );
  const cartaoDoGrupo = (g: Grupo, titulo: string, detalhe: string) => (
    <label className={`${styles.opcao} ${grupo === g ? styles.marcada : ''}`}>
      <input type="radio" name={`${uid}-grupo`} checked={grupo === g} onChange={() => escolherGrupo(g)} />
      <span>
        <span className={styles.opcaoTitulo}>{titulo}</span>
        <span className={styles.opcaoDetalhe}>{detalhe}</span>
      </span>
    </label>
  );

  const Conteudo = botao ? 'form' : 'div';
  const numero = (
    <div className={styles.campo}>
      <span id={`${uid}-numero`} className={styles.rotulo}>
        Número do cartão
      </span>
      <div className={`${styles.caixa} ${erros.cardNumber ? styles.caixaComErro : ''}`} role="group" aria-labelledby={`${uid}-numero`} aria-describedby={erros.cardNumber ? `${uid}-cardNumber-erro` : undefined}>
        <CardNumber placeholder="1234 1234 1234 1234" style={estilo} onBinChange={(a) => setBin(a.bin ?? null)} onValidityChange={(a) => marcarCampo('cardNumber', a.errorMessages)} />
        {bandeira ? <img className={styles.bandeira} src={bandeira.icone} alt={bandeira.nome} /> : <Icon name="card" size={20} className={styles.iconeGenerico} />}
      </div>
      {erro('cardNumber')}
    </div>
  );

  return (
    <Conteudo className={styles.formulario} {...(botao ? { onSubmit: (e: FormEvent) => void pagar(e), noValidate: true } : {})}>
      {erros.geral && (
        <p className={styles.erroGeral} role="alert">
          {erros.geral}
        </p>
      )}
      <div className={styles.colunas}>
        <div className={styles.lado}>
          {/* A prévia repete o que a pessoa já vê nos campos: é decorativa para o leitor de tela. */}
          <div className={styles.previa} aria-hidden="true">
            <div className={styles.cartaoVisual}>
              <span className={styles.topoDoCartao}>
                <span className={styles.chip} />
                {bandeira ? <img className={styles.bandeiraNoCartao} src={bandeira.icone} alt="" /> : <span className={styles.rotuloNoCartao}>bandeira</span>}
              </span>
              <span className={styles.numeroNoCartao}>{numeroDaPrevia(bin)}</span>
              <span className={styles.rodapeDoCartao}>
                <span>
                  <span className={styles.rotuloNoCartao}>titular</span>
                  <span className={styles.valorNoCartao}>{nome.trim().toUpperCase() || 'NOME DO TITULAR'}</span>
                </span>
                <span className={styles.direita}>
                  <span className={styles.rotuloNoCartao}>validade</span>
                  <span className={styles.valorNoCartao}>{validadeValida ? <Icon name="check" size={16} strokeWidth={2.5} /> : 'MM/AA'}</span>
                </span>
              </span>
            </div>
            <p className={styles.legenda}>Prévia. Por segurança, só os 8 primeiros dígitos aparecem.</p>
          </div>
          <Resumo escolhida={escolhida} aVista={aVista} pix={pix} />
        </div>

        <div className={styles.campos}>
          {numero}
          <div className={styles.parDeCampos}>
            <div className={styles.campo}>
              <span id={`${uid}-validade`} className={styles.rotulo}>
                Validade
              </span>
              <div className={`${styles.caixa} ${erros.expirationDate ? styles.caixaComErro : ''}`} role="group" aria-labelledby={`${uid}-validade`}>
                <ExpirationDate placeholder="MM/AA" mode="short" style={estilo} onValidityChange={(a) => marcarCampo('expirationDate', a.errorMessages)} />
              </div>
              {erro('expirationDate')}
            </div>
            <div className={styles.campo}>
              <span id={`${uid}-cvv`} className={styles.rotulo}>
                CVV
              </span>
              <div className={`${styles.caixa} ${erros.securityCode ? styles.caixaComErro : ''}`} role="group" aria-labelledby={`${uid}-cvv`}>
                <SecurityCode placeholder={tamanhoDoCVV === 4 ? '1234' : '123'} length={tamanhoDoCVV} style={estilo} onValidityChange={(a) => marcarCampo('securityCode', a.errorMessages)} />
              </div>
              {erro('securityCode')}
            </div>
          </div>
          <div className={styles.campo}>
            <label htmlFor={`${uid}-nome`} className={styles.rotulo}>
              Nome impresso no cartão
            </label>
            <input
              id={`${uid}-nome`}
              className={styles.entrada}
              autoComplete="cc-name"
              placeholder="Ana Ribeiro Costa"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              aria-invalid={erros.nome ? true : undefined}
              aria-describedby={erros.nome ? `${uid}-nome-erro` : undefined}
            />
            {erro('nome')}
          </div>
          <div className={styles.campo}>
            <label htmlFor={`${uid}-documento`} className={styles.rotulo}>
              Documento do titular
            </label>
            <div className={`${styles.documento} ${erros.documento ? styles.caixaComErro : ''}`}>
              <select
                className={styles.tipoDoDocumento}
                aria-label="Tipo de documento"
                value={tipoDoDocumento}
                onChange={(e) => {
                  const tipo = e.target.value as Documento;
                  setTipoDoDocumento(tipo);
                  setDocumento(mascararDocumento(tipo, documento));
                }}
              >
                <option value="CPF">CPF</option>
                <option value="CNPJ">CNPJ</option>
              </select>
              <input
                id={`${uid}-documento`}
                className={styles.entradaDoDocumento}
                inputMode="numeric"
                placeholder={tipoDoDocumento === 'CPF' ? '000.000.000-00' : '00.000.000/0000-00'}
                value={documento}
                onChange={(e) => setDocumento(mascararDocumento(tipoDoDocumento, e.target.value))}
                aria-invalid={erros.documento ? true : undefined}
                aria-describedby={erros.documento ? `${uid}-documento-erro` : undefined}
              />
            </div>
            {erro('documento')}
          </div>

          <fieldset className={styles.parcelas}>
            <legend className={styles.rotulo}>Parcelas</legend>
            {!parcelas ? (
              <p className={styles.nota}>Digite o número do cartão para ver as parcelas.</p>
            ) : !aVista ? (
              <p className={styles.nota}>O Mercado Pago não devolveu as parcelas deste cartão. Confira o número ou use outro cartão.</p>
            ) : (
              <>
                <div className={styles.grupos}>
                  {semJuros.length > 1
                    ? cartaoDoGrupo('semJuros', `Até ${semJuros.at(-1)!.vezes}x sem juros`, `${semJuros.at(-1)!.vezes}x de ${formatMoney(semJuros.at(-1)!.valorCentavos)}`)
                    : cartaoDoGrupo('semJuros', '1x à vista', formatMoney(aVista.totalCentavos))}
                  {comJuros.length > 0 && cartaoDoGrupo('comJuros', comJuros.length === 1 ? `${comJuros[0]!.vezes}x` : `${comJuros[0]!.vezes}x a ${comJuros.at(-1)!.vezes}x`, 'com juros do cartão')}
                </div>
                {grupo === 'semJuros' && semJuros.length > 1 && <div className={styles.sublista}>{semJuros.map(opcao)}</div>}
                {grupo === 'comJuros' && comJuros.length > 0 && <div className={styles.sublista}>{comJuros.map(opcao)}</div>}
              </>
            )}
          </fieldset>

          {botao && (
            <Button type="submit" loading={botao.carregando}>
              {botao.rotulo}
            </Button>
          )}
        </div>
      </div>
      <p className={styles.seguranca}>
        <Icon name="lock" size={16} /> Os dados do cartão vão direto para o Mercado Pago: a loja não os recebe.
      </p>
    </Conteudo>
  );
}

/**
 * O resumo abaixo da prévia: o que a pessoa vai pagar com a escolha atual, o valor no Pix (só no
 * checkout, RN-086) e a garantia de devolução até a impressão (RN-087).
 */
function Resumo({ escolhida, aVista, pix }: { escolhida?: Parcela; aVista?: Parcela; pix?: PropsDoFormularioDoCartao['pix'] }) {
  // O total do pedido já está no resumo ao lado: "Você paga" só aparece quando diz algo novo,
  // que é o valor da parcela e, com juros, o total com os juros do cartão.
  const parcelado = escolhida && aVista && escolhida.vezes > 1 ? escolhida : null;
  const juros = parcelado && aVista ? parcelado.totalCentavos - aVista.totalCentavos : 0;
  return (
    <section className={styles.resumo} aria-label="Resumo do pagamento">
      <div aria-live="polite">
        {parcelado && (
          <>
            <span className={styles.resumoRotulo}>Você paga</span>
            <p className={styles.resumoValor}>
              {`${parcelado.vezes}x de ${formatMoney(parcelado.valorCentavos)}${parcelado.semJuros ? ' sem juros' : ''}`}
              <span className={styles.resumoDetalhe}>
                {juros > 0
                  ? `Total ${formatMoney(parcelado.totalCentavos)}, com ${formatMoney(juros)} de juros do cartão`
                  : `Total ${formatMoney(parcelado.totalCentavos)}`}
              </span>
            </p>
          </>
        )}
      </div>
      {pix && (
        <p className={styles.resumoLinha}>
          No Pix sai por <strong>{formatMoney(pix.totalCentavos)}</strong> ({Number(pix.percentual).toLocaleString('pt-BR')}% de desconto) ·{' '}
          <button type="button" className={styles.linkDoPix} onClick={pix.aoEscolher}>
            Pagar com Pix
          </button>
        </p>
      )}
      <p className={styles.resumoLinha}>
        <Icon name="check" size={16} className={styles.resumoIcone} />
        Cancelamento com devolução total até a impressão começar.
      </p>
    </section>
  );
}
