/* マーケット（相場）画面
   GitHub上の自動収集が作る data/markets.json を読み、銘柄の一覧とチャートを描きます。 */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';
  const U = P.U;
  const Mk = (P.Mk = {});

  Mk.data = U.store.get('markets', null);
  Mk.sel = U.store.get('marketSel', 'usdjpy');
  Mk.period = U.store.get('marketPeriod', '1d');

  const PERIODS = [['1d', '1日'], ['5d', '5日'], ['1m', '1か月'], ['6m', '6か月'], ['1y', '1年'], ['5y', '5年']];
  const FUND_PERIODS = ['1m', '6m', '1y', '5y'];
  const byId = (id) => P.MARKETS.find((m) => m.id === id);
  const onWeb = () => location.protocol === 'http:' || location.protocol === 'https:';

  /* ---------- データ ---------- */
  Mk.load = async () => {
    if (!onWeb()) return null;
    try {
      const res = await fetch('data/markets.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return null;
      const d = await res.json();
      if (!d || !d.items) return null;
      Mk.data = d;
      U.store.set('markets', d);
      return d;
    } catch (e) {
      return null;
    }
  };

  const unpack = (s) => {
    if (!s || !s.c || !s.c.length) return [];
    const out = [];
    let t = s.s;
    for (let i = 0; i < s.c.length; i++) {
      if (i > 0) t += s.d[i - 1] * 60;
      out.push([t * 1000, s.c[i]]);
    }
    return out;
  };

  const item = (id) => (Mk.data && Mk.data.items && Mk.data.items[id]) || null;

  // 期間に応じた系列と、比べる基準（1日は前日終値、ほかは期間の最初）
  function seriesFor(m, period) {
    const it = item(m.id);
    if (!it) return { pts: [], ref: null };
    if (m.isin && (period === '1d' || period === '5d')) period = '1m';
    let pts;
    if (period === '1d' || period === '5d') {
      pts = unpack(it.i);
      if (period === '1d' && pts.length) {
        const last = pts[pts.length - 1][0];
        const span = m.cont ? 24 * 3600e3 : 14 * 3600e3;
        pts = pts.filter((p) => p[0] >= last - span);
      }
    } else if (period === '5y') {
      pts = unpack(it.w);
    } else {
      pts = unpack(it.d);
      if (pts.length) {
        const last = pts[pts.length - 1][0];
        const days = period === '1m' ? 31 : period === '6m' ? 183 : 370;
        pts = pts.filter((p) => p[0] >= last - days * 86400e3);
      }
    }
    // 最新の値を末尾にそろえる
    if (it.q && it.q.p != null && pts.length && (period === '1d' || period === '5d')) {
      const qt = it.q.t * 1000;
      if (qt > pts[pts.length - 1][0]) pts.push([qt, it.q.p]);
    }
    const ref = period === '1d' && it.q && it.q.pv != null ? it.q.pv : (pts.length ? pts[0][1] : null);
    return { pts, ref };
  }

  /* ---------- 書式 ---------- */
  const fmt = (v, digits) =>
    v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  // 表示する小数の桁数：sig（有効数字）がある銘柄は、値の大きさに合わせて桁数を変える（1円未満のトークンなど）
  const dg = (m, v) => {
    if (!m.sig || v == null || !isFinite(v) || v === 0) return m.digits;
    return Math.max(0, Math.min(10, m.sig - 1 - Math.floor(Math.log10(Math.abs(v)))));
  };
  const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±');
  const pad = (n) => String(n).padStart(2, '0');
  function timeLabel(ms, period) {
    const d = new Date(ms);
    if (period === '1d') return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if (period === '5d') return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}時`;
    if (period === '5y' || period === '1y') return `${d.getFullYear()}/${d.getMonth() + 1}`;
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
  function fullTime(ms, m, period) {
    const d = new Date(ms);
    const date = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    if (m.isin || period === '1m' || period === '6m' || period === '1y' || period === '5y') return date;
    return `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function change(m) {
    const it = item(m.id);
    if (!it || !it.q || it.q.p == null || it.q.pv == null) return null;
    const c = it.q.p - it.q.pv;
    return { c, p: it.q.p, pct: (c / it.q.pv) * 100, dir: c > 0 ? 'up' : c < 0 ? 'down' : 'flat' };
  }
  const arrow = (dir) => (dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■');

  function changeHtml(m, big) {
    const ch = change(m);
    if (!ch) return '<span class="mk-chg flat">—</span>';
    const d = dg(m, ch.p);
    return `<span class="mk-chg ${ch.dir} ${big ? 'big' : ''}"><i aria-hidden="true">${arrow(ch.dir)}</i>${sign(ch.c)}${fmt(Math.abs(ch.c), d)}<span class="mk-pct">（${sign(ch.pct)}${fmt(Math.abs(ch.pct), 2)}%）</span><span class="sr">${ch.dir === 'up' ? '上昇' : ch.dir === 'down' ? '下落' : '変わらず'}</span></span>`;
  }

  function stamp(m) {
    const it = item(m.id);
    if (!it || !it.q || !it.q.t) return '';
    const d = new Date(it.q.t * 1000);
    if (m.isin) return `基準日 ${d.getMonth() + 1}/${d.getDate()}`;
    const today = new Date().toDateString() === d.toDateString();
    return today ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  /* ---------- 小さなチャート（一覧用） ---------- */
  function spark(m) {
    const { pts } = seriesFor(m, m.isin ? '1m' : '5d');
    if (pts.length < 2) return '<svg class="mk-spark" viewBox="0 0 120 34" aria-hidden="true"></svg>';
    const W = 120, Hh = 34;
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    const span = hi - lo || 1;
    const x = (i) => (i / (pts.length - 1)) * (W - 2) + 1;
    const y = (v) => Hh - 3 - ((v - lo) / span) * (Hh - 6);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
    const dir = pts[pts.length - 1][1] >= pts[0][1] ? 'up' : 'down';
    return `<svg class="mk-spark ${dir}" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
  }

  function tile(m) {
    const it = item(m.id);
    const sel = Mk.sel === m.id;
    const stale = it && it.ok === false;
    return `<button class="mk-tile ${sel ? 'on' : ''}" data-mk="${m.id}" aria-pressed="${sel}">
      <span class="mk-name"><i class="led ${it ? (stale ? 'warn' : 'ok') : ''}" aria-hidden="true"></i>${U.esc(m.name)}</span>
      ${m.note ? `<span class="mk-note">${U.esc(m.note)}</span>` : ''}
      <span class="mk-price">${fmt(it && it.q && it.q.p, dg(m, it && it.q && it.q.p))}<small>${U.esc(m.unit)}</small></span>
      ${changeHtml(m)}
      ${spark(m)}
      <span class="mk-time">${stale ? '前回のデータ' : stamp(m)}</span>
    </button>`;
  }

  /* ---------- 大きなチャート ---------- */
  function niceStep(range, count) {
    const raw = range / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }

  function chartSvg(m, period, width) {
    const { pts, ref } = seriesFor(m, period);
    if (pts.length < 2) return { svg: '<p class="mk-empty">この期間のデータはまだありません。</p>', pts };
    const W = Math.max(280, Math.round(width));
    const Hh = W < 520 ? 210 : 280;
    const padL = 6, padR = 62, padT = 14, padB = 26;
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    if (ref != null && period === '1d') { lo = Math.min(lo, ref); hi = Math.max(hi, ref); }
    const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.01 || 1;
    lo -= pad; hi += pad;
    const step = niceStep(hi - lo, 4);
    const N = pts.length - 1;
    const x = (i) => padL + (i / N) * (W - padL - padR);
    const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (Hh - padT - padB);
    const tickDigits = step < 1 ? Math.min(10, Math.ceil(-Math.log10(step))) : 0;

    let grid = '';
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      const yy = y(v).toFixed(1);
      grid += `<line class="g" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}"/><text class="yl" x="${W - padR + 8}" y="${yy}" dy="4">${fmt(v, tickDigits)}</text>`;
    }
    let xl = '';
    const n = W < 520 ? 3 : 5;
    for (let k = 0; k < n; k++) {
      const idx = Math.round((k / (n - 1)) * (pts.length - 1));
      const xx = x(idx);
      const anchor = k === 0 ? 'start' : k === n - 1 ? 'end' : 'middle';
      xl += `<text class="xl" x="${xx.toFixed(1)}" y="${Hh - 6}" text-anchor="${anchor}">${timeLabel(pts[idx][0], m.isin && period !== '5y' ? '1m' : period)}</text>`;
    }
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
    const area = `${line}L${x(N).toFixed(1)},${Hh - padB}L${x(0).toFixed(1)},${Hh - padB}Z`;
    const last = pts[pts.length - 1];
    const dir = ref != null ? (last[1] >= ref ? 'up' : 'down') : (last[1] >= pts[0][1] ? 'up' : 'down');
    const refLine = ref != null && period === '1d'
      ? `<line class="ref" x1="${padL}" x2="${W - padR}" y1="${y(ref).toFixed(1)}" y2="${y(ref).toFixed(1)}"/><text class="refl" x="${padL + 4}" y="${(y(ref) - 6).toFixed(1)}">${m.cont && m.dex ? '24時間前' : '前日終値'} ${fmt(ref, dg(m, ref))}</text>`
      : '';
    const svg = `<svg class="mk-chart ${dir}" viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" role="img" aria-label="${U.esc(m.name)}の${(PERIODS.find((p) => p[0] === period) || [])[1]}のチャート">
      <defs><linearGradient id="mkfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="f0"/><stop offset="1" class="f1"/></linearGradient></defs>
      ${grid}${refLine}
      <path class="area" d="${area}"/><path class="line" d="${line}"/>
      <circle class="dot" cx="${x(N).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="4"/>
      ${xl}
      <g class="hover" hidden><line class="cross" y1="${padT}" y2="${Hh - padB}"/><circle class="hdot" r="4.5"/></g>
      <rect class="hit" x="${padL}" y="${padT}" width="${W - padL - padR}" height="${Hh - padT - padB}"/>
    </svg>`;
    return { svg, pts, x, y, W, H: Hh };
  }

  function statsHtml(m, pts, period) {
    if (pts.length < 2) return '';
    let lo = pts[0], hi = pts[0];
    for (const p of pts) { if (p[1] < lo[1]) lo = p; if (p[1] > hi[1]) hi = p; }
    const first = pts[0][1], last = pts[pts.length - 1][1];
    const pct = ((last - first) / first) * 100;
    const dir = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat';
    return `<dl class="mk-stats">
      <div><dt>期間の騰落率</dt><dd><span class="mk-chg ${dir}"><i aria-hidden="true">${arrow(dir)}</i>${sign(pct)}${fmt(Math.abs(pct), 2)}%</span></dd></div>
      <div><dt>高値</dt><dd>${fmt(hi[1], dg(m, hi[1]))}<small>${fullTime(hi[0], m, period)}</small></dd></div>
      <div><dt>安値</dt><dd>${fmt(lo[1], dg(m, lo[1]))}<small>${fullTime(lo[0], m, period)}</small></dd></div>
      <div><dt>期間のはじめ</dt><dd>${fmt(first, dg(m, first))}<small>${fullTime(pts[0][0], m, period)}</small></dd></div>
    </dl>`;
  }

  /* ---------- 画面 ---------- */
  Mk.render = (el, newsHtml, newsCount) => {
    const m = byId(Mk.sel) || P.MARKETS[0];
    if (!Mk.data) {
      el.innerHTML = `<div class="empty"><p class="empty-h">相場データがまだありません</p>
        <p>${onWeb() ? 'GitHubの自動収集が相場データを作るまでお待ちください（最大30分ほど）。' : '相場データは、GitHubで公開したサイトで表示されます。手元のファイルとして開いた場合は表示できません。'}</p></div>`;
      return;
    }
    let period = Mk.period;
    if (m.isin && !FUND_PERIODS.includes(period)) period = '1m';
    const it = item(m.id);
    const gen = new Date(Mk.data.generatedAt);
    const tabs = PERIODS.map(([id, l]) => {
      const disabled = m.isin && !FUND_PERIODS.includes(id);
      return `<button class="mk-tab ${period === id ? 'on' : ''}" data-mkp="${id}" ${disabled ? 'disabled' : ''} aria-pressed="${period === id}">${l}</button>`;
    }).join('');

    el.innerHTML = `
      <section class="mk-detail" aria-label="${U.esc(m.name)}のチャート">
        <div class="mk-head">
          <div>
            <h2 class="mk-title">${U.esc(m.name)}${m.note ? `<span>${U.esc(m.note)}</span>` : ''}</h2>
            <p class="mk-big">${fmt(it && it.q && it.q.p, dg(m, it && it.q && it.q.p))}<small>${U.esc(m.unit)}</small></p>
            <p class="mk-sub">${changeHtml(m, true)}<span class="mk-time">${it && it.ok === false ? `取得できなかったため前回のデータ（${U.esc(it.err || '')}）` : stamp(m)}</span></p>
          </div>
          <div class="mk-tabs" role="group" aria-label="期間">${tabs}</div>
        </div>
        <div class="mk-chartbox" id="mkChart" tabindex="0"></div>
        <div id="mkStats"></div>
      </section>
      ${P.MARKET_GROUPS.map((g) => `<section class="block mk-group"><h2 class="block-h">${g.name}</h2>
        <div class="mk-grid">${P.MARKETS.filter((x) => x.group === g.id).map(tile).join('')}</div></section>`).join('')}
      <p class="mk-note-src">相場は ${gen.getHours()}:${pad(gen.getMinutes())} の自動収集（30分ごと）。為替・指数・商品などはYahoo!ファイナンス、投資信託は投信総合検索ライブラリーの基準価額（1日1回）、114514コインはGeckoTerminal（分散型取引所の取引データ）のドル建て価格を円に換算したものです。取引所の配信遅れを含みます。投資の判断にはご自身で最新の情報をご確認ください。</p>
      ${newsHtml ? `<section class="block"><h2 class="block-h">相場に関するニュース<span class="num">${newsCount}</span></h2><div class="stories">${newsHtml}</div></section>` : ''}`;
    drawDetail(el, m, period);
  };

  function drawDetail(root, m, period) {
    const box = root.querySelector('#mkChart');
    if (!box) return;
    const res = chartSvg(m, period, box.clientWidth || 640);
    box.innerHTML = res.svg + '<div class="mk-tip" hidden></div>';
    root.querySelector('#mkStats').innerHTML = statsHtml(m, res.pts, period);
    if (!res.x) return;
    const svg = box.querySelector('svg');
    const g = svg.querySelector('.hover');
    const cross = g.querySelector('.cross');
    const dot = g.querySelector('.hdot');
    const tip = box.querySelector('.mk-tip');
    let cur = res.pts.length - 1;
    const show = (i) => {
      cur = Math.max(0, Math.min(res.pts.length - 1, i));
      const p = res.pts[cur];
      const xx = res.x(cur), yy = res.y(p[1]);
      g.hidden = false;
      cross.setAttribute('x1', xx); cross.setAttribute('x2', xx);
      dot.setAttribute('cx', xx); dot.setAttribute('cy', yy);
      tip.hidden = false;
      tip.textContent = '';
      const b = document.createElement('b'); b.textContent = fmt(p[1], dg(m, p[1])) + (m.unit ? ' ' + m.unit : '');
      const s = document.createElement('span'); s.textContent = fullTime(p[0], m, period);
      tip.append(b, s);
      const scale = box.clientWidth / res.W;
      const left = xx * scale;
      tip.style.left = Math.min(box.clientWidth - tip.offsetWidth - 4, Math.max(4, left - tip.offsetWidth / 2)) + 'px';
      tip.style.top = Math.max(0, yy * scale - tip.offsetHeight - 12) + 'px';
    };
    const hide = () => { g.hidden = true; tip.hidden = true; };
    const nearest = (clientX) => {
      const r = svg.getBoundingClientRect();
      const vx = ((clientX - r.left) / r.width) * res.W;
      let best = 0, bd = Infinity;
      for (let i = 0; i < res.pts.length; i++) {
        const d = Math.abs(res.x(i) - vx);
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    };
    svg.addEventListener('pointermove', (e) => show(nearest(e.clientX)));
    svg.addEventListener('pointerdown', (e) => show(nearest(e.clientX)));
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(cur - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(cur + 1); }
      else if (e.key === 'Escape') hide();
    });
    box.addEventListener('focus', () => show(cur));
    box.addEventListener('blur', hide);
  }

  Mk.redraw = (root) => {
    const m = byId(Mk.sel) || P.MARKETS[0];
    let period = Mk.period;
    if (m.isin && !FUND_PERIODS.includes(period)) period = '1m';
    drawDetail(root, m, period);
  };

  // クリック（app.js から呼ばれる）。処理したら true
  Mk.onClick = (e, rerender) => {
    const t = e.target.closest('[data-mk]');
    if (t) {
      Mk.sel = t.dataset.mk;
      U.store.set('marketSel', Mk.sel);
      rerender();
      const d = document.querySelector('.mk-detail');
      if (d && d.getBoundingClientRect().top < 0) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return true;
    }
    const p = e.target.closest('[data-mkp]');
    if (p && !p.disabled) {
      Mk.period = p.dataset.mkp;
      U.store.set('marketPeriod', Mk.period);
      rerender();
      return true;
    }
    return false;
  };

  // 右列の為替パネル用
  Mk.quote = (id) => {
    const m = byId(id);
    const it = item(id);
    if (!m || !it || !it.q || it.q.p == null) return null;
    return { m, p: it.q.p, ch: change(m), html: changeHtml(m) };
  };
  Mk.fmt = fmt;
  Mk.fresh = () => !!(Mk.data && Date.now() - Mk.data.generatedAt < 2 * 3600e3);
})(window.PRISM);
