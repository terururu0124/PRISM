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

/* ---------- 書き出し ---------- */
await rm(OUT, { recursive: true, force: true });
await mkdir(path.join(OUT, 'data'), { recursive: true });
for (const f of ['index.html', 'css', 'js']) {
  await cp(path.join(ROOT, f), path.join(OUT, f), { recursive: true });
}
await writeFile(path.join(OUT, 'data', 'news.json'), JSON.stringify(data));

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
].join('\n');
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary + '\n');

// 1件も取れなかったときは失敗扱いにして、公開中のサイトをそのまま残す
if (okCount === 0) {
  console.error('すべての配信元で取得に失敗しました。公開中のサイトは更新しません。');
  process.exit(1);
}
