import { useId, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { excluirKit, listarKitsDoAdmin, type KitDoAdmin, type StatusDoCadastro } from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import { Badge, Button, ButtonLink, ChipButton, ChipGroup, Icon, MenuDeAcoes, Modal, type ItemDoMenu } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { useRecarregarCatalogo } from '@/features/admin/produtos/mutacoes';
import { formatMoney, plural } from '@/lib/format';
import { AdminHeader } from '@/layouts/AdminHeader';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminKitsPage.module.css';

const CHAVES = ['busca', 'status', 'loja'] as const;
type Chave = (typeof CHAVES)[number];
type Filtro = Partial<Record<Chave, string>>;

const STATUS: { valor?: StatusDoCadastro; rotulo: string }[] = [
  { rotulo: 'Todos' },
  { valor: 'RASCUNHO', rotulo: 'Rascunho' },
  { valor: 'ATIVO', rotulo: 'Ativo' },
  { valor: 'INATIVO', rotulo: 'Inativo' },
];
const NOME_DO_STATUS: Record<StatusDoCadastro, string> = { RASCUNHO: 'Rascunho', ATIVO: 'Ativo', INATIVO: 'Inativo' };

/** Os filtros vivem na query string, como em Produtos e Cupons: o link pode ser compartilhado e o voltar funciona. */
function useFiltro(): [Filtro, (m: Filtro) => void] {
  const [params, setParams] = useSearchParams();
  const filtro = Object.fromEntries(CHAVES.map((k) => [k, params.get(k) || undefined])) as Filtro;
  const mudar = (mudanca: Filtro) =>
    setParams(
      (atual) => {
        const proximo = new URLSearchParams(atual);
        for (const [k, v] of Object.entries(mudanca)) {
          if (v) proximo.set(k, v);
          else proximo.delete(k);
        }
        return proximo;
      },
      { replace: 'busca' in mudanca },
    );
  return [filtro, mudar];
}

/** Busca e "na loja"; o status fica à parte, porque os chips contam sem ele. */
function filtrarKits(kits: KitDoAdmin[], f: Filtro): KitDoAdmin[] {
  const busca = f.busca?.trim().toLowerCase();
  return kits.filter(
    (k) =>
      (!busca || `${k.titulo} ${k.chamada}`.toLowerCase().includes(busca)) &&
      (!f.loja || (f.loja === 'sim' ? k.na_loja : !k.na_loja)),
  );
}

export function AdminKitsPage() {
  const [filtro, mudar] = useFiltro();
  const kits = useQuery({ queryKey: queryKeys.kitsDoAdmin, queryFn: ({ signal }) => listarKitsDoAdmin(signal) });
  const [excluindo, setExcluindo] = useState<KitDoAdmin | null>(null);
  const semStatus = filtrarKits(kits.data ?? [], filtro);
  const itens = filtro.status ? semStatus.filter((k) => k.status === filtro.status) : semStatus;
  const total = kits.data?.length ?? 0;

  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="cadastro"
        title="Kits"
        lead="De 2 a 6 itens, uma paleta para o kit inteiro e preço próprio, menor que a soma avulsa (RN-050). Item oculto, inativo ou em breve tira o kit da loja."
      >
        {total > 0 && (
          <ButtonLink to="/admin/kits/novo">
            <Icon name="plus" size={18} /> Novo kit
          </ButtonLink>
        )}
      </AdminHeader>

      {!kits.data ? (
        <p className={styles.muted} role={kits.isError ? 'alert' : undefined}>
          {kits.isError ? 'Não foi possível carregar os kits.' : 'Carregando…'}
        </p>
      ) : total === 0 ? (
        <section className={styles.empty} aria-labelledby="vazio">
          <h2 id="vazio" className={styles.emptyTitle}>
            kits.length === 0
          </h2>
          <p className={styles.muted}>Nenhum kit cadastrado ainda. Junte de 2 a 6 produtos numa paleta só, com preço menor que a soma avulsa.</p>
          <ButtonLink to="/admin/kits/novo">Montar o primeiro kit</ButtonLink>
        </section>
      ) : (
        <>
          <Filtros filtro={filtro} mudar={mudar} kits={semStatus} />
          {itens.length === 0 ? (
            <section className={styles.empty} aria-labelledby="sem-resultado">
              <p className={styles.help}>0 de {plural(total, 'kit', 'kits')}</p>
              <h2 id="sem-resultado" className={styles.emptyTitle}>
                404: nenhum kit com esses filtros
              </h2>
              <p className={styles.muted}>Nenhum kit combina com todos os filtros ativos. Tire um filtro ou procure por outra palavra.</p>
              <Button variant="secondary" onClick={() => mudar(Object.fromEntries(CHAVES.map((k) => [k, undefined])))}>
                Limpar filtros
              </Button>
            </section>
          ) : (
            <>
              <p className={styles.help} role="status">
                Mostrando {itens.length} de {total}, na ordem da vitrine. Preço avulso e economia vêm da API.
              </p>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <caption className="visually-hidden">Kits do cadastro</caption>
                  <thead>
                    <tr>
                      <th scope="col">Kit</th>
                      <th scope="col">Itens</th>
                      <th scope="col">Preço</th>
                      <th scope="col">Estado</th>
                      <th scope="col">
                        <span className="visually-hidden">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((k) => (
                      <tr key={k.id}>
                        <td>
                          {k.chamada && <span className={styles.eyebrow}>{k.chamada}</span>}
                          {k.chamada && <br />}
                          <Link to={`/admin/kits/${k.id}`} className={styles.rowTitle}>
                            {k.titulo}
                          </Link>
                        </td>
                        <td>
                          {plural(k.itens.length, 'item', 'itens')}
                          <br />
                          <span className={`${styles.help} ${own.pecas}`}>{k.itens.map((i) => (i.quantidade > 1 ? `${i.quantidade}× ${i.produto_titulo}` : i.produto_titulo)).join(' · ')}</span>
                        </td>
                        <td>
                          <span className={styles.mono}>{formatMoney(k.preco_centavos)}</span>
                          <br />
                          <span className={styles.help}>
                            avulso {formatMoney(k.preco_avulso_centavos)} · economia {formatMoney(k.economia_centavos)}
                          </span>
                        </td>
                        <td>
                          <span className={styles.badges}>
                            <Badge tone={k.status === 'ATIVO' ? 'marinho' : 'neutral'}>{NOME_DO_STATUS[k.status]}</Badge>
                            {k.status === 'ATIVO' && !k.na_loja && <Badge tone="warn">Fora da loja</Badge>}
                            {k.status === 'ATIVO' && k.na_loja && !k.visivel && <Badge tone="neutral">Oculto</Badge>}
                          </span>
                          {k.status === 'ATIVO' && !k.na_loja && k.motivo_fora_da_loja && (
                            <>
                              <br />
                              <span className={styles.help}>{k.motivo_fora_da_loja}</span>
                            </>
                          )}
                        </td>
                        <td>
                          <AcoesDaLinha kit={k} onExcluir={() => setExcluindo(k)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {excluindo && <DialogoDeExclusao kit={excluindo} onClose={() => setExcluindo(null)} />}
    </main>
  );
}

function Filtros({ filtro, mudar, kits }: { filtro: Filtro; mudar: (m: Filtro) => void; kits: KitDoAdmin[] }) {
  const id = useId();
  // Os chips contam dentro da busca e do "na loja", para o número bater com o que a tabela mostra.
  const conta = (s?: StatusDoCadastro) => (s ? kits.filter((k) => k.status === s).length : kits.length);
  return (
    <section className={styles.panel} aria-label="Filtros">
      <div className={own.filtros}>
        <div className={`${styles.field} ${own.busca}`}>
          <label htmlFor={`${id}-busca`} className={styles.label}>
            Buscar kit
          </label>
          <input
            id={`${id}-busca`}
            type="search"
            className={styles.input}
            placeholder="Título ou chamada"
            value={filtro.busca ?? ''}
            onChange={(e) => mudar({ busca: e.target.value || undefined })}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor={`${id}-loja`} className={styles.label}>
            Na loja
          </label>
          <select id={`${id}-loja`} className={styles.input} value={filtro.loja ?? ''} onChange={(e) => mudar({ loja: e.target.value || undefined })}>
            <option value="">Todos</option>
            <option value="sim">Na loja</option>
            <option value="nao">Fora da loja</option>
          </select>
        </div>
      </div>
      <ChipGroup label="Status">
        {STATUS.map((s) => (
          <ChipButton key={s.rotulo} active={filtro.status === s.valor} onClick={() => mudar({ status: s.valor })}>
            {s.rotulo} <span className={own.count}>{conta(s.valor)}</span>
          </ChipButton>
        ))}
      </ChipGroup>
    </section>
  );
}

/** "Editar" e o menu "⋯": ver o kit na loja (quando ele está lá) e excluir. */
function AcoesDaLinha({ kit, onExcluir }: { kit: KitDoAdmin; onExcluir: () => void }) {
  const itens: ItemDoMenu[] = [
    ...(kit.na_loja ? [{ rotulo: 'Ver na loja', onSelect: () => window.open(`/kit/${kit.slug}`, '_blank', 'noopener') }] : []),
    { rotulo: 'Excluir…', onSelect: onExcluir, perigo: true, separadorAntes: kit.na_loja },
  ];
  return (
    <span className={own.acoes}>
      <Link to={`/admin/kits/${kit.id}`} className={own.editar}>
        Editar<span className="visually-hidden"> {kit.titulo}</span>
      </Link>
      <MenuDeAcoes rotulo={`Mais ações para ${kit.titulo}`} titulo={`Ações de ${kit.titulo}`} itens={itens} />
    </span>
  );
}

function DialogoDeExclusao({ kit, onClose }: { kit: KitDoAdmin; onClose: () => void }) {
  const recarregar = useRecarregarCatalogo();
  const remover = useMutation({
    mutationFn: () => excluirKit(kit.id),
    onSuccess: () => {
      notify.ok('Kit excluído', { description: kit.titulo });
      recarregar();
      onClose();
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para excluir o kit.' }),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={`Excluir “${kit.titulo}”?`}
      description="O kit sai do cadastro e da loja. Os produtos dele não mudam, e pedidos já feitos guardam a composição do kit (RN-052)."
    >
      <div className={styles.dialogActions}>
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={() => remover.mutate()} loading={remover.isPending}>
          Excluir kit
        </Button>
      </div>
    </Modal>
  );
}
