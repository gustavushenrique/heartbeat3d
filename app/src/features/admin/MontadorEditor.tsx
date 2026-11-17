import { useId, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import {
  obterMontadorDoAdmin,
  salvarMontador,
  type AcabamentoDoAdmin,
  type CorDoAdmin,
  type EdicaoDoMontador,
  type FormatoDoAdmin,
  type MontadorDoAdmin,
} from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import { Button, Icon } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import styles from './MontadorEditor.module.css';

/** Frase como o formulário a edita: as linhas num texto só, uma por linha. */
interface FraseDoRascunho {
  /** Sem id, a frase é nova e ganha o slug ao salvar (RN-048). */
  id?: string;
  slug?: string;
  grupo: string;
  texto: string;
}

type Rascunho = Omit<EdicaoDoMontador, 'frases'> & { frases: FraseDoRascunho[] };

function rascunhoDe(m: MontadorDoAdmin): Rascunho {
  return {
    preco_base_centavos: m.preco_base_centavos,
    dias_producao: m.dias_producao,
    frase_propria: { ...m.frase_propria },
    padroes: { ...m.padroes },
    materiais: m.materiais.map((x) => ({ material: x.slug, rotulo: x.rotulo, dica: x.dica, acrescimo_centavos: x.acrescimo_centavos })),
    frases: m.frases.map((f) => ({ id: f.id, slug: f.slug, grupo: f.grupo, texto: f.linhas.join('\n') })),
  };
}

function edicaoDe(r: Rascunho): EdicaoDoMontador {
  return {
    ...r,
    // Linha em branco no meio do texto é só espaço de digitação, não uma linha da placa.
    frases: r.frases.map((f) => ({ ...(f.id ? { id: f.id } : {}), grupo: f.grupo, linhas: f.texto.split('\n').filter((l) => l.trim() !== '') })),
  };
}

/**
 * Erros do servidor pela chave do campo. O erro de uma linha da frase (frases[0].linhas[1]) vai
 * para o campo das linhas, que é um texto só, dizendo qual linha.
 */
function errosPorCampo(campos: Record<string, string[]>): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const [chave, mensagens] of Object.entries(campos)) {
    const linha = /^(frases\[\d+\]\.linhas)\[(\d+)\]$/.exec(chave);
    if (linha) erros[linha[1]!] ??= `Linha ${Number(linha[2]) + 1}: ${mensagens[0] ?? ''}`;
    else erros[chave] = mensagens[0] ?? '';
  }
  return erros;
}

interface Props {
  cores: CorDoAdmin[];
  formatos: FormatoDoAdmin[];
  acabamentos: AcabamentoDoAdmin[];
  /** Materiais que existem, para a lista do montador. */
  materiais: string[];
}

/**
 * Configuração do "Monte sua placa": uma linha só, salva inteira (PUT). O servidor confere os
 * padrões contra o cadastro (RN-043); aqui as listas só oferecem o que tem chance de passar.
 */
export function MontadorEditor(props: Props) {
  const q = useQuery({ queryKey: queryKeys.montadorDoAdmin, queryFn: ({ signal }) => obterMontadorDoAdmin(signal) });
  if (!q.data) {
    return q.isError ? (
      <p role="alert" className={styles.muted}>
        Não foi possível carregar o montador.
      </p>
    ) : (
      <p className={styles.muted}>Carregando…</p>
    );
  }
  return <Formulario {...props} inicial={q.data} />;
}

function Formulario({ cores, formatos, acabamentos, materiais, inicial }: Props & { inicial: MontadorDoAdmin }) {
  const qc = useQueryClient();
  const uid = useId();
  const [base, setBase] = useState(() => rascunhoDe(inicial));
  const [draft, setDraft] = useState(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);

  const save = useMutation({
    mutationFn: () => salvarMontador(edicaoDe(draft)),
    onSuccess: (salvo) => {
      const r = rascunhoDe(salvo);
      setBase(r);
      setDraft(r);
      setErrors({});
      notify.ok('Montador salvo.');
      // O "em uso" dos cadastros depende dos padrões, e a vitrine lê o montador: tudo recarrega.
      void qc.invalidateQueries({ queryKey: ['admin', 'personalizacao'] });
      void qc.invalidateQueries({ queryKey: ['catalogo'] });
    },
    onError: (err) => {
      if (err instanceof ApiError) setErrors(errosPorCampo(err.fieldErrors));
      notifyFromProblem(err, { title: 'Não deu para salvar.' });
    },
  });

  const set = (mudar: (r: Rascunho) => Rascunho) => setDraft((r) => mudar(r));
  const fid = (k: string) => `${uid}-${k}`;
  const p = draft.padroes;
  const nomeDoMaterial = (slug: string) => slug.toUpperCase();
  // RN-043: a cor padrão precisa existir e estar disponível no material padrão.
  const coresDoMaterial = cores.filter((c) => c.disponivel && c.materiais.includes(p.material));
  const frasesSalvas = draft.frases.filter((f) => f.slug);

  /** Campo com rótulo e o erro do servidor, pela chave que a API usa (padroes.formato…). */
  const campo = (chave: string, rotulo: string, controle: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode, dica?: string) => {
    const err = errors[chave];
    const describedBy = err ? `${fid(chave)}-err` : dica ? `${fid(chave)}-hint` : undefined;
    return (
      <div className={styles.field}>
        <label htmlFor={fid(chave)} className={styles.label}>
          {rotulo}
        </label>
        {controle({ id: fid(chave), 'aria-invalid': err ? true : undefined, 'aria-describedby': describedBy })}
        {err ? (
          <span id={`${fid(chave)}-err`} className={styles.err}>
            <Icon name="alert" size={14} />
            {err}
          </span>
        ) : (
          dica && (
            <span id={`${fid(chave)}-hint`} className={styles.hint}>
              {dica}
            </span>
          )
        )}
      </div>
    );
  };

  const numero = (valor: number, mudar: (n: number) => void, opcoes: { min?: number; max?: number } = {}) => (a: object) => (
    <input {...a} type="number" min={opcoes.min} max={opcoes.max} className={`${styles.input} ${styles.mono}`} value={valor} onChange={(e) => mudar(Number(e.target.value))} />
  );

  const dinheiro = (centavos: number, mudar: (n: number) => void) => (a: object) => (
    <span className={styles.moneyRow}>
      <span aria-hidden="true">R$</span>
      <input {...a} type="number" step="0.5" min={0} className={`${styles.input} ${styles.mono}`} value={centavos / 100} onChange={(e) => mudar(Math.round(Number(e.target.value || 0) * 100))} />
    </span>
  );

  const escolha = (valor: string, mudar: (v: string) => void, opcoes: { valor: string; nome: string }[]) => (a: object) => (
    <select {...a} className={styles.input} value={valor} onChange={(e) => mudar(e.target.value)}>
      {!opcoes.some((o) => o.valor === valor) && <option value={valor}>{valor ? `${valor} (indisponível)` : 'Escolha'}</option>}
      {opcoes.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.nome}
        </option>
      ))}
    </select>
  );

  const padrao = (k: keyof Rascunho['padroes']) => (v: string) => set((r) => ({ ...r, padroes: { ...r.padroes, [k]: v } }));
  const opcoesDeCor = coresDoMaterial.map((c) => ({ valor: c.slug, nome: c.nome }));

  return (
    <form
      className={styles.form}
      aria-label="Configuração do montador"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <fieldset className={styles.group}>
        <legend className={styles.legend}>Preço e prazo</legend>
        <div className={styles.grid}>
          {campo('preco_base_centavos', 'Preço base', dinheiro(draft.preco_base_centavos, (n) => set((r) => ({ ...r, preco_base_centavos: n }))), 'Antes dos acréscimos de formato, material e acabamento (RN-046).')}
          {campo('dias_producao', 'Dias de produção', numero(draft.dias_producao, (n) => set((r) => ({ ...r, dias_producao: n })), { min: 1, max: 60 }))}
          {campo(
            'frase_propria.max_linhas',
            'Frase própria: máx. de linhas',
            numero(draft.frase_propria.max_linhas, (n) => set((r) => ({ ...r, frase_propria: { ...r.frase_propria, max_linhas: n } })), { min: 1, max: 6 }),
          )}
          {campo(
            'frase_propria.max_caracteres',
            'Frase própria: máx. caracteres/linha',
            numero(draft.frase_propria.max_caracteres, (n) => set((r) => ({ ...r, frase_propria: { ...r.frase_propria, max_caracteres: n } })), { min: 4, max: 40 }),
            'Vale o menor entre este e o do formato (RN-044).',
          )}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={styles.legend}>O que já vem escolhido</legend>
        <div className={styles.grid}>
          {campo('padroes.formato', 'Formato', escolha(p.formato, padrao('formato'), formatos.filter((f) => f.disponivel).map((f) => ({ valor: f.slug, nome: f.nome }))))}
          {campo('padroes.acabamento', 'Acabamento', escolha(p.acabamento, padrao('acabamento'), acabamentos.filter((a) => a.disponivel).map((a) => ({ valor: a.slug, nome: a.nome }))))}
          {campo('padroes.material', 'Material', escolha(p.material, padrao('material'), draft.materiais.map((m) => ({ valor: m.material, nome: nomeDoMaterial(m.material) }))))}
          {campo('padroes.frase', 'Frase', escolha(p.frase, padrao('frase'), frasesSalvas.map((f) => ({ valor: f.slug!, nome: f.texto.split('\n').join(' / ') }))), 'Frase nova pode virar padrão depois de salva.')}
          {campo('padroes.cor_base', 'Cor da base', escolha(p.cor_base, padrao('cor_base'), opcoesDeCor), 'Só as cores disponíveis no material padrão (RN-043).')}
          {campo('padroes.cor_texto', 'Cor do texto', escolha(p.cor_texto, padrao('cor_texto'), opcoesDeCor))}
          {campo('padroes.cor_destaque', 'Cor da borda', escolha(p.cor_destaque, padrao('cor_destaque'), opcoesDeCor))}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={styles.legend}>Materiais oferecidos</legend>
        {errors.materiais && <p className={styles.err}>{errors.materiais}</p>}
        <ul className={styles.list}>
          {draft.materiais.map((m, i) => {
            const mudar = (parte: Partial<typeof m>) => set((r) => ({ ...r, materiais: r.materiais.map((x, j) => (j === i ? { ...x, ...parte } : x)) }));
            return (
              <li key={i} className={styles.row} aria-label={`Material ${nomeDoMaterial(m.material)}`}>
                {campo(`materiais[${i}].material`, 'Material', escolha(m.material, (v) => mudar({ material: v }), materiais.map((x) => ({ valor: x, nome: nomeDoMaterial(x) }))))}
                {campo(`materiais[${i}].rotulo`, 'Rótulo', (a) => <input {...a} className={styles.input} value={m.rotulo} onChange={(e) => mudar({ rotulo: e.target.value })} />)}
                {campo(`materiais[${i}].dica`, 'Dica', (a) => <input {...a} className={styles.input} value={m.dica} onChange={(e) => mudar({ dica: e.target.value })} />)}
                {campo(`materiais[${i}].acrescimo_centavos`, 'Acréscimo', dinheiro(m.acrescimo_centavos ?? 0, (n) => mudar({ acrescimo_centavos: n })))}
                <Button variant="ghost" size="sm" onClick={() => set((r) => ({ ...r, materiais: r.materiais.filter((_, j) => j !== i) }))}>
                  Remover<span className="visually-hidden"> {nomeDoMaterial(m.material)}</span>
                </Button>
              </li>
            );
          })}
        </ul>
        {materiais.some((x) => !draft.materiais.some((m) => m.material === x)) && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const livre = materiais.find((x) => !draft.materiais.some((m) => m.material === x))!;
              set((r) => ({ ...r, materiais: [...r.materiais, { material: livre, rotulo: '', dica: '', acrescimo_centavos: 0 }] }));
            }}
          >
            <Icon name="plus" size={16} /> Adicionar material
          </Button>
        )}
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={styles.legend}>Frases prontas</legend>
        <p className={styles.hint}>Uma linha da placa por linha do texto, até 6 linhas de 40 caracteres.</p>
        {errors.frases && <p className={styles.err}>{errors.frases}</p>}
        <ul className={styles.list}>
          {draft.frases.map((f, i) => {
            const mudar = (parte: Partial<FraseDoRascunho>) => set((r) => ({ ...r, frases: r.frases.map((x, j) => (j === i ? { ...x, ...parte } : x)) }));
            const titulo = f.texto.split('\n')[0] || 'Frase nova';
            return (
              <li key={f.id ?? `nova-${i}`} className={styles.row} aria-label={`Frase ${titulo}`}>
                {campo(`frases[${i}].grupo`, 'Grupo', (a) => <input {...a} className={styles.input} value={f.grupo} onChange={(e) => mudar({ grupo: e.target.value })} />)}
                {campo(`frases[${i}].linhas`, 'Linhas', (a) => <textarea {...a} rows={3} className={`${styles.input} ${styles.mono}`} value={f.texto} onChange={(e) => mudar({ texto: e.target.value })} />)}
                <Button variant="ghost" size="sm" onClick={() => set((r) => ({ ...r, frases: r.frases.filter((_, j) => j !== i) }))}>
                  Remover<span className="visually-hidden"> {titulo}</span>
                </Button>
              </li>
            );
          })}
        </ul>
        <Button variant="secondary" size="sm" onClick={() => set((r) => ({ ...r, frases: [...r.frases, { grupo: '', texto: '' }] }))}>
          <Icon name="plus" size={16} /> Adicionar frase
        </Button>
      </fieldset>

      <div className={styles.actions}>
        <Button type="submit" variant={dirty ? 'primary' : 'secondary'} disabled={!dirty} loading={save.isPending}>
          Salvar montador
        </Button>
        {dirty && (
          <Button
            variant="ghost"
            onClick={() => {
              setDraft(base);
              setErrors({});
            }}
          >
            Desfazer
          </Button>
        )}
      </div>
    </form>
  );
}
