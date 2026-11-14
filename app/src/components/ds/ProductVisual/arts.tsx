import type { ReactNode } from 'react';

/**
 * Ilustrações dos acessórios de setup (viewBox 0 0 200 120, chão em y = 108).
 * Classes: p = peça impressa (cor da base), a = detalhe (cor de destaque),
 * o = objeto que não vendemos (headset, notebook…), só contorno neutro; ol = linha do objeto (cabo, haste).
 * São ilustrações provisórias até existirem fotos reais.
 */
export const ARTS: Record<string, ReactNode> = {
  headset: (
    <>
      <rect className="p" x="68" y="98" width="64" height="10" rx="4" />
      <rect className="p" x="95" y="44" width="10" height="56" rx="3" />
      <path className="p" d="M76 46 Q100 30 124 46 L124 51 Q100 36 76 51 Z" />
      <rect className="a" x="95" y="70" width="10" height="5" />
      <path className="ol" d="M73 52 Q100 18 127 52" strokeWidth="6" />
      <rect className="o" x="63" y="50" width="16" height="28" rx="7" />
      <rect className="o" x="121" y="50" width="16" height="28" rx="7" />
    </>
  ),
  notebook: (
    <>
      <path className="p" d="M44 106 L152 74 L156 80 L54 108 Z" />
      <rect className="p" x="142" y="78" width="12" height="30" rx="2" />
      <path className="a" d="M44 106 L48 96 L54 95 L52 107 Z" />
      <path className="o" d="M56 98 L146 72 L148 76 L58 102 Z" />
      <path className="o" d="M146 72 L128 20 L133 18 L150 70 Z" />
      <path className="ol" d="M132 24 L147 66" strokeWidth="1" />
    </>
  ),
  'notebook-vertical': (
    <>
      <rect className="p" x="62" y="88" width="76" height="20" rx="5" />
      <rect className="a" x="62" y="104" width="76" height="4" rx="2" />
      <rect className="o" x="92" y="16" width="16" height="80" rx="3" />
      <rect className="o" x="114" y="30" width="10" height="66" rx="2" />
      <rect className="p" x="88" y="80" width="40" height="10" rx="2" />
    </>
  ),
  celular: (
    <>
      <path className="p" d="M84 108 L122 108 L112 46 L104 46 Z" />
      <rect className="p" x="70" y="98" width="34" height="10" rx="3" />
      <rect className="a" x="70" y="94" width="8" height="6" rx="1" />
      <path className="o" d="M80 96 L96 34 L114 38 L98 100 Z" />
      <path className="ol" d="M86 90 L99 41 L109 43 L96 92 Z" strokeWidth="1" />
    </>
  ),
  tablet: (
    <>
      <path className="p" d="M86 108 L130 108 L118 52 L110 52 Z" />
      <rect className="p" x="56" y="98" width="52" height="10" rx="3" />
      <rect className="a" x="56" y="94" width="10" height="6" rx="1" />
      <path className="o" d="M62 96 L84 18 L130 30 L108 100 Z" />
    </>
  ),
  cabos: (
    <>
      <path className="ol" d="M76 72 C74 44 50 50 34 30" strokeWidth="3" />
      <path className="ol" d="M100 72 C100 40 104 30 96 14" strokeWidth="3" />
      <path className="ol" d="M124 72 C126 46 150 48 166 28" strokeWidth="3" />
      <rect className="p" x="58" y="70" width="84" height="38" rx="9" />
      <circle className="o" cx="76" cy="80" r="5" />
      <circle className="o" cx="100" cy="80" r="5" />
      <circle className="o" cx="124" cy="80" r="5" />
      <rect className="a" x="70" y="98" width="60" height="4" rx="2" />
    </>
  ),
  controle: (
    <>
      <rect className="p" x="70" y="98" width="60" height="10" rx="4" />
      <rect className="p" x="94" y="66" width="12" height="34" rx="2" />
      <path className="o" d="M62 66 q0-16 16-16 h44 q16 0 16 16 l5 18 q3 12-7 12 q-7 0-11-9 l-5-7 h-42 l-5 7 q-4 9-11 9 q-10 0-7-12 z" />
      <circle className="ol" cx="80" cy="64" r="5" strokeWidth="1.5" />
      <circle className="ol" cx="120" cy="64" r="5" strokeWidth="1.5" />
      <rect className="a" x="94" y="86" width="12" height="4" />
    </>
  ),
  'controle-duplo': (
    <>
      <rect className="p" x="34" y="98" width="132" height="10" rx="4" />
      <rect className="p" x="58" y="70" width="10" height="30" rx="2" />
      <rect className="p" x="132" y="70" width="10" height="30" rx="2" />
      <rect className="a" x="96" y="98" width="8" height="10" />
      <path className="o" d="M34 70 q0-13 13-13 h26 q13 0 13 13 l4 14 q2 10-6 10 q-6 0-9-7 l-4-6 h-22 l-4 6 q-3 7-9 7 q-8 0-6-10 z" />
      <path className="o" d="M108 70 q0-13 13-13 h26 q13 0 13 13 l4 14 q2 10-6 10 q-6 0-9-7 l-4-6 h-22 l-4 6 q-3 7-9 7 q-8 0-6-10 z" />
    </>
  ),
  'controle-parede': (
    <>
      <rect className="o" x="30" y="10" width="140" height="98" rx="2" />
      <rect className="p" x="56" y="30" width="12" height="22" rx="3" />
      <rect className="p" x="132" y="30" width="12" height="22" rx="3" />
      <rect className="a" x="56" y="30" width="12" height="4" />
      <rect className="a" x="132" y="30" width="12" height="4" />
      <path className="o" d="M40 62 q0-12 12-12 h28 q12 0 12 12 l4 13 q2 9-6 9 q-5 0-8-6 l-4-6 h-24 l-4 6 q-3 6-8 6 q-8 0-6-9 z" />
      <path className="o" d="M116 62 q0-12 12-12 h28 q12 0 12 12 l4 13 q2 9-6 9 q-5 0-8-6 l-4-6 h-24 l-4 6 q-3 6-8 6 q-8 0-6-9 z" />
    </>
  ),
  gancho: (
    <>
      <rect className="o" x="20" y="20" width="160" height="14" rx="2" />
      <path className="p" d="M92 34 h16 v34 q0 16 16 16 h4 v10 h-6 q-30 0-30-26 z" />
      <rect className="a" x="92" y="34" width="16" height="4" />
      <path className="ol" d="M86 98 Q110 62 134 98" strokeWidth="6" />
      <rect className="o" x="76" y="94" width="16" height="22" rx="7" />
      <rect className="o" x="128" y="94" width="16" height="22" rx="7" />
    </>
  ),
  jogos: (
    <>
      <rect className="o" x="66" y="34" width="12" height="66" rx="2" />
      <rect className="o" x="80" y="34" width="12" height="66" rx="2" />
      <rect className="o" x="94" y="34" width="12" height="66" rx="2" />
      <rect className="o" x="108" y="40" width="12" height="60" rx="2" transform="rotate(12 114 100)" />
      <path className="p" d="M54 108 V64 h8 v34 h80 V64 h8 v44 z" />
      <rect className="a" x="62" y="100" width="80" height="4" />
    </>
  ),
  keycap: (
    <>
      <path className="p" d="M64 108 L136 108 L126 50 L74 50 Z" />
      <path className="a" d="M78 56 L122 56 L118 82 L82 82 Z" />
      <text x="100" y="75" textAnchor="middle" className="tb">
        {'</>'}
      </text>
    </>
  ),
  canaleta: (
    <>
      <rect className="o" x="20" y="30" width="160" height="14" rx="2" />
      <path className="p" d="M30 44 h140 v24 q0 8-8 8 h-124 q-8 0-8-8 z" />
      <rect className="a" x="30" y="44" width="140" height="4" />
      <path className="ol" d="M40 60 H160" strokeWidth="3" />
      <path className="ol" d="M40 66 H150 q10 0 10 10 v28" strokeWidth="3" />
    </>
  ),
  clipe: (
    <>
      <rect className="o" x="20" y="28" width="160" height="14" rx="2" />
      <path className="ol" d="M30 64 H170" strokeWidth="3" />
      <path className="ol" d="M30 72 H170" strokeWidth="3" />
      <path className="p" d="M50 42 h12 v34 q0 6-6 6 q-6 0-6-6 z" />
      <path className="p" d="M94 42 h12 v34 q0 6-6 6 q-6 0-6-6 z" />
      <path className="p" d="M138 42 h12 v34 q0 6-6 6 q-6 0-6-6 z" />
      <rect className="a" x="50" y="42" width="12" height="4" />
      <rect className="a" x="94" y="42" width="12" height="4" />
      <rect className="a" x="138" y="42" width="12" height="4" />
    </>
  ),
  pendrive: (
    <>
      <rect className="o" x="72" y="50" width="10" height="26" rx="2" />
      <rect className="o" x="88" y="46" width="10" height="30" rx="2" />
      <rect className="o" x="108" y="58" width="16" height="18" rx="1" />
      <rect className="o" x="128" y="58" width="16" height="18" rx="1" />
      <rect className="p" x="56" y="72" width="100" height="36" rx="6" />
      <rect className="a" x="56" y="100" width="100" height="4" />
    </>
  ),
  webcam: (
    <>
      <rect className="o" x="30" y="44" width="140" height="64" rx="3" />
      <rect className="o" x="72" y="22" width="56" height="22" rx="10" />
      <circle className="ol" cx="100" cy="33" r="7" strokeWidth="2" />
      <rect className="p" x="92" y="20" width="24" height="26" rx="4" />
      <rect className="a" x="92" y="20" width="24" height="4" rx="2" />
    </>
  ),
  'porta-copos': (
    <>
      <path className="ol" d="M88 22 q-6 8 0 16 M100 18 q-6 8 0 16 M112 22 q-6 8 0 16" strokeWidth="2" />
      <rect className="p" x="50" y="96" width="100" height="12" rx="6" />
      <rect className="a" x="50" y="96" width="100" height="4" rx="2" />
      <path className="o" d="M76 44 h48 v42 q0 10-10 10 h-28 q-10 0-10-10 z" />
      <path className="ol" d="M124 54 h6 q10 0 10 10 q0 10-10 10 h-6" strokeWidth="5" />
    </>
  ),
  cartao: (
    <>
      <rect className="o" x="72" y="44" width="56" height="34" rx="2" transform="rotate(-10 100 60)" />
      <rect className="o" x="74" y="48" width="56" height="34" rx="2" transform="rotate(-6 100 64)" />
      <path className="p" d="M62 108 L138 108 L144 76 L136 74 L132 96 L68 96 L64 74 L56 76 Z" />
      <rect className="a" x="68" y="100" width="64" height="4" />
    </>
  ),
  bandeja: (
    <>
      <path className="ol" d="M58 84 L92 60" strokeWidth="4" />
      <rect className="o" x="112" y="70" width="20" height="14" rx="3" />
      <path className="p" d="M30 82 h140 v18 q0 8-8 8 h-124 q-8 0-8-8 z" />
      <rect className="a" x="98" y="82" width="4" height="26" />
      <rect className="a" x="30" y="82" width="140" height="4" />
    </>
  ),
  bookend: (
    <>
      <rect className="o" x="84" y="30" width="16" height="78" rx="2" />
      <rect className="o" x="102" y="38" width="14" height="70" rx="2" />
      <rect className="o" x="118" y="34" width="18" height="74" rx="2" transform="rotate(8 127 108)" />
      <path className="p" d="M40 108 V26 h40 v82 z" />
      <rect className="p" x="40" y="98" width="70" height="10" rx="2" />
      <text x="60" y="72" textAnchor="middle" className="t">
        {'</>'}
      </text>
    </>
  ),
  postit: (
    <>
      <rect className="o" x="72" y="34" width="56" height="44" rx="1" transform="rotate(-6 100 56)" />
      <path className="ol" d="M80 48 h36 M80 58 h28" strokeWidth="2" />
      <path className="p" d="M64 108 V64 h72 v44 z" />
      <rect className="a" x="64" y="64" width="72" height="5" />
    </>
  ),
  bungee: (
    <>
      <rect className="p" x="60" y="92" width="44" height="16" rx="6" />
      <path className="p" d="M78 92 V56 q0-12 12-12 h4 v8 h-2 q-6 0-6 6 v34 z" />
      <rect className="a" x="60" y="92" width="44" height="4" rx="2" />
      <path className="ol" d="M94 48 C130 46 136 80 150 90" strokeWidth="3" />
      <path className="o" d="M140 92 q0-10 12-10 q12 0 12 10 v8 q0 8-12 8 q-12 0-12-8 z" />
    </>
  ),
  oculos: (
    <>
      <path className="p" d="M84 108 V70 q0-14 16-14 q16 0 16 14 v38 z" />
      <rect className="a" x="84" y="100" width="32" height="8" rx="2" />
      <circle className="o" cx="78" cy="58" r="16" />
      <circle className="o" cx="122" cy="58" r="16" />
      <path className="ol" d="M94 56 q6-6 12 0" strokeWidth="3" />
    </>
  ),
  abridor: (
    <>
      <path className="p" d="M40 92 q0-14 14-14 h76 q22 0 22 14 q0 14-22 14 h-76 q-14 0-14-14 z" />
      <circle className="o" cx="134" cy="92" r="8" />
      <rect className="a" x="56" y="86" width="40" height="12" rx="6" />
      <path className="ol" d="M150 70 l14-10 M156 78 l18-4" strokeWidth="2" />
      <path className="o" d="M110 30 h16 v12 q6 4 6 12 v14 h-28 v-14 q0-8 6-12 z" />
    </>
  ),
  prendedor: (
    <>
      <path className="o" d="M64 48 h72 l6 60 h-84 z" />
      <path className="ol" d="M78 70 h44 M76 84 h48" strokeWidth="2" />
      <rect className="p" x="54" y="36" width="92" height="14" rx="7" />
      <rect className="p" x="54" y="26" width="92" height="12" rx="6" />
      <rect className="a" x="132" y="26" width="14" height="24" rx="6" />
    </>
  ),
  'porta-chaves': (
    <>
      <rect className="o" x="20" y="8" width="160" height="100" rx="2" />
      <rect className="p" x="40" y="26" width="120" height="30" rx="4" />
      <rect className="p" x="40" y="22" width="120" height="8" rx="3" />
      <text x="100" y="47" textAnchor="middle" className="t">
        git push casa
      </text>
      <path className="p" d="M56 56 v12 q0 6 6 6 M84 56 v12 q0 6 6 6 M112 56 v12 q0 6 6 6 M140 56 v12 q0 6 6 6" style={{ fill: 'none', strokeWidth: 4 }} />
      <circle className="ol" cx="64" cy="86" r="6" strokeWidth="2" />
      <path className="ol" d="M64 92 v12" strokeWidth="3" />
    </>
  ),
  canetas: (
    <>
      <path className="ol" d="M86 64 L74 18 M98 64 L98 12 M110 64 L124 22" strokeWidth="5" />
      <path className="p" d="M70 60 h60 v40 q0 8-8 8 h-44 q-8 0-8-8 z" />
      <rect className="a" x="70" y="78" width="60" height="12" />
      <text x="100" y="87.5" textAnchor="middle" className="tSmall">
        marina
      </text>
    </>
  ),
};
