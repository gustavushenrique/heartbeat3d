import { useState, type ReactNode } from 'react';
import type { AdminOrderRow, Material, OrderStatus, PaletteId } from '@/api/types';
import {
  CampoDeData,
  Carrossel,
  Badge,
  Button,
  ButtonLink,
  CartSummary,
  ChipButton,
  ChipGroup,
  Icon,
  MarbleBackground,
  OptionGroup,
  OrdersTable,
  PalettePicker,
  PersonalizeField,
  PlatePreview,
  ProductCard,
  ProductCardSkeleton,
  StatusBadge,
  TextField,
  type IconName,
} from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { coresDaPaleta, coresDoSlug, paletasDosSlugs, usePaletteMap } from '@/lib/palettes';
import { validateCustomText } from '@/lib/personalization';
import type { Personalizacao } from '@/api/endpoints';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import { notify, notifyFromProblem } from '@/components/Toast';
import styles from './ComponentsPage.module.css';

const STATUSES: OrderStatus[] = ['aguardando_pagamento', 'pago', 'fila', 'imprimindo', 'enviado', 'entregue', 'atrasado', 'cancelado'];
const ICONS: IconName[] = ['cart', 'check', 'checkDouble', 'alert', 'clock', 'hourglass', 'x', 'lock', 'box', 'truck', 'info', 'search', 'copy', 'file', 'pencil', 'sun', 'moon'];

const TERMINAL: Personalizacao = {
  ativa: true,
  obrigatoria: true,
  rotulo: 'Nome no terminal',
  exemplo: 'marina',
  max_caracteres: 12,
  padrao: '^[a-z0-9._-]+$',
  modelo: '{texto}@quarto:~$',
};

const SAMPLE_ROWS: AdminOrderRow[] = [
  { id: 'ord_0012', number: '0012', customerName: 'Marina Lopes', productTitle: 'Nome em JSON', paletteId: 'light', customText: 'marina', status: 'pago', dueDate: '2026-11-18' },
  { id: 'ord_0008', number: '0008', customerName: 'Carla Mendes', productTitle: 'Compilando sono… 99%', paletteId: 'build', status: 'imprimindo', dueDate: '2026-11-14' },
  { id: 'ord_0007', number: '0007', customerName: 'Bruno Alves', productTitle: 'DevOps', paletteId: 'build', status: 'atrasado', dueDate: '2026-11-10' },
  { id: 'ord_0006', number: '0006', customerName: 'Ana Souza', productTitle: '404 – Quarto não encontrado', paletteId: 'dark', status: 'enviado', dueDate: '2026-11-08' },
];

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className={styles.block} aria-labelledby={`b-${title}`}>
      <header className={styles.blockHead}>
        <h2 id={`b-${title}`} className={styles.h2}>
          {title}
        </h2>
        {note && <p className={styles.note}>{note}</p>}
      </header>
      {children}
    </section>
  );
}

export function ComponentsPage() {
  const { map, palettes, isPending } = usePaletteMap();
  const [pal, setPal] = useState<PaletteId>('deep');
  const [size, setSize] = useState('g');
  const [mat, setMat] = useState<Material>('petg');
  const [ship, setShip] = useState('pac');
  const [name, setName] = useState('');
  const [chip, setChip] = useState('todas');

  const nameErr = validateCustomText(name, TERMINAL, 12);
  const lines = [name.trim() ? TERMINAL.modelo!.replace('{texto}', name.trim()) : 'lucas@quarto:~$', 'whoami'];

  return (
    <div className={styles.shell}>
      <MarbleBackground />
      <header className={styles.top}>
        <div className={`container ${styles.topInner}`}>
          <div>
            <span className="eyebrow">/dev/componentes</span>
            <h1 className={styles.h1}>Design system</h1>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className={`container ${styles.main}`}>
        {isPending && <p className={styles.note}>Carregando paletas de /api/palettes…</p>}

        <Block title="Button" note="primary (um por tela) · secondary · ghost · sm (só na tabela do admin) · block · loading · disabled">
          <div className={styles.row}>
            <Button>Adicionar ao carrinho</Button>
            <Button variant="secondary">Calcular frete</Button>
            <Button variant="ghost">Gerar SVG</Button>
            <Button size="sm" variant="secondary">
              Pequeno
            </Button>
            <Button loading>Enviando</Button>
            <Button disabled>Indisponível</Button>
            <ButtonLink to="/" variant="secondary">
              Link com cara de botão
            </ButtonLink>
          </div>
          <div className={styles.narrow}>
            <Button block>Finalizar compra</Button>
          </div>
        </Block>

        <Block title="Badge" note="Status sempre com ícone + texto. Enviado (check) e Atrasado (alerta) têm formas diferentes.">
          <div className={styles.row}>
            <Badge tone="marinho">Personalizável</Badge>
            <Badge tone="neutral">Novo</Badge>
          </div>
          <div className={styles.row}>
            {STATUSES.map((s) => (
              <StatusBadge key={s} status={s} />
            ))}
          </div>
        </Block>

        <Block title="Icon" note="Traço 1.75px em currentColor. 20px na interface, 16px em tabelas.">
          <div className={styles.row}>
            {ICONS.map((n) => (
              <span key={n} className={styles.icon} title={n}>
                <Icon name={n} />
                <code>{n}</code>
              </span>
            ))}
          </div>
        </Block>

        <Block title="PlatePreview" note="lg (produto) · md (card) · sm (carrinho) · xs (resumo) · sem paleta = esqueleto">
          <PlatePreview palette={coresDoSlug(map, pal)} size="lg" lines={['HTTP/1.1 200 OK', 'Access-Control-Allow-Origin: *', 'Connection: keep-alive', 'Location: /sala-de-estar']} />
          <div className={styles.row}>
            {palettes.map((p) => (
              <PlatePreview key={p.slug} palette={coresDaPaleta(p)} size="md" bare lines={['404', 'Quarto não encontrado']} />
            ))}
          </div>
          <div className={styles.row}>
            <PlatePreview palette={coresDoSlug(map, 'dark')} size="sm" bare lines={['ana@quarto:~$', 'whoami']} />
            <PlatePreview palette={coresDoSlug(map, 'deep')} size="xs" bare lines={['HTTP/1.1 200 OK', 'Connection: keep-alive']} />
            <PlatePreview size="md" bare lines={['', '']} />
          </div>
        </Block>

        <Block title="Texturas" note="Placas de impressão PEI: lisa, texturizada, efeito fibra de carbono e diamante, sobre cada cor de base. Formatos retangular, quadrado e círculo.">
          {(['lisa', 'texturizada', 'fibra-carbono', 'diamante'] as const).map((t) => (
            <div key={t} className={styles.textureRow}>
              <code className={styles.textureName}>{t}</code>
              <div className={styles.row}>
                {(['preto', 'marinho', 'verde', 'branco'] as const).map((base) => (
                  <PlatePreview
                    key={base}
                    bare
                    size="md"
                    texture={t}
                    palette={{ name: `base ${base}`, base, text: base === 'branco' ? 'preto' : 'branco', accent: base === 'verde' ? 'preto' : 'verde', highlight: base === 'verde' ? 'branco' : 'verde' }}
                    lines={['HTTP/1.1 200 OK', `base: ${base}`]}
                  />
                ))}
                <PlatePreview bare size="md" texture={t} shape={{ aspectRatio: 1, rounded: true }} palette={coresDoSlug(map, 'dark')} lines={['Ctrl+S', 'na vida']} />
                <PlatePreview bare size="md" texture={t} shape={{ aspectRatio: 1, rounded: false }} palette={coresDoSlug(map, 'deep')} lines={['404', 'Quarto não', 'encontrado']} />
              </div>
            </div>
          ))}
          <div className={styles.split}>
            <PlatePreview size="lg" texture="diamante" palette={coresDoSlug(map, 'dark')} lines={['HTTP/1.1 200 OK', 'Connection: keep-alive', 'Location: /sala']} />
            <PlatePreview size="lg" texture="fibra-carbono" palette={coresDoSlug(map, 'dark')} lines={['HTTP/1.1 200 OK', 'Connection: keep-alive', 'Location: /sala']} />
          </div>
        </Block>

        <Block title="PalettePicker" note="Grupo de rádio (setas do teclado). Lista vem de /api/palettes. Na porta, Build Passing some.">
          <PalettePicker palettes={palettes} value={pal} onChange={setPal} />
          <PalettePicker label="Paleta (placa de porta)" palettes={palettes.filter((p) => p.permitida_em_porta)} value={pal} onChange={setPal} />
        </Block>

        <Block title="OptionGroup" note="pill (tamanho/material) · card (frete/pagamento)">
          <OptionGroup
            legend="Tamanho"
            value={size}
            onChange={setSize}
            options={[
              { value: 'g', label: '24 × 12 cm · porta' },
              { value: 'm', label: '18 × 9 cm · quarto' },
            ]}
          />
          <OptionGroup
            legend="Material"
            value={mat}
            onChange={setMat}
            options={[
              { value: 'petg', label: 'PETG · área externa' },
              { value: 'pla', label: 'PLA · área interna' },
            ]}
          />
          <div className={styles.narrow}>
            <OptionGroup
              legend="Frete"
              variant="card"
              layout="column"
              value={ship}
              onChange={setShip}
              options={[
                { value: 'pac', label: 'PAC', detail: 'Entrega em 8 dias úteis após a produção', aside: formatMoney(2290) },
                { value: 'sedex', label: 'SEDEX', detail: 'Entrega em 3 dias úteis após a produção', aside: formatMoney(3890) },
                { value: 'retirada', label: 'Retirar em Uberlândia/MG', detail: 'Combinamos o local pelo WhatsApp', aside: 'grátis' },
              ]}
            />
          </div>
        </Block>

        <Block title="Chips" note="Filtro: selecionado = ink cheio">
          <ChipGroup label="Exemplo de filtro">
            {['todas', 'porta', 'profissao', 'humor'].map((c) => (
              <ChipButton key={c} active={chip === c} onClick={() => setChip(c)}>
                {c}
              </ChipButton>
            ))}
          </ChipGroup>
        </Block>

        <Block title="PersonalizeField" note="Contador, limite por tamanho e regex. Teste com maiúsculas, espaço ou mais de 12 caracteres.">
          <div className={styles.split}>
            <div className={styles.narrow}>
              <PersonalizeField label={TERMINAL.rotulo!} placeholder={TERMINAL.exemplo!} required value={name} onChange={setName} max={12} error={nameErr} />
            </div>
            <PlatePreview palette={coresDoSlug(map, 'dark')} size="md" lines={lines} />
          </div>
          <div className={styles.split}>
            <div className={styles.narrow}>
              <PersonalizeField label="Estado de erro (forçado)" value="nome-muito-comprido-mesmo" onChange={() => {}} max={12} error="tooLong" />
            </div>
            <div className={styles.narrow}>
              <TextField label="TextField com erro" defaultValue="ana@" error="E-mail inválido. Confira o endereço." />
            </div>
          </div>
        </Block>

        <Block title="Carrossel" note="Passa sozinho a cada 6 s; para com o ponteiro ou o foco e retoma de onde parou; parado quando o sistema pede menos movimento. Setas por cima do conteúdo e tracinhos que enchem no tempo do slide (RN-174).">
          <Carrossel
            rotulo="Exemplo"
            slides={['Black Friday', 'Kits prontos', 'Monte a sua placa'].map((t) => ({ id: t, rotulo: t, conteudo: <p className={styles.narrow}>{t}</p> }))}
          />
        </Block>

        <Block title="CampoDeData" note="Digita dd/mm/aaaa ou escolhe no calendário. Setas, PageUp/PageDown (Shift: ano), Home/End e Esc. O valor é AAAA-MM-DD, o formato da API.">
          <ExemploDeData />
        </Block>

        <Block title="ProductCard" note="Hover/foco: sobe 6px + sombra; placa cresce 4% e inclina -1°. Reduzir movimento: só a sombra.">
          <div className={styles.cards}>
            <ProductCard
              to="/produto/http-200-ok"
              title="HTTP/1.1 200 OK"
              category="Placa de porta"
              price={formatMoney(9990)}
              palette={coresDoSlug(map, 'deep')}
              lines={['HTTP/1.1 200 OK', 'Connection: keep-alive']}
              palettes={paletasDosSlugs(map, ['dark', 'light', 'deep'])}
            />
            <ProductCard
              to="/produto/terminal-com-nome"
              title="Terminal com nome"
              category="Personalizada"
              price={formatMoney(6990)}
              palette={coresDoSlug(map, 'dark')}
              lines={['lucas@quarto:~$', 'whoami']}
              badge="Personalizável"
            />
            <ProductCardSkeleton />
          </div>
        </Block>

        <Block title="CartSummary" note="CTA aceita link ou botão">
          <div className={styles.split}>
            <div className={styles.summary}>
              <CartSummary
                items={[
                  {
                    key: '1',
                    title: 'HTTP/1.1 200 OK',
                    variant: 'Deep Blue · 24 × 12 cm · PETG',
                    price: formatMoney(10990),
                    palette: coresDoSlug(map, 'deep'),
                    lines: ['HTTP/1.1 200 OK', 'Connection: keep-alive', 'Location: /sala'],
                  },
                  {
                    key: '2',
                    title: 'Terminal com nome',
                    variant: 'Dark Mode · 24 × 12 cm · PLA',
                    price: formatMoney(13980),
                    qty: 2,
                    palette: coresDoSlug(map, 'dark'),
                    lines: ['ana@quarto:~$', 'whoami'],
                    custom: 'ana',
                  },
                ]}
                subtotal={formatMoney(24970)}
                shipping={formatMoney(2290)}
                production="5 dias úteis"
                total={formatMoney(27260)}
                cta={{ label: 'Finalizar compra', onClick: () => {} }}
              />
            </div>
            <div className={styles.summary}>
              <CartSummary title="Resumo" subtotal={formatMoney(9990)} shipping="informe o CEP" production="5 dias úteis" total={formatMoney(9990)} cta={{ label: 'Ir para o checkout', to: '/carrinho' }} />
            </div>
          </div>
        </Block>

        <Block title="Avisos (Toast)" note="Status HTTP no chip. Topo à direita, até 3 por vez; o resto espera na fila. Alt+T leva o foco aos avisos, Esc fecha o focado. O sininho guarda o histórico da sessão.">
          <div className={styles.row}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                notify.ok('Adicionada ao carrinho', {
                  description: 'HTTP/1.1 200 OK · Deep Blue · 24 × 12 cm',
                  actions: [{ label: 'Ver carrinho', to: '/carrinho' }, { label: 'Desfazer', desfazer: true }],
                })
              }
            >
              200 com ações
            </Button>
            <Button variant="secondary" size="sm" onClick={() => notify.ok('Adicionada ao carrinho', { key: 'demo-cart', description: 'Chaveiro sudo · Dark Mode' })}>
              Agrupar ×N (clique várias vezes)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void notify.promise(new Promise((ok) => setTimeout(() => ok({ number: '0042' }), 1800)), {
                  loading: 'Processing… criando o pedido',
                  success: (o) => ({ code: 201, title: 'Pedido criado', description: `Pedido #${(o as { number: string }).number}` }),
                })
              }
            >
              Promise que dá certo
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void notify
                  .promise(new Promise((_, falha) => setTimeout(() => falha({ title: 'Conflito no estoque', status: 409, detail: 'O filamento acabou enquanto você comprava.' }), 1800)), {
                    loading: 'Processing… criando o pedido',
                    success: 'Pedido criado',
                  })
                  .catch(() => {})
              }
            >
              Promise que falha
            </Button>
            <Button variant="secondary" size="sm" onClick={() => notify({ code: 422, title: 'CEP não encontrado', description: 'Confira os 8 dígitos.' })}>
              422
            </Button>
            <Button variant="secondary" size="sm" onClick={() => notifyFromProblem({ title: 'Too Many Requests', status: 429 })}>
              429
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => notifyFromProblem({ title: 'Algo deu errado do nosso lado', status: 500, detail: 'Tente de novo em instantes.' })}
            >
              5xx
            </Button>
            <Button variant="secondary" size="sm" onClick={() => notifyFromProblem(new TypeError('Failed to fetch'))}>
              Falha de rede
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => ['Um', 'Dois', 'Três', 'Quatro', 'Cinco'].forEach((n, i) => notify.ok(`Aviso ${n}`, { description: `Na fila: ${i + 1} de 5.` }))}
            >
              5 seguidos (fila)
            </Button>
          </div>
        </Block>

        <Block title="OrdersTable" note="Atrasado: danger + ícone + texto. Rola dentro da caixa em tela estreita.">
          <OrdersTable
            orders={SAMPLE_ROWS}
            palettes={map}
            renderAction={(o) => (
              <Button variant="ghost" size="sm">
                {o.status === 'pago' || o.status === 'fila' ? 'Gerar SVG' : 'Detalhes'}
              </Button>
            )}
          />
          <OrdersTable orders={[]} palettes={map} caption="Tabela vazia" empty="Nenhum pedido com esse status. Fila zerada." />
        </Block>

        <Block title="MarbleBackground" note="Veios atrás desta página (fixos). Só na loja, nunca no admin. Abaixo, preso a um bloco (fixed=false).">
          <div className={styles.marbleBox}>
            <MarbleBackground fixed={false} />
            <span className={styles.marbleLabel}>fixed=false</span>
          </div>
        </Block>
      </main>
    </div>
  );
}

function ExemploDeData() {
  const [inicio, setInicio] = useState('2026-11-21');
  const [fim, setFim] = useState('');
  return (
    <div className={styles.split}>
      <div className={styles.narrow}>
        <CampoDeData label="Começa em" obrigatorio value={inicio} onChange={setInicio} hint="Obrigatório: sem o “Limpar”." />
      </div>
      <div className={styles.narrow}>
        <CampoDeData label="Termina em" value={fim} min={inicio} onChange={setFim} hint="Opcional, a partir do início." />
      </div>
    </div>
  );
}
