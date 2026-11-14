import { useId, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { createRegistryItem, deleteRegistryItem, updateRegistryItem, type RegistryKind } from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import { Badge, Button, Icon } from '@/components/ds';
import { toast } from '@/features/toast/toast';
import styles from './RegistryEditor.module.css';

export type FieldType = 'text' | 'textarea' | 'hex' | 'number' | 'money' | 'checkbox' | 'materials';

export interface FieldDef<T> {
  key: keyof T & string;
  label: string;
  type: FieldType;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  /** Ocupa a linha inteira do formulário. */
  wide?: boolean;
}

interface Props<T extends { id?: string; name: string; available: boolean }> {
  kind: RegistryKind;
  /** Nome da coisa no singular, para os textos ("cor", "formato"…). */
  noun: string;
  /** "Nova cor", "Novo formato"… */
  newLabel: string;
  items: T[];
  fields: FieldDef<T>[];
  empty: T;
  preview: (draft: T) => ReactNode;
  /** Texto de uso (ex.: "Usada nas paletas…") e aviso ao desativar. */
  usage?: (item: T) => string | undefined;
}

/** Editor de cadastro do admin: um card por item, salvar só quando mudou, excluir com confirmação. */
export function RegistryEditor<T extends { id?: string; name: string; available: boolean }>({ kind, noun, newLabel, items, fields, empty, preview, usage }: Props<T>) {
  const [adding, setAdding] = useState(false);
  return (
    <div className={styles.grid}>
      {items.map((it) => (
        <ItemCard key={it.id} kind={kind} newLabel={newLabel} item={it} fields={fields} preview={preview} usage={usage} />
      ))}
      {adding ? (
        <ItemCard kind={kind} newLabel={newLabel} item={empty} fields={fields} preview={preview} isNew onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className={styles.add} onClick={() => setAdding(true)}>
          <Icon name="plus" size={20} />
          Adicionar {noun}
        </button>
      )}
    </div>
  );
}

function ItemCard<T extends { id?: string; name: string; available: boolean }>({
  kind,
  newLabel,
  item,
  fields,
  preview,
  usage,
  isNew,
  onDone,
}: {
  kind: RegistryKind;
  newLabel: string;
  item: T;
  fields: FieldDef<T>[];
  preview: (draft: T) => ReactNode;
  usage?: (item: T) => string | undefined;
  isNew?: boolean;
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const uid = useId();
  const [draft, setDraft] = useState<T>(item);
  const [base, setBase] = useState<T>(item);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = isNew || JSON.stringify(draft) !== JSON.stringify(base);
  const used = usage?.(base);
  const turningOff = !isNew && base.available && !draft.available && used;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.registry(kind) });
    void qc.invalidateQueries({ queryKey: queryKeys.filaments });
    void qc.invalidateQueries({ queryKey: queryKeys.palettes });
    void qc.invalidateQueries({ queryKey: queryKeys.builder });
  };

  const onError = (err: Error) => {
    if (err instanceof ApiError) {
      setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])));
      toast({ tone: 'error', title: err.problem.title, detail: err.message });
    } else toast({ tone: 'error', title: 'Não deu para salvar.', detail: err.message });
  };

  const save = useMutation({
    mutationFn: () => {
      const { id, ...body } = draft as T & { aspectRatio?: number };
      delete (body as { aspectRatio?: number }).aspectRatio;
      return isNew ? createRegistryItem(kind, body as never) : updateRegistryItem(kind, id!, body as never);
    },
    onSuccess: (saved) => {
      setErrors({});
      toast({ tone: 'success', title: isNew ? `Cadastrado: ${saved.name}.` : `Salvo: ${saved.name}.` });
      if (isNew) onDone?.();
      else {
        setBase(saved as unknown as T);
        setDraft(saved as unknown as T);
      }
      refresh();
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: () => deleteRegistryItem(kind, item.id!),
    onSuccess: () => {
      toast({ tone: 'success', title: `Excluído: ${item.name}.` });
      refresh();
    },
    onError: (err) => {
      setConfirmDelete(false);
      onError(err);
    },
  });

  const set = <K extends keyof T>(k: K, v: T[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const fid = (k: string) => `${uid}-${k}`;

  return (
    <article className={[styles.card, !draft.available && styles.off, isNew && styles.new].filter(Boolean).join(' ')} aria-label={isNew ? newLabel : draft.name}>
      <div className={styles.preview}>{preview(draft)}</div>

      <div className={styles.head}>
        <h3 className={styles.name}>{draft.name || newLabel}</h3>
        {draft.available ? (
          <Badge tone="verde" icon="check">
            Disponível
          </Badge>
        ) : (
          <Badge tone="neutral" icon="x">
            Indisponível
          </Badge>
        )}
      </div>
      {used && <p className={styles.usage}>{used}</p>}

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
                  <input type="checkbox" checked={!!v} onChange={(e) => set(f.key, e.target.checked as T[typeof f.key])} aria-describedby={describedBy} />
                  {f.label}
                </label>
              ) : f.type === 'materials' ? (
                <fieldset className={styles.materials} aria-describedby={describedBy}>
                  <legend className={styles.label}>{f.label}</legend>
                  {(['pla', 'petg'] as const).map((m) => {
                    const list = (v as string[]) ?? [];
                    return (
                      <label key={m} className={styles.check}>
                        <input
                          type="checkbox"
                          checked={list.includes(m)}
                          onChange={(e) => set(f.key, (e.target.checked ? [...list, m] : list.filter((x) => x !== m)) as T[typeof f.key])}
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
                        onChange={(e) => set(f.key, e.target.value as T[typeof f.key])}
                        aria-label={`Escolher ${f.label.toLowerCase()} no seletor`}
                        className={styles.picker}
                      />
                      <input
                        id={fid(f.key)}
                        className={`${styles.input} ${styles.mono}`}
                        value={String(v ?? '')}
                        onChange={(e) => set(f.key, e.target.value.trim() as T[typeof f.key])}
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
                      onChange={(e) => set(f.key, e.target.value as T[typeof f.key])}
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
                        onChange={(e) => set(f.key, Math.round(Number(e.target.value || 0) * 100) as T[typeof f.key])}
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
                      onChange={(e) => set(f.key, (f.type === 'number' ? Number(e.target.value) : e.target.value) as T[typeof f.key])}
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
              {confirmDelete ? (
                <>
                  <Button variant="secondary" size="sm" onClick={() => remove.mutate()} loading={remove.isPending} className={styles.danger}>
                    Confirmar exclusão
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                    Manter
                  </Button>
                </>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} className={styles.deleteBtn}>
                  Excluir<span className="visually-hidden"> {item.name}</span>
                </Button>
              )}
            </>
          )}
        </div>
      </form>
    </article>
  );
}

