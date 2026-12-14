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
