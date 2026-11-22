import type { BannerDoAdmin, DestinoDoBanner, EdicaoDeBanner, FundoDoBanner } from '@/api/endpoints';

/** O editor trabalha com todos os campos preenchidos; o que não se aplica, o servidor zera. */
export interface BotaoDoRascunho {
  rotulo: string;
  destino: DestinoDoBanner;
  ref: string;
}

export interface Rascunho {
  titulo: string;
  chamada: string;
  texto: string;
  fundo: FundoDoBanner;
  /** A imagem de fundo já enviada (RN-172); vazio enquanto não há. */
  imagem_id: string;
  botao: BotaoDoRascunho;
  temBotao2: boolean;
  botao2: BotaoDoRascunho;
  produto_id: string;
  /** Uma linha da prévia por linha do campo. */
  linhas: string;
  legenda: string;
  cupom_id: string;
  valido_de: string;
  valido_ate: string;
  ativo: boolean;
}

export const NOME_DO_DESTINO: Record<DestinoDoBanner, string> = {
  CATALOGO: 'Catálogo',
  CATEGORIA: 'Uma categoria',
  PRODUTO: 'Um produto',
  KITS: 'Kits',
  KIT: 'Um kit',
  MONTADOR: 'Monte sua placa',
};

export const NOME_DO_FUNDO: Record<FundoDoBanner, string> = { CLARO: 'Claro', MARINHO: 'Marinho', VERDE: 'Verde', ESCURO: 'Escuro', IMAGEM: 'Imagem' };

/** Destinos que apontam para um item da vitrine e pedem a escolha dele (RN-171). */
export const pedeRef = (d: DestinoDoBanner) => d === 'CATEGORIA' || d === 'PRODUTO' || d === 'KIT';

/** O caminho do botão, só para a prévia do editor; o da home vem montado pela API. */
export function caminhoDaPrevia(b: BotaoDoRascunho): string {
  const rotas: Record<DestinoDoBanner, string> = {
    CATALOGO: '/catalogo',
    CATEGORIA: `/categoria/${b.ref}`,
    PRODUTO: `/produto/${b.ref}`,
    KITS: '/kits',
    KIT: `/kit/${b.ref}`,
    MONTADOR: '/monte-sua-placa',
  };
  return rotas[b.destino];
}

const botaoVazio = (destino: DestinoDoBanner = 'CATALOGO'): BotaoDoRascunho => ({ rotulo: '', destino, ref: '' });

export function rascunhoVazio(hoje: string): Rascunho {
  return {
    titulo: '',
    chamada: '',
    texto: '',
    fundo: 'CLARO',
    imagem_id: '',
    botao: { ...botaoVazio(), rotulo: 'Ver catálogo' },
    temBotao2: false,
    botao2: botaoVazio('MONTADOR'),
    produto_id: '',
    linhas: '',
    legenda: '',
    cupom_id: '',
    valido_de: hoje,
    valido_ate: '',
    ativo: true,
  };
}

export function rascunhoDoBanner(b: BannerDoAdmin): Rascunho {
  return {
    titulo: b.titulo,
    chamada: b.chamada ?? '',
    texto: b.texto ?? '',
    fundo: b.fundo,
    imagem_id: b.imagem_id ?? '',
    botao: { rotulo: b.botao.rotulo, destino: b.botao.destino, ref: b.botao.ref ?? '' },
    temBotao2: !!b.botao2,
    botao2: b.botao2 ? { rotulo: b.botao2.rotulo, destino: b.botao2.destino, ref: b.botao2.ref ?? '' } : botaoVazio('MONTADOR'),
    produto_id: b.produto_id ?? '',
    linhas: b.linhas_previa.join('\n'),
    legenda: b.legenda ?? '',
    cupom_id: b.cupom_id ?? '',
    valido_de: b.valido_de,
    valido_ate: b.valido_ate ?? '',
    ativo: b.ativo,
  };
}

/** As linhas da prévia, sem as vazias. */
export const linhasDo = (r: Rascunho) =>
  r.linhas
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** O corpo da API: campo vazio não vai, para o servidor tratar como "sem". */
export function edicaoDoRascunho(r: Rascunho): EdicaoDeBanner {
  const botao = (b: BotaoDoRascunho) => ({ rotulo: b.rotulo, destino: b.destino, ...(pedeRef(b.destino) && b.ref ? { ref: b.ref } : {}) });
  return {
    titulo: r.titulo,
    ...(r.chamada.trim() ? { chamada: r.chamada } : {}),
    ...(r.texto.trim() ? { texto: r.texto } : {}),
    fundo: r.fundo,
    // A imagem só vai no fundo dela: trocar para uma cor solta a imagem, como o servidor faz.
    ...(r.fundo === 'IMAGEM' && r.imagem_id ? { imagem_id: r.imagem_id } : {}),
    botao: botao(r.botao),
    botao2: r.temBotao2 ? botao(r.botao2) : null,
    ...(r.produto_id ? { produto_id: r.produto_id, linhas_previa: linhasDo(r), ...(r.legenda.trim() ? { legenda: r.legenda } : {}) } : {}),
    ...(r.cupom_id ? { cupom_id: r.cupom_id } : {}),
    valido_de: r.valido_de,
    ...(r.valido_ate ? { valido_ate: r.valido_ate } : {}),
    ativo: r.ativo,
  };
}

