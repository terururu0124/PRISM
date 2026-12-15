/* デザインのプリセットとフォント
   ページの表示前に読み込み、保存されている設定のデザイン・フォントをすぐに当てます（切り替え時のちらつき防止）。
   色や形はCSSの [data-design="…"] で、文字は CSS変数 --sans / --tech で変わります。 */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';
  const GOTHIC = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", sans-serif';
  const MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", serif';

  /* デザイン
     mode … 'theme'：設定の明るさ（ダーク・ライト・端末に合わせる）に従う / 'light'・'dark'：固定
     sans・tech … 本文と数字・ラベルの文字（g は Google Fonts の指定）
     bar … スマートフォンのブラウザ上部の色
     pv … 設定画面の見本の色 */
  P.DESIGNS = [
    {
      id: 'server', name: 'サーバールーム', desc: '暗いデータホールに、発信元のLEDが灯る（はじめのデザイン）', mode: 'theme',
      sans: { family: '"M PLUS 1"', g: 'M+PLUS+1:wght@400;500;700;800' },
      tech: { family: '"Chakra Petch"', g: 'Chakra+Petch:wght@400;500;600;700' },
      bar: '#0B121B', barLight: '#E2E8EF',
      pv: { bg: '#0B121B', panel: '#132030', ink: '#DAE5F1', line: '#1D2B3C', a: ['#FF5468', '#FFD23F', '#35E59A', '#45B8FF'], r: '4px' },
    },
    {
      id: 'fancy', name: 'ファンシー', desc: 'パステルの水玉と、まるい形・やわらかな文字', mode: 'light',
      sans: { family: '"Zen Maru Gothic"', g: 'Zen+Maru+Gothic:wght@400;500;700;900' },
      tech: { family: '"Fredoka"', g: 'Fredoka:wght@400;500;600;700' },
      bar: '#FFF6FA',
      pv: { bg: '#FFF3F8', panel: '#FFFFFF', ink: '#3E2C4F', line: '#F0D3E3', a: ['#EE5C78', '#E2BB2E', '#3FBF8A', '#B484E6'], r: '16px' },
    },
    {
      id: 'retro', name: 'レトロ', desc: '昭和の純喫茶のメニューのような、生成りの紙と印刷の風合い', mode: 'light',
      sans: { family: '"Kaisei Decol"', g: 'Kaisei+Decol:wght@400;500;700', serif: true },
      tech: { family: '"Courier Prime"', g: 'Courier+Prime:wght@400;700' },
      bar: '#F2E5C8',
      pv: { bg: '#F2E5C8', panel: '#FBF3DF', ink: '#33241A', line: '#3B2A1F', a: ['#C98A1E', '#B4432A', '#2E7A6A', '#33569A'], r: '8px' },
    },
    {
      id: 'cyber', name: 'サイバネティック', desc: 'ネオンの光と、角を落とした装甲パネル', mode: 'dark',
      sans: { family: '"Murecho"', g: 'Murecho:wght@400;500;700;800' },
      tech: { family: '"Orbitron"', g: 'Orbitron:wght@400;500;600;700' },
      bar: '#08051A',
      pv: { bg: '#08051A', panel: '#140E33', ink: '#EEEAFF', line: '#00E5FF', a: ['#FF3D81', '#FF2BD6', '#00E5FF', '#3DFFB4'], r: '0' },
    },
    {
      id: 'terminal', name: 'ターミナル', desc: '緑に光るブラウン管の端末画面と、ドットの文字', mode: 'dark',
      sans: { family: '"DotGothic16"', g: 'DotGothic16' },
      tech: { family: '"DotGothic16"', g: '' },
      bar: '#010702',
      pv: { bg: '#010702', panel: '#051509', ink: '#8CFFA6', line: '#10401C', a: ['#8CFFA6', '#FFB000', '#4FD1FF', '#FF5F4A'], r: '0' },
    },
    {
      id: 'paper', name: 'ペーパー', desc: '飾りを抑えて、読みやすさを最優先', mode: 'light',
      sans: { family: '"BIZ UDPGothic"', g: 'BIZ+UDPGothic:wght@400;700' },
      tech: { family: '"BIZ UDPGothic"', g: '' },
      bar: '#F4F3EF',
      pv: { bg: '#F4F3EF', panel: '#FFFFFF', ink: '#1C1B19', line: '#D6D3CA', a: ['#D0344A', '#C49C00', '#1E9859', '#1D5FB5'], r: '8px' },
    },
  ];

  // 本文のフォント（デザインとは別に選べる）
  P.FONTS = [
    { id: 'auto', name: 'デザインに合わせる' },
    { id: 'mplus', name: 'M PLUS 1（すっきりした角ゴシック）', family: '"M PLUS 1"', g: 'M+PLUS+1:wght@400;500;700;800' },
    { id: 'noto', name: 'Noto Sans JP（標準的なゴシック）', family: '"Noto Sans JP"', g: 'Noto+Sans+JP:wght@400;500;700;800' },
    { id: 'bizud', name: 'BIZ UDPゴシック（読みやすさ重視）', family: '"BIZ UDPGothic"', g: 'BIZ+UDPGothic:wght@400;700' },
    { id: 'zenmaru', name: 'Zen丸ゴシック（やわらかい丸文字）', family: '"Zen Maru Gothic"', g: 'Zen+Maru+Gothic:wght@400;500;700;900' },
    { id: 'mincho', name: 'しっぽり明朝（落ち着いた明朝体）', family: '"Shippori Mincho"', g: 'Shippori+Mincho:wght@400;500;700;800', serif: true },
    { id: 'kaisei', name: 'Kaisei Decol（飾りのある明朝体）', family: '"Kaisei Decol"', g: 'Kaisei+Decol:wght@400;500;700', serif: true },
    { id: 'klee', name: 'Klee One（手書き風）', family: '"Klee One"', g: 'Klee+One:wght@400;600' },
    { id: 'dot', name: 'DotGothic16（ドット文字）', family: '"DotGothic16"', g: 'DotGothic16' },
    { id: 'system', name: '端末の標準フォント（読み込みが速い）', family: 'system-ui' },
  ];

  const byId = (list, id) => list.find((x) => x.id === id);
  const stack = (f) => (f.family === 'system-ui' ? 'system-ui, ' + GOTHIC : f.family + ', ' + (f.serif ? MINCHO : GOTHIC));
  const gUrl = (specs) => {
    const fam = [...new Set(specs.filter(Boolean))].map((g) => 'family=' + g).join('&');
    return fam ? `https://fonts.googleapis.com/css2?${fam}&display=swap` : '';
  };
  const link = (id, href) => {
    let el = document.getElementById(id);
    if (!href) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('link'); el.id = id; el.rel = 'stylesheet'; document.head.appendChild(el); }
    if (el.getAttribute('href') !== href) el.setAttribute('href', href);
  };

  P.Theme = {
    design: (s) => byId(P.DESIGNS, s && s.design) || P.DESIGNS[0],
    // 設定（design・theme・font）を画面に当てる
    apply(s) {
      s = s || {};
      const root = document.documentElement;
      const d = P.Theme.design(s);
      root.setAttribute('data-design', d.id);
      let light;
      if (d.mode === 'theme') {
        const t = s.theme || 'dark';
        if (t === 'auto') { root.removeAttribute('data-theme'); light = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches; }
        else { root.setAttribute('data-theme', t); light = t === 'light'; }
      } else {
        root.setAttribute('data-theme', d.mode);
        light = d.mode === 'light';
      }
      const f = byId(P.FONTS, s.font);
      const useFont = f && f.id !== 'auto' ? f : null;
      const sans = stack(useFont || d.sans);
      root.style.setProperty('--sans', sans);
      root.style.setProperty('--tech', d.tech.family + ', ' + sans);
      link('prism-fonts', gUrl([useFont ? useFont.g : d.sans.g, d.tech.g]));
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', d.mode === 'theme' && light ? d.barLight : d.bar);
    },
    stack,
  };

  // 起動時：保存されている設定をすぐに当てる
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('prism.settings') || '{}') || {}; } catch (e) { saved = {}; }
  P.Theme.apply(saved);
})(window.PRISM);
