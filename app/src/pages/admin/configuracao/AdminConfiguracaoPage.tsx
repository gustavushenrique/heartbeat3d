import { useEffect, useId, useState } from 'react';
import type { ConfiguracaoDeProducao, Embalagem, EmbalagemEntrada, Remetente } from '@/api/endpoints';
import { Button, Icon, Modal } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { useConfiguracaoDaLoja, useEmbalagens, useExcluirEmbalagem, useSalvarConfiguracao, useSalvarEmbalagem } from '@/features/admin/envio/consultas';
import { useConfiguracaoDeProducao, useSalvarConfiguracaoDeProducao } from '@/features/admin/producao/consultas';
import { Alert } from '@/features/admin/produtos/pecas';
import { errosDoServidor } from '@/features/admin/produtos/regras';
import { AdminHeader } from '@/layouts/AdminHeader';
import { UFS } from '@/lib/validators';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminConfiguracaoPage.module.css';

/**
 * A configuração da loja: o remetente das etiquetas (RN-176), as caixas de envio (RN-177) e a
 * capacidade e o prazo base da produção (RN-091).
 */
export function AdminConfiguracaoPage() {
  return (
    <main className={styles.page}>
      <AdminHeader eyebrow="gestão" title="Configurações da loja" lead="Quem envia os pacotes, as caixas que a loja usa e o ritmo da produção. A etiqueta do Melhor Envio sai com estes dados." />
      <FormularioDoRemetente />
      <ListaDeEmbalagens />
      <FormularioDeProducao />
    </main>
  );
}

const CAMPOS_DO_REMETENTE: { campo: keyof Remetente; rotulo: string; opcional?: boolean; dica?: string; tipo?: string }[] = [
  { campo: 'nome', rotulo: 'Nome de quem envia' },
  { campo: 'cpf', rotulo: 'CPF', dica: 'A loja começa como pessoa física: a etiqueta vai com declaração de conteúdo.' },
  { campo: 'telefone', rotulo: 'Telefone com DDD', tipo: 'tel' },
  { campo: 'email', rotulo: 'E-mail', tipo: 'email' },
  { campo: 'cep', rotulo: 'CEP', dica: 'É também a origem da cotação do frete.' },
  { campo: 'logradouro', rotulo: 'Rua' },
  { campo: 'numero', rotulo: 'Número' },
  { campo: 'complemento', rotulo: 'Complemento', opcional: true },
  { campo: 'bairro', rotulo: 'Bairro' },
  { campo: 'cidade', rotulo: 'Cidade' },
];

/** O remetente é salvo inteiro, e o servidor confere CPF, CEP e telefone (RN-176). */
function FormularioDoRemetente() {
  const uid = useId();
  const configuracao = useConfiguracaoDaLoja();
  const salvar = useSalvarConfiguracao();
  const [r, setR] = useState<Remetente | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  // O rascunho nasce do que o servidor tem, e o salvo volta para ele.
  useEffect(() => {
    if (configuracao.data) setR(configuracao.data.remetente);
  }, [configuracao.data]);

  if (!r) {
    return (
      <section className={styles.panel} aria-labelledby={`${uid}-titulo`}>
        <h2 id={`${uid}-titulo`} className={styles.h2}>
          Remetente da etiqueta
        </h2>
        <p className={styles.muted} role={configuracao.isError ? 'alert' : undefined}>
          {configuracao.isError ? 'Não foi possível carregar a configuração.' : 'Carregando…'}
        </p>
      </section>
    );
  }
  const aria = (nome: string) => ({
    id: `${uid}-${nome}`,
    'aria-invalid': erros[nome] ? true : undefined,
    'aria-describedby': erros[nome] ? `${uid}-${nome}-erro` : undefined,
  });
  const erro = (nome: string) =>
    erros[nome] && (
      <span id={`${uid}-${nome}-erro`} className={styles.err}>
        {erros[nome]}
      </span>
    );

  return (
    <section className={styles.panel} aria-labelledby={`${uid}-titulo`}>
      <form
        className={own.secao}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          salvar.mutate(r, {
            onSuccess: (salva) => {
              setErros({});
              setR(salva.remetente);
              notify.ok('Remetente salvo', { description: 'As próximas etiquetas saem com estes dados.' });
            },
            onError: (err) => {
              setErros(errosDoServidor(err));
              notifyFromProblem(err, { title: 'Não deu para salvar o remetente.' });
            },
          });
        }}
      >
        <h2 id={`${uid}-titulo`} className={styles.h2}>
          Remetente da etiqueta
        </h2>
        {!configuracao.data?.remetente_completo && (
          <Alert tone="warn">Enquanto o remetente não estiver completo, a etiqueta não é gerada, e a cotação do frete parte de um CEP provisório.</Alert>
        )}
        <div className={styles.grid2}>
          {CAMPOS_DO_REMETENTE.map(({ campo, rotulo, opcional, dica, tipo }) => (
            <div key={campo} className={styles.field}>
              <label htmlFor={`${uid}-${campo}`} className={styles.label}>
                {rotulo} {opcional && <span className={styles.optional}>(opcional)</span>}
              </label>
              <input type={tipo ?? 'text'} className={styles.input} value={r[campo]} onChange={(e) => setR({ ...r, [campo]: e.target.value })} {...aria(campo)} />
              {erro(campo) || (dica && <span className={styles.help}>{dica}</span>)}
            </div>
          ))}
          <div className={styles.field}>
            <label htmlFor={`${uid}-uf`} className={styles.label}>
              UF
            </label>
            <select className={styles.input} value={r.uf} onChange={(e) => setR({ ...r, uf: e.target.value })} {...aria('uf')}>
              <option value="">Escolha</option>
              {UFS.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </select>
            {erro('uf')}
          </div>
        </div>
        <div className={own.acoes}>
          <Button type="submit" loading={salvar.isPending}>
            Salvar remetente
          </Button>
        </div>
      </form>
    </section>
  );
}

/**
 * A capacidade e o prazo base (RN-091). O prazo base é o "[N] dias úteis" da home; o prazo atual da
 * vitrine soma a ele as peças na fila divididas pela capacidade. O servidor confere os limites.
 */
function FormularioDeProducao() {
  const uid = useId();
  const configuracao = useConfiguracaoDeProducao();
  const salvar = useSalvarConfiguracaoDeProducao();
  const [c, setC] = useState<ConfiguracaoDeProducao | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  useEffect(() => {
    if (configuracao.data) setC(configuracao.data);
  }, [configuracao.data]);

  const titulo = (
    <h2 id={`${uid}-titulo`} className={styles.h2}>
      Produção
    </h2>
  );
  if (!c) {
    return (
      <section className={styles.panel} aria-labelledby={`${uid}-titulo`}>
        {titulo}
        <p className={styles.muted} role={configuracao.isError ? 'alert' : undefined}>
          {configuracao.isError ? 'Não foi possível carregar a produção.' : 'Carregando…'}
        </p>
      </section>
    );
  }
  const numero = (campo: keyof ConfiguracaoDeProducao, rotulo: string, unidade: string, dica: string) => (
    <div className={styles.field}>
      <label htmlFor={`${uid}-${campo}`} className={styles.label}>
        {rotulo}
      </label>
      <span className={styles.affix}>
        <input
          id={`${uid}-${campo}`}
          type="number"
          min={1}
          step={1}
          className={`${styles.input} ${styles.mono}`}
          value={c[campo] || ''}
          onChange={(e) => setC({ ...c, [campo]: e.target.value === '' ? 0 : Math.max(0, Math.floor(Number(e.target.value))) })}
          aria-invalid={erros[campo] ? true : undefined}
          aria-describedby={`${uid}-${campo}-dica`}
        />
        <span>{unidade}</span>
      </span>
      <span id={`${uid}-${campo}-dica`} className={erros[campo] ? styles.err : styles.help}>
        {erros[campo] ?? dica}
      </span>
    </div>
  );

  return (
    <section className={styles.panel} aria-labelledby={`${uid}-titulo`}>
      <form
        className={own.secao}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          salvar.mutate(c, {
            onSuccess: (salva) => {
              setErros({});
              setC(salva);
              notify.ok('Produção salva', { description: `Prazo base de ${salva.prazo_base_dias} dias úteis, ${salva.pecas_por_dia} peças por dia.` });
            },
            onError: (err) => {
              setErros(errosDoServidor(err));
              notifyFromProblem(err, { title: 'Não deu para salvar a produção.' });
            },
          });
        }}
      >
        {titulo}
        <p className={styles.help}>O prazo que a loja mostra é o prazo base mais as peças na fila divididas pela capacidade, arredondado para cima.</p>
        <div className={styles.grid2}>
          {numero('pecas_por_dia', 'Capacidade', 'peças por dia', 'Quantas peças a impressora entrega num dia útil.')}
          {numero('prazo_base_dias', 'Prazo base', 'dias úteis', 'O prazo com a fila vazia. É o que a home promete.')}
        </div>
        <div className={own.acoes}>
          <Button type="submit" loading={salvar.isPending}>
            Salvar produção
          </Button>
        </div>
      </form>
    </section>
  );
}

const EMBALAGEM_VAZIA: EmbalagemEntrada = { nome: '', largura_mm: 0, altura_mm: 0, profundidade_mm: 0, peso_g: 0 };

/** As caixas que o admin escolhe ao gerar a etiqueta (RN-177). */
function ListaDeEmbalagens() {
  const uid = useId();
  const embalagens = useEmbalagens();
  const excluir = useExcluirEmbalagem();
  const [editando, setEditando] = useState<Embalagem | 'nova' | null>(null);
  const [excluindo, setExcluindo] = useState<Embalagem | null>(null);
  const lista = embalagens.data ?? [];

  return (
    <section className={`${styles.panel} ${own.secao}`} aria-labelledby={`${uid}-titulo`}>
      <div className={own.cabecalhoDaSecao}>
        <div>
          <h2 id={`${uid}-titulo`} className={styles.h2}>
            Embalagens
          </h2>
          <p className={styles.help}>Medidas internas e o peso da caixa vazia. Na etiqueta, o peso da caixa soma ao que você pesar.</p>
        </div>
        <Button variant="secondary" onClick={() => setEditando('nova')}>
          <Icon name="plus" size={18} /> Nova embalagem
        </Button>
      </div>
      {!embalagens.data ? (
        <p className={styles.muted} role={embalagens.isError ? 'alert' : undefined}>
          {embalagens.isError ? 'Não foi possível carregar as embalagens.' : 'Carregando…'}
        </p>
      ) : lista.length === 0 ? (
        <p className={styles.muted}>Nenhuma embalagem ainda. Cadastre as caixas que você usa para poder gerar etiquetas.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className="visually-hidden">Embalagens da loja, da menor para a maior</caption>
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Medidas internas (L × A × P)</th>
                <th scope="col" className={own.direita}>
                  Caixa vazia
                </th>
                <th scope="col">
                  <span className="visually-hidden">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.id}>
                  <td className={styles.rowTitle}>{e.nome}</td>
                  <td className={styles.mono}>
                    {e.largura_mm} × {e.altura_mm} × {e.profundidade_mm} mm
                  </td>
                  <td className={`${styles.mono} ${own.direita}`}>{e.peso_g} g</td>
                  <td>
                    <span className={own.acoesDaLinha}>
                      <button type="button" className={styles.iconBtn} onClick={() => setEditando(e)} aria-label={`Editar ${e.nome}`}>
                        <Icon name="pencil" size={18} />
                      </button>
                      <button type="button" className={styles.iconBtn} onClick={() => setExcluindo(e)} aria-label={`Excluir ${e.nome}`}>
                        <Icon name="x" size={18} />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editando && <DialogoDeEmbalagem embalagem={editando === 'nova' ? undefined : editando} onClose={() => setEditando(null)} />}
      {excluindo && (
        <Modal open onClose={() => setExcluindo(null)} title={`Excluir ${excluindo.nome}?`} description="Ela some da escolha na etiqueta. As etiquetas já geradas guardam a caixa usada e não mudam.">
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setExcluindo(null)}>
              Voltar
            </Button>
            <button
              type="button"
              className={styles.dangerBtn}
              disabled={excluir.isPending}
              onClick={() =>
                excluir.mutate(excluindo.id, {
                  onSuccess: () => {
                    notify.ok('Embalagem excluída', { description: excluindo.nome });
                    setExcluindo(null);
                  },
                  onError: (err) => notifyFromProblem(err, { title: 'Não deu para excluir a embalagem.' }),
                })
              }
            >
              Excluir
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function DialogoDeEmbalagem({ embalagem, onClose }: { embalagem?: Embalagem; onClose: () => void }) {
  const uid = useId();
  const salvar = useSalvarEmbalagem();
  const [e, setE] = useState<EmbalagemEntrada>(embalagem ? { nome: embalagem.nome, largura_mm: embalagem.largura_mm, altura_mm: embalagem.altura_mm, profundidade_mm: embalagem.profundidade_mm, peso_g: embalagem.peso_g } : EMBALAGEM_VAZIA);
  const [erros, setErros] = useState<Record<string, string>>({});
  const numero = (campo: Exclude<keyof EmbalagemEntrada, 'nome'>, rotulo: string, unidade: string) => (
    <div className={styles.field}>
      <label htmlFor={`${uid}-${campo}`} className={styles.label}>
        {rotulo}
      </label>
      <span className={styles.affix}>
        <input
          id={`${uid}-${campo}`}
          type="number"
          min={0}
          step={1}
          className={`${styles.input} ${styles.mono}`}
          value={e[campo] || ''}
          onChange={(ev) => setE({ ...e, [campo]: ev.target.value === '' ? 0 : Math.max(0, Math.floor(Number(ev.target.value))) })}
          aria-invalid={erros[campo] ? true : undefined}
          aria-describedby={erros[campo] ? `${uid}-${campo}-erro` : undefined}
        />
        <span>{unidade}</span>
      </span>
      {erros[campo] && (
        <span id={`${uid}-${campo}-erro`} className={styles.err}>
          {erros[campo]}
        </span>
      )}
    </div>
  );

  return (
    <Modal open onClose={onClose} title={embalagem ? `Editar ${embalagem.nome}` : 'Nova embalagem'} description="Meça por dentro: é o espaço que as peças ocupam.">
      <form
        className={own.secao}
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          salvar.mutate(
            { id: embalagem?.id, corpo: e },
            {
              onSuccess: (salva) => {
                notify.ok(embalagem ? 'Embalagem salva' : 'Embalagem cadastrada', { description: salva.nome });
                onClose();
              },
              onError: (err) => {
                setErros(errosDoServidor(err));
                notifyFromProblem(err, { title: 'Não deu para salvar a embalagem.' });
              },
            },
          );
        }}
      >
        <div className={styles.field}>
          <label htmlFor={`${uid}-nome`} className={styles.label}>
            Nome
          </label>
          <input
            id={`${uid}-nome`}
            className={styles.input}
            placeholder="Caixa P"
            value={e.nome}
            onChange={(ev) => setE({ ...e, nome: ev.target.value })}
            aria-invalid={erros.nome ? true : undefined}
            aria-describedby={erros.nome ? `${uid}-nome-erro` : undefined}
          />
          {erros.nome && (
            <span id={`${uid}-nome-erro`} className={styles.err}>
              {erros.nome}
            </span>
          )}
        </div>
        <div className={styles.grid3}>
          {numero('largura_mm', 'Largura', 'mm')}
          {numero('altura_mm', 'Altura', 'mm')}
          {numero('profundidade_mm', 'Profundidade', 'mm')}
        </div>
        {numero('peso_g', 'Peso da caixa vazia', 'g')}
        <div className={styles.dialogActions}>
          <Button variant="ghost" onClick={onClose}>
            Voltar
          </Button>
          <Button type="submit" loading={salvar.isPending}>
            {embalagem ? 'Salvar' : 'Cadastrar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
