/* 共通の小さな関数 */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';
  const U = (P.U = {});

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

  U.hash = (str) => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  };

  U.rel = (ms) => {
    const m = (Date.now() - ms) / 60000;
    if (m < 1) return 'たった今';
    if (m < 60) return Math.floor(m) + '分前';
    if (m < 1440) return Math.floor(m / 60) + '時間前';
    return Math.floor(m / 1440) + '日前';
  };

  const pad = (n) => String(n).padStart(2, '0');
  U.hm = (ms) => {
    const d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  };
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  U.full = (ms) => {
    const d = new Date(ms);
    return `${d.getMonth() + 1}月${d.getDate()}日(${WD[d.getDay()]}) ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  U.isToday = (ms) => new Date(ms).toDateString() === new Date().toDateString();
  U.dayKey = (ms) => {
    const d = new Date(ms);
    return `${d.getMonth() + 1}月${d.getDate()}日(${WD[d.getDay()]})`;
  };

  U.store = {
    get(k, def) {
      try {
        const v = localStorage.getItem('prism.' + k);
        return v == null ? def : JSON.parse(v);
      } catch (e) {
        return def;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('prism.' + k, JSON.stringify(v));
        return true;
      } catch (e) {
        return false;
      }
    },
    del(k) {
      try {
        localStorage.removeItem('prism.' + k);
      } catch (e) { /* 何もしない */ }
    },
  };

  U.throttle = (fn, ms) => {
    let last = 0, timer = null;
    return function () {
      const now = Date.now();
      const run = () => { last = Date.now(); timer = null; fn(); };
      if (now - last >= ms) run();
      else if (!timer) timer = setTimeout(run, ms - (now - last));
    };
  };

  U.debounce = (fn, ms) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  };

  // HTML文字列からテキストだけを取り出す（スクリプトは実行されない）
  const htmlParser = new DOMParser();
  U.stripHtml = (html) => {
    if (!html) return '';
    if (!/[<&]/.test(html)) return html.replace(/\s+/g, ' ').trim();
    const doc = htmlParser.parseFromString(html, 'text/html');
    return (doc.body ? doc.body.textContent : '').replace(/\s+/g, ' ').trim();
  };
  U.parseHtml = (html) => htmlParser.parseFromString(html || '', 'text/html');

  U.clip = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');

  U.lines = (text) =>
    String(text || '')
      .split(/[\n,、]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  U.safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');
})(window.PRISM);
