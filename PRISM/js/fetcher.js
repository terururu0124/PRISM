/* RSSの取得
   ブラウザは他サイトのRSSを直接読めない（CORS制限）ため、
   変換サービスを順番に試し、つながったものを使います。 */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';
  const U = P.U;

  P.PROVIDERS = {
    codetabs: {
      name: 'CodeTabs',
      note: 'RSSをそのまま中継。全件取得できます。',
      kind: 'raw',
      build: (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
    },
    allorigins: {
      name: 'AllOrigins',
      note: 'RSSをそのまま中継。混雑すると遅くなります。',
      kind: 'raw',
      build: (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
    },
    rss2json: {
      name: 'rss2json',
      note: 'RSSをJSONに変換。APIキーがないと取得件数が少なめです。',
      kind: 'json',
      build: (u, s) =>
        `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(u)}` +
        (s.rss2jsonKey ? `&api_key=${encodeURIComponent(s.rss2jsonKey)}&count=60` : ''),
    },
    corsproxy: {
      name: 'corsproxy.io',
      note: 'RSSをそのまま中継。無料で使える回数に上限があります。',
      kind: 'raw',
      build: (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
    },
    github: {
      name: 'GitHub自動収集',
      note: 'GitHub Actions が30分ごとに集めたデータ。',
      kind: 'none',
      build: () => '',
    },
    custom: {
      name: '自分で用意した中継先',
      note: '設定した URL の {url} に配信元のURLが入ります。',
      kind: 'raw',
      build: (u, s) => (s.customProxy || '').replace('{url}', encodeURIComponent(u)),
    },
  };

  // この起動中の成績（連続で失敗した中継先は後回し）
  const health = {};
  const h = (id) => (health[id] = health[id] || { ok: 0, fail: 0, streak: 0 });

  P.providerOrder = (settings, preferred) => {
    let list = [];
    if (settings.customProxy && settings.customProxy.includes('{url}')) list.push('custom');
    for (const p of settings.providers) if (p.on && P.PROVIDERS[p.id]) list.push(p.id);
    // 連続3回以上失敗したものは最後へ
    const good = list.filter((id) => h(id).streak < 3);
    const bad = list.filter((id) => h(id).streak >= 3);
    list = good.concat(bad);
    if (preferred && list.includes(preferred) && h(preferred).streak < 3) {
      list = [preferred].concat(list.filter((x) => x !== preferred));
    }
    return list;
  };
  P.providerHealth = () => health;

  const decode = (buf) => {
    const head = new TextDecoder('ascii').decode(new Uint8Array(buf.slice(0, 200)));
    const m = head.match(/encoding=["']([\w-]+)["']/i);
    let enc = m ? m[1].toLowerCase() : 'utf-8';
    if (enc === 'shift-jis' || enc === 'sjis' || enc === 'x-sjis') enc = 'shift_jis';
    try {
      return new TextDecoder(enc).decode(buf);
    } catch (e) {
      return new TextDecoder('utf-8').decode(buf);
    }
  };

  const withTimeout = (ms) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    return { signal: ctrl.signal, done: () => clearTimeout(timer) };
  };

  async function tryProvider(id, url, settings) {
    const prov = P.PROVIDERS[id];
    const t = withTimeout(14000);
    try {
      const res = await fetch(prov.build(url, settings), { signal: t.signal, cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (prov.kind === 'json') return P.parseRss2json(await res.json());
      const text = decode(await res.arrayBuffer());
      if (!/<(rss|rdf:RDF|feed)[\s>]/i.test(text.slice(0, 3000))) throw new Error('RSSではない応答');
      return P.parseXml(text);
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('時間切れ');
      if (e instanceof TypeError) throw new Error('接続できません');
      throw e;
    } finally {
      t.done();
    }
  }

  /* 1つのフィードを取得。成功すると { raw, provider } */
  P.fetchFeed = async (feed, settings, preferred) => {
    const order = P.providerOrder(settings, preferred);
    if (!order.length) throw new Error('取得方法がすべてオフになっています');
    const errors = [];
    for (const id of order) {
      try {
        const raw = await tryProvider(id, feed.url, settings);
        const hh = h(id); hh.ok++; hh.streak = 0;
        return { raw, provider: id };
      } catch (e) {
        const hh = h(id); hh.fail++; hh.streak++;
        errors.push(`${P.PROVIDERS[id].name}: ${e.message}`);
      }
    }
    const err = new Error(errors.join(' / '));
    err.all = errors;
    throw err;
  };

  /* 同時に動かす数を制限して順番に実行 */
  P.runPool = async (tasks, limit, onDone) => {
    let i = 0;
    const worker = async () => {
      while (i < tasks.length) {
        const k = i++;
        try { await tasks[k](); } catch (e) { /* 個別に処理済み */ }
        if (onDone) onDone();
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  };

  /* ---------- 為替と天気（変換サービス不要のAPI） ---------- */
  P.fetchJson = async (url, ms) => {
    const t = withTimeout(ms || 10000);
    try {
      const res = await fetch(url, { signal: t.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      t.done();
    }
  };

  P.fetchFx = async () => {
    const [usd, eur] = await Promise.all([
      P.fetchJson('https://open.er-api.com/v6/latest/USD'),
      P.fetchJson('https://open.er-api.com/v6/latest/EUR'),
    ]);
    if (usd.result !== 'success') throw new Error('為替を取得できませんでした');
    return {
      at: Date.now(),
      updated: usd.time_last_update_unix ? usd.time_last_update_unix * 1000 : Date.now(),
      rows: [
        { pair: '米ドル', code: 'USD', v: usd.rates.JPY },
        { pair: 'ユーロ', code: 'EUR', v: eur.rates && eur.rates.JPY },
        { pair: '人民元', code: 'CNY', v: usd.rates.JPY / usd.rates.CNY },
        { pair: '英ポンド', code: 'GBP', v: usd.rates.JPY / usd.rates.GBP },
      ].filter((r) => r.v),
    };
  };

  P.fetchWeather = async (place) => {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
      '&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=Asia%2FTokyo&forecast_days=4';
    const d = await P.fetchJson(url);
    return { at: Date.now(), place: place.name, data: d };
  };
})(window.PRISM);
