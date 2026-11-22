import { API_BASE } from '@/api/client';
import type { CupomDoBanner, FundoDoBanner, TipoDeProduto } from '@/api/endpoints';
import { ButtonLink, Icon, ProductVisual } from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import { descontoDoCupom } from './textos';
import styles from './SlideDoBanner.module.css';

/** O que a prévia do produto precisa: o card da vitrine ou o produto da lista do admin. */
export interface ProdutoDoSlide {
  tipo: TipoDeProduto;
  ilustracao?: string | null;
  paleta_padrao?: string | null;
  acabamento?: { slug: string } | null;
  preco_a_partir_de_centavos?: number | null;
}

export interface DadosDoSlide {
  titulo: string;
  chamada?: string | null;
  texto?: string | null;
  fundo: FundoDoBanner;
  /**
   * A imagem de fundo (RN-172). Na home, o caminho que a API devolveu (`/api/v1/banners/imagens/…`);
   * na prévia do editor, o endereço local do arquivo (`blob:`), porque a rota do admin pede o token.
   */
  imagem?: { url: string } | null;
  botoes: { rotulo: string; href: string }[];
  produto?: ProdutoDoSlide | null;
  linhas_previa: string[];
  legenda?: string | null;
  cupom?: CupomDoBanner | null;
}

/** O endereço da imagem: caminho da API ganha a base da API; endereço local fica como está. */
const srcDaImagem = (url: string) => (url.startsWith('/') ? `${API_BASE}${url}` : url);

/**
 * Um banner da home. Tudo o que aparece vem do servidor (RN-172, RN-173): o preço é o "a partir de"
 * do produto, e o cupom, o código e o desconto do cadastro dele. O primeiro slide leva o h1 da
 * página; os outros, h2. `previa` desliga os links, para o editor do admin não navegar ao clicar.
 */
export function SlideDoBanner({ banner: b, principal = false, previa = false }: { banner: DadosDoSlide; principal?: boolean; previa?: boolean }) {
  const { map } = usePaletteMap();
  const Titulo = principal ? 'h1' : 'h2';
  return (
    <div className={styles.slide} data-fundo={b.fundo}>
      {b.fundo === 'IMAGEM' && b.imagem && (
        // Decorativa (RN-172): o título e o texto dizem tudo, e o leitor de tela pula a imagem. O véu
        // por cima garante o contraste do texto branco com qualquer imagem.
        <span className={styles.fundoDeImagem} aria-hidden="true">
          <img src={srcDaImagem(b.imagem.url)} alt="" className={styles.imagem} decoding="async" />
          <span className={styles.veu} />
        </span>
      )}
      <div className={styles.texto}>
        {b.chamada && <span className={styles.chamada}>{b.chamada}</span>}
        <Titulo className={styles.titulo}>{b.titulo}</Titulo>
        {b.texto && <p className={styles.lead}>{b.texto}</p>}
        {b.cupom && (
          <p className={styles.cupom}>
            <Icon name="tag" size={16} />
            <span>
              {descontoDoCupom(b.cupom)} com o cupom <code className={styles.codigo}>{b.cupom.codigo}</code>
            </span>
          </p>
        )}
        <div className={styles.acoes}>
          {b.botoes.map((botao, i) =>
            previa ? (
              <span key={botao.href + i} className={[styles.botaoDaPrevia, i > 0 && styles.secundario].filter(Boolean).join(' ')}>
                {botao.rotulo}
              </span>
            ) : (
              <ButtonLink key={botao.href + i} to={botao.href} variant={i === 0 ? 'primary' : 'secondary'}>
                {botao.rotulo}
              </ButtonLink>
            ),
          )}
        </div>
      </div>
      {b.produto && (
        <figure className={styles.visual}>
          <ProductVisual
            kind={b.produto.tipo}
            art={b.produto.ilustracao ?? undefined}
            palette={coresDoSlug(map, b.produto.paleta_padrao ?? undefined)}
            texture={b.produto.acabamento?.slug}
            lines={b.linhas_previa}
            size="lg"
          />
          {(b.legenda || b.produto.preco_a_partir_de_centavos) && (
            <figcaption className={styles.legenda}>
              {b.legenda}
              {b.legenda && b.produto.preco_a_partir_de_centavos ? ' · ' : ''}
              {b.produto.preco_a_partir_de_centavos ? `a partir de ${formatMoney(b.produto.preco_a_partir_de_centavos)}` : ''}
            </figcaption>
          )}
        </figure>
      )}
    </div>
  );
}
