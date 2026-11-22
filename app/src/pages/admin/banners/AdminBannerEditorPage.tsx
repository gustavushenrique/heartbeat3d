import { useId, useMemo, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { atualizarBanner, criarBanner, type BannerDoAdmin, type DestinoDoBanner, type FundoDoBanner } from '@/api/endpoints';
import { useCategorias, useKits, useProdutos } from '@/api/queries';
import { Button, EntradaDeData, Icon, OptionGroup } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { CampoDaImagem } from '@/features/admin/banners/CampoDaImagem';
import { useBannersDoAdmin, useRecarregarBanners } from '@/features/admin/banners/consultas';
import { SeloDoBanner } from '@/features/admin/banners/pecas';
import {
  caminhoDaPrevia,
  edicaoDoRascunho,
  linhasDo,
  NOME_DO_DESTINO,
  NOME_DO_FUNDO,
  pedeRef,
  rascunhoDoBanner,
  rascunhoVazio,
  type BotaoDoRascunho,
  type Rascunho,
} from '@/features/admin/banners/rascunho';
import { useCupons } from '@/features/admin/cupons/consultas';
import { hojeNaLoja } from '@/features/admin/cupons/resumo';
import { Switch } from '@/features/admin/produtos/pecas';
import { errosDoServidor } from '@/features/admin/produtos/regras';
import { SlideDoBanner, type DadosDoSlide } from '@/features/banners/SlideDoBanner';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminBannerEditorPage.module.css';

const DESTINOS = Object.keys(NOME_DO_DESTINO) as DestinoDoBanner[];
const FUNDOS = Object.keys(NOME_DO_FUNDO) as FundoDoBanner[];

/** /admin/banners/novo e /admin/banners/:id: o editor ocupa a página, com a prévia do slide. */
export function AdminBannerEditorPage() {
  const { id = 'novo' } = useParams();
  const novo = id === 'novo';
  const banners = useBannersDoAdmin();
  const atual = banners.data?.find((b) => b.id === id);

  return (
    <main className={styles.page}>
      <Link to="/admin/banners" className={own.voltar}>
        <Icon name="arrowLeft" size={16} /> Voltar para os banners
      </Link>
      {!novo && !banners.data ? (
        <p className={styles.muted} role={banners.isError ? 'alert' : undefined}>
          {banners.isError ? 'Não foi possível carregar o banner.' : 'Carregando…'}
        </p>
      ) : !novo && !atual ? (
        <p className={styles.muted} role="alert">
          Este banner não existe mais. Volte à lista e escolha outro.
        </p>
      ) : (
        <EditorDeBanner key={id} banner={atual} />
      )}
    </main>
  );
}

function EditorDeBanner({ banner }: { banner?: BannerDoAdmin }) {
  const base = useMemo(() => (banner ? rascunhoDoBanner(banner) : rascunhoVazio(hojeNaLoja())), [banner]);
  const [r, setR] = useState<Rascunho>(base);
  const [erros, setErros] = useState<Record<string, string>>({});
  // Endereço local da imagem de fundo, para a prévia (RN-172): a rota do admin pede o token.
  const [imagemDaPrevia, setImagemDaPrevia] = useState<string | null>(null);
  const navigate = useNavigate();
  const recarregar = useRecarregarBanners();
  const uid = useId();
  const formId = `${uid}-form`;
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((x) => ({ ...x, [k]: v }));
  const sujo = JSON.stringify(r) !== JSON.stringify(base);

  // O que o banner pode apontar é o que está na vitrine hoje (RN-171): as mesmas listas da loja.
  const produtos = useProdutos();
  const categorias = useCategorias();
  const kits = useKits();
  const cupons = useCupons();
  const cuponsPorCodigo = (cupons.data ?? []).filter((c) => c.aplicacao === 'CODIGO');
  const produto = produtos.data?.find((p) => p.id === r.produto_id);
  const cupom = cuponsPorCodigo.find((c) => c.id === r.cupom_id);

  const salvar = useMutation({
    mutationFn: () => (banner ? atualizarBanner(banner.id, edicaoDoRascunho(r)) : criarBanner(edicaoDoRascunho(r))),
    onSuccess: (salvo) => {
      setErros({});
      recarregar();
      if (banner) {
        notify.ok('Banner salvo');
        setR(rascunhoDoBanner(salvo));
      } else {
        notify.created('Banner criado');
        navigate(`/admin/banners/${salvo.id}`, { replace: true });
      }
    },
    onError: (err) => {
      setErros(errosDoServidor(err));
      notifyFromProblem(err, { title: 'Não deu para salvar o banner.' });
    },
  });

  const erroDe = (nome: string) =>
    erros[nome] ? (
      <span id={`${uid}-${nome}-erro`} className={styles.err}>
        <Icon name="alert" size={14} />
        {erros[nome]}
      </span>
    ) : null;
  const aria = (nome: string) => ({
    id: `${uid}-${nome}`,
    'aria-invalid': erros[nome] ? true : undefined,
    'aria-describedby': erros[nome] ? `${uid}-${nome}-erro` : undefined,
  });
  const campo = (nome: string, rotulo: string, controle: ReactNode, ajuda?: string) => (
    <div className={styles.field}>
      <label htmlFor={`${uid}-${nome}`} className={styles.label}>
        {rotulo}
      </label>
      {controle}
      {ajuda && <span className={styles.help}>{ajuda}</span>}
      {erroDe(nome)}
    </div>
  );

  const previa: DadosDoSlide = {
    titulo: r.titulo || 'Título do banner',
    chamada: r.chamada,
    texto: r.texto,
    fundo: r.fundo,
    imagem: imagemDaPrevia ? { url: imagemDaPrevia } : null,
    botoes: [r.botao, ...(r.temBotao2 ? [r.botao2] : [])].map((b) => ({ rotulo: b.rotulo || 'Botão', href: caminhoDaPrevia(b) })),
    produto: produto ?? null,
    linhas_previa: linhasDo(r).length ? linhasDo(r) : (produto?.linhas_previa ?? []),
    legenda: r.legenda,
    cupom: cupom ?? null,
  };

  const botaoDoForm = (chave: 'botao' | 'botao2', b: BotaoDoRascunho) => {
    const mudar = (mudanca: Partial<BotaoDoRascunho>) => set(chave, { ...b, ...mudanca });
    const opcoesDoRef =
      b.destino === 'PRODUTO'
        ? (produtos.data ?? []).map((p) => ({ valor: p.slug, rotulo: p.titulo }))
        : b.destino === 'CATEGORIA'
          ? (categorias.data ?? []).map((c) => ({ valor: c.slug, rotulo: c.nome }))
          : (kits.data ?? []).map((k) => ({ valor: k.slug, rotulo: k.titulo }));
    return (
      <div className={styles.grid3}>
        {campo(`${chave}.rotulo`, 'Texto do botão', <input className={styles.input} maxLength={30} value={b.rotulo} onChange={(e) => mudar({ rotulo: e.target.value })} {...aria(`${chave}.rotulo`)} />)}
        {campo(
          `${chave}.destino`,
          'Leva para',
          <select className={styles.input} value={b.destino} onChange={(e) => mudar({ destino: e.target.value as DestinoDoBanner, ref: '' })} {...aria(`${chave}.destino`)}>
            {DESTINOS.map((d) => (
              <option key={d} value={d}>
                {NOME_DO_DESTINO[d]}
              </option>
            ))}
          </select>,
        )}
        {pedeRef(b.destino) &&
          campo(
            `${chave}.ref`,
            b.destino === 'PRODUTO' ? 'Produto' : b.destino === 'CATEGORIA' ? 'Categoria' : 'Kit',
            <select className={styles.input} value={b.ref} onChange={(e) => mudar({ ref: e.target.value })} {...aria(`${chave}.ref`)}>
              <option value="">Escolha</option>
              {opcoesDoRef.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.rotulo}
                </option>
              ))}
            </select>,
            'Só o que está na loja agora.',
          )}
      </div>
    );
  };

  return (
    <>
      <div className={own.cabeca}>
        <span className={styles.eyebrow}>{banner ? 'Editando banner' : 'Novo banner'}</span>
        <span className={own.titulo}>
          <h1 className={styles.h2}>{r.titulo.replace(/\s+/g, ' ') || 'Sem título'}</h1>
          {banner && <SeloDoBanner situacao={banner.situacao} />}
        </span>
        {banner?.situacao === 'FORA_DA_VITRINE' && (
          <p className={own.nota} role="note">
            <Icon name="alert" size={16} />O produto, o destino ou o cupom deste banner saiu de cena, e ele não aparece na home. Troque o que mudou e salve (RN-171).
          </p>
        )}
      </div>

      <section className={own.previa} aria-label="Prévia do banner">
        <span className={styles.eyebrow}>Prévia</span>
        <SlideDoBanner banner={previa} previa />
      </section>

      <div className={own.cols}>
        <form
          id={formId}
          className={own.editor}
          noValidate
          aria-label={banner ? 'Editar banner' : 'Novo banner'}
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          <fieldset className={styles.panel} disabled={salvar.isPending}>
            <legend className={styles.h3}>Texto</legend>
            <div className={own.campos}>
              {campo('chamada', 'Chamada (opcional)', <input className={styles.input} maxLength={60} value={r.chamada} placeholder="Black Friday" onChange={(e) => set('chamada', e.target.value)} {...aria('chamada')} />, 'A linha pequena acima do título.')}
              {campo('titulo', 'Título', <textarea className={styles.input} rows={2} maxLength={80} value={r.titulo} onChange={(e) => set('titulo', e.target.value)} {...aria('titulo')} />, 'Até 80 caracteres. Enter quebra a linha.')}
              {campo('texto', 'Texto (opcional)', <textarea className={styles.input} rows={3} maxLength={240} value={r.texto} onChange={(e) => set('texto', e.target.value)} {...aria('texto')} />)}
            </div>
            <div className={own.espaco}>
              <OptionGroup
                legend="Fundo"
                variant="card"
                layout="grid"
                value={r.fundo}
                onChange={(v) => set('fundo', v)}
                options={FUNDOS.map((f) => ({ value: f, label: NOME_DO_FUNDO[f] }))}
              />
            </div>
            {/* Fica montado com o fundo de cor: voltar para "Imagem" mantém a imagem já enviada. */}
            <div className={own.espaco} hidden={r.fundo !== 'IMAGEM'}>
              <CampoDaImagem
                imagemId={r.imagem_id}
                urlSalva={banner?.imagem?.url}
                erro={erros.imagem_id}
                onChange={(id) => set('imagem_id', id)}
                aoMudarPrevia={setImagemDaPrevia}
              />
            </div>
          </fieldset>

          <fieldset className={styles.panel} disabled={salvar.isPending}>
            <legend className={styles.h3}>Botões</legend>
            <p className={styles.help}>Só páginas da loja: um banner nunca leva para fora (RN-171).</p>
            {botaoDoForm('botao', r.botao)}
            <div className={own.espaco}>
              <Switch checked={r.temBotao2} onChange={(v) => set('temBotao2', v)} label="Segundo botão" />
            </div>
            {r.temBotao2 && <div className={own.espaco}>{botaoDoForm('botao2', r.botao2)}</div>}
          </fieldset>

          <fieldset className={styles.panel} disabled={salvar.isPending}>
            <legend className={styles.h3}>Produto e cupom</legend>
            <div className={styles.grid2}>
              {campo(
                'produto_id',
                'Produto na prévia (opcional)',
                <select className={styles.input} value={r.produto_id} onChange={(e) => set('produto_id', e.target.value)} {...aria('produto_id')}>
                  <option value="">Sem produto</option>
                  {(produtos.data ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.titulo}
                    </option>
                  ))}
                </select>,
                r.fundo === 'IMAGEM' ? 'Opcional com imagem: sem produto, o banner mostra só a imagem e o texto.' : 'O preço "a partir de" vem do produto (RN-172).',
              )}
              {campo(
                'cupom_id',
                'Cupom anunciado (opcional)',
                <select className={styles.input} value={r.cupom_id} onChange={(e) => set('cupom_id', e.target.value)} {...aria('cupom_id')}>
                  <option value="">Sem cupom</option>
                  {cuponsPorCodigo.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.codigo}
                    </option>
                  ))}
                </select>,
                'Só cupom por código. O banner sai do ar quando o cupom deixa de valer (RN-173).',
              )}
            </div>
            {r.produto_id && (
              <div className={`${styles.grid2} ${own.espaco}`}>
                {campo(
                  'linhas_previa',
                  'Linhas da prévia (opcional)',
                  <textarea className={`${styles.input} ${styles.mono}`} rows={4} value={r.linhas} onChange={(e) => set('linhas', e.target.value)} {...aria('linhas_previa')} />,
                  'Uma por linha, até 6. Vazio usa as do produto.',
                )}
                {campo('legenda', 'Legenda (opcional)', <input className={styles.input} maxLength={120} value={r.legenda} onChange={(e) => set('legenda', e.target.value)} {...aria('legenda')} />, 'Aparece abaixo da prévia, antes do preço.')}
              </div>
            )}
          </fieldset>

          <fieldset className={styles.panel} disabled={salvar.isPending}>
            <legend className={styles.h3}>Período</legend>
            <div className={styles.grid3}>
              {campo('valido_de', 'Começa em', <EntradaDeData {...aria('valido_de')} value={r.valido_de} onChange={(v) => set('valido_de', v)} obrigatorio inputClassName={styles.input} />)}
              {campo(
                'valido_ate',
                'Termina em',
                <EntradaDeData {...aria('valido_ate')} value={r.valido_ate} min={r.valido_de} onChange={(v) => set('valido_ate', v)} inputClassName={styles.input} />,
                'Opcional. Dias inteiros, no horário de Brasília.',
              )}
            </div>
            <div className={own.espaco}>
              <Switch checked={r.ativo} onChange={(v) => set('ativo', v)} label="Ativo" />
              {erroDe('ativo')}
            </div>
          </fieldset>
        </form>

        <aside className={own.resumo} aria-label="Salvar banner">
          <span className={styles.eyebrow}>Publicação</span>
          <p className={styles.help}>No ar quando está ativo, dentro do período e com produto, destinos e cupom valendo. No máximo 6 ativos.</p>
          {sujo && <span className={styles.help}>Alterações não salvas</span>}
          <Button type="submit" form={formId} loading={salvar.isPending} className={own.salvar}>
            Salvar banner
          </Button>
          {sujo && (
            <Button variant="ghost" onClick={() => setR(base)} disabled={salvar.isPending}>
              Descartar alterações
            </Button>
          )}
        </aside>
      </div>
    </>
  );
}
