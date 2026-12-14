/* RSS / RDF / Atom を読み取り、共通の形にそろえる */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';
  const U = P.U;
  const xmlParser = new DOMParser();

  /* ---------- 媒体の種別判定 ---------- */
  const typeCache = new Map();
  P.outletType = (name) => {
    if (!name) return 'portal';
    if (typeCache.has(name)) return typeCache.get(name);
    let t = 'portal';
    for (const [id, re] of P.OUTLET_RULES) {
      if (re.test(name)) { t = id; break; }
    }
    typeCache.set(name, t);
    return t;
  };
  /* ---------- 媒体名の名寄せ ---------- */
  const canonCache = new Map();
  P.canonOutlet = (name) => {
    name = (name || '').trim();
    if (canonCache.has(name)) return canonCache.get(name);
    let c = name;
    for (const [re, to] of P.OUTLET_ALIASES || []) if (re.test(name)) { c = to; break; }
    canonCache.set(name, c);
    return c;
  };

  /* ---------- 見出しの飾りを外す ----------
     「画像・写真：」「[ITmedia News]」「：時事ドットコム」「（2026年12月13日掲載）」など */
  const LABEL_PREFIX = /^(?:画像・写真|写真特集|写真|動画|画像)[：:]\s*/;
  const BRACKET_PREFIX = /^\[[^\]]{1,24}\]\s*/;
  const DATE_SUFFIX = /\s*[（(]\d{4}年\d{1,2}月\d{1,2}日[^）)]{0,6}[)）]\s*$/;
  const SOURCE_SUFFIX = /^(.{8,}?)\s*[：:｜|]\s*([^：:｜|]{2,24})$/;
  const PAREN_TAIL = /\s*[（(]([^（）()]{2,24})[)）]\s*$/;
  // 戻り値: [見出し, 媒体名]
  P.cleanItem = (title, source) => {
    let t = (title || '').trim();
    let s = P.canonOutlet(source);
    t = t.replace(BRACKET_PREFIX, '').replace(LABEL_PREFIX, '');
    const m = t.match(SOURCE_SUFFIX);
    if (m && P.canonOutlet(m[2].trim()) === s) t = m[1];
    // ポータル経由の記事は、末尾の（元の媒体名）を発信元にする
    if (P.outletType(s) === 'portal') {
      const pm = t.match(PAREN_TAIL);
      if (pm && P.outletType(pm[1]) !== 'portal' && !/\d/.test(pm[1])) {
        s = P.canonOutlet(pm[1]);
        t = t.replace(PAREN_TAIL, '');
      }
    }
    t = t.replace(DATE_SUFFIX, '').replace(/[：:]\s*$/, '').trim();
    return [t || title, s || source];
  };

  P.typeIndex = {};
  P.typeMap = {};
  P.OUTLET_TYPES.forEach((t, i) => { P.typeIndex[t.id] = i; P.typeMap[t.id] = t; });

  /* ---------- XML の読み取り ---------- */
  const child = (el, names) => {
    for (const c of el.children) {
      if (names.includes(c.localName)) return c;
    }
    return null;
  };
  const childText = (el, names) => {
    const c = child(el, names);
    return c ? (c.textContent || '').trim() : '';
  };

  // 戻り値: { title, items: [{title, link, date, desc, source}] }
  P.parseXml = (text) => {
    const doc = xmlParser.parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('XMLを読み取れませんでした');
    const root = doc.documentElement;
    const out = { title: '', items: [] };
    const isAtom = root.localName === 'feed';

    if (isAtom) {
      out.title = childText(root, ['title']);
      for (const e of root.children) {
        if (e.localName !== 'entry') continue;
        let link = '';
        for (const l of e.children) {
          if (l.localName === 'link' && (!l.getAttribute('rel') || l.getAttribute('rel') === 'alternate')) {
            link = l.getAttribute('href') || '';
            break;
          }
        }
        out.items.push({
          title: childText(e, ['title']),
          link,
          date: childText(e, ['published', 'updated']),
          desc: childText(e, ['summary', 'content']),
          source: '',
        });
      }
      return out;
    }

    // RSS 2.0 と RSS 1.0 (RDF) はどちらも item 要素
    const channel = root.getElementsByTagNameNS('*', 'channel')[0];
    if (channel) out.title = childText(channel, ['title']);
    const items = root.getElementsByTagNameNS('*', 'item');
    for (const it of items) {
      out.items.push({
        title: childText(it, ['title']),
        link: childText(it, ['link']) || (it.getAttribute('rdf:about') || ''),
        date: childText(it, ['pubDate', 'date', 'published', 'updated']),
        desc: childText(it, ['description', 'encoded']),
        source: childText(it, ['source']),
      });
    }
    if (!out.items.length && !channel) throw new Error('RSSの形式ではありません');
    return out;
  };

  // rss2json の結果を同じ形にそろえる
  P.parseRss2json = (data) => {
    if (!data || data.status !== 'ok') throw new Error((data && data.message) || '変換サービスがエラーを返しました');
    return {
      title: (data.feed && data.feed.title) || '',
      items: (data.items || []).map((i) => ({
        title: i.title || '',
        link: i.link || '',
        // rss2json の日付は UTC の "YYYY-MM-DD HH:mm:ss"
        date: i.pubDate ? i.pubDate.replace(' ', 'T') + 'Z' : '',
        desc: i.description || i.content || '',
        source: '',
      })),
    };
  };

  /* ---------- 見出しの整形 ---------- */
  const parseDate = (s) => {
    if (!s) return NaN;
    let t = Date.parse(s);
    if (isNaN(t)) t = Date.parse(s.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    return t;
  };

  // Googleニュースの「見出し - 媒体名」から媒体名を外す
  const splitGnewsTitle = (title, source) => {
    if (source && title.endsWith(' - ' + source)) return [title.slice(0, -(source.length + 3)).trim(), source];
    const i = title.lastIndexOf(' - ');
    if (i > 0 && title.length - i < 40) return [title.slice(0, i).trim(), source || title.slice(i + 3).trim()];
    return [title, source];
  };

  // Googleニュースの説明欄にある関連記事（他社の見出し）を読み取る
  const parseGnewsRelated = (desc) => {
    if (!desc || desc.indexOf('<') < 0) return [];
    const doc = U.parseHtml(desc);
    const lis = doc.querySelectorAll('li');
    const out = [];
    const rows = lis.length ? Array.from(lis) : [doc.body];
    for (const li of rows) {
      const a = li.querySelector('a');
      if (!a) continue;
      const font = li.querySelector('font');
      const t = (a.textContent || '').trim();
      const s = font ? (font.textContent || '').trim() : '';
      if (!t) continue;
      out.push({ t, s, l: a.getAttribute('href') || '' });
    }
    return out;
  };

  const PAREN_SRC = /[（(]([^（）()]{1,40})[)）]\s*$/;

  // フィードの生データ → 表示用の記事データ
  P.normalize = (raw, feed, fetchedAt) => {
    const out = [];
    for (const r of raw.items) {
      let title = U.stripHtml(r.title);
      if (!title) continue;
      let source = (r.source || '').trim();
      let related = [];
      let summary = '';

      if (feed.kind === 'gnews') {
        [title, source] = splitGnewsTitle(title, source);
        related = parseGnewsRelated(r.desc)
          .filter((x) => x.s && x.s !== source)
          .map((x) => ({ t: splitGnewsTitle(x.t, x.s)[0], s: x.s, l: U.safeUrl(x.l) }))
          .slice(0, 8);
      } else {
        if (feed.kind === 'paren') {
          const m = title.match(PAREN_SRC);
          if (m) {
            source = m[1].trim();
            title = title.replace(PAREN_SRC, '').trim();
          }
        }
        source = source || feed.source || raw.title || feed.name;
        // 「見出し | 分類 | サイト名」のような末尾を外す
        const parts = title.split(/\s[|｜]\s/);
        if (parts.length > 1 && parts[0].length >= 8) title = parts[0].trim();
        const d = U.stripHtml(r.desc);
        if (d && d !== title && !d.startsWith(title.slice(0, 12))) summary = U.clip(d, 140);
      }

      [title, source] = P.cleanItem(title, source);
      // 配信元ごとの絞り込み（岡山以外だけの記事、県・市の事務的なお知らせを外す）
      if (feed.filter === 'okayama' && P.isOkayamaNews && !P.isOkayamaNews(title)) continue;
      if (feed.filter === 'okayama-only' && P.OKAYAMA_RE && !P.OKAYAMA_RE.test(title)) continue;
      if (feed.filter === 'admin' && P.ADMIN_NOISE_RE && P.ADMIN_NOISE_RE.test(title)) continue;
      related = related.map((x) => { const [t2, s2] = P.cleanItem(x.t, x.s); return { t: t2, s: s2, l: x.l }; })
        .filter((x) => x.s !== source);

      let p = parseDate(r.date);
      const approx = isNaN(p);
      if (approx) p = fetchedAt;
      if (p > fetchedAt + 3600e3) p = fetchedAt; // 未来の日付は取得時刻に

      const link = U.safeUrl(r.link);
      out.push({
        id: U.hash((link !== '#' ? link : '') + '|' + title),
        t: title,
        l: link,
        s: source || '不明',
        p,
        a: approx ? 1 : 0,
        d: summary,
        r: related,
        f: feed.id,
      });
    }
    return out;
  };
})(window.PRISM);
