/* =========================================================
   PRISM 自動収集スクリプト
   GitHub Actions が30分ごとに実行し、各配信元のRSSを直接取得して
   _site/data/news.json にまとめます。サイトのファイルも _site に
   コピーし、そのまま GitHub Pages として公開されます。

   ・ブラウザ版と同じ js/config.js・js/parser.js を読み込むので、
     配信元を変えたいときは js/config.js だけ編集すればOKです。
   ・公開サイトのため、要約（RSSの説明文）は含めず、見出しとリンクだけを載せます。
   ========================================================= */
import { readFile, writeFile, mkdir, cp, rm, appendFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_site');
const KEEP_MS = 72 * 3600e3;      // 72時間より古い記事は捨てる
const MAX_ITEMS = 80;              // 1フィードあたりの上限
const CONCURRENCY = 6;
const UA = 'Mozilla/5.0 (compatible; PRISM personal news reader; +https://github.com/)';

/* ---------- ブラウザ用スクリプトを読み込む ---------- */
const { window: dom } = new JSDOM('');
globalThis.window = globalThis;
globalThis.DOMParser = dom.DOMParser;
for (const f of ['js/config.js', 'js/util.js', 'js/parser.js']) {
  vm.runInThisContext(await readFile(path.join(ROOT, f), 'utf8'), { filename: f });
}
const P = globalThis.PRISM;

/* ---------- 対象の配信元 ---------- */
const region = String(P.DEFAULT_SETTINGS.region || '').trim();
const feeds = P.FEEDS
  .map((f) => (f.region ? { ...f, url: region ? P.gSearch(`${region} when:2d`) : '' } : f))
  .filter((f) => f.url);

/* ---------- 取得 ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decode(buf, contentType) {
  const head = new TextDecoder('ascii').decode(new Uint8Array(buf.slice(0, 200)));
  const m = head.match(/encoding=["']([\w-]+)["']/i) || String(contentType || '').match(/charset=([\w-]+)/i);
  let enc = m ? m[1].toLowerCase() : 'utf-8';
  if (['shift-jis', 'sjis', 'x-sjis'].includes(enc)) enc = 'shift_jis';
  try { return new TextDecoder(enc).decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}

async function fetchFeed(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/rdf+xml, application/atom+xml, application/xml, text/xml, */*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = decode(await res.arrayBuffer(), res.headers.get('content-type'));
  if (!/<(rss|rdf:RDF|feed)[\s>]/i.test(text.slice(0, 3000))) throw new Error('RSSではない応答');
  return P.parseXml(text);
}

async function loadPrevious(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function pool(list, limit, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (i < list.length) await fn(list[i++]);
  }));
}

/* ---------- 実行 ---------- */
const startedAt = Date.now();
const prev = await loadPrevious(process.env.PREV_URL);
const data = { version: 1, generatedAt: startedAt, region, feeds: {}, status: {} };

await pool(feeds, CONCURRENCY, async (f) => {
  let lastError = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw = await fetchFeed(f.url);
      const items = P.normalize(raw, f, Date.now())
        .filter((it) => it.p >= startedAt - KEEP_MS)
        .slice(0, MAX_ITEMS)
        .map((it) => ({ ...it, d: '' })); // 要約は公開しない
      data.feeds[f.id] = { at: Date.now(), items };
      data.status[f.id] = { ok: true, n: items.length };
      return;
    } catch (e) {
      lastError = e.name === 'TimeoutError' ? '時間切れ' : e.message;
      if (attempt === 1) await sleep(1500);
    }
  }
  // 失敗したら前回の記事で補う（地域の地名が変わった場合は使わない）
  const p = prev && prev.feeds && prev.feeds[f.id];
  const sameRegion = !f.region || (prev && prev.region === region);
  const kept = p && sameRegion ? p.items.filter((it) => it.p >= startedAt - KEEP_MS) : [];
  if (kept.length) data.feeds[f.id] = { at: p.at, items: kept, stale: true };
  data.status[f.id] = { ok: false, err: lastError, kept: kept.length };
});

const okCount = Object.values(data.status).filter((s) => s.ok).length;

/* =========================================================
   マーケット（相場）
   ・為替・株価指数・商品など … Yahoo!ファイナンスのチャートデータ
     （直近5日の30分足は毎回、1年の日足と5年の週足は1日1回）
   ・投資信託 … 投信総合検索ライブラリーの基準価額（6時間に1回）
   ・分散型取引所のトークン（114514コイン）… GeckoTerminal の取引データ。ドル建てを、同じ回に取得した
     米ドル/円で円に換算（直近の1時間足は毎回、日足は1日1回）
   取得に失敗した銘柄は、前回のデータをそのまま使います。
   ========================================================= */
const H = 3600e3;
const prevMarkets = await loadPrevious((process.env.PREV_URL || '').replace(/news\.json$/, 'markets.json'));
const markets = { version: 1, generatedAt: Date.now(), items: {} };

// 時系列を小さく保存：{ s: 先頭の時刻(秒), d: 差分(分)の配列, c: 値の配列 }
function packSeries(points, digits) {
  const f = Math.pow(10, digits + 1);
  const out = { s: 0, d: [], c: [] };
  let last = 0;
  points.forEach(([t, c], i) => {
    if (i === 0) out.s = t; else out.d.push(Math.round((t - last) / 60));
    last = t;
    out.c.push(Math.round(c * f) / f);
  });
  return out;
}

async function yahooChart(symbol, range, interval) {
  const q = `v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`;
  let lastError;
  for (const host of ['query1', 'query2']) {
    try {
      const res = await fetch(`https://${host}.finance.yahoo.com/${q}`, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      const r = j.chart && j.chart.result && j.chart.result[0];
      if (!r) throw new Error((j.chart && j.chart.error && j.chart.error.description) || 'データなし');
      const t = r.timestamp || [];
      const c = (r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close) || [];
      const points = [];
      for (let i = 0; i < t.length; i++) if (c[i] != null && isFinite(c[i])) points.push([t[i], c[i]]);
      return { meta: r.meta || {}, points };
    } catch (e) {
      lastError = e;
      await sleep(900);
    }
  }
  throw lastError;
}

// 保存した時系列を [時刻(秒), 値] の配列に戻す
function unpackSeries(sr) {
  if (!sr || !sr.c) return [];
  const out = [];
  let t = sr.s;
  for (let i = 0; i < sr.c.length; i++) {
    if (i > 0) t += sr.d[i - 1] * 60;
    out.push([t, sr.c[i]]);
  }
  return out;
}

// 有効数字 sig 桁を保つのに必要な小数の桁数（系列の中でいちばん小さい値に合わせる）
function sigDigits(points, sig) {
  const min = Math.min(...points.map((p) => Math.abs(p[1])).filter((v) => v > 0));
  if (!isFinite(min)) return 2;
  return Math.max(0, Math.min(12, sig - 1 - Math.floor(Math.log10(min))));
}

// 1時間足・日足の抜け（取引がなかった時間）を、直前の値で埋める（チャートの横軸を時間どおりにするため）
function fillGaps(points, stepSec, untilSec) {
  if (!points.length) return points;
  const out = [];
  let j = 0, last = points[0][1];
  for (let t = points[0][0]; t <= untilSec; t += stepSec) {
    while (j < points.length && points[j][0] <= t) last = points[j++][1];
    out.push([t, last]);
  }
  return out;
}

async function gecko(q) {
  const res = await fetch(`https://api.geckoterminal.com/api/v2/${q}`, {
    headers: { 'User-Agent': UA, Accept: 'application/json;version=20230302' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// GeckoTerminal のローソク足（古い順の [時刻(秒), 終値(ドル)]）
async function geckoOhlcv(chain, pool, token, frame, limit) {
  const j = await gecko(`networks/${chain}/pools/${pool}/ohlcv/${frame}?aggregate=1&limit=${limit}&currency=usd&token=${token}`);
  const list = (j.data && j.data.attributes && j.data.attributes.ohlcv_list) || [];
  return list.map((r) => [r[0], +r[4]]).filter((p) => isFinite(p[1]) && p[1] > 0).sort((a, b) => a[0] - b[0]);
}

async function fundHistory(isin, code) {
  const url = `https://toushin-lib.fwg.ne.jp/FdsWeb/FDST030000/csv-file-download?isinCd=${isin}&associFundCd=${code}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  if (!text.includes('基準価額')) text = new TextDecoder('shift_jis').decode(buf);
  const points = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日,(\d+(?:\.\d+)?)/);
    if (m) points.push([Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000 - 9 * 3600, +m[4]]); // 日本時間の0時
  }
  if (points.length < 2) throw new Error('基準価額を読み取れませんでした');
  return points;
}

for (const m of P.MARKETS) {
  const prev = prevMarkets && prevMarkets.items && prevMarkets.items[m.id];
  const item = { at: Object.assign({}, prev && prev.at), q: prev && prev.q, i: prev && prev.i, d: prev && prev.d, w: prev && prev.w };
  const now = Date.now();
  try {
    if (m.dex) {
      // 円に換算するための米ドル/円（この回に取得したもの。失敗していれば前回のもの）
      const usd = markets.items.usdjpy;
      const fxPts = usd ? [...unpackSeries(usd.d), ...unpackSeries(usd.i)].sort((a, b) => a[0] - b[0]) : [];
      if (usd && usd.q && usd.q.p) fxPts.push([usd.q.t || Math.floor(now / 1000), usd.q.p]);
      if (!fxPts.length) throw new Error('米ドル/円がないため円に換算できません');
      const rateAt = (t) => {
        let lo = 0, hi = fxPts.length - 1, r = fxPts[0][1];
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (fxPts[mid][0] <= t) { r = fxPts[mid][1]; lo = mid + 1; } else hi = mid - 1; }
        return r;
      };
      const toJpy = (pts) => pts.map(([t, v]) => [t, v * rateAt(t)]);
      const nowSec = Math.floor(now / 1000);

      // いちばん流動性の大きい取引場所（プール）の値動きを使う
      const tok = await gecko(`networks/${m.dex.chain}/tokens/${m.dex.token}?include=top_pools`);
      const priceUsd = +(tok.data && tok.data.attributes && tok.data.attributes.price_usd);
      const pools = (tok.included || []).filter((x) => x.type === 'pool')
        .sort((a, b) => (+b.attributes.reserve_in_usd || 0) - (+a.attributes.reserve_in_usd || 0));
      if (!pools.length || !(priceUsd > 0)) throw new Error('取引データが見つかりません');
      const pool = pools[0].attributes.address;
      await sleep(2500);

      const hourly = fillGaps(await geckoOhlcv(m.dex.chain, pool, m.dex.token, 'hour', 130), 3600, nowSec);
      const intra = toJpy(hourly.filter((p) => p[0] >= nowSec - 5 * 86400));
      if (intra.length < 2) throw new Error('直近の取引データがありません');
      item.i = packSeries(intra, sigDigits(intra, m.sig));
      item.at.i = now;
      if (!prev || !prev.d || now - (item.at.d || 0) > 20 * H) {
        await sleep(2500);
        let daily = toJpy(fillGaps(await geckoOhlcv(m.dex.chain, pool, m.dex.token, 'day', 1000), 86400, nowSec));
        // 無料で取れる日足は約6か月分なので、前回までに保存した古い日足をつなげて、1年分まで少しずつ増やす
        if (daily.length && prev && prev.d) daily = unpackSeries(prev.d).filter((pt) => pt[0] < daily[0][0]).concat(daily);
        if (daily.length >= 2) {
          item.d = packSeries(daily.filter((p) => p[0] >= nowSec - 370 * 86400), sigDigits(daily, m.sig));
          // 週足は日足を7日ごとに間引いたもの
          const weekly = daily.filter((p, idx) => (daily.length - 1 - idx) % 7 === 0);
          item.w = packSeries(weekly, sigDigits(weekly, m.sig));
          item.at.d = item.at.w = now;
        }
      }
      // 24時間取引されているので、前日比は24時間前との比較
      const dayAgo = intra.filter((p) => p[0] <= nowSec - 86400).pop() || intra[0];
      item.q = { p: priceUsd * rateAt(nowSec), pv: dayAgo[1], t: nowSec };
      await sleep(1000);
    } else if (m.isin) {
      if (!prev || !prev.d || now - (item.at.d || 0) > 6 * H) {
        const pts = await fundHistory(m.isin, m.code);
        const yearAgo = pts[pts.length - 1][0] - 370 * 86400;
        const fiveAgo = pts[pts.length - 1][0] - 5 * 366 * 86400;
        item.d = packSeries(pts.filter((p) => p[0] >= yearAgo), m.digits);
        item.w = packSeries(pts.filter((p, idx) => p[0] >= fiveAgo && (idx % 5 === 0 || idx === pts.length - 1)), m.digits);
        const [t1, p1] = pts[pts.length - 1];
        item.q = { p: p1, pv: pts[pts.length - 2][1], t: t1 };
        item.at.d = now;
      }
    } else {
      const intra = await yahooChart(m.symbol, '5d', '30m');
      item.i = packSeries(intra.points, m.digits);
      item.at.i = now;
      await sleep(350);
      if (!prev || !prev.d || now - (item.at.d || 0) > 20 * H) {
        const daily = await yahooChart(m.symbol, '1y', '1d');
        item.d = packSeries(daily.points, m.digits);
        item.at.d = now;
        await sleep(350);
        const weekly = await yahooChart(m.symbol, '5y', '1wk');
        item.w = packSeries(weekly.points, m.digits);
        item.at.w = now;
        await sleep(350);
      }
      const meta = intra.meta;
      const price = isFinite(meta.regularMarketPrice) ? meta.regularMarketPrice : (intra.points.length ? intra.points[intra.points.length - 1][1] : null);
      let prevClose = isFinite(meta.previousClose) ? meta.previousClose : null;
      if (prevClose == null && item.d && item.d.c.length >= 2) {
        // 日足の最後が今日の分なら、その1本前を前日の終値とする
        const lastDaily = item.d.s + item.d.d.reduce((a, b) => a + b * 60, 0);
        const n = item.d.c.length;
        prevClose = Math.abs((meta.regularMarketTime || 0) - lastDaily) < 20 * 3600 ? item.d.c[n - 2] : item.d.c[n - 1];
      }
      item.q = { p: price, pv: prevClose, t: meta.regularMarketTime || Math.floor(now / 1000) };
    }
    item.ok = true;
  } catch (e) {
    item.ok = false;
    item.err = e.name === 'TimeoutError' ? '時間切れ' : e.message;
  }
  markets.items[m.id] = item;
}
const marketOk = Object.values(markets.items).filter((x) => x.ok).length;

/* ---------- 書き出し ---------- */
await rm(OUT, { recursive: true, force: true });
await mkdir(path.join(OUT, 'data'), { recursive: true });
// サイトのファイル（アイコンとマニフェストは、あるときだけ）
for (const f of ['index.html', 'css', 'js', 'icons', 'manifest.webmanifest']) {
  try {
    await cp(path.join(ROOT, f), path.join(OUT, f), { recursive: true });
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}
await writeFile(path.join(OUT, 'data', 'news.json'), JSON.stringify(data));
await writeFile(path.join(OUT, 'data', 'markets.json'), JSON.stringify(markets));

/* ---------- 結果の表示（Actions の画面に出ます） ---------- */
const lines = feeds.map((f) => {
  const s = data.status[f.id];
  return s.ok
    ? `| ${f.name} | 取得 ${s.n}件 |`
    : `| ${f.name} | 失敗（${s.err}）${s.kept ? ` 前回の${s.kept}件を使用` : ''} |`;
});
const sizeKb = Math.round(Buffer.byteLength(JSON.stringify(data)) / 1024);
const summary = [
  `## PRISM 自動収集の結果`,
  ``,
  `${feeds.length}件の配信元のうち **${okCount}件** から取得しました（データ ${sizeKb}KB、${Math.round((Date.now() - startedAt) / 1000)}秒）。`,
  ``,
  `| 配信元 | 結果 |`,
  `|---|---|`,
  ...lines,
  ``,
  `### マーケット`,
  ``,
  `${P.MARKETS.length}銘柄のうち **${marketOk}銘柄** を更新しました（${Math.round(Buffer.byteLength(JSON.stringify(markets)) / 1024)}KB）。`,
  ``,
  `| 銘柄 | 結果 |`,
  `|---|---|`,
  ...P.MARKETS.map((m) => {
    const it = markets.items[m.id];
    return it.ok ? `| ${m.name} | ${it.q && it.q.p != null ? it.q.p : '-'} |` : `| ${m.name} | 失敗（${it.err}）${it.q ? ' 前回のデータを使用' : ''} |`;
  }),
].join('\n');
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary + '\n');

// 1件も取れなかったときは失敗扱いにして、公開中のサイトをそのまま残す
if (okCount === 0) {
  console.error('すべての配信元で取得に失敗しました。公開中のサイトは更新しません。');
  process.exit(1);
}
