import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import type { EdicaoDoProduto } from '@/api/endpoints';
import {
  errosDoServidor,
  idDoCampo,
  moverOpcao,
  opcaoVazia,
  opcoesParaTipo,
  paletasPermitidasDoKit,
  pendenciasParaPublicar,
  recomendar,
  resumoNaLoja,
  secaoDoCampo,
  somaAvulsa,
} from './regras';

function completo(): EdicaoDoProduto {
  return {
    slug: 'ctrl-z',
    titulo: 'Ctrl+Z',
    tipo_rotulo: 'Chaveiro',
    tipo: 'CHAVEIRO',
    ilustracao: null,
    categoria: 'chaveiros',
    subcategoria: null,
    descricao: 'Para desfazer o dia.',
    linhas_previa: ['Ctrl+Z'],
    acabamento: null,
    paleta_padrao: 'dark',
    selo: null,
    visivel: true,
    disponibilidade: 'DISPONIVEL',
    previsao_texto: null,
    dias_producao: 3,
    ordem: 0,
    personalizacao: {
      ativa: false,
      obrigatoria: false,
      rotulo: null,
      exemplo: null,
      modelo: null,
      padrao: null,
      max_caracteres: null,
    },
    modelo_3d: { origem: null, licenca: null, url: null },
    opcoes: [
      opcaoVazia('TAMANHO', {
        nome: '5 × 2 cm',
        preco_centavos: 2490,
        recomendada: true,
        embalagem_largura_mm: 100,
        embalagem_altura_mm: 60,
        embalagem_profundidade_mm: 20,
        peso_embalado_g: 30,
      }),
    ],
    materiais: [
      {
        material: 'pla',
        rotulo: 'PLA',
        dica: 'Leve',
        acrescimo_centavos: 0,
        padrao: true,
      },
    ],
    paletas: ['dark'],
    profissoes: [],
    especificacoes: [],
  };
}

describe('pendenciasParaPublicar (RN-033)', () => {
  it('o produto completo não tem pendência', () => {
    expect(pendenciasParaPublicar(completo())).toEqual([]);
  });

  it('esvaziar campos cria a pendência no campo e na seção certos, e preencher tira', () => {
    const p = completo();
    p.descricao = '';
    p.opcoes[0]!.peso_embalado_g = null;
    p.paletas = [];
    const lista = pendenciasParaPublicar(p);
    expect(lista.map((x) => x.campo)).toEqual(['descricao', 'opcoes[0].peso_embalado_g', 'paletas']);
    expect(lista[1]).toMatchObject({
      secao: 'opcoes',
      rotulo: 'Peso da embalagem · 5 × 2 cm',
    });
    p.descricao = 'Voltou.';
    expect(pendenciasParaPublicar(p).map((x) => x.campo)).not.toContain('descricao');
  });

  it('opção inativa não conta, e sem nenhuma ativa com preço pede a opção', () => {
    const p = completo();
    p.opcoes.push(opcaoVazia('TAMANHO', { nome: 'Grande' }));
    expect(pendenciasParaPublicar(p).map((x) => x.campo)).toContain('opcoes[1].preco_centavos');
    p.opcoes[1]!.ativa = false;
    expect(pendenciasParaPublicar(p)).toEqual([]);
    p.opcoes[0]!.ativa = false;
    expect(pendenciasParaPublicar(p).map((x) => x.campo)).toEqual(['opcoes']);
  });
});

describe('resumoNaLoja', () => {
  it.each([
    ['ATIVO', true, 'DISPONIVEL', 'Nas listas, à venda'],
    ['ATIVO', true, 'EM_BREVE', 'Nas listas, sem compra'],
    ['ATIVO', false, 'DISPONIVEL', 'Só pelo link, à venda'],
    ['ATIVO', false, 'EM_BREVE', 'Só pelo link, sem compra'],
    ['RASCUNHO', true, 'DISPONIVEL', 'Fora da loja'],
    ['INATIVO', true, 'DISPONIVEL', 'Fora da loja'],
  ] as const)('%s, visível %s, %s: %s', (status, visivel, disponibilidade, frase) => {
    expect(resumoNaLoja(status, visivel, disponibilidade)).toBe(frase);
  });
});

describe('opções (RN-035)', () => {
  it('trocar tamanho por nível arquiva os tamanhos e cria os três níveis com a Padrão recomendada', () => {
    const opcoes = opcoesParaTipo(completo().opcoes, 'NIVEL');
    expect(opcoes[0]).toMatchObject({
      tipo: 'TAMANHO',
      ativa: false,
      recomendada: false,
    });
    expect(opcoes.slice(1).map((o) => [o.nivel, o.ativa, o.recomendada])).toEqual([
      ['ESSENCIAL', true, false],
      ['PADRAO', true, true],
      ['PREMIUM', true, false],
    ]);
    // Voltar para tamanho reativa o tamanho antigo, sem criar outro.
    const deVolta = opcoesParaTipo(opcoes, 'TAMANHO');
    expect(deVolta.filter((o) => o.ativa).map((o) => o.nome)).toEqual(['5 × 2 cm']);
    expect(deVolta).toHaveLength(4);
  });

  it('recomendar deixa uma só, e mover troca de lugar sem sair da lista', () => {
    const tres = opcoesParaTipo([], 'NIVEL');
    expect(
      recomendar(tres, 2)
        .filter((o) => o.recomendada)
        .map((o) => o.nivel),
    ).toEqual(['PREMIUM']);
    expect(moverOpcao(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moverOpcao(['a', 'b'], 1, 2)).toEqual(['a', 'b']);
  });
});

describe('kits (RN-050, RN-038)', () => {
  it('soma avulsa e paletas que valem em todos os itens', () => {
    expect(
      somaAvulsa([
        { preco_unitario_centavos: 1000, quantidade: 2 },
        { preco_unitario_centavos: 500, quantidade: 1 },
      ]),
    ).toBe(2500);
    expect(paletasPermitidasDoKit([{ paletas_permitidas: ['dark', 'deep', 'build'] }, { paletas_permitidas: ['deep', 'dark'] }])).toEqual(['dark', 'deep']);
    expect(paletasPermitidasDoKit([])).toEqual([]);
  });
});

describe('erros do servidor', () => {
  it('chegam no caminho do campo, que vira id e seção do editor', () => {
    const erro = new ApiError(
      {
        title: 'x',
        status: 422,
        errors: {
          'opcoes[0].peso_embalado_g': ['Informe o peso da embalagem'],
        },
      },
      'ERR_PRODUTO_INCOMPLETO',
    );
    expect(errosDoServidor(erro)).toEqual({
      'opcoes[0].peso_embalado_g': 'Informe o peso da embalagem',
    });
    expect(idDoCampo('opcoes[0].peso_embalado_g')).toBe('campo-opcoes-0-peso_embalado_g');
    expect(secaoDoCampo('opcoes[0].peso_embalado_g')).toBe('opcoes');
    expect(secaoDoCampo('modelo_3d.url')).toBe('modelo3d');
    expect(errosDoServidor(new Error('x'))).toEqual({});
  });
});
