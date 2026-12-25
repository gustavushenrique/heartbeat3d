import { screen } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { entrarComo, entrarComoAdmin } from './handlers/acesso';
import { renderApp } from './renderApp';
import { PEDIDO_DA_ANA } from './handlers/pedidos';

/**
 * Auditoria automática (axe-core) das telas: rótulos, nomes acessíveis, ARIA, listas, ids, landmarks.
 * Contraste não é verificável no jsdom: fica no script `npm run a11y:contraste`.
 */
async function audit(container: HTMLElement) {
  const r = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  const out = r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  return out;
}

const ROUTES: [string, string | RegExp][] = [
  ['/', /Seu quarto/],
  ['/catalogo', 'Catálogo completo'],
  ['/categoria/decoracao?tipo=mesa', 'Placas decorativas'],
  ['/profissoes', 'Profissões'],
  ['/produto/http-200-ok', 'HTTP/1.1 200 OK'],
  ['/produto/suporte-de-headset', 'Suporte de headset'],
  ['/monte-sua-placa', 'Monte a sua placa.'],
  ['/carrinho', 'Carrinho'],
  ['/kits', 'Kits prontos para presentear'],
  ['/kit/setup-do-dev-junior', 'Setup do dev júnior'],
  ['/quem-faz', 'Uma pessoa, uma impressora e muito café.'],
  ['/changelog', 'Changelog'],
  ['/empresas', 'Placas e brindes para empresas'],
  ['/produto/tampa-de-webcam', 'Tampa de webcam'],
  [`/pedido/${PEDIDO_DA_ANA.id}?token=${PEDIDO_DA_ANA.token}`, 'Pedido confirmado!'],
  ['/nao-existe', /dev\/null/],
  ['/conta/entrar', 'Entrar'],
  ['/conta/cadastro', 'Criar conta'],
  ['/conta/esqueci', 'Esqueci minha senha'],
  ['/conta/codigo?email=ana@exemplo.com', 'Digite o código'],
  ['/admin/pedidos', 'Pedidos'],
  ['/admin/pedidos/019e0000-0000-7000-8000-000000009013', 'Pedido #0013'],
  ['/admin/producao', 'Fila de impressão'],
  ['/admin/configuracao', 'Configurações da loja'],
  ['/admin/suporte?id=tkt_1', 'Suporte'],
  ['/admin/faturamento', 'Faturamento'],
  ['/admin/estoque', 'Estoque e compras'],
  ['/admin/calculadora', 'Calculadora de preço'],
  ['/admin/personalizacao', 'Cores e materiais'],
  ['/admin/orcamentos', 'Orçamentos e lista de espera'],
  ['/admin/produtos', 'Produtos'],
  ['/admin/cupons', 'Cupons'],
  ['/admin/cupons/novo', 'Sem código'],
  ['/admin/banners', 'Banners da home'],
  ['/admin/banners/novo', 'Sem título'],
  ['/admin/produtos/019b0000-0000-7000-8000-000000001000', 'HTTP/1.1 200 OK'],
  ['/admin/kits', 'Kits'],
  ['/admin/kits/novo', 'Sem título'],
  ['/admin/profissoes', 'Profissões'],
  ['/dev/componentes', 'Design system'],
];

describe('acessibilidade (axe-core)', () => {
  it.each(ROUTES)('%s não tem violações', async (path, title) => {
    // As telas do admin exigem o papel (RN-014).
    if (path.startsWith('/admin')) entrarComoAdmin();
    const { container } = renderApp(path);
    await screen.findByRole('heading', { level: 1, name: title });
    // espera os dados chegarem (MSW) antes de auditar
    await new Promise((r) => setTimeout(r, 60));
    expect(await audit(container)).toEqual([]);
  });

  it.each(['/conta', '/conta/dados', '/conta/enderecos', '/conta/suporte', '/conta/suporte/novo', '/conta/suporte/tkt_1'])('%s (logado) não tem violações', async (path) => {
    entrarComo('ana@exemplo.com');
    const { container } = renderApp(path);
    await screen.findByRole('heading', { level: 1, name: 'Oi, Ana' });
    await new Promise((r) => setTimeout(r, 80));
    expect(await audit(container)).toEqual([]);
  });
});
