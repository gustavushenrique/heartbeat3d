// Handlers de teste do módulo 2 (dados do cliente e consulta de CEP), no formato da API v1.
// Como os de acesso, existem para as telas reagirem a cada resposta; as regras de verdade são
// testadas na API, contra o banco.
import { http, HttpResponse } from 'msw';
import type { EdicaoDoPerfil, Endereco, Perfil, Telefone } from '@/api/endpoints';
import { contaDoToken, type Conta } from './acesso';

const V1 = '/api/v1';

interface Dados {
  cpf: string | null;
  telefones: Telefone[];
  enderecos: Endereco[];
}

let sequencia = 0;
const id = () => `019b0000-0000-7000-8000-${String(++sequencia).padStart(12, '0')}`;

// A Ana já tem dados: dois telefones e dois endereços, com um principal em cada lista.
const inicial = (): Map<string, Dados> =>
  new Map([
    [
      'ana@exemplo.com',
      {
        cpf: '52998224725',
        telefones: [
          { id: id(), numero: '34991234567', rotulo: 'Celular', whatsapp: true, principal: true },
          { id: id(), numero: '3432110000', rotulo: 'Trabalho', whatsapp: false, principal: false },
        ],
        enderecos: [
          { id: id(), rotulo: 'Casa', destinatario: 'Ana Souza', cep: '38400000', logradouro: 'Rua dos Testes', numero: '42', complemento: null, bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG', principal: true },
          { id: id(), rotulo: 'Trabalho', destinatario: 'Ana Souza', cep: '38408100', logradouro: 'Av. Exemplo', numero: '1000', complemento: 'Sala 3', bairro: 'Santa Mônica', cidade: 'Uberlândia', uf: 'MG', principal: false },
        ],
      },
    ],
  ]);

let dados = inicial();
let consultasDeCep = 0;

export function resetClientesDeTeste() {
  dados = inicial();
  consultasDeCep = 0;
}

/** Quantas vezes a tela foi ao servidor consultar CEP. */
export const consultasDeCepFeitas = () => consultasDeCep;

const dadosDe = (conta: Conta): Dados => {
  let d = dados.get(conta.email);
  if (!d) {
    d = { cpf: null, telefones: [], enderecos: [] };
    dados.set(conta.email, d);
  }
  return d;
};

const perfilDe = (conta: Conta): Perfil => ({ id: conta.id, nome: conta.nome, email: conta.email, papel: conta.papel, tem_senha: conta.tem_senha, ...dadosDe(conta) });

function ok(data: unknown) {
  return HttpResponse.json({ success: true, message: 'ok', data, error: null });
}

function falha(status: number, error: string, message: string, campos?: Record<string, string>) {
  return HttpResponse.json({ success: false, message, data: campos ? { campos } : null, error }, { status });
}

const naoAutenticado = () => falha(401, 'ERR_NAO_AUTENTICADO', 'Entre na sua conta para continuar');
const TELEFONE = /^[1-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$/;

/** RN-023: vale o primeiro marcado; sem nenhum, o primeiro da lista. */
function umPrincipal<T extends { principal?: boolean }>(lista: T[]): (T & { principal: boolean })[] {
  const marcado = lista.findIndex((x) => x.principal);
  return lista.map((x, i) => ({ ...x, principal: i === Math.max(marcado, 0) }));
}

export const clientesDeTeste = [
  http.get(`${V1}/sessao`, ({ request }) => {
    const conta = contaDoToken(request);
    return conta ? ok(perfilDe(conta)) : naoAutenticado();
  }),

  http.put(`${V1}/sessao`, async ({ request }) => {
    const conta = contaDoToken(request);
    if (!conta) return naoAutenticado();
    const b = (await request.json()) as EdicaoDoPerfil;

    if (b.cpf && !/^[0-9]{11}$/.test(b.cpf)) return falha(422, 'ERR_DOCUMENTO_INVALIDO', 'CPF inválido. Confira os números', { cpf: 'CPF inválido. Confira os números' });
    // RN-020: um CPF por conta. Na API quem decide é o índice único do banco.
    const emOutraConta = b.cpf && [...dados.entries()].some(([email, d]) => email !== conta.email && d.cpf === b.cpf);
    if (emOutraConta) {
      const mensagem = 'Este CPF já está em outra conta. Fale com o suporte';
      return falha(409, 'ERR_CPF_EM_USO', mensagem, { cpf: mensagem });
    }
    const campos: Record<string, string> = {};
    if (b.nome.trim().split(/\s+/).length < 2) campos.nome = 'Informe nome e sobrenome';
    if (b.telefones.length > 5) campos.telefones = 'Máximo 5 itens';
    if (b.enderecos.length > 5) campos.enderecos = 'Máximo 5 itens';
    b.telefones.forEach((t, i) => {
      if (!TELEFONE.test(t.numero)) campos[`telefones[${i}].numero`] = 'Telefone inválido. Use DDD e número, celular ou fixo';
    });
    b.enderecos.forEach((e, i) => {
      if (!/^[0-9]{8}$/.test(e.cep)) campos[`enderecos[${i}].cep`] = 'CEP inválido';
      if (!e.uf) campos[`enderecos[${i}].uf`] = 'UF inválida';
      for (const campo of ['rotulo', 'destinatario', 'logradouro', 'numero', 'bairro', 'cidade'] as const) {
        if (!e[campo]?.trim()) campos[`enderecos[${i}].${campo}`] = 'Campo obrigatório';
      }
    });
    if (Object.keys(campos).length) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', campos);

    conta.nome = b.nome.trim();
    dados.set(conta.email, {
      cpf: b.cpf ?? null,
      telefones: umPrincipal(b.telefones).map((t) => ({ id: t.id ?? id(), numero: t.numero, rotulo: t.rotulo, whatsapp: t.whatsapp ?? false, principal: t.principal })),
      enderecos: umPrincipal(b.enderecos).map((e) => ({ ...e, id: e.id ?? id(), complemento: e.complemento ?? null })),
    });
    return ok(perfilDe(conta));
  }),

  // RN-025: só o CEP de Uberlândia é conhecido; 00000000 simula o serviço fora do ar.
  http.get(`${V1}/ceps/:cep`, ({ params }) => {
    consultasDeCep++;
    const cep = String(params.cep);
    if (cep === '00000000') return falha(503, 'ERR_SERVICO_INDISPONIVEL', 'Serviço indisponível no momento. Tente de novo em instantes');
    if (cep === '38400000') return ok({ cep, logradouro: 'Rua dos Testes', bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG' });
    // CEP único de cidade: vem sem rua nem bairro.
    if (cep === '38990000') return ok({ cep, logradouro: '', bairro: '', cidade: 'Douradoquara', uf: 'MG' });
    return falha(404, 'ERR_CEP_NAO_ENCONTRADO', 'Não achamos este CEP. Preencha o endereço à mão');
  }),
];
