import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { cadastroDeProfissoes, type Cadastro, type EdicaoDeProfissao, type ProfissaoDoAdmin, type UsoNoCatalogo } from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import { RegistryEditor, type FieldDef } from '@/features/admin/RegistryEditor';
import { plural } from '@/lib/format';
import styles from '@/features/admin/produtos/admin.module.css';
import { AdminHeader } from '@/layouts/AdminHeader';

/** A profissão no formato do cadastro genérico: o "uso" é a contagem de produtos ligados a ela. */
type ProfissaoDoCadastro = ProfissaoDoAdmin & { uso: UsoNoCatalogo };

const comUso = (p: ProfissaoDoAdmin): ProfissaoDoCadastro => ({
  ...p,
  uso: {
    paletas: [],
    produtos: p.quantidade_produtos,
    kits: 0,
    montador: false,
    produtos_em_uso: p.produtos_em_uso,
    kits_em_uso: [],
  },
});

/**
 * As rotas de profissões com o uso preenchido. A API recusa a exclusão de profissão com produto
 * (409 ERR_EM_USO), e o diálogo do cadastro já explica antes, pelo uso.
 */
const cadastro: Cadastro<ProfissaoDoCadastro, EdicaoDeProfissao> = {
  listar: (signal) => cadastroDeProfissoes.listar(signal).then((lista) => lista.map(comUso)),
  criar: (body) => cadastroDeProfissoes.criar(body).then(comUso),
  atualizar: (id, body) => cadastroDeProfissoes.atualizar(id, body).then(comUso),
  excluir: (id) => cadastroDeProfissoes.excluir(id),
};

const campos: FieldDef<EdicaoDeProfissao>[] = [
  {
    key: 'nome',
    label: 'Nome',
    type: 'text',
    wide: true,
    hint: 'O endereço sai do nome na criação e não muda depois (RN-048).',
  },
  { key: 'descricao', label: 'Descrição', type: 'textarea', wide: true },
  { key: 'ordem', label: 'Ordem', type: 'number', min: 0 },
  { key: 'ativa', label: 'Ativa', type: 'checkbox' },
];

const edicaoDaProfissao = (p: ProfissaoDoCadastro): EdicaoDeProfissao => ({
  nome: p.nome,
  descricao: p.descricao,
  ordem: p.ordem,
  ativa: p.ativa,
});

export function AdminProfessionsPage() {
  const q = useQuery({
    queryKey: queryKeys.profissoesDoAdmin,
    queryFn: ({ signal }) => cadastro.listar(signal),
  });
  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="cadastro"
        title="Profissões"
        lead="Classificação transversal: o produto continua na categoria dele e pode estar em várias profissões (RN-053). Os produtos de uma profissão são escolhidos só no editor do produto."
      />
      {!q.data ? (
        <p className={styles.muted} role={q.isError ? 'alert' : undefined}>
          {q.isError ? 'Não foi possível carregar as profissões.' : 'Carregando…'}
        </p>
      ) : (
        <section aria-labelledby="cadastradas" className={styles.field}>
          <h2 id="cadastradas" className={styles.h2}>
            {plural(q.data.length, 'profissão cadastrada', 'profissões cadastradas')}
          </h2>
          <RegistryEditor
            cadastro={cadastro}
            chave={queryKeys.profissoesDoAdmin}
            noun="profissão"
            newLabel="Nova profissão"
            items={q.data}
            fields={campos}
            empty={{
              nome: '',
              descricao: null,
              ordem: q.data.length,
              ativa: true,
            }}
            paraEdicao={edicaoDaProfissao}
            preview={(d, item) => (
              <span className={styles.field}>
                <code className={styles.mono}>/profissao/{item?.slug ?? '…'}</code>
                {item &&
                  (item.quantidade_produtos > 0 ? (
                    <span className={styles.help}>
                      {/* A contagem abre a lista de produtos do admin já filtrada pela profissão. */}
                      <Link to={`/admin/produtos?profissao=${item.slug}`}>{plural(item.quantidade_produtos, 'produto', 'produtos')}</Link>
                      {' · '}
                      {d.ativa ? <Link to={`/profissao/${item.slug}`}>ver na loja</Link> : 'inativa, fora da loja'}
                    </span>
                  ) : (
                    <span className={styles.pend}>Nenhum produto ligado: a página não aparece na loja.</span>
                  ))}
              </span>
            )}
          />
        </section>
      )}
    </main>
  );
}
