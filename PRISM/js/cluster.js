/* 同じ出来事を報じた記事を束ねる
   見出しを2文字ずつに区切り（バイグラム）、珍しい組み合わせほど重く数えて
   似ている度合い（コサイン類似度）を測ります。 */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';

  const BRACKET_TAGS = /【[^】]{0,20}】|［[^］]{0,20}］|\[[^\]]{0,20}\]|〈[^〉]{0,20}〉|《[^》]{0,20}》/g;
  const NOISE = /[\s、。，．,.!！?？:：;；"“”'’‘（）()「」『』<>＜＞〔〕…‥・／/\\|｜~〜\-－–—=＝+＋*＊#＃&＆%％@＠]/g;
  const DROP_WORDS = /(速報|動画|写真|詳報|解説|独自|続報|更新|まとめ|ライブ|LIVE|ニュース)/g;

  /* 日付・曜日・時刻（比べるときだけ取り除く）
     「12月17日」「令和8年」「（木）」「14時37分」のような掲載日・時刻は、内容が違う記事どうしでも一致してしまうため、
     似ている度合いには数えません。「22日に首脳会談」のような出来事の日付は手がかりになるので残します。 */
  const DATE_PARTS = [
    '(?:令和|平成|昭和)\\s*(?:\\d{1,2}|元)年度?',
    '\\d{4}年度?',
    '\\d{1,2}月\\d{1,2}日',
    '\\d{1,4}/\\d{1,2}(?:/\\d{1,2})?',
    '[(（][月火水木金土日](?:曜日?)?(?:・?祝)?[)）]',
    '[月火水木金土日]曜日?',
    '\\d{1,2}時\\d{1,2}分',
    '\\d{1,2}:\\d{2}',
    '午前|午後|掲載',
  ];
  const DATE_RE = new RegExp(DATE_PARTS.join('|'), 'g');
  // 定型の見出しを見分けるときは、日付らしいものをすべて除く
  const DATE_ALL_RE = new RegExp(DATE_PARTS.concat(['\\d{1,2}日', '\\d{1,2}月(?:上旬|中旬|下旬)?', '\\d{1,2}時']).join('|'), 'g');
  // 定期的に出る「まとめ」「日報」などの決まり文句（中身の少ない見出しを見分けるのに使う）
  const ROUNDUP_RE = /日報|週報|月報|年報|旬報|日誌|市況|一覧|まとめ読み|まとめ|ダイジェスト|ヘッドライン|きょうの|今日の|本日の|今週の|今月の|先週の|昨日の|主な|定例|号外|朝刊|夕刊|天気|ニュース|速報|の動き|news|digest|daily|weekly|report/gi;
  // 見出しの末尾につく、記事の分類用のハッシュタグなど
  const TAG_NOISE = /#[^\s#、。]+|\s-\s*エキスパート\s*$/g;

  const prep = (t) => (t || '').normalize('NFKC');
  const clean = (s) => s.replace(BRACKET_TAGS, '').replace(DROP_WORDS, '').replace(NOISE, '').toLowerCase();
  const stripDates = (s) => s.replace(DATE_RE, ' ');
  const stripAllDates = (s) => s.replace(DATE_ALL_RE, ' ');
  const hira = /[ぁ-ゖ]/g;

  // 重複除去用（日付は残す：別の日の同じ題名の記事を、ひとつにしないため）
  const normTitle = (t) => clean(prep(t));
  P.normTitle = normTitle;
  // 比較用：日付と、ひらがな（助詞・送り仮名）を除き、内容語だけを残す
  const contentKey = (t) => clean(stripDates(prep(t).replace(TAG_NOISE, ' '))).replace(hira, '');
  // 日付と決まり文句を除いた、見出しの「中身」
  const skeleton = (t) => clean(stripAllDates(prep(t).replace(TAG_NOISE, ' ')).replace(ROUNDUP_RE, ' ')).replace(hira, '');
  // 日付だけを除いた見出し（同じ媒体の「日付違いの定期記事」を見分ける）
  const datelessKey = (t) => clean(stripAllDates(prep(t)));
  P.titleKeys = { contentKey, skeleton, datelessKey };

  const bigrams = (s) => {
    const m = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.substr(i, 2);
      m.set(g, (m.get(g) || 0) + 1);
    }
    return m;
  };

  const SIM_THRESHOLD = 0.25;   // これ以上似ていれば同じ話題
  const STRONG = 0.45;          // 1本だけでも束に加えてよい強さ
  const MAX_GAP = 48 * 3600e3;  // 48時間以上離れた記事は束ねない

  /* items: 表示用記事（重複除去済み）
     戻り値: クラスタ配列 */
  P.clusterItems = (items) => {
    const docs = items.map((it) => {
      const n = contentKey(it.t);
      const sk = skeleton(it.t);
      // 中身の少ない定型の見出し（「12月17日 日報」「きょうのニュース」など）は、ほかの記事と束ねない
      const thin = sk.length <= 4 && sk !== normTitle(it.t).replace(hira, '');
      return { it, n, g: bigrams(n), nt: normTitle(it.t), thin, solo: thin };
    });

    // 同じ媒体が日付だけ変えて出す定期記事（「◯月◯日の動き」「市況日報」など）も束ねない
    const series = new Map();
    for (const d of docs) {
      const k = d.it.s + '|' + datelessKey(d.it.t);
      if (!series.has(k)) series.set(k, []);
      series.get(k).push(d);
    }
    for (const list of series.values()) {
      if (list.length >= 2 && new Set(list.map((d) => d.it.t)).size >= 2) for (const d of list) d.solo = true;
    }

    // 文書頻度 → IDF
    const df = new Map();
    for (const d of docs) for (const g of d.g.keys()) df.set(g, (df.get(g) || 0) + 1);
    const N = docs.length + 1;
    const weigh = (x) => {
      const v = new Map();
      let norm = 0;
      for (const [g, tf] of x.g) {
        const w = tf * Math.log(N / (df.get(g) || 1));
        v.set(g, w);
        norm += w * w;
      }
      x.v = v;
      x.norm = Math.sqrt(norm) || 1;
      return x;
    };
    for (const d of docs) {
      weigh(d);
      // Googleニュースの関連記事の見出しも、束ねる手がかりに使う
      d.rv = (d.it.r || []).slice(0, 8).map((r) => weigh({ g: bigrams(contentKey(r.t)) }));
    }

    const cos = (a, b) => {
      let dot = 0;
      const [s, l] = a.v.size < b.v.size ? [a, b] : [b, a];
      for (const [g, w] of s.v) {
        const w2 = l.v.get(g);
        if (w2) dot += w * w2;
      }
      return dot / (a.norm * b.norm);
    };

    // 新しい順に処理
    docs.sort((a, b) => b.it.p - a.it.p);

    const clusters = [];
    const index = new Map(); // bigram → Set(cluster番号)
    const commonLimit = Math.max(30, docs.length * 0.08);

    // 定期記事は、日時まで含めて見出しがまったく同じもの（例：同じ時刻の地震の速報を別の新聞社が配信）だけを束ねる
    const exact = new Map(); // 見出し → クラスタ番号

    for (const d of docs) {
      const ex = d.thin ? undefined : exact.get(d.nt);
      if (ex !== undefined && !clusters[ex].docs.some((o) => o.it.s === d.it.s)) {
        const c = clusters[ex];
        c.docs.push(d);
        c.newest = Math.max(c.newest, d.it.p);
        c.oldest = Math.min(c.oldest, d.it.p);
        continue;
      }
      if (d.solo) {
        if (!d.thin) exact.set(d.nt, clusters.length);
        clusters.push({ docs: [d], newest: d.it.p, oldest: d.it.p, solo: true });
        continue; // 似ている記事の候補には登録しない
      }
      // 候補：珍しいバイグラムを共有しているクラスタ
      const hits = new Map();
      const keys = new Set(d.g.keys());
      for (const r of d.rv) for (const g of r.g.keys()) keys.add(g);
      for (const g of keys) {
        if ((df.get(g) || 0) > commonLimit) continue; // ありふれた組み合わせは候補探しに使わない
        const set = index.get(g);
        if (!set) continue;
        for (const ci of set) hits.set(ci, (hits.get(ci) || 0) + 1);
      }
      const cand = [...hits.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 12);
      let best = -1, bestSim = 0;
      for (const [ci] of cand) {
        const c = clusters[ci];
        if (Math.abs(c.newest - d.it.p) > MAX_GAP && Math.abs(c.oldest - d.it.p) > MAX_GAP) continue;
        // 記事ごとの似ている度合い（関連記事の見出しも含めて最大値）
        const sims = [];
        const n = Math.min(c.docs.length, 8);
        for (let k = 0; k < n; k++) {
          const o = c.docs[k];
          let x = cos(d, o);
          for (const r of o.rv) x = Math.max(x, cos(d, r));
          for (const r of d.rv) x = Math.max(x, cos(r, o));
          sims.push(x);
        }
        sims.sort((a, b) => b - a);
        let sim = sims[0] || 0;
        // まとめすぎ対策：3本以上の束に加わるには、強く似ているか、2本以上と似ている必要がある
        if (c.docs.length >= 3 && sim < STRONG && (sims[1] || 0) < SIM_THRESHOLD * 0.6) sim = 0;
        if (sim > bestSim) { bestSim = sim; best = ci; }
      }

      let ci;
      if (best >= 0 && bestSim >= SIM_THRESHOLD) {
        ci = best;
        const c = clusters[ci];
        c.docs.push(d);
        c.newest = Math.max(c.newest, d.it.p);
        c.oldest = Math.min(c.oldest, d.it.p);
      } else {
        ci = clusters.length;
        clusters.push({ docs: [d], newest: d.it.p, oldest: d.it.p });
      }
      for (const g of keys) {
        let set = index.get(g);
        if (!set) index.set(g, (set = new Set()));
        set.add(ci);
      }
    }

    return clusters.map((c) => buildCluster(c, cos));
  };

  const TYPE_RANK = { wire: 0, tv: 1, paper: 2, pro: 3, gov: 4, mag: 5, portal: 6 };

  function buildCluster(c, cos) {
    // 代表の見出し：ほかの見出しと最もよく似ているもの（中心的な見出し）
    let rep = c.docs[0];
    if (c.docs.length >= 3) {
      let bestScore = -1;
      for (const a of c.docs) {
        let s = 0;
        for (const b of c.docs) if (a !== b) s += cos(a, b);
        s -= (TYPE_RANK[P.outletType(a.it.s)] || 0) * 0.02;
        if (a.it.t.length < 12) s -= 0.3;
        if (s > bestScore) { bestScore = s; rep = a; }
      }
    } else if (c.docs.length === 2) {
      const [a, b] = c.docs;
      const ra = TYPE_RANK[P.outletType(a.it.s)], rb = TYPE_RANK[P.outletType(b.it.s)];
      rep = rb < ra ? b : a;
    }

    // 記事（members）：媒体ごとに1本へ
    const members = [];
    const seenOutlet = new Map();
    const pushMember = (m) => {
      const key = m.s;
      if (seenOutlet.has(key)) {
        const prev = seenOutlet.get(key);
        if (prev.rel && !m.rel) { Object.assign(prev, m); }
        return;
      }
      seenOutlet.set(key, m);
      members.push(m);
    };
    for (const d of c.docs) {
      const it = d.it;
      pushMember({ id: it.id, t: it.t, l: it.l, s: it.s, p: it.p, d: it.d, f: it.f, ty: P.outletType(it.s), rel: false });
    }
    // Googleニュースの関連記事（他社の見出し）も束に加える
    for (const d of c.docs) {
      for (const r of d.it.r || []) {
        pushMember({ id: 'r' + P.U.hash(r.l + r.t), t: r.t, l: r.l, s: r.s, p: d.it.p, d: '', f: d.it.f, ty: P.outletType(r.s), rel: true });
      }
    }
    members.sort((a, b) => (a.rel - b.rel) || (P.typeIndex[a.ty] - P.typeIndex[b.ty]) || (b.p - a.p));

    const genres = new Set();
    for (const d of c.docs) for (const g of d.it.g || []) genres.add(g);

    const types = new Set(members.map((m) => m.ty));
    return {
      id: rep.it.id,
      title: rep.it.t,
      link: rep.it.l,
      source: rep.it.s,
      summary: (c.docs.find((d) => d.it.d) || {}).it ? c.docs.find((d) => d.it.d).it.d : '',
      newest: c.newest,
      oldest: c.oldest,
      members,
      outlets: members.length,
      typeCount: types.size,
      genres,
      ids: c.docs.map((d) => d.it.id),
    };
  }

  // 注目度：報じた媒体の数・種類の多さ・新しさ
  P.scoreCluster = (c, now) => {
    const ageH = Math.max(0, (now - c.newest) / 3600e3);
    return c.outlets * 3 + c.typeCount * 2 + 8 * Math.exp(-ageH / 10);
  };
})(window.PRISM);
