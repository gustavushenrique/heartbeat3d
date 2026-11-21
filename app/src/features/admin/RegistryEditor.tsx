import { useId, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { Cadastro, UsoNoCatalogo } from '@/api/endpoints';
import { Badge, Button, Icon, Modal } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import styles from './RegistryEditor.module.css';

/**
 * Tipos de campo do cadastro. `cm` mostra centímetros e guarda milímetros, a unidade da API;
 * `cor` é a escolha de uma cor do cadastro, pelo slug.
 */
export type FieldType = 'text' | 'textarea' | 'hex' | 'number' | 'cm' | 'money' | 'checkbox' | 'materials' | 'cor';

export interface FieldDef<E> {
  key: keyof E & string;
  label: string;
  type: FieldType;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  /** Ocupa a linha inteira do formulário. */
  wide?: boolean;
}

/** O que todo item de cadastro tem: id, nome e onde é usado. Paleta não tem "disponível". */
export interface ItemDoCadastro {
  id: string;
  nome: string;
  uso: UsoNoCatalogo;
}

/** Edição com nome e, quando o cadastro tem, a disponibilidade. */
type EdicaoBase = { nome: string; disponivel?: boolean };

interface Props<Item extends ItemDoCadastro, Edicao extends EdicaoBase> {
  cadastro: Cadastro<Item, Edicao>;
  /** Chave da lista no TanStack Query, recarregada depois de cada escrita. */
  chave: readonly unknown[];
  /** Nome da coisa no singular, para os textos ("cor", "formato"…). */
  noun: string;
  /** "Nova cor", "Novo formato"… */
  newLabel: string;
  items: Item[];
  fields: FieldDef<Edicao>[];
  empty: Edicao;
  /** O item como a edição o manda de volta (sem id, slug e uso). */
  paraEdicao: (item: Item) => Edicao;
  /** Prévia do rascunho; o item salvo vem junto para o que só ele tem, como o slug. */
  preview: (draft: Edicao, item?: Item) => ReactNode;
  /** Materiais que existem, para o campo "Tenho em". */
  materiais?: string[];
  /** Cores do cadastro, para os campos de cor da paleta. */
  cores?: { slug: string; nome: string }[];
}

/** Onde o item é usado, em uma frase, para o card e o aviso antes de desativar (RN-041). */
/**
 * Os produtos e kits que usam o item, pelo nome, cada um com link para o editor dele: a pessoa
 * abre, tira o item de lá e volta para excluir. A lista vem do servidor, que é quem recusa a
 * exclusão (RN-041, RN-049).
 */
function EmUso({ uso, onAbrir }: { uso: UsoNoCatalogo; onAbrir: () => void }) {
  const grupos = [
    { titulo: 'Produtos', itens: uso.produtos_em_uso, rota: '/admin/produtos' },
    { titulo: 'Kits', itens: uso.kits_em_uso, rota: '/admin/kits' },
  ].filter((g) => g.itens.length > 0);
  if (!grupos.length) return null;
  return (
    <div className={styles.emUso}>
      {grupos.map((g) => (
        <section key={g.titulo} aria-label={g.titulo}>
          <h3 className={styles.emUsoTitulo}>{g.titulo}</h3>
          <ul className={styles.emUsoLista}>
            {g.itens.map((i) => (
              <li key={i.id}>
                <Link to={`${g.rota}/${i.id}`} onClick={onAbrir}>
                  {i.titulo}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function textoDoUso(uso: UsoNoCatalogo): string | undefined {
  const partes: string[] = [];
  if (uso.paletas.length) partes.push(`nas paletas ${uso.paletas.join(', ')}`);
  if (uso.produtos) partes.push(`em ${uso.produtos} produto${uso.produtos === 1 ? '' : 's'}`);
  if (uso.kits) partes.push(`em ${uso.kits} kit${uso.kits === 1 ? '' : 's'}`);
  if (uso.montador) partes.push('como padrão do montador');
  return partes.length ? `Em uso ${partes.join(', ')}.` : undefined;
}

/** Editor de cadastro do admin: um card por item, salvar só quando mudou, excluir por um diálogo. */
export function RegistryEditor<Item extends ItemDoCadastro, Edicao extends EdicaoBase>(props: Props<Item, Edicao>) {
  const [adding, setAdding] = useState(false);
  const { items, noun } = props;
  return (
    <div className={styles.grid}>
      {items.map((it) => (
        <ItemCard key={it.id} {...props} item={it} />
      ))}
      {adding ? (
        <ItemCard {...props} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className={styles.add} onClick={() => setAdding(true)}>
          <Icon name="plus" size={20} />
          Adicionar {noun}
        </button>
      )}
    </div>
  );
}

function ItemCard<Item extends ItemDoCadastro, Edicao extends EdicaoBase>({
  cadastro,
  chave,
  newLabel,
  item,
  fields,
  empty,
  paraEdicao,
  preview,
  materiais = [],
  cores = [],
  onDone,
}: Props<Item, Edicao> & { item?: Item; onDone?: () => void }) {
  const isNew = !item;
  const qc = useQueryClient();
  const uid = useId();
  const inicial = item ? paraEdicao(item) : empty;
  const [draft, setDraft] = useState<Edicao>(inicial);
  const [base, setBase] = useState<Edicao>(inicial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [excluindo, setExcluindo] = useState(false);
  const dirty = isNew || JSON.stringify(draft) !== JSON.stringify(base);
  const used = item ? textoDoUso(item.uso) : undefined;
  const temDisponivel = 'disponivel' in draft;
  const turningOff = !isNew && base.disponivel && !draft.disponivel && used;

  // A loja muda na hora: o cadastro e a vitrine (cores, paletas, montador, produtos) são
  // recarregados depois de cada escrita.
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: chave });
    void qc.invalidateQueries({ queryKey: ['catalogo'] });
  };

  const onError = (err: Error) => {
    if (err instanceof ApiError) setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])));
    notifyFromProblem(err, { title: 'Não deu para salvar.' });
  };

  const save = useMutation({
    mutationFn: () => (item ? cadastro.atualizar(item.id, draft) : cadastro.criar(draft)),
    onSuccess: (saved) => {
      setErrors({});
      if (isNew) notify.created(`Cadastrado: ${saved.nome}.`);
      else notify.ok(`Salvo: ${saved.nome}.`);
      if (isNew) onDone?.();
      else {
        setBase(paraEdicao(saved));
        setDraft(paraEdicao(saved));
      }
      refresh();
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: () => cadastro.excluir(item!.id),
    onSuccess: () => {
      notify.ok(`Excluído: ${item!.nome}.`);
      refresh();
    },
    onError: (err) => {
      setExcluindo(false);
      // O diálogo já barra o item em uso, mas o servidor decide (RN-150): se alguém passou a usar
      // o item depois que a lista carregou, o 409 chega aqui com onde e o que fazer (RN-041).
      notifyFromProblem(err, { title: 'Não deu para excluir.' });
    },
  });

  // A saída para o item em uso (RN-041): tira da loja sem apagar. Salva só a disponibilidade, a
  // partir do que já está salvo, para não levar junto edições do card ainda não salvas.
  const desativar = useMutation({
    mutationFn: () => cadastro.atualizar(item!.id, { ...base, disponivel: false }),
    onSuccess: (saved) => {
      setExcluindo(false);
      notify.ok(`Indisponível: ${saved.nome}.`);
      setBase(paraEdicao(saved));
      setDraft((d) => ({ ...d, disponivel: false }));
      refresh();
    },
    onError: (err) => {
      setExcluindo(false);
      onError(err);
    },
  });

  const set = <K extends keyof Edicao>(k: K, v: Edicao[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const fid = (k: string) => `${uid}-${k}`;

  return (
    <article className={[styles.card, temDisponivel && !draft.disponivel && styles.off, isNew && styles.new].filter(Boolean).join(' ')} aria-label={isNew ? newLabel : base.nome}>
      <div className={styles.preview}>{preview(draft, item)}</div>

      <div className={styles.head}>
        <h3 className={styles.name}>{draft.nome || newLabel}</h3>
        {temDisponivel &&
          (draft.disponivel ? (
            <Badge tone="verde" icon="check">
              Disponível
            </Badge>
          ) : (
            <Badge tone="neutral" icon="x">
              Indisponível
            </Badge>
          ))}
      </div>
      <p className={styles.usage} title={used || undefined}>
        {used}
      </p>

      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        noValidate
      >
        {fields.map((f) => {
          const v = draft[f.key] as unknown;
          const err = errors[f.key];
          const describedBy = err ? `${fid(f.key)}-err` : f.hint ? `${fid(f.key)}-hint` : undefined;
          return (
            <div key={f.key} className={[styles.field, f.wide && styles.wide, f.type === 'checkbox' && styles.checkField].filter(Boolean).join(' ')}>
              {f.type === 'checkbox' ? (
                <label className={styles.check}>
                  <input type="checkbox" checked={!!v} onChange={(e) => set(f.key, e.target.checked as Edicao[typeof f.key])} aria-describedby={describedBy} />
                  {f.label}
                </label>
              ) : f.type === 'materials' ? (
                <fieldset className={styles.materials} aria-describedby={describedBy}>
                  <legend className={styles.label}>{f.label}</legend>
                  {materiais.map((m) => {
                    const list = (v as string[]) ?? [];
                    return (
                      <label key={m} className={styles.check}>
                        <input
                          type="checkbox"
                          checked={list.includes(m)}
                          onChange={(e) => set(f.key, (e.target.checked ? [...list, m] : list.filter((x) => x !== m)) as Edicao[typeof f.key])}
                        />
                        {m.toUpperCase()}
                      </label>
                    );
                  })}
                </fieldset>
              ) : (
                <>
                  <label htmlFor={fid(f.key)} className={styles.label}>
                    {f.label}
                  </label>
                  {f.type === 'hex' ? (
                    <span className={styles.hexRow}>
                      <input
                        type="color"
                        value={/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : '#000000'}
                        onChange={(e) => set(f.key, e.target.value as Edicao[typeof f.key])}
                        aria-label={`Escolher ${f.label.toLowerCase()} no seletor`}
                        className={styles.picker}
                      />
                      <input
                        id={fid(f.key)}
                        className={`${styles.input} ${styles.mono}`}
                        value={String(v ?? '')}
                        onChange={(e) => set(f.key, e.target.value.trim() as Edicao[typeof f.key])}
                        placeholder="#rrggbb"
                        maxLength={7}
                        aria-invalid={err ? true : undefined}
                        aria-describedby={describedBy}
                      />
                    </span>
                  ) : f.type === 'textarea' ? (
                    <textarea
                      id={fid(f.key)}
                      className={styles.input}
                      rows={2}
                      value={String(v ?? '')}
                      onChange={(e) => set(f.key, e.target.value as Edicao[typeof f.key])}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={describedBy}
                    />
                  ) : f.type === 'cor' ? (
                    <select
                      id={fid(f.key)}
                      className={styles.input}
                      value={String(v ?? '')}
                      onChange={(e) => set(f.key, e.target.value as Edicao[typeof f.key])}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={describedBy}
                    >
                      <option value="">Escolha</option>
                      {cores.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  ) : f.type === 'cm' ? (
                    <input
                      id={fid(f.key)}
                      type="number"
                      min={f.min}
                      max={f.max}
                      step={f.step ?? 0.5}
                      className={`${styles.input} ${styles.mono}`}
                      value={((v as number) ?? 0) / 10}
                      onChange={(e) => set(f.key, Math.round(Number(e.target.value || 0) * 10) as Edicao[typeof f.key])}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={describedBy}
                    />
                  ) : f.type === 'money' ? (
                    <span className={styles.moneyRow}>
                      <span aria-hidden="true">R$</span>
                      <input
                        id={fid(f.key)}
                        type="number"
                        step="0.5"
                        className={`${styles.input} ${styles.mono}`}
                        value={((v as number) ?? 0) / 100}
                        onChange={(e) => set(f.key, Math.round(Number(e.target.value || 0) * 100) as Edicao[typeof f.key])}
                        aria-invalid={err ? true : undefined}
                        aria-describedby={describedBy}
                      />
                    </span>
                  ) : (
                    <input
                      id={fid(f.key)}
                      type={f.type === 'number' ? 'number' : 'text'}
                      min={f.min}
                      max={f.max}
                      step={f.step}
                      className={`${styles.input} ${f.type === 'number' ? styles.mono : ''}`}
                      value={String(v ?? '')}
                      onChange={(e) => set(f.key, (f.type === 'number' ? Number(e.target.value) : e.target.value) as Edicao[typeof f.key])}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={describedBy}
                    />
                  )}
                </>
              )}
              {err ? (
                <span id={`${fid(f.key)}-err`} className={styles.err}>
                  <Icon name="alert" size={14} />
                  {err}
                </span>
              ) : (
                f.hint && (
                  <span id={`${fid(f.key)}-hint`} className={styles.hint}>
                    {f.hint}
                  </span>
                )
              )}
            </div>
          );
        })}

        {turningOff && (
          <p className={styles.warn} role="status">
            <Icon name="info" size={16} />
            Ao salvar, isto some da loja. {used}
          </p>
        )}

        <div className={styles.actions}>
          <Button type="submit" variant={dirty ? 'primary' : 'secondary'} size="sm" disabled={!dirty} loading={save.isPending}>
            {isNew ? 'Adicionar' : 'Salvar'}
          </Button>
          {isNew ? (
            <Button variant="ghost" size="sm" onClick={onDone}>
              Cancelar
            </Button>
          ) : (
            <>
              {dirty && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDraft(base);
                    setErrors({});
                  }}
                >
                  Desfazer
                </Button>
              )}
              <span className={styles.spacer} />
              {/* O botão de perigo do sistema: vermelho, como todo excluir do admin. */}
              <button type="button" onClick={() => setExcluindo(true)} className={styles.excluir}>
                Excluir<span className="visually-hidden"> {item!.nome}</span>
              </button>
            </>
          )}
        </div>
      </form>

      {item && (
        <Modal
          open={excluindo}
          onClose={() => setExcluindo(false)}
          title={used ? `Não dá para excluir ${base.nome}` : `Excluir ${base.nome}?`}
          description={used ?? `Sai do cadastro e da loja. Pedidos já feitos não mudam.`}
        >
          {used ? (
            <>
              <p className={styles.dialogText}>
                Para excluir, tire primeiro desses lugares.
                {temDisponivel && base.disponivel && ` Se a ideia é só tirar da loja, marque como indisponível: some da vitrine e continua nos pedidos já feitos.`}
              </p>
              <EmUso uso={item.uso} onAbrir={() => setExcluindo(false)} />
              <div className={styles.dialogActions}>
                <Button variant="ghost" onClick={() => setExcluindo(false)}>
                  Entendi
                </Button>
                {temDisponivel && base.disponivel && (
                  <Button onClick={() => desativar.mutate()} loading={desativar.isPending} data-autofocus>
                    Marcar como indisponível
                  </Button>
                )}
              </div>
            </>
          ) : (
            <div className={styles.dialogActions}>
              <Button variant="ghost" onClick={() => setExcluindo(false)} data-autofocus>
                Cancelar
              </Button>
              <Button variant="secondary" onClick={() => remove.mutate()} loading={remove.isPending} className={styles.danger}>
                Excluir
              </Button>
            </div>
          )}
        </Modal>
      )}
    </article>
  );
}

