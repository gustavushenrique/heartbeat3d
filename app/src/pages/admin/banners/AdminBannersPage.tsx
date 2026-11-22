import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { atualizarBanner, excluirBanner, ordenarBanners, type BannerDoAdmin } from '@/api/endpoints';
import { Button, ButtonLink, Icon, MenuDeAcoes, Modal, type ItemDoMenu } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { useBannersDoAdmin, useRecarregarBanners } from '@/features/admin/banners/consultas';
import { SeloDoBanner } from '@/features/admin/banners/pecas';
import { edicaoDoRascunho, NOME_DO_DESTINO, rascunhoDoBanner } from '@/features/admin/banners/rascunho';
import { descreverValidade } from '@/features/admin/cupons/resumo';
import { AdminHeader } from '@/layouts/AdminHeader';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminBannersPage.module.css';

/** O título numa linha só, para a tabela e os rótulos ("Seu quarto, versão 2.0."). */
const tituloCorrido = (t: string) => t.replace(/\s+/g, ' ');

export function AdminBannersPage() {
  const banners = useBannersDoAdmin();
  const recarregar = useRecarregarBanners();
  const [excluindo, setExcluindo] = useState<BannerDoAdmin | null>(null);
  const ativos = banners.data?.filter((b) => b.ativo).length ?? 0;

  const ordenar = useMutation({
    mutationFn: ordenarBanners,
    onSuccess: () => {
      recarregar();
      notify.ok('Ordem salva');
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para mudar a ordem.' }),
  });
  const mover = (i: number, passo: -1 | 1) => {
    const ids = banners.data!.map((b) => b.id);
    [ids[i], ids[i + passo]] = [ids[i + passo]!, ids[i]!];
    ordenar.mutate(ids);
  };

  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="vitrine"
        title="Banners da home"
        lead="O carrossel no topo da home, na ordem desta lista. Passa sozinho a cada 6 segundos e para com o mouse em cima. No máximo 6 ativos; o banner cujo produto, destino ou cupom sai de cena deixa de aparecer sozinho."
      >
        <ButtonLink to="/admin/banners/novo">
          <Icon name="plus" size={18} /> Novo banner
        </ButtonLink>
      </AdminHeader>

      {!banners.data ? (
        <p className={styles.muted} role={banners.isError ? 'alert' : undefined}>
          {banners.isError ? 'Não foi possível carregar os banners.' : 'Carregando…'}
        </p>
      ) : banners.data.length === 0 ? (
        <section className={styles.empty} aria-labelledby="vazio">
          <h2 id="vazio" className={styles.emptyTitle}>
            banners.length === 0
          </h2>
          <p className={styles.muted}>Sem banner, a home mostra só o nome da loja e o botão do catálogo (RN-175).</p>
          <ButtonLink to="/admin/banners/novo">Criar o primeiro banner</ButtonLink>
        </section>
      ) : (
        <>
          <p className={styles.help} role="status">
            {ativos} de 6 ativos. A ordem da lista é a do carrossel.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="visually-hidden">Banners da home, na ordem do carrossel</caption>
              <thead>
                <tr>
                  <th scope="col">Ordem</th>
                  <th scope="col">Banner</th>
                  <th scope="col">Botão</th>
                  <th scope="col">Situação</th>
                  <th scope="col">Período</th>
                  <th scope="col">
                    <span className="visually-hidden">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {banners.data.map((b, i) => (
                  <tr key={b.id}>
                    <td>
                      <span className={own.ordem}>
                        <span className={own.posicao}>{i + 1}</span>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          disabled={i === 0 || ordenar.isPending}
                          onClick={() => mover(i, -1)}
                          aria-label={`Subir ${tituloCorrido(b.titulo)}`}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          disabled={i === banners.data.length - 1 || ordenar.isPending}
                          onClick={() => mover(i, 1)}
                          aria-label={`Descer ${tituloCorrido(b.titulo)}`}
                        >
                          ↓
                        </button>
                      </span>
                    </td>
                    <td>
                      {b.chamada && <span className={styles.eyebrow}>{b.chamada}</span>}
                      {b.chamada && <br />}
                      <Link to={`/admin/banners/${b.id}`} className={styles.rowTitle}>
                        {tituloCorrido(b.titulo)}
                      </Link>
                      {b.cupom && (
                        <>
                          <br />
                          <span className={styles.help}>
                            Cupom <code>{b.cupom.codigo}</code>
                          </span>
                        </>
                      )}
                    </td>
                    <td>
                      {b.botao.rotulo}
                      <br />
                      <span className={styles.help}>
                        {NOME_DO_DESTINO[b.botao.destino]}
                        {b.botao.ref ? `: ${b.botao.ref}` : ''}
                      </span>
                    </td>
                    <td>
                      <SeloDoBanner situacao={b.situacao} />
                    </td>
                    <td className={styles.help}>{descreverValidade(b)}</td>
                    <td>
                      <AcoesDaLinha banner={b} onExcluir={() => setExcluindo(b)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {excluindo && <DialogoDeExclusao banner={excluindo} onClose={() => setExcluindo(null)} />}
    </main>
  );
}

/** "Editar" e o menu "⋯": ativar ou desativar sem abrir o editor, e excluir. */
function AcoesDaLinha({ banner, onExcluir }: { banner: BannerDoAdmin; onExcluir: () => void }) {
  const recarregar = useRecarregarBanners();
  const alternar = useMutation({
    // A rota de edição é a inteira: manda o banner como está, só com o "ativo" trocado.
    mutationFn: () => atualizarBanner(banner.id, edicaoDoRascunho({ ...rascunhoDoBanner(banner), ativo: !banner.ativo })),
    onSuccess: (salvo) => {
      recarregar();
      notify.ok(salvo.ativo ? 'Banner ativado' : 'Banner desativado', { description: tituloCorrido(salvo.titulo) });
    },
    onError: (err) => notifyFromProblem(err, { title: banner.ativo ? 'Não deu para desativar o banner.' : 'Não deu para ativar o banner.' }),
  });
  const titulo = tituloCorrido(banner.titulo);
  const itens: ItemDoMenu[] = [
    { rotulo: banner.ativo ? 'Desativar' : 'Ativar', onSelect: () => alternar.mutate() },
    { rotulo: 'Excluir…', onSelect: onExcluir, perigo: true, separadorAntes: true },
  ];
  return (
    <span className={own.acoes}>
      <Link to={`/admin/banners/${banner.id}`} className={own.editar}>
        Editar<span className="visually-hidden"> {titulo}</span>
      </Link>
      <MenuDeAcoes rotulo={`Mais ações para ${titulo}`} titulo={`Ações de ${titulo}`} itens={itens} />
    </span>
  );
}

function DialogoDeExclusao({ banner, onClose }: { banner: BannerDoAdmin; onClose: () => void }) {
  const recarregar = useRecarregarBanners();
  const remover = useMutation({
    mutationFn: () => excluirBanner(banner.id),
    onSuccess: () => {
      recarregar();
      notify.ok('Banner excluído', { description: tituloCorrido(banner.titulo) });
      onClose();
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para excluir o banner.' }),
  });
  return (
    <Modal open onClose={onClose} title={`Excluir “${tituloCorrido(banner.titulo)}”?`} description="O banner sai do carrossel e do cadastro. Para só tirar do ar, desative.">
      <div className={styles.dialogActions}>
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={() => remover.mutate()} loading={remover.isPending}>
          Excluir banner
        </Button>
      </div>
    </Modal>
  );
}
