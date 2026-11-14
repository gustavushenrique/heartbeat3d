/* @ds-bundle: {"format":4,"namespace":"PN","components":[{"name":"Button"},{"name":"Badge"},{"name":"PlatePreview"},{"name":"PalettePicker"},{"name":"ProductCard"},{"name":"PersonalizeField"},{"name":"CartSummary"},{"name":"OrdersTable"},{"name":"MarbleBackground"}]} */
(function () {
  var React = window.React, h = React.createElement;
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }

  var FIL = { preto: 'var(--fil-preto)', branco: 'var(--fil-branco)', verde: 'var(--fil-verde)', marinho: 'var(--fil-marinho)' };
  /* highlight = cor da 1ª linha (destaque). Em Deep Blue e Build Passing o destaque vai em branco:
     verde sobre marinho (~3.3:1) e preto sobre verde perdem leitura à distância; a cor de destaque fica na borda. */
  var PALETTES = [
    { id: 'dark', name: 'Dark Mode', base: 'preto', text: 'branco', accent: 'verde', highlight: 'verde' },
    { id: 'light', name: 'Light Mode', base: 'branco', text: 'preto', accent: 'verde', highlight: 'verde' },
    { id: 'build', name: 'Build Passing', base: 'verde', text: 'branco', accent: 'preto', highlight: 'branco', door: false },
    { id: 'deep', name: 'Deep Blue', base: 'marinho', text: 'branco', accent: 'verde', highlight: 'branco' }
  ];
  /* ids antigos continuam funcionando */
  var ALIAS = { palmeiras: 'dark', alviverde: 'light', verdao: 'build', marinho: 'deep' };
  function pal(p) { if (!p) return PALETTES[0]; if (typeof p === 'string') { var id = ALIAS[p] || p; return PALETTES.filter(function (x) { return x.id === id; })[0] || PALETTES[0]; } return p; }

  var ICONS = {
    check: 'M5 12.5l4.5 4.5L19 7.5',
    alert: 'M12 7v6M12 16.5v.5',
    clock: 'M12 7v5l3 2',
    dot: null
  };
  function Icon(name) {
    if (name === 'clock') return h('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.5, strokeLinecap: 'round', 'aria-hidden': 'true' }, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: ICONS.clock }));
    if (name === 'check' || name === 'alert') return h('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] }), name === 'alert' ? h('circle', { cx: 12, cy: 12, r: 10, strokeWidth: 2.2 }) : null);
    return h('span', { className: 'pn-badge-dot', 'aria-hidden': 'true' });
  }

  function Button(props) {
    var variant = props.variant || 'primary', size = props.size, block = props.block;
    var rest = Object.assign({}, props); delete rest.variant; delete rest.size; delete rest.block; delete rest.className;
    return h('button', Object.assign({ type: 'button' }, rest, { className: cx('pn-btn', 'pn-btn-' + variant, size === 'sm' && 'pn-btn-sm', block && 'pn-btn-block', props.className) }), props.children);
  }

  function Badge(props) {
    var icon = props.icon || (props.dot ? 'dot' : null);
    return h('span', { className: cx('pn-badge', 'pn-badge-' + (props.tone || 'neutral')) }, icon ? Icon(icon) : null, props.children);
  }

  function PlatePreview(props) {
    var p = pal(props.palette), lines = props.lines || ['HTTP/1.1 200 OK'];
    var plate = h('div', { className: cx('pn-plate', 'pn-plate-' + (props.size || 'md')), role: 'img', 'aria-label': 'Prévia da placa, paleta ' + p.name + ': ' + lines.join(' / '),
      style: { background: FIL[p.base], color: FIL[p.text], borderColor: FIL[p.accent] } },
      lines.map(function (l, i) { return h('div', { key: i, className: cx('pn-plate-line', i === 0 && 'pn-plate-first'), style: i === 0 ? { color: FIL[p.highlight || p.accent] } : null }, l); }));
    return props.bare ? plate : h('div', { className: 'pn-plate-wrap' }, plate);
  }

  function Chips(props) {
    var p = pal(props.palette);
    return h('span', { className: 'pn-chips', 'aria-hidden': 'true' }, [p.base, p.text, p.accent].map(function (c, i) { return h('span', { key: i, className: 'pn-chip', style: { background: FIL[c] } }); }));
  }

  function PalettePicker(props) {
    var st = React.useState(pal(props.defaultValue || 'dark').id);
    var value = pal(props.value != null ? props.value : st[0]).id;
    var list = props.palettes || PALETTES;
    function pick(id) { st[1](id); if (props.onChange) props.onChange(id); }
    return h('fieldset', { className: 'pn-palettes' },
      h('legend', null, props.label || 'Paleta de cores'),
      h('div', { role: 'radiogroup', 'aria-label': props.label || 'Paleta de cores', style: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' } },
        list.map(function (p) {
          return h('button', { key: p.id, type: 'button', role: 'radio', 'aria-checked': String(value === p.id), className: 'pn-swatch', onClick: function () { pick(p.id); } },
            h(Chips, { palette: p }), p.name);
        })));
  }

  function ProductCard(props) {
    return h('a', { className: 'pn-card', href: props.href || '#' },
      h(PlatePreview, { palette: props.palette, lines: props.lines, size: 'md' }),
      h('div', { className: 'pn-card-body' },
        h('span', { className: 'pn-eyebrow' }, props.category),
        h('h3', { className: 'pn-card-title' }, props.title),
        h('div', { className: 'pn-card-foot' },
          h('span', { className: 'pn-price' }, props.price || '[PREÇO]'),
          props.badge ? h(Badge, { tone: props.badgeTone || 'marinho' }, props.badge) : h('span', { className: 'pn-card-swatches' }, (props.palettes || ['dark', 'deep']).map(function (id) { return h(Chips, { key: id, palette: id }); })))));
  }

  var fid = 0;
  function PersonalizeField(props) {
    var st = React.useState(props.defaultValue || '');
    var idRef = React.useRef('pn-f' + (++fid));
    var value = props.value != null ? props.value : st[0];
    var max = props.max || 12, over = value.length > max, id = idRef.current;
    return h('div', { className: 'pn-field' },
      h('label', { htmlFor: id }, props.label || 'Texto da placa'),
      h('input', { id: id, className: 'pn-input', value: value, placeholder: props.placeholder, 'aria-invalid': String(over), 'aria-describedby': id + '-m',
        onChange: function (e) { st[1](e.target.value); if (props.onChange) props.onChange(e.target.value); } }),
      h('div', { className: 'pn-field-meta', id: id + '-m' },
        over ? h('span', { className: 'pn-err' }, 'Máximo de ' + max + ' caracteres para manter a legibilidade.') : h('span', null, props.hint || 'Letras, números e símbolos simples.'),
        h('span', { className: 'pn-count' }, value.length + '/' + max)));
  }

  function CartSummary(props) {
    var items = props.items || [];
    return h('section', { className: 'pn-summary', 'aria-label': 'Resumo do pedido' },
      h('h3', null, props.title || 'Resumo do pedido'),
      items.map(function (it, i) {
        return h('div', { key: i, className: 'pn-item' },
          h('div', { className: 'pn-item-thumb' }, h(PlatePreview, { bare: true, palette: it.palette, lines: it.lines, size: 'sm' })),
          h('div', null,
            h('div', { className: 'pn-item-name' }, it.title),
            h('div', { className: 'pn-item-var' }, it.variant + (it.qty > 1 ? ' · ' + it.qty + 'x' : '')),
            it.custom ? h('div', { className: 'pn-item-custom' }, 'texto: "' + it.custom + '"') : null),
          h('span', { className: 'pn-price' }, it.price));
      }),
      h('div', { className: 'pn-lines' },
        h('div', { className: 'pn-line' }, h('span', null, 'Subtotal'), h('span', null, props.subtotal || '[SUBTOTAL]')),
        h('div', { className: 'pn-line' }, h('span', null, 'Frete'), h('span', null, props.frete || '[FRETE]')),
        h('div', { className: 'pn-line' }, h('span', null, 'Produção'), h('span', null, props.prazo || '[N] dias úteis'))),
      h('div', { className: 'pn-total' }, h('span', null, 'Total'), h('span', null, props.total || '[TOTAL]')),
      h(Button, { variant: 'primary', block: true }, props.cta || 'Finalizar compra'));
  }

  var STATUS = {
    pago: ['marinho', 'Pago', 'dot'], fila: ['neutral', 'Na fila', 'dot'], imprimindo: ['warn', 'Imprimindo', 'clock'],
    enviado: ['verde', 'Enviado', 'check'], atrasado: ['danger', 'Atrasado', 'alert']
  };
  function OrdersTable(props) {
    var rows = props.orders || [];
    return h('div', { className: 'pn-table-wrap' },
      h('table', { className: 'pn-table' },
        h('thead', null, h('tr', null, ['Pedido', 'Cliente', 'Produto', 'Paleta', 'Personalização', 'Status', 'Prazo', ''].map(function (c, i) { return h('th', { key: i, scope: 'col' }, c); }))),
        h('tbody', null, rows.map(function (o) {
          var s = STATUS[o.status] || STATUS.fila, p = pal(o.palette);
          return h('tr', { key: o.id },
            h('td', { className: 'pn-mono' }, '#' + o.id),
            h('td', null, o.cliente),
            h('td', null, o.produto),
            h('td', null, h('span', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center' } }, h(Chips, { palette: p }), p.name)),
            h('td', { className: o.custom ? 'pn-mono' : 'pn-muted' }, o.custom || '—'),
            h('td', null, h(Badge, { tone: s[0], icon: s[2] }, s[1])),
            h('td', { className: o.status === 'atrasado' ? '' : 'pn-muted', style: o.status === 'atrasado' ? { color: 'var(--danger)', fontWeight: 600 } : null }, o.prazo),
            h('td', null, h(Button, { variant: 'ghost', size: 'sm' }, o.status === 'pago' || o.status === 'fila' ? 'Gerar SVG' : 'Detalhes')));
        }))));
  }

  /* Veios de mármore em SVG vetorial, atrás do conteúdo. Cores pelos tokens marble-*, traço constante (non-scaling-stroke).
     O contêiner precisa de position:relative + z-index:0 para o z-index:-1 ficar atrás do conteúdo e na frente do fundo. */
  var VEINS = [
    ['halo', 'M -40 200 C 230 150, 450 320, 700 285 S 1100 385, 1480 315', 16],
    ['halo', 'M -40 690 C 190 640, 450 760, 660 700 S 1010 600, 1190 665 S 1380 810, 1480 785', 14],
    ['vein', 'M -40 200 C 230 150, 450 320, 700 285 S 1100 385, 1480 315', 1.3],
    ['vein', 'M -40 690 C 190 640, 450 760, 660 700 S 1010 600, 1190 665 S 1380 810, 1480 785', 1.2],
    ['fine', 'M 700 285 C 760 350, 815 425, 955 470 S 1100 530, 1185 570', 0.9],
    ['fine', 'M 450 730 C 490 800, 425 850, 505 930', 0.8],
    ['fine', 'M 255 185 C 295 120, 270 55, 340 -30', 0.7],
    ['fine', 'M 910 -30 C 950 80, 855 160, 1000 240 S 1200 400, 1320 445 S 1415 520, 1480 530', 0.7],
    ['fine', 'M -40 445 C 300 470, 550 415, 850 480 S 1270 545, 1480 520', 0.6]
  ];
  function MarbleBackground(props) {
    var fixed = props.fixed !== false;
    return h('svg', { 'aria-hidden': 'true', focusable: 'false', viewBox: '0 0 1440 900', preserveAspectRatio: 'xMidYMid slice', fill: 'none',
      style: { position: fixed ? 'fixed' : 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: -1, pointerEvents: 'none', display: 'block' } },
      VEINS.map(function (v, i) {
        return h('path', { key: i, d: v[1], vectorEffect: 'non-scaling-stroke', strokeLinecap: 'round', style: { stroke: 'var(--marble-' + v[0] + ')', strokeWidth: v[2] } });
      }));
  }

  window.PN = { MarbleBackground: MarbleBackground, Button: Button, Badge: Badge, PlatePreview: PlatePreview, PalettePicker: PalettePicker, ProductCard: ProductCard, PersonalizeField: PersonalizeField, CartSummary: CartSummary, OrdersTable: OrdersTable, PALETTES: PALETTES };
})();
