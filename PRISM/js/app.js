/* PRISM 本体：状態の管理・画面の描画・操作 */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';
  const U = P.U;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  /* =========================================================
     状態
     ========================================================= */
  const loadSettings = () => {
    const d = P.DEFAULT_SETTINGS;
    const s = Object.assign({}, d, U.store.get('settings', {}));
    s.mutePresets = Object.assign({}, d.mutePresets, s.mutePresets || {});
    // 新しく増えた取得方法を補う
    const known = new Set((s.providers || []).map((p) => p.id));
    s.providers = (s.providers || []).filter((p) => P.PROVIDERS[p.id]);
    for (const p of d.providers) if (!known.has(p.id)) s.providers.push(Object.assign({}, p));
    return s;
  };

  const S = {
    settings: loadSettings(),
    view: U.store.get('view', 'all'),
    q: '',
    unreadOnly: false,
    sort: 'score',
    cache: U.store.get('cache', {}),
    fstate: U.store.get('fstate', {}),
    read: new Set(U.store.get('read', [])),
    saved: U.store.get('saved', []),
    expanded: new Set(),
    moreMulti: 12,
    moreSingle: 40,
    busy: false,
    done: 0,
    total: 0,
    lastRefresh: U.store.get('lastRefresh', 0),
    clusters: [],
    memberIndex: new Map(),
    fx: U.store.get('fx', null),
    wx: U.store.get('wx', null),
    collected: U.store.get('collected', null),
    tab: 'view',
    navOpen: false,
  };

  const saveSettings = () => U.store.set('settings', S.settings);

  /* =========================================================
     配信元
     ========================================================= */
  const allFeeds = () => {
    const region = (S.settings.region || '').trim();
    return P.FEEDS.map((f) => (f.region ? Object.assign({}, f, {
      url: region ? P.gSearch(`${region} when:2d`) : '',
      name: `Googleニュース ${region || '地域'}`,
    }) : f)).concat((S.settings.customFeeds || []).map((f) => Object.assign({ custom: true }, f)));
  };
  const activeFeeds = () => {
    const off = new Set(S.settings.disabledFeeds || []);
    return allFeeds().filter((f) => f.url && !off.has(f.id));
  };

  /* =========================================================
     除外・ウォッチ
     ========================================================= */
  const buildMute = () => {
    const words = [...(S.settings.muteWords || [])];
    const mp = S.settings.mutePresets;
    if (mp.gossip) words.push(...P.MUTE_PRESETS.gossip.words);
    if (mp.sports) words.push(...P.MUTE_PRESETS.sports.words);
    const outletRe = mp.entOutlets ? P.MUTE_PRESETS.entOutlets.outlets : null;
    return (t, s) => {
      if (outletRe && s && outletRe.test(s)) return true;
      for (const w of words) if (w && t.includes(w)) return true;
      return false;
    };
  };
  const watchWords = () => (S.settings.watchWords || []).filter(Boolean);

  /* =========================================================
     集計（フィード → 重複除去 → 束ねる）
     ========================================================= */
  function compute() {
    const now = Date.now();
    const keep = now - (S.settings.keepHours || 72) * 3600e3;
    const mute = buildMute();
    const byKey = new Map();

    for (const f of activeFeeds()) {
      const c = S.cache[f.id];
      if (!c) continue;
      for (const raw of c.items) {
        // 古いキャッシュにも、見出しの整形と媒体名の名寄せを当てる
        const [ct, cs] = P.cleanItem(raw.t, raw.s);
        const it = ct === raw.t && cs === raw.s ? raw : Object.assign({}, raw, { t: ct, s: cs });
        if (it.p < keep || mute(it.t, it.s)) continue;
        const key = it.s + '|' + P.normTitle(it.t);
        const ex = byKey.get(key);
        if (ex) {
          if (!ex.g.includes(f.genre)) ex.g.push(f.genre);
          if (!ex.d && it.d) ex.d = it.d;
          for (const r of it.r || []) if (!ex.r.some((x) => x.s === r.s)) ex.r.push(r);
          continue;
        }
        byKey.set(key, Object.assign({}, it, {
          g: [f.genre],
          r: (it.r || []).map((r) => { const [t2, s2] = P.cleanItem(r.t, r.s); return { t: t2, s: s2, l: r.l }; })
            .filter((r) => r.s !== it.s && !mute(r.t, r.s)),
        }));
      }
    }

    const ww = watchWords();
    S.clusters = P.clusterItems([...byKey.values()]);
    S.memberIndex = new Map();
    for (const c of S.clusters) {
      c.score = P.scoreCluster(c, now);
      c.read = c.members.some((m) => S.read.has(m.id));
      c.watch = ww.length > 0 && c.members.some((m) => ww.some((w) => m.t.includes(w)));
      for (const m of c.members) S.memberIndex.set(m.id, m);
    }
  }

  function viewClusters(view) {
    view = view || S.view;
    let list = viewClustersRaw(view);
    if (S.q) {
      const q = S.q.toLowerCase();
      list = list.filter((c) => c.members.some((m) => m.t.toLowerCase().includes(q) || m.s.toLowerCase().includes(q)));
    }
    if (S.unreadOnly) list = list.filter((c) => !c.read);
    return list;
  }

  /* =========================================================
     描画の部品
     ========================================================= */
  const ICON = {
    save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12a.5.5 0 0 1 .5.5v16.2l-6.5-4.4-6.5 4.4V4a.5.5 0 0 1 .5-.5z"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4.5h-4.5"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/></svg>',
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>',
  };

  const genreName = (id) => (P.GENRES.find((g) => g.id === id) || {}).name || '';
  const isSpecial = (id) => !!(P.GENRES.find((g) => g.id === id) || {}).special;
  const placeOf = (name) => P.PLACES.find((p) => p.name === name) || P.PLACES[0];
  const typeOf = (id) => P.typeMap[id] || P.typeMap.portal;

  // ウォッチワードを強調（エスケープ後に置換）
  const hl = (text) => {
    let h = U.esc(text);
    const ww = watchWords();
    if (!ww.length) return h;
    for (const w of ww) {
      const ew = U.esc(w);
      if (ew && h.includes(ew)) h = h.split(ew).join(`<mark>${ew}</mark>`);
    }
    return h;
  };

  const link = (m, cls, inner) =>
    `<a class="${cls}" href="${U.esc(m.l)}" target="_blank" rel="noopener noreferrer" data-read="${U.esc(m.id)}">${inner}</a>`;

  // カバレッジ帯：報じた媒体を種別の色で並べる
  function band(c, size) {
    const segs = c.members
      .slice()
      .sort((a, b) => P.typeIndex[a.ty] - P.typeIndex[b.ty])
      .slice(0, size === 'lg' ? 40 : 18)
      .map((m) => `<i style="--c:${typeOf(m.ty).color}" title="${U.esc(m.s)}（${typeOf(m.ty).name}）"></i>`)
      .join('');
    const counts = {};
    c.members.forEach((m) => (counts[m.ty] = (counts[m.ty] || 0) + 1));
    const label = P.OUTLET_TYPES.filter((t) => counts[t.id]).map((t) => `${t.name}${counts[t.id]}`).join('、');
    return `<span class="band band-${size}" role="img" aria-label="${c.outlets}の発信元（${U.esc(label)}）">${segs}</span>`;
  }

  const isSaved = (id) => S.saved.some((x) => x.id === id);
  const saveBtn = (id) =>
    `<button class="icon-btn save ${isSaved(id) ? 'on' : ''}" data-act="save" data-id="${U.esc(id)}" aria-pressed="${isSaved(id)}" title="あとで読む">${ICON.save}<span class="sr">あとで読む</span></button>`;

  const genreTags = (c) => {
    if (S.view !== 'all' && S.view !== 'watch') return '';
    const g = [...c.genres].filter((x) => x !== 'top').map(genreName).filter(Boolean);
    return g.length ? `<span class="gtags">${g.map((x) => `<span>${U.esc(x)}</span>`).join('')}</span>` : '';
  };

  function angleList(c, open) {
    const rows = c.members.map((m) => {
      const t = typeOf(m.ty);
      return `<li class="${S.read.has(m.id) ? 'is-read' : ''}">
        <span class="outlet"><i class="sw" style="--c:${t.color}"></i><span>${U.esc(m.s)}</span></span>
        ${link(m, 'angle-t', hl(m.t))}
        ${m.rel ? '<span class="when rel">関連記事</span>' : `<time class="when" datetime="${new Date(m.p).toISOString()}" title="${U.full(m.p)}">${U.rel(m.p)}</time>`}
      </li>`;
    }).join('');
    return `<ul class="angles" ${open ? '' : 'hidden'}>${rows}</ul>`;
  }

  function leadHtml(c) {
    const first = Math.min(...c.members.filter((m) => !m.rel).map((m) => m.p));
    const intro = !S.introDone;
    S.introDone = true;
    return `<article class="lead ${c.read ? 'is-read' : ''} ${intro ? 'intro' : ''}" data-cid="${U.esc(c.id)}">
      <div class="lead-head">
        <p class="lead-count"><b>${c.outlets}</b>社が報道</p>
        ${band(c, 'lg')}
        <p class="lead-time"><span>最初の報道 ${U.hm(first)}</span><span>最新 ${U.rel(c.newest)}</span>${genreTags(c)}</p>
      </div>
      <h2 class="lead-title">${link({ id: c.id, l: c.link }, '', hl(c.title))}</h2>
      ${S.settings.showSummary && c.summary ? `<p class="lead-sum">${U.esc(c.summary)}</p>` : ''}
      <h3 class="angles-h">各社の見出し</h3>
      ${angleList(c, true)}
      <div class="lead-foot">${saveBtn(c.id)}</div>
    </article>`;
  }

  function storyHtml(c) {
    const open = S.expanded.has(c.id);
    return `<article class="story ${c.read ? 'is-read' : ''}" data-cid="${U.esc(c.id)}">
      <div class="story-body">
        <h3 class="story-title">${link({ id: c.id, l: c.link }, '', hl(c.title))}</h3>
        <div class="story-meta">
          ${band(c, 'sm')}
          <span class="count"><b>${c.outlets}</b>社</span>
          <time title="${U.full(c.newest)}">${U.rel(c.newest)}</time>
          ${genreTags(c)}
          <button class="link-btn" data-act="toggle" data-cid="${U.esc(c.id)}" aria-expanded="${open}">${open ? '閉じる' : '各社の見出し'}</button>
        </div>
        ${angleList(c, open)}
      </div>
      ${saveBtn(c.id)}
    </article>`;
  }

  function rowHtml(c) {
    const m = c.members[0];
    const t = typeOf(m.ty);
    return `<li class="row ${c.read ? 'is-read' : ''}">
      <time class="row-time" title="${U.full(m.p)}">${m.a ? '' : U.hm(m.p)}</time>
      <div class="row-body">
        ${link(m, 'row-t', hl(m.t))}
        ${S.settings.showSummary && m.d ? `<p class="row-sum">${U.esc(m.d)}</p>` : ''}
      </div>
      <span class="outlet"><i class="sw" style="--c:${t.color}"></i><span>${U.esc(m.s)}</span></span>
      ${saveBtn(m.id)}
    </li>`;
  }

  /* =========================================================
     メイン領域
     ========================================================= */
  function renderMain() {
    const el = $('#content');
    if (S.view === 'saved') { el.innerHTML = savedHtml(); return; }
    if (S.view === 'markets') {
      const news = viewClusters().slice().sort((a, b) => b.score - a.score).slice(0, 12);
      P.Mk.render(el, news.map(storyHtml).join(''), news.length);
      return;
    }
    if (S.view === 'weather') {
      // 選んだ地点の都道府県の話題を先に
      const pref = placeOf(S.settings.place).pref;
      const local = (c) => (c.members.some((m) => m.t.includes(pref)) ? 1 : 0);
      const news = viewClusters().slice().sort((a, b) => local(b) - local(a) || b.score - a.score).slice(0, 10);
      P.Wx.render(el, S.settings.place, news.map(storyHtml).join(''), news.length);
      return;
    }

    const list = viewClusters();
    const anyData = Object.keys(S.cache).length > 0;

    if (!list.length) {
      el.innerHTML = emptyHtml(anyData);
      return;
    }

    const now = Date.now();
    const multi = list.filter((c) => c.outlets >= 2);
    const single = list.filter((c) => c.outlets < 2).sort((a, b) => b.newest - a.newest);

    // 主役：直近24時間で最も多くの媒体が報じた話題
    const fresh = multi.filter((c) => now - c.newest < 24 * 3600e3);
    const lead = (fresh.length ? fresh : multi).slice().sort((a, b) => b.score - a.score)[0];
    const rest = multi.filter((c) => c !== lead).sort(S.sort === 'score' ? (a, b) => b.score - a.score : (a, b) => b.newest - a.newest);

    let html = '';
    if (lead) html += leadHtml(lead);

    if (rest.length) {
      html += `<section class="block"><h2 class="block-h">複数の発信元が報じている話題<span class="num">${rest.length}</span></h2>
        <div class="stories">${rest.slice(0, S.moreMulti).map(storyHtml).join('')}</div>
        ${rest.length > S.moreMulti ? `<button class="more" data-act="more-multi">さらに表示（残り${rest.length - S.moreMulti}件）</button>` : ''}
      </section>`;
    }

    if (single.length) {
      let day = '';
      const rows = single.slice(0, S.moreSingle).map((c) => {
        const k = U.dayKey(c.newest);
        let sep = '';
        if (k !== day) {
          day = k;
          sep = `<li class="day">${U.isToday(c.newest) ? '今日' : k}</li>`;
        }
        return sep + rowHtml(c);
      }).join('');
      html += `<section class="block"><h2 class="block-h">そのほかの新着<span class="num">${single.length}</span></h2>
        <ul class="rows">${rows}</ul>
        ${single.length > S.moreSingle ? `<button class="more" data-act="more-single">さらに表示（残り${single.length - S.moreSingle}件）</button>` : ''}
      </section>`;
    }
    el.innerHTML = html;
  }

  function emptyHtml(anyData) {
    if (S.busy && !anyData) {
      return `<div class="empty"><p class="empty-h">ニュースを集めています</p><p>${S.done} / ${S.total} の配信元を確認しました。最初の取得には少し時間がかかります。</p></div>`;
    }
    if (!anyData) {
      const failed = Object.values(S.fstate).filter((x) => !x.ok).length;
      return `<div class="empty"><p class="empty-h">ニュースを取得できませんでした</p>
        <p>${failed ? `${failed}件の配信元に接続できませんでした。` : ''}変換サービスが混み合っているか、インターネットにつながっていない可能性があります。</p>
        <p class="empty-actions"><button class="btn primary" data-act="refresh">もう一度取得する</button><button class="btn" data-act="settings" data-tab="fetch">取得方法を変える</button></p></div>`;
    }
    if (S.q) return `<div class="empty"><p class="empty-h">「${U.esc(S.q)}」に一致する見出しはありません</p><p>言葉を短くするか、別のジャンルで探してください。</p><p class="empty-actions"><button class="btn" data-act="clear-q">検索をやめる</button></p></div>`;
    if (S.unreadOnly) return '<div class="empty"><p class="empty-h">未読の記事はありません</p><p>新しい記事は次の更新で届きます。</p></div>';
    if (S.view === 'watch') return '<div class="empty"><p class="empty-h">ウォッチワードに一致する記事はありません</p><p>設定の「除外とウォッチ」で、追いかけたい言葉を登録できます。</p><p class="empty-actions"><button class="btn" data-act="settings" data-tab="filter">ウォッチワードを編集する</button></p></div>';
    return '<div class="empty"><p class="empty-h">このジャンルの記事はまだありません</p><p>配信元の取得が終わると表示されます。</p></div>';
  }

  function savedHtml() {
    if (!S.saved.length) {
      return '<div class="empty"><p class="empty-h">保存した記事はありません</p><p>見出しの横の栞アイコンを押すと、ここに残ります。ジャンルの一覧から消えた後も読み返せます。</p></div>';
    }
    const rows = S.saved.slice().sort((a, b) => b.at - a.at).map((m) => {
      const t = typeOf(P.outletType(m.s));
      return `<li class="row ${S.read.has(m.id) ? 'is-read' : ''}">
        <time class="row-time" title="${U.full(m.p)}">${new Date(m.p).getMonth() + 1}/${new Date(m.p).getDate()}</time>
        <div class="row-body">${link(m, 'row-t', U.esc(m.t))}</div>
        <span class="outlet"><i class="sw" style="--c:${t.color}"></i><span>${U.esc(m.s)}</span></span>
        <button class="icon-btn save on" data-act="unsave" data-id="${U.esc(m.id)}" aria-pressed="true" title="保存をやめる">${ICON.save}<span class="sr">保存をやめる</span></button>
      </li>`;
    }).join('');
    return `<section class="block"><h2 class="block-h">あとで読む<span class="num">${S.saved.length}</span></h2><ul class="rows">${rows}</ul></section>`;
  }

  /* =========================================================
     見出し・サイドバー・右列
     ========================================================= */
  function renderHead() {
    const name = S.view === 'saved' ? 'あとで読む' : S.view === 'watch' ? 'ウォッチ' : genreName(S.view);
    $('#viewTitle').textContent = name;
    document.title = `${name}｜PRISM`;

    const feeds = activeFeeds();
    const ok = feeds.filter((f) => S.fstate[f.id] && S.fstate[f.id].ok).length;
    const failed = feeds.filter((f) => !f.optional && S.fstate[f.id] && !S.fstate[f.id].ok).length;
    const parts = [];
    parts.push(`<span class="chip">${U.full(Date.now()).replace(/ \d+:\d+$/, '')}</span>`);
    if (S.busy) parts.push(`<span class="chip busy"><i class="led run"></i>取得中 ${S.done} / ${S.total}</span>`);
    else if (S.lastRefresh) parts.push(`<span class="chip"><i class="led ok"></i>${U.hm(S.lastRefresh)} に更新</span>`);
    parts.push(`<span class="chip">${ok}の配信元</span>`);
    if (S.collected && onWeb()) {
      const age = Date.now() - S.collected.at;
      parts.push(age < COLLECT_FRESH_MS
        ? `<span class="chip"><i class="led ok"></i>自動収集 ${U.hm(S.collected.at)}</span>`
        : `<button class="link-btn warn" data-act="settings" data-tab="fetch">自動収集が${Math.floor(age / 3600e3)}時間止まっています</button>`);
    }
    if (failed && !S.busy) parts.push(`<button class="link-btn warn" data-act="settings" data-tab="feeds">${failed}件の配信元に接続できていません</button>`);
    $('#status').innerHTML = parts.join('');

    const rb = $('#refreshBtn');
    rb.disabled = S.busy;
    rb.classList.toggle('spin', S.busy);
    $('#prog').style.transform = `scaleX(${S.busy && S.total ? S.done / S.total : 0})`;
    $('#prog').classList.toggle('on', S.busy);

    $$('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === S.sort)));
    $('#unread').checked = S.unreadOnly;
    $('#tools').hidden = S.view === 'saved' || isSpecial(S.view);
  }

  function renderNav() {
    const now = Date.now();
    const count = (view) => viewClustersRaw(view).filter((c) => !c.read && now - c.newest < 24 * 3600e3).length;
    const item = (id, name, n, key) =>
      `<li><button class="nav-i ${S.view === id ? 'on' : ''}" data-view="${id}" ${S.view === id ? 'aria-current="page"' : ''} ${key ? `title="${name}（${key}キー）"` : ''}>
        <i class="led ${n > 0 ? 'on' : ''}" aria-hidden="true"></i><span class="nav-n">${U.esc(name)}</span>${n ? `<span class="nav-c">${n}</span>` : ''}</button></li>`;
    const pri = P.GENRES.filter((g) => g.priority && !g.special);
    const oth = P.GENRES.filter((g) => !g.priority && !g.special && g.id !== 'all');
    $('#nav').innerHTML = `
      <ul>${item('all', '総合', count('all'), '1')}</ul>
      <ul class="nav-pri">${pri.map((g) => item(g.id, g.name, count(g.id), g.key)).join('')}</ul>
      <p class="nav-sub">そのほか</p>
      <ul>${oth.map((g) => item(g.id, g.name, count(g.id), g.key)).join('')}</ul>
      <p class="nav-sub nav-sub-my">保存とウォッチ</p>
      <ul class="nav-my">
        ${item('watch', 'ウォッチ', count('watch'))}
        ${item('saved', 'あとで読む', S.saved.length)}
      </ul>`;

    // 天気とマーケット（専用の画面）
    const wxNow = S.wx && S.wx.place === S.settings.place && S.wx.data && S.wx.data.current;
    const usd = P.Mk.quote('usdjpy');
    const quick = (id, name, on, sub) =>
      `<button class="quick-b ${S.view === id ? 'on' : ''}" data-view="${id}" ${S.view === id ? 'aria-current="page"' : ''} title="${name}（${(P.GENRES.find((g) => g.id === id) || {}).key.toUpperCase()}キー）">
        <i class="led ${on ? 'on' : ''}" aria-hidden="true"></i><span class="quick-n">${name}</span>${sub ? `<span class="quick-s">${sub}</span>` : ''}</button>`;
    $('#quick').innerHTML =
      quick('weather', '天気', P.Wx.fresh() || (S.wx && now - S.wx.at < 3600e3), wxNow ? `${Math.round(wxNow.temperature_2m)}°` : '') +
      quick('markets', 'マーケット', P.Mk.fresh(), usd ? `$ ${P.Mk.fmt(usd.p, 2)}` : '');

    // ジャンルの開閉ボタン（スマートフォン）
    const curName = S.view === 'saved' ? 'あとで読む' : S.view === 'watch' ? 'ウォッチ' : isSpecial(S.view) ? '' : genreName(S.view);
    const gb = $('#genreBtn');
    gb.innerHTML = `${ICON.grid}<span class="gb-n">${curName ? U.esc(curName) : 'ジャンル'}</span>${ICON.chev}`;
    gb.classList.toggle('on', !!curName);
    gb.setAttribute('aria-expanded', String(S.navOpen));
    gb.setAttribute('aria-label', `ジャンルを選ぶ（いまは${curName || genreName(S.view)}）`);
  }

  // スマートフォンのジャンル一覧を開く・閉じる
  function setNavOpen(open) {
    S.navOpen = !!open;
    document.body.classList.toggle('nav-open', S.navOpen);
    $('#navScrim').hidden = !S.navOpen;
    $('#genreBtn').setAttribute('aria-expanded', String(S.navOpen));
    if (S.navOpen) { const f = $('#nav .nav-i.on') || $('#nav .nav-i'); if (f) f.focus({ preventScroll: true }); }
  }

  // 検索・未読の絞り込みを無視した件数
  function viewClustersRaw(view) {
    if (view === 'all') return S.clusters;
    if (view === 'watch') return S.clusters.filter((c) => c.watch);
    if (view === 'markets') {
      return S.clusters.filter((c) => (c.genres.has('economy') || c.genres.has('top') || c.genres.has('world')) &&
        c.members.some((m) => P.MARKET_NEWS_RE.test(m.t)));
    }
    // 岡山：すべて岡山の配信元の記事か、代表の見出しに岡山の地名があるか、見出しの半数以上に岡山の地名がある話題
    //（全国の話題に岡山の記事が1本だけ混ざった場合は、岡山には並べない）
    if (view === 'okayama') {
      const okFeeds = new Set(allFeeds().filter((f) => f.genre === 'okayama').map((f) => f.id));
      return S.clusters.filter((c) => c.members.every((m) => okFeeds.has(m.f)) || P.OKAYAMA_RE.test(c.title) ||
        c.members.filter((m) => P.OKAYAMA_RE.test(m.t)).length / c.members.length >= 0.5);
    }
    if (view === 'weather') return S.clusters.filter((c) => c.members.some((m) => P.WEATHER_NEWS_RE.test(m.t)));
    return S.clusters.filter((c) => c.genres.has(view));
  }

  /* ---------- 話題の言葉 ---------- */
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
  const STOP = new Set(('日本 政府 発表 方針 検討 開始 可能性 影響 今年 来年 去年 年度 速報 ニュース 写真 動画 解説 記事 万円 億円 兆円 以上 以下 '
    + 'ため こと もの よう など について 明らか 見通し 予定 対応 問題 必要 実施 一部 全国 今日 きょう あす 昨日 最大 最高 過去 初めて 方向 調整 '
    + '関係 状況 結果 理由 背景 判断 決定 公表 会見 取材 時点 現在 今後 前年 前月 比較 増加 減少 上昇 下落 拡大 縮小 発生 確認 相次ぐ 進む '
    + '受け 向け 巡り 巡る めぐり めぐる 見込み 指摘 強調 表明 示す 示し 明かす 求める 求め 語る 語っ 考え 思い 世界 社会 大手 企業 会社 '
    + '男性 女性 市民 住民 中国新聞 日経 朝日 毎日 読売 産経 共同 時事 NHK Yahoo 追加 平均 一時 今回 全面 本格 同日 前日 午前 午後 '
    + '専門家 関連 一方 目指す 狙い 懸念 焦点 注目 独自 全文 詳細 動向 最新 今週 来週 先週 年末 年始').split(/\s+/));
  const validTerm = (w) =>
    w.length >= 2 && w.length <= 14 &&
    !/^[ぁ-ゖー]+$/.test(w) &&
    !/^[\d０-９.,%％年月日時分秒万億兆円人件回歳期度号]+$/.test(w) &&
    !/^[ぁ-ゖ]/.test(w) &&
    !STOP.has(w);
  // 漢字・カタカナだけの語が続くときは1語にまとめる（政策＋金利 → 政策金利）
  const JOINABLE = /^[一-龠々〆ヶァ-ヴーA-Za-z]+$/;
  const termsOf = (text) => {
    const out = new Set();
    const s = (text || '').normalize('NFKC');
    if (seg) {
      let buf = [];
      const flush = () => {
        if (!buf.length) return;
        const w = buf.join('');
        if (buf.length > 1 && w.length <= 8 && validTerm(w)) out.add(w);
        else buf.forEach((x) => validTerm(x) && out.add(x));
        buf = [];
      };
      for (const x of seg.segment(s)) {
        if (x.isWordLike && JOINABLE.test(x.segment)) { buf.push(x.segment); continue; }
        flush();
        if (x.isWordLike && validTerm(x.segment)) out.add(x.segment);
      }
      flush();
    } else {
      (s.match(/[ァ-ヶー]{3,}|[一-龠々]{2,}|[A-Za-z][A-Za-z0-9]{1,}/g) || []).forEach((w) => validTerm(w) && out.add(w));
    }
    return out;
  };

  function trending(list) {
    const now = Date.now();
    const score = new Map();
    const seenIn = new Map();
    for (const c of list) {
      const ageH = (now - c.newest) / 3600e3;
      if (ageH > 48) continue;
      const w = (1 + Math.log2(c.outlets)) * Math.exp(-ageH / 18);
      const terms = new Set();
      for (const m of c.members.slice(0, 6)) termsOf(m.t).forEach((t) => terms.add(t));
      for (const t of terms) {
        score.set(t, (score.get(t) || 0) + w);
        seenIn.set(t, (seenIn.get(t) || 0) + 1);
      }
    }
    return [...score.entries()]
      .filter(([t]) => seenIn.get(t) >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 16);
  }

  /* ---------- 右列 ---------- */
  const WX = {
    0: '快晴', 1: '晴れ', 2: '晴時々曇', 3: '曇り', 45: '霧', 48: '霧', 51: '霧雨', 53: '霧雨', 55: '強い霧雨',
    56: '着氷霧雨', 57: '着氷霧雨', 61: '小雨', 63: '雨', 65: '強い雨', 66: '着氷性の雨', 67: '着氷性の雨',
    71: '小雪', 73: '雪', 75: '大雪', 77: '霧雪', 80: 'にわか雨', 81: 'にわか雨', 82: '激しい雨',
    85: 'にわか雪', 86: 'にわか雪', 95: '雷雨', 96: '雷雨', 99: '雷雨',
  };

  function renderRail() {
    const el = $('#rail');
    const list = S.view === 'saved' ? [] : viewClusters();
    let html = '';

    // 話題の言葉
    const terms = trending(list);
    if (terms.length) {
      html += `<section class="panel"><h2 class="panel-h">話題の言葉</h2><p class="panel-note">直近48時間の見出しに多い言葉。押すと絞り込みます。</p>
        <ul class="terms">${terms.map(([t], i) => `<li><button class="term ${S.q === t ? 'on' : ''} ${i < 4 ? 'top' : ''}" data-term="${U.esc(t)}">${U.esc(t)}</button></li>`).join('')}</ul></section>`;
    }

    // 発信元の内訳
    if (list.length) {
      const counts = {};
      let total = 0;
      for (const c of list) for (const m of c.members) { counts[m.ty] = (counts[m.ty] || 0) + 1; total++; }
      const types = P.OUTLET_TYPES.filter((t) => counts[t.id]);
      html += `<section class="panel"><h2 class="panel-h">発信元の内訳</h2>
        <p class="panel-note">この画面の記事${total}本を、発信元の種類で分けました。色はカバレッジ帯と同じです。</p>
        <div class="dist" role="img" aria-label="${types.map((t) => `${t.name}${counts[t.id]}本`).join('、')}">${types.map((t) => `<i style="--c:${t.color};flex:${counts[t.id]}"></i>`).join('')}</div>
        <ul class="legend">${types.map((t) => `<li><i class="sw" style="--c:${t.color}"></i><span>${t.name}</span><b>${Math.round((counts[t.id] / total) * 100)}%</b></li>`).join('')}</ul></section>`;
    }

    // 為替
    html += '<section class="panel"><h2 class="panel-h">為替</h2>';
    const live = ['usdjpy', 'eurjpy', 'gbpjpy', 'cnyjpy'].map((id) => P.Mk.quote(id)).filter(Boolean);
    if (live.length && P.Mk.fresh()) {
      html += `<table class="fx"><tbody>${live.map((q) => `<tr><th scope="row">${U.esc(q.m.name)}</th><td>${P.Mk.fmt(q.p, q.m.digits)}<small>円</small><div class="fx-chg">${q.html}</div></td></tr>`).join('')}</tbody></table>
        <p class="panel-note">30分ごとの自動収集（${U.hm(P.Mk.data.generatedAt)}）。<button class="link-btn" data-view="markets">チャートと他の銘柄を見る</button></p>`;
    } else if (S.fx && S.fx.rows) {
      html += `<table class="fx"><tbody>${S.fx.rows.map((r) => `<tr><th scope="row">${r.pair}<span>${r.code}</span></th><td>${r.v.toFixed(2)}<small>円</small></td></tr>`).join('')}</tbody></table>
        <p class="panel-note">${U.full(S.fx.updated)} 時点の参考レート（1日1回更新）。<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a></p>`;
    } else {
      html += '<p class="panel-note">為替レートを取得できていません。次の更新で再試行します。</p>';
    }
    html += '</section>';

    // 天気（天気の画面では本文と重なるので出さない）
    if (S.view !== 'weather') html += `<section class="panel"><h2 class="panel-h">天気<span class="panel-sub">${U.esc(S.settings.place)}</span></h2>`;
    if (S.view === 'weather') { /* 省略 */ } else if (S.wx && S.wx.data && S.wx.data.current && S.wx.place === S.settings.place) {
      const d = S.wx.data;
      const cur = d.current;
      const days = (d.daily.time || []).slice(0, 3).map((t, i) => {
        const label = ['今日', '明日', '明後日'][i];
        const pr = d.daily.precipitation_probability_max ? d.daily.precipitation_probability_max[i] : null;
        return `<li><span class="wx-d">${label}</span><span class="wx-w">${WX[d.daily.weather_code[i]] || '—'}</span>
          <span class="wx-t"><b>${Math.round(d.daily.temperature_2m_max[i])}°</b> / ${Math.round(d.daily.temperature_2m_min[i])}°</span>
          <span class="wx-p" title="降水確率">${pr == null ? '' : pr + '%'}</span></li>`;
      }).join('');
      html += `<div class="wx-now"><b>${Math.round(cur.temperature_2m)}°</b><span>${WX[cur.weather_code] || ''}<br><small>湿度${cur.relative_humidity_2m}%　風${Math.round(cur.wind_speed_10m)}km/h</small></span></div>
        <ul class="wx-days">${days}</ul>
        <p class="panel-note">右端の％は降水確率。天気データ：<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>。<button class="link-btn" data-view="weather">24時間と週間の予報を見る</button></p>`;
    } else {
      html += '<p class="panel-note">天気を取得できていません。次の更新で再試行します。</p>';
    }
    if (S.view !== 'weather') html += '</section>';

    html += `<p class="rail-note">見出しと要約は各配信元のRSSから表示しています。記事の本文は、見出しを押して各サイトでお読みください。</p>`;
    el.innerHTML = html;
  }

  function renderAll() {
    renderHead();
    renderNav();
    renderMain();
    renderRail();
  }
  const renderSoon = U.throttle(() => { compute(); renderAll(); }, 900);

  /* =========================================================
     取得
     ========================================================= */
  function saveCache() {
    const keep = Date.now() - (S.settings.keepHours || 72) * 3600e3;
    for (const id of Object.keys(S.cache)) {
      S.cache[id].items = S.cache[id].items.filter((it) => it.p >= keep).slice(0, 80);
    }
    if (!U.store.set('cache', S.cache)) {
      // 容量不足：要約と関連記事を削って再挑戦
      const slim = {};
      for (const [id, c] of Object.entries(S.cache)) slim[id] = { at: c.at, items: c.items.slice(0, 40).map((it) => Object.assign({}, it, { d: '', r: (it.r || []).slice(0, 3) })) };
      if (!U.store.set('cache', slim)) U.store.del('cache');
    }
    U.store.set('fstate', S.fstate);
  }

  const onWeb = () => location.protocol === 'http:' || location.protocol === 'https:';
  const COLLECT_FRESH_MS = 2 * 3600e3; // 自動収集のデータがこれより古ければ変換サービスで補う

  /* GitHub Actions が集めた data/news.json を読む（公開サイトのときだけ） */
  async function loadCollected() {
    if (!onWeb()) return null;
    let data;
    try {
      const res = await fetch('data/news.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return null;
      data = await res.json();
    } catch (e) {
      return null;
    }
    if (!data || !data.feeds || !data.status) return null;
    const region = (S.settings.region || '').trim();
    const feedMap = new Map(allFeeds().map((f) => [f.id, f]));
    let ok = 0, total = 0;
    for (const [id, st] of Object.entries(data.status)) {
      const f = feedMap.get(id);
      if (!f || (f.region && data.region !== region)) continue;
      total++;
      const fd = data.feeds[id];
      const cur = S.cache[id];
      if (fd && (!cur || fd.at >= cur.at)) S.cache[id] = { at: fd.at, items: fd.items };
      if (st.ok) {
        ok++;
        S.fstate[id] = { ok: true, at: fd.at, n: st.n, prov: 'github', fails: 0 };
      } else {
        S.fstate[id] = { ok: false, at: data.generatedAt, prov: 'github', fails: 1,
          err: (st.err || '') + (st.kept ? `（前回の${st.kept}件を表示中）` : '') };
      }
    }
    S.collected = { at: data.generatedAt, region: data.region, ok, total };
    U.store.set('collected', S.collected);
    return data;
  }

  async function refresh(force) {
    if (S.busy) return;
    refreshSide(force);

    // 1) 公開サイトなら、まず自動収集のデータを読む
    const [data] = await Promise.all([loadCollected(), P.Mk.load()]);
    if (S.view === 'markets' || P.Mk.data) renderRail();
    if (S.view === 'markets') { renderMain(); renderNav(); }
    if (data) { saveCache(); compute(); renderAll(); }
    const region = (S.settings.region || '').trim();
    const covered = new Set();
    if (data && Date.now() - data.generatedAt < COLLECT_FRESH_MS) {
      for (const f of allFeeds()) {
        if (data.status[f.id] && !(f.region && data.region !== region)) covered.add(f.id);
      }
    }

    // 2) 足りない分（追加した配信元・地名を変えた地域・データが古いとき）を変換サービスで
    const now = Date.now();
    const intervalMs = (S.settings.refreshMin || 15) * 60e3;
    const feeds = activeFeeds().filter((f) => {
      if (covered.has(f.id)) return false;
      const st = S.fstate[f.id] || {};
      if (st.next && st.next > now && (st.fails || 0) >= (force ? 3 : 1)) return false; // 失敗が続く配信元は少し待つ
      if (force) return true;
      const c = S.cache[f.id];
      return !c || now - c.at > intervalMs * 0.9;
    });

    if (!feeds.length) {
      S.lastRefresh = Date.now();
      U.store.set('lastRefresh', S.lastRefresh);
      renderHead();
      if ($('#drawer').classList.contains('open')) renderSettings();
      return;
    }

    S.busy = true;
    S.done = 0;
    S.total = feeds.length;
    renderHead();
    if (!Object.keys(S.cache).length) renderMain();

    const tasks = feeds.map((f) => async () => {
      const st = S.fstate[f.id] || {};
      try {
        const { raw, provider } = await P.fetchFeed(f, S.settings, st.prov);
        const items = P.normalize(raw, f, Date.now());
        S.cache[f.id] = { at: Date.now(), items: items.slice(0, 80) };
        S.fstate[f.id] = { ok: true, at: Date.now(), n: items.length, prov: provider, fails: 0 };
      } catch (e) {
        const fails = (st.fails || 0) + 1;
        S.fstate[f.id] = Object.assign({}, st, {
          ok: false, at: Date.now(), err: e.message, fails,
          next: Date.now() + Math.min(6 * 3600e3, 5 * 60e3 * Math.pow(2, fails - 1)),
        });
      }
    });

    await P.runPool(tasks, 4, () => { S.done++; renderHead(); renderSoon(); });

    S.busy = false;
    S.lastRefresh = Date.now();
    U.store.set('lastRefresh', S.lastRefresh);
    saveCache();
    compute();
    renderAll();
    if ($('#drawer').classList.contains('open')) renderSettings();
  }

  // 為替（3時間ごと）と天気（30分ごと）
  async function refreshSide(force) {
    const now = Date.now();
    const jobs = [];
    if (force || !S.fx || now - S.fx.at > 3 * 3600e3) {
      jobs.push(P.fetchFx().then((fx) => { S.fx = fx; U.store.set('fx', fx); }).catch(() => {}));
    }
    const place = P.PLACES.find((p) => p.name === S.settings.place) || P.PLACES[0];
    if (force || !S.wx || S.wx.place !== place.name || now - S.wx.at > 30 * 60e3) {
      jobs.push(P.fetchWeather(place).then((wx) => { S.wx = wx; U.store.set('wx', wx); }).catch(() => {}));
    }
    if (S.view === 'weather') {
      jobs.push(P.Wx.load(place.name, force).then(() => { if (S.view === 'weather') renderMain(); }));
    }
    if (jobs.length) { await Promise.all(jobs); renderRail(); renderNav(); }
  }

  /* =========================================================
     既読・保存
     ========================================================= */
  const persistRead = U.debounce(() => {
    const arr = [...S.read];
    U.store.set('read', arr.slice(-5000));
  }, 400);

  function markRead(id, el) {
    if (!id || S.read.has(id)) return;
    S.read.add(id);
    persistRead();
    const host = el && el.closest('li, .story, .lead, .row');
    if (host) host.classList.add('is-read');
    const story = el && el.closest('.story, .lead');
    if (story) story.classList.add('is-read');
    for (const c of S.clusters) if (c.members.some((m) => m.id === id) || c.id === id) c.read = true;
    renderNav();
  }

  function toggleSave(id) {
    const i = S.saved.findIndex((x) => x.id === id);
    if (i >= 0) S.saved.splice(i, 1);
    else {
      let m = S.memberIndex.get(id);
      if (!m) { const c = S.clusters.find((x) => x.id === id); if (c) m = c.members.find((x) => x.id === id) || { id, t: c.title, l: c.link, s: c.source, p: c.newest }; }
      if (!m) return;
      S.saved.push({ id: m.id || id, t: m.t, l: m.l, s: m.s, p: m.p, at: Date.now() });
    }
    U.store.set('saved', S.saved);
  }

  /* =========================================================
     設定ドロワー
     ========================================================= */
  const TABS = [
    ['view', '表示'], ['filter', '除外とウォッチ'], ['feeds', '配信元'], ['fetch', '取得方法'], ['data', 'データ'],
  ];

  function openSettings(tab) {
    if (tab) S.tab = tab;
    const d = $('#drawer');
    d.classList.add('open');
    d.setAttribute('aria-hidden', 'false');
    $('#backdrop').hidden = false;
    renderSettings();
    setTimeout(() => { const f = $('#drawer .tab.on'); if (f) f.focus(); }, 30);
  }
  function closeSettings() {
    const d = $('#drawer');
    d.classList.remove('open');
    d.setAttribute('aria-hidden', 'true');
    $('#backdrop').hidden = true;
    const b = $('#settingsBtn'); if (b) b.focus();
  }

  function renderSettings() {
    const s = S.settings;
    let body = '';
    if (S.tab === 'view') {
      body = `
        <fieldset class="field"><legend>デザイン</legend>
          <div class="designs">${P.DESIGNS.map((d) => {
            const v = d.pv;
            const on = P.Theme.design(s).id === d.id;
            return `<label class="dz"><input type="radio" name="design" value="${d.id}" ${on ? 'checked' : ''}>
              <span class="dz-card">
                <span class="dz-prev" aria-hidden="true" style="background:${v.bg}">
                  <span class="dz-panel" style="background:${v.panel};border-color:${v.line};border-radius:${v.r}">
                    <span class="dz-bars">${v.a.map((c) => `<i style="background:${c};border-radius:${v.r === '0' ? '0' : '9px'}"></i>`).join('')}</span>
                    <span class="dz-lines"><i style="background:${v.ink}"></i><i style="background:${v.ink}"></i></span>
                  </span>
                </span>
                <span class="dz-name">${d.name}</span>
                <span class="dz-desc">${d.desc}</span>
              </span></label>`;
          }).join('')}</div>
        </fieldset>
        ${P.Theme.design(s).mode === 'theme' ? `<fieldset class="field"><legend>明るさ</legend><div class="seg">
          ${[['dark', 'ダーク'], ['light', 'ライト'], ['auto', '端末に合わせる']].map(([v, l]) => `<label><input type="radio" name="theme" value="${v}" ${s.theme === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}
        </div></fieldset>` : ''}
        <label class="field"><span class="field-l">フォント</span>
          <select name="font">${P.FONTS.map((f) => `<option value="${f.id}" ${(s.font || 'auto') === f.id ? 'selected' : ''}>${f.name}</option>`).join('')}</select>
          <span class="font-sample">ひとつの出来事を、いくつもの見出しで。<span class="font-sample-n">12:30　¥161.95　+2.4%</span></span>
          <span class="field-n">本文の文字が変わります。数字の文字はデザインに合わせたものです。</span></label>
        <label class="field"><span class="field-l">自動更新</span>
          <select name="refreshMin">${[[5, '5分ごと'], [10, '10分ごと'], [15, '15分ごと'], [30, '30分ごと'], [60, '1時間ごと'], [0, 'しない']].map(([v, l]) => `<option value="${v}" ${+s.refreshMin === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <span class="field-n">ページを開いている間だけ動きます。変換サービスの回数制限があるため、15分以上がおすすめです。</span></label>
        <label class="check"><input type="checkbox" name="showSummary" ${s.showSummary ? 'checked' : ''}><span>配信元が要約を出している場合は表示する</span></label>
        <label class="field"><span class="field-l">「地域」ジャンルの地名</span><input type="text" name="region" value="${U.esc(s.region)}" placeholder="例：岡山">
          <span class="field-n">この地名でGoogleニュースを検索します。</span></label>
        <label class="field"><span class="field-l">天気の地点</span>
          <select name="place">${P.PLACES.map((p) => `<option ${s.place === p.name ? 'selected' : ''}>${p.name}</option>`).join('')}</select></label>
        <div class="field"><span class="field-l">キーボード操作</span>
          <dl class="keys"><dt><kbd>/</kbd></dt><dd>検索</dd><dt><kbd>R</kbd></dt><dd>更新</dd><dt><kbd>1</kbd>〜<kbd>9</kbd></dt><dd>ジャンルを切り替え</dd><dt><kbd>W</kbd></dt><dd>天気</dd><dt><kbd>M</kbd></dt><dd>マーケット</dd><dt><kbd>Esc</kbd></dt><dd>設定を閉じる</dd></dl></div>`;
    } else if (S.tab === 'filter') {
      const mp = s.mutePresets;
      body = `
        <div class="field"><span class="field-l">まとめて除外</span>
          <label class="check"><input type="checkbox" name="mp-gossip" ${mp.gossip ? 'checked' : ''}><span>${P.MUTE_PRESETS.gossip.name}<small>${U.esc(P.MUTE_PRESETS.gossip.words.slice(0, 10).join('、'))} など</small></span></label>
          <label class="check"><input type="checkbox" name="mp-entOutlets" ${mp.entOutlets ? 'checked' : ''}><span>${P.MUTE_PRESETS.entOutlets.name}<small>スポーツ紙、芸能誌、エンタメ専門サイトなど</small></span></label>
          <label class="check"><input type="checkbox" name="mp-sports" ${mp.sports ? 'checked' : ''}><span>${P.MUTE_PRESETS.sports.name}<small>${U.esc(P.MUTE_PRESETS.sports.words.slice(0, 10).join('、'))} など</small></span></label>
        </div>
        <label class="field"><span class="field-l">除外する言葉</span><textarea name="muteWords" rows="4" placeholder="1行に1語">${U.esc((s.muteWords || []).join('\n'))}</textarea>
          <span class="field-n">見出しにこの言葉を含む記事は表示しません。</span></label>
        <label class="field"><span class="field-l">ウォッチワード</span><textarea name="watchWords" rows="4" placeholder="1行に1語">${U.esc((s.watchWords || []).join('\n'))}</textarea>
          <span class="field-n">見出しの中で色付けされ、サイドバーの「ウォッチ」にまとまります。</span></label>`;
    } else if (S.tab === 'feeds') {
      const off = new Set(s.disabledFeeds || []);
      const feeds = allFeeds();
      const okN = feeds.filter((f) => !off.has(f.id) && S.fstate[f.id] && S.fstate[f.id].ok).length;
      const onN = feeds.filter((f) => !off.has(f.id)).length;
      const groups = [['top', '総合']].concat(P.GENRES.filter((g) => g.id !== 'all' && !g.special).map((g) => [g.id, g.name]));
      body = `<p class="field-n lead-n">${onN}件の配信元のうち、${okN}件から取得できています。失敗した配信元は時間をおいて自動で再試行します。</p>` +
        groups.map(([gid, gname]) => {
          const fs = feeds.filter((f) => f.genre === gid);
          if (!fs.length) return '';
          return `<div class="fgroup"><h3>${gname}</h3><ul>${fs.map((f) => {
            const st = S.fstate[f.id];
            let status = '<span class="st">未取得</span>';
            if (off.has(f.id)) status = '<span class="st">オフ</span>';
            else if (st && st.ok) status = `<span class="st ${st.n ? 'ok' : 'zero'}">${st.n}件<span>${P.PROVIDERS[st.prov] ? P.PROVIDERS[st.prov].name : ''}経由</span><span>${U.hm(st.at)}</span></span>`;
            else if (st && st.prov === 'github') status = `<span class="st ng" title="${U.esc(st.err || '')}">自動収集で取得できませんでした<span>${U.esc(U.clip(st.err || '', 40))}</span></span>`;
            else if (st) status = `<span class="st ng" title="${U.esc(st.err || '')}">取得できませんでした${st.next ? `<span>${U.hm(st.next)}に再試行</span>` : ''}</span><button class="link-btn" data-act="retry" data-fid="${U.esc(f.id)}">今すぐ再試行</button>`;
            return `<li><label class="check"><input type="checkbox" data-feed="${U.esc(f.id)}" ${off.has(f.id) ? '' : 'checked'}><span>${U.esc(f.name)}</span></label>${status}
              ${f.custom ? `<button class="link-btn" data-act="del-feed" data-fid="${U.esc(f.id)}">削除</button>` : ''}</li>`;
          }).join('')}</ul></div>`;
        }).join('') +
        `<form class="addfeed" id="addFeed"><h3>配信元を追加</h3>
          <label class="field"><span class="field-l">RSSのURL</span><input type="url" name="url" required placeholder="https://example.com/rss.xml"></label>
          <div class="two"><label class="field"><span class="field-l">表示名</span><input type="text" name="name" required placeholder="例：〇〇新聞 経済"></label>
          <label class="field"><span class="field-l">ジャンル</span><select name="genre">${groups.map(([id, n]) => `<option value="${id}">${n}</option>`).join('')}</select></label></div>
          <label class="field"><span class="field-l">媒体名（任意）</span><input type="text" name="source" placeholder="記事に表示する発信元の名前"></label>
          <button class="btn primary" type="submit">追加する</button></form>`;
    } else if (S.tab === 'fetch') {
      const hs = P.providerHealth();
      const col = S.collected;
      let colHtml;
      if (!onWeb()) {
        colHtml = '<p class="field-n lead-n">このページは手元のファイルとして開かれているため、すべて変換サービスで取得しています。GitHubで公開したサイトでは、自動収集のデータを優先して使います。</p>';
      } else if (col) {
        const fresh = Date.now() - col.at < COLLECT_FRESH_MS;
        colHtml = `<div class="collect ${fresh ? '' : 'stale'}"><b>GitHubの自動収集</b>
          <span>最終 ${U.full(col.at)}（${U.rel(col.at)}）</span><span>${col.ok} / ${col.total} の配信元から取得</span>
          ${fresh ? '' : '<span class="ng">2時間以上更新されていません。GitHubのActionsタブで、ワークフローが止まっていないか確認してください。止まっている間は下の方法で取得します。</span>'}</div>
          <p class="field-n lead-n">自動収集のデータがある配信元は、変換サービスを使いません。設定で追加した配信元や、地名を変えた「地域」は下の方法で取得します。</p>`;
      } else {
        colHtml = '<p class="field-n lead-n">自動収集のデータが見つかりません。GitHubのActionsタブで実行状況を確認してください。それまでは下の方法で取得します。</p>';
      }
      body = colHtml + `<p class="field-n lead-n">ブラウザだけでは各サイトのRSSを直接読めないため、変換サービスを経由して取得します。上から順に試し、つながらないときは次の方法に切り替えます。</p>
        <ol class="provs">${s.providers.map((p, i) => {
          const pr = P.PROVIDERS[p.id];
          const hh = hs[p.id];
          return `<li><label class="check"><input type="checkbox" data-prov="${p.id}" ${p.on ? 'checked' : ''}><span>${pr.name}<small>${pr.note}</small>${hh ? `<small>この起動中：成功${hh.ok}回、失敗${hh.fail}回</small>` : ''}</span></label>
            <span class="ord"><button class="icon-btn" data-act="prov-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="上へ">↑</button><button class="icon-btn" data-act="prov-down" data-i="${i}" ${i === s.providers.length - 1 ? 'disabled' : ''} title="下へ">↓</button></span></li>`;
        }).join('')}</ol>
        <label class="field"><span class="field-l">自分で用意した中継先（任意）</span><input type="text" name="customProxy" value="${U.esc(s.customProxy)}" placeholder="https://example.workers.dev/?url={url}">
          <span class="field-n">{url} の部分に配信元のURLが入ります。設定すると最優先で使います。</span></label>
        <label class="field"><span class="field-l">rss2json の APIキー（任意）</span><input type="text" name="rss2jsonKey" value="${U.esc(s.rss2jsonKey)}" autocomplete="off">
          <span class="field-n">キーがあると1フィードあたりの件数が増えます。</span></label>`;
    } else if (S.tab === 'data') {
      body = `<p class="field-n lead-n">データはこのブラウザの中だけに保存されています。</p>
        <div class="danger">
          <div><b>既読をリセット</b><span>既読の印をすべて消します（${S.read.size}件）。</span><button class="btn" data-act="reset-read">リセット</button></div>
          <div><b>保存した記事を消す</b><span>「あとで読む」を空にします（${S.saved.length}件）。</span><button class="btn" data-act="reset-saved">消す</button></div>
          <div><b>キャッシュを消して取り直す</b><span>取得済みの見出しを消し、最初から集め直します。</span><button class="btn" data-act="reset-cache">取り直す</button></div>
          <div><b>設定を初期値に戻す</b><span>ジャンル・除外・取得方法の設定を最初の状態にします。</span><button class="btn" data-act="reset-settings">初期値に戻す</button></div>
        </div>`;
    }

    $('#drawerBody').innerHTML = `
      <div class="tabs" role="tablist">${TABS.map(([id, l]) => `<button class="tab ${S.tab === id ? 'on' : ''}" role="tab" aria-selected="${S.tab === id}" data-tab-btn="${id}">${l}</button>`).join('')}</div>
      <div class="tabpanel" role="tabpanel">${body}</div>`;
  }

  function applyTheme() {
    P.Theme.apply(S.settings);
  }

  function onSettingChange(e) {
    const t = e.target;
    const s = S.settings;
    let recompute = false, refetch = false;
    if (t.name === 'theme') { s.theme = t.value; applyTheme(); }
    else if (t.name === 'design') {
      s.design = t.value;
      applyTheme();
      renderSettings();
      const r = $('#drawerBody input[name="design"]:checked'); if (r) r.focus();
      if (S.view === 'markets') P.Mk.redraw($('#content'));
      if (S.view === 'weather') P.Wx.redraw($('#content'));
    }
    else if (t.name === 'font') { s.font = t.value; applyTheme(); }
    else if (t.name === 'refreshMin') s.refreshMin = +t.value;
    else if (t.name === 'showSummary') { s.showSummary = t.checked; }
    else if (t.name === 'region') {
      s.region = t.value.trim();
      delete S.cache['gn-q-local']; delete S.fstate['gn-q-local'];
      recompute = true; refetch = true;
    }
    else if (t.name === 'place') { s.place = t.value; saveSettings(); refreshSide(false); }
    else if (t.name && t.name.startsWith('mp-')) { s.mutePresets[t.name.slice(3)] = t.checked; recompute = true; }
    else if (t.name === 'muteWords') { s.muteWords = U.lines(t.value); recompute = true; }
    else if (t.name === 'watchWords') { s.watchWords = U.lines(t.value); recompute = true; }
    else if (t.dataset.feed) {
      const id = t.dataset.feed;
      const set = new Set(s.disabledFeeds || []);
      if (t.checked) { set.delete(id); refetch = true; } else set.add(id);
      s.disabledFeeds = [...set];
      recompute = true;
    }
    else if (t.dataset.prov) { const p = s.providers.find((x) => x.id === t.dataset.prov); if (p) p.on = t.checked; }
    else if (t.name === 'customProxy') s.customProxy = t.value.trim();
    else if (t.name === 'rss2jsonKey') s.rss2jsonKey = t.value.trim();
    else return;
    saveSettings();
    if (recompute) compute();
    renderAll();
    if (refetch) refresh(false);
  }

  /* =========================================================
     操作
     ========================================================= */
  function setView(v) {
    if (S.navOpen) setNavOpen(false);
    S.view = v;
    S.moreMulti = 12;
    S.moreSingle = 40;
    U.store.set('view', v);
    renderAll();
    window.scrollTo({ top: 0 });
    if (v === 'markets') P.Mk.load().then((d) => { if (d && S.view === 'markets') { renderMain(); renderRail(); renderNav(); } });
    if (v === 'weather') P.Wx.load(S.settings.place).then(() => { if (S.view === 'weather') { renderMain(); renderNav(); } });
  }

  function onClick(e) {
    const a = e.target.closest('a[data-read]');
    if (a) { markRead(a.dataset.read, a); return; }
    if (S.view === 'markets' && P.Mk.onClick(e, renderMain)) return;

    const v = e.target.closest('[data-view]');
    if (v) { setView(v.dataset.view); return; }

    const term = e.target.closest('[data-term]');
    if (term) {
      S.q = S.q === term.dataset.term ? '' : term.dataset.term;
      $('#q').value = S.q;
      renderAll();
      return;
    }

    const tb = e.target.closest('[data-tab-btn]');
    if (tb) { S.tab = tb.dataset.tabBtn; renderSettings(); const f = $('#drawer .tab.on'); if (f) f.focus(); return; }

    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const s = S.settings;
    switch (act) {
      case 'toggle': {
        const id = btn.dataset.cid;
        const open = !S.expanded.has(id);
        open ? S.expanded.add(id) : S.expanded.delete(id);
        const art = btn.closest('.story');
        const ul = art && $('.angles', art);
        if (ul) ul.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        btn.textContent = open ? '閉じる' : '各社の見出し';
        break;
      }
      case 'save': {
        toggleSave(btn.dataset.id);
        const on = isSaved(btn.dataset.id);
        $$(`[data-act="save"][data-id="${CSS.escape(btn.dataset.id)}"]`).forEach((b) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        renderNav();
        break;
      }
      case 'unsave': toggleSave(btn.dataset.id); renderAll(); break;
      case 'more-multi': S.moreMulti += 20; renderMain(); break;
      case 'more-single': S.moreSingle += 60; renderMain(); break;
      case 'refresh': refresh(true); break;
      case 'genre-toggle': setNavOpen(!S.navOpen); break;
      case 'wx-retry': P.Wx.load(S.settings.place, true).then(() => { if (S.view === 'weather') { renderMain(); renderNav(); } }); break;
      case 'settings': openSettings(btn.dataset.tab); break;
      case 'close-settings': closeSettings(); break;
      case 'clear-q': S.q = ''; $('#q').value = ''; renderAll(); break;
      case 'retry': {
        const st = S.fstate[btn.dataset.fid];
        if (st) { st.next = 0; st.fails = 0; }
        delete S.cache[btn.dataset.fid];
        refresh(false);
        renderSettings();
        break;
      }
      case 'del-feed': {
        s.customFeeds = (s.customFeeds || []).filter((f) => f.id !== btn.dataset.fid);
        delete S.cache[btn.dataset.fid];
        saveSettings(); compute(); renderAll(); renderSettings();
        break;
      }
      case 'prov-up': case 'prov-down': {
        const i = +btn.dataset.i, j = act === 'prov-up' ? i - 1 : i + 1;
        if (j < 0 || j >= s.providers.length) break;
        [s.providers[i], s.providers[j]] = [s.providers[j], s.providers[i]];
        saveSettings(); renderSettings();
        break;
      }
      case 'reset-read':
        if (confirm('既読の印をすべて消しますか？')) { S.read = new Set(); U.store.set('read', []); compute(); renderAll(); renderSettings(); }
        break;
      case 'reset-saved':
        if (confirm('「あとで読む」を空にしますか？')) { S.saved = []; U.store.set('saved', []); renderAll(); renderSettings(); }
        break;
      case 'reset-cache':
        if (confirm('取得済みの見出しを消して、最初から集め直しますか？')) { S.cache = {}; S.fstate = {}; U.store.del('cache'); U.store.del('fstate'); compute(); renderAll(); closeSettings(); refresh(true); }
        break;
      case 'reset-settings':
        if (confirm('設定を初期値に戻しますか？')) { S.settings = JSON.parse(JSON.stringify(P.DEFAULT_SETTINGS)); saveSettings(); applyTheme(); compute(); renderAll(); renderSettings(); }
        break;
      default: break;
    }
  }

  function onAddFeed(e) {
    if (e.target.id !== 'addFeed') return;
    e.preventDefault();
    const fd = new FormData(e.target);
    const url = String(fd.get('url') || '').trim();
    if (!/^https?:\/\//i.test(url)) return;
    const feed = {
      id: 'c-' + U.hash(url),
      name: String(fd.get('name') || '').trim() || url,
      url,
      genre: String(fd.get('genre') || 'economy'),
      source: String(fd.get('source') || '').trim() || undefined,
    };
    if (/news\.google\.com\/rss/.test(url)) feed.kind = 'gnews';
    S.settings.customFeeds = (S.settings.customFeeds || []).filter((f) => f.id !== feed.id).concat(feed);
    saveSettings();
    renderSettings();
    refresh(false);
  }

  function onKey(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
    if (e.key === 'Escape') {
      if (S.navOpen) { setNavOpen(false); $('#genreBtn').focus(); return; }
      if ($('#drawer').classList.contains('open')) { closeSettings(); return; }
      if (typing && e.target.id === 'q') { e.target.blur(); }
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); $('#q').focus(); return; }
    if (e.key === 'r' || e.key === 'R') { refresh(true); return; }
    const g = P.GENRES.find((x) => x.key === e.key.toLowerCase());
    if (g) setView(g.id);
  }

  /* =========================================================
     起動
     ========================================================= */
  function init() {
    applyTheme();
    if (!P.GENRES.some((g) => g.id === S.view) && S.view !== 'saved' && S.view !== 'watch') S.view = 'all';

    $('#refreshBtn').innerHTML = ICON.refresh + '<span>更新</span>';
    $('#settingsBtn').innerHTML = ICON.gear + '<span>設定</span>';
    $('#searchIcon').innerHTML = ICON.search;
    $('#closeSettings').innerHTML = ICON.close + '<span class="sr">閉じる</span>';
    $('#typeKey').innerHTML = '<span class="key-l">帯の色</span>' +
      P.OUTLET_TYPES.map((t) => `<span><i class="sw" style="--c:${t.color}"></i>${t.name}</span>`).join('');

    document.addEventListener('click', onClick);
    document.addEventListener('auxclick', (e) => { const a = e.target.closest('a[data-read]'); if (a && e.button === 1) markRead(a.dataset.read, a); });
    document.addEventListener('keydown', onKey);
    $('#drawer').addEventListener('change', onSettingChange);
    $('#drawer').addEventListener('submit', onAddFeed);
    $('#backdrop').addEventListener('click', closeSettings);
    $('#navScrim').addEventListener('click', () => setNavOpen(false));
    // 天気の画面の地点（設定の「天気の地点」と同じ）
    document.addEventListener('change', (e) => {
      if (!e.target.matches || !e.target.matches('[data-wx-place]')) return;
      S.settings.place = e.target.value;
      saveSettings();
      renderMain();
      refreshSide(false);
    });
    $('#q').addEventListener('input', U.debounce((e) => { S.q = e.target.value.trim(); S.moreMulti = 12; S.moreSingle = 40; renderMain(); renderRail(); renderHead(); }, 220));
    $('#unread').addEventListener('change', (e) => { S.unreadOnly = e.target.checked; renderAll(); });
    $$('[data-sort]').forEach((b) => b.addEventListener('click', () => { S.sort = b.dataset.sort; renderAll(); }));

    compute();
    renderAll();
    refresh(false);

    // 自動更新と相対時刻の書き換え（1分ごと）
    setInterval(() => {
      const s = S.settings;
      if (!S.busy && s.refreshMin > 0 && Date.now() - S.lastRefresh > s.refreshMin * 60e3 && document.visibilityState === 'visible') refresh(false);
      else if (!S.busy) { renderMain(); renderHead(); }
    }, 60e3);
    window.addEventListener('resize', U.debounce(() => {
      if (S.view === 'markets') P.Mk.redraw($('#content'));
      if (S.view === 'weather') P.Wx.redraw($('#content'));
      if (S.navOpen && window.innerWidth > 820) setNavOpen(false);
    }, 200));
    document.addEventListener('visibilitychange', () => {
      const s = S.settings;
      if (document.visibilityState === 'visible' && !S.busy && s.refreshMin > 0 && Date.now() - S.lastRefresh > s.refreshMin * 60e3) refresh(false);
    });
  }

  P.state = S; // 開発用
  document.addEventListener('DOMContentLoaded', init);
})(window.PRISM);
