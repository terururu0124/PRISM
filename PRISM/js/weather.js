/* 天気の画面
   気象庁の予報（今日・明日の天気と降水確率、週間予報）と、Open-Meteo の時間ごとの予報を組み合わせて描きます。
   どちらもブラウザから直接取得できるため、GitHubの自動収集を待たずに30分ごとに更新されます。 */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';
  const U = P.U;
  const Wx = (P.Wx = {});

  Wx.data = U.store.get('wxFull', null); // { place, at, om, jma }
  Wx.error = '';
  const STALE_MS = 30 * 60e3;

  const placeOf = (name) => P.PLACES.find((p) => p.name === name) || P.PLACES[0];
  const pad = (n) => String(n).padStart(2, '0');
  const WD = '日月火水木金土';
  const dk = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  const dayLabel = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`; };
  const omTime = (s) => Date.parse(s + ':00+09:00'); // Open-Meteo は日本時間で返す
  const num = (v) => (v === '' || v == null || !isFinite(+v) ? null : +v);

  /* ---------- 天気の言葉 ---------- */
  // 気象庁の天気コード（主なもの）
  const JMA = {
    100: '晴れ', 101: '晴れ時々くもり', 102: '晴れ一時雨', 103: '晴れ時々雨', 104: '晴れ一時雪', 105: '晴れ時々雪',
    106: '晴れ一時雨か雪', 107: '晴れ時々雨か雪', 108: '晴れ一時雨か雷雨', 110: '晴れ後時々くもり', 111: '晴れ後くもり',
    112: '晴れ後一時雨', 113: '晴れ後時々雨', 114: '晴れ後雨', 115: '晴れ後一時雪', 116: '晴れ後時々雪', 117: '晴れ後雪',
    118: '晴れ後雨か雪', 119: '晴れ後雨か雷雨', 120: '晴れ朝夕一時雨', 121: '晴れ朝の内一時雨', 122: '晴れ夕方一時雨',
    123: '晴れ山沿い雷雨', 124: '晴れ山沿い雪', 125: '晴れ午後は雷雨', 126: '晴れ昼頃から雨', 127: '晴れ夕方から雨',
    128: '晴れ夜は雨', 130: '朝の内霧後晴れ', 131: '晴れ朝方霧', 132: '晴れ朝夕くもり', 140: '晴れ時々雨で雷を伴う',
    160: '晴れ一時雪か雨', 170: '晴れ時々雪か雨', 181: '晴れ後雪か雨',
    200: 'くもり', 201: 'くもり時々晴れ', 202: 'くもり一時雨', 203: 'くもり時々雨', 204: 'くもり一時雪', 205: 'くもり時々雪',
    206: 'くもり一時雨か雪', 207: 'くもり時々雨か雪', 208: 'くもり一時雨か雷雨', 209: '霧', 210: 'くもり後時々晴れ',
    211: 'くもり後晴れ', 212: 'くもり後一時雨', 213: 'くもり後時々雨', 214: 'くもり後雨', 215: 'くもり後一時雪',
    216: 'くもり後時々雪', 217: 'くもり後雪', 218: 'くもり後雨か雪', 219: 'くもり後雨か雷雨', 220: 'くもり朝夕一時雨',
    221: 'くもり朝の内一時雨', 222: 'くもり夕方一時雨', 223: 'くもり日中時々晴れ', 224: 'くもり昼頃から雨',
    225: 'くもり夕方から雨', 226: 'くもり夜は雨', 228: 'くもり昼頃から雪', 229: 'くもり夕方から雪', 230: 'くもり夜は雪',
    231: 'くもり海上海岸は霧か霧雨', 240: 'くもり時々雨で雷を伴う', 250: 'くもり時々雪で雷を伴う', 260: 'くもり一時雪か雨',
    270: 'くもり時々雪か雨', 281: 'くもり後雪か雨',
    300: '雨', 301: '雨時々晴れ', 302: '雨時々止む', 303: '雨時々雪', 304: '雨か雪', 306: '大雨', 308: '雨で暴風を伴う',
    309: '雨一時雪', 311: '雨後晴れ', 313: '雨後くもり', 314: '雨後時々雪', 315: '雨後雪', 316: '雨か雪後晴れ',
    317: '雨か雪後くもり', 320: '朝の内雨後晴れ', 321: '朝の内雨後くもり', 322: '雨朝晩一時雪', 323: '雨昼頃から晴れ',
    324: '雨夕方から晴れ', 325: '雨夜は晴れ', 326: '雨夕方から雪', 327: '雨夜は雪', 328: '雨一時強く降る', 329: '雨一時みぞれ',
    340: '雪か雨', 350: '雨で雷を伴う', 361: '雪か雨後晴れ', 371: '雪か雨後くもり',
    400: '雪', 401: '雪時々晴れ', 402: '雪時々止む', 403: '雪時々雨', 405: '大雪', 406: '風雪強い', 407: '暴風雪',
    409: '雪一時雨', 411: '雪後晴れ', 413: '雪後くもり', 414: '雪後雨', 420: '朝の内雪後晴れ', 421: '朝の内雪後くもり',
    422: '雪昼頃から雨', 423: '雪夕方から雨', 425: '雪一時強く降る', 426: '雪後みぞれ', 427: '雪一時みぞれ', 430: 'みぞれ',
    450: '雪で雷を伴う',
  };
  const jmaText = (code) => JMA[code] || ({ 1: '晴れ', 2: 'くもり', 3: '雨', 4: '雪' })[String(code || '')[0]] || '—';

  // 世界気象機関の天気コード（Open-Meteo）
  const WMO = {
    0: '快晴', 1: '晴れ', 2: '晴れ時々くもり', 3: 'くもり', 45: '霧', 48: '霧', 51: '霧雨', 53: '霧雨', 55: '強い霧雨',
    56: '着氷性の霧雨', 57: '着氷性の霧雨', 61: '小雨', 63: '雨', 65: '強い雨', 66: '着氷性の雨', 67: '着氷性の雨',
    71: '小雪', 73: '雪', 75: '大雪', 77: '霧雪', 80: 'にわか雨', 81: 'にわか雨', 82: '激しいにわか雨',
    85: 'にわか雪', 86: '強いにわか雪', 95: '雷雨', 96: '雷雨とひょう', 99: '雷雨とひょう',
  };

  // 天気 → アイコンの種類
  function kindFromText(t, first) {
    if (/雷/.test(t)) return 'thunder';
    if (first === '4' || (first === '3' && /雪|みぞれ/.test(t))) return /雨|みぞれ/.test(t) ? 'sleet' : 'snow';
    if (first === '3') return 'rain';
    if (/雪/.test(t)) return 'snow';
    if (first === '1') return /雨/.test(t) ? 'sunRain' : /くもり/.test(t) ? 'sunCloud' : 'sun';
    if (/雨/.test(t)) return 'rain';
    if (/霧/.test(t) && first !== '1') return 'fog';
    if (/晴/.test(t)) return 'cloudSun';
    return 'cloud';
  }
  const jmaKind = (code) => kindFromText(jmaText(code), String(code || '')[0]);
  function wmoKind(c) {
    if (c <= 1) return 'sun';
    if (c === 2) return 'sunCloud';
    if (c === 3) return 'cloud';
    if (c === 45 || c === 48) return 'fog';
    if (c >= 95) return 'thunder';
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
    return 'rain';
  }

  /* ---------- アイコン（線画） ---------- */
  const SUN = (cx, cy, r) => {
    let rays = '';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, r1 = r + 2.2, r2 = r + 4.6;
      rays += `M${(cx + Math.cos(a) * r1).toFixed(1)} ${(cy + Math.sin(a) * r1).toFixed(1)}L${(cx + Math.cos(a) * r2).toFixed(1)} ${(cy + Math.sin(a) * r2).toFixed(1)}`;
    }
    return `<g class="i-sun"><circle cx="${cx}" cy="${cy}" r="${r}"/><path d="${rays}"/></g>`;
  };
  const CLOUD = (dx, dy, s) => `<path class="i-cloud" transform="translate(${dx} ${dy}) scale(${s})" d="M7 18h10.5a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.3A3.4 3.4 0 0 0 7 18z"/>`;
  const DROPS = '<path class="i-rain" d="M8.5 20.5l-1 2.2M12.5 20.5l-1 2.2M16.5 20.5l-1 2.2"/>';
  const FLAKES = '<g class="i-snow"><circle cx="8.5" cy="21.4" r=".9"/><circle cx="12.5" cy="22.4" r=".9"/><circle cx="16.5" cy="21.4" r=".9"/></g>';
  function icon(kind, cls) {
    let g;
    switch (kind) {
      case 'sun': g = SUN(12, 12, 4.4); break;
      case 'sunCloud': g = SUN(9, 8.5, 3.4) + CLOUD(2.5, 3, 0.9); break;
      case 'cloudSun': g = SUN(16.5, 7.5, 2.8) + CLOUD(-1, 2, 0.95); break;
      case 'sunRain': g = SUN(9, 7.5, 3) + CLOUD(2, -1, 0.9) + DROPS; break;
      case 'rain': g = CLOUD(0, -2, 1) + DROPS; break;
      case 'snow': g = CLOUD(0, -2, 1) + FLAKES; break;
      case 'sleet': g = CLOUD(0, -2, 1) + '<path class="i-rain" d="M8.5 20.5l-1 2.2M16.5 20.5l-1 2.2"/><circle class="i-snow" cx="12.5" cy="21.8" r=".9"/>'; break;
      case 'thunder': g = CLOUD(0, -2, 1) + '<path class="i-bolt" d="M12.8 17.2 10.6 21h3l-1.6 3"/>'; break;
      case 'fog': g = '<path class="i-cloud" d="M4 9.5h16M6 13h12M4 16.5h16"/>'; break;
      default: g = CLOUD(0, 0, 1);
    }
    return `<svg class="wxi ${cls || ''}" viewBox="0 0 24 25" aria-hidden="true">${g}</svg>`;
  }
  Wx.icon = icon;
  Wx.wmoKind = wmoKind;

  /* ---------- データ ---------- */
  Wx.fresh = () => !!(Wx.data && Date.now() - Wx.data.at < 2 * STALE_MS);

  Wx.load = async (placeName, force) => {
    const place = placeOf(placeName);
    const cur = Wx.data;
    if (!force && cur && cur.place === place.name && Date.now() - cur.at < STALE_MS) return cur;
    const om =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m' +
      '&hourly=temperature_2m,precipitation_probability,weather_code' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&wind_speed_unit=ms&timezone=Asia%2FTokyo&forecast_days=8';
    const jma = `https://www.jma.go.jp/bosai/forecast/data/forecast/${place.jma}.json`;
    const [a, b] = await Promise.allSettled([P.fetchJson(om, 12000), P.fetchJson(jma, 12000)]);
    const same = cur && cur.place === place.name ? cur : null;
    if (a.status !== 'fulfilled' && b.status !== 'fulfilled') {
      Wx.error = '天気を取得できませんでした。インターネットの接続を確かめて、もう一度お試しください。';
      return same;
    }
    Wx.error = '';
    Wx.data = {
      place: place.name,
      at: Date.now(),
      om: a.status === 'fulfilled' ? a.value : same && same.om,
      jma: b.status === 'fulfilled' ? b.value : same && same.jma,
    };
    U.store.set('wxFull', Wx.data);
    return Wx.data;
  };

  // 気象庁の予報を、日付ごとの扱いやすい形に
  function parseJma(j, place) {
    if (!Array.isArray(j) || !j[0] || !j[0].timeSeries) return null;
    const short = j[0];
    const ts0 = short.timeSeries[0];
    const a0 = ts0 && ts0.areas[0];
    if (!a0) return null;
    const days = {};
    ts0.timeDefines.forEach((t, i) => {
      days[dk(Date.parse(t))] = {
        text: String((a0.weathers || [])[i] || '').replace(/[\s　]+/g, ' ').trim(),
        code: (a0.weatherCodes || [])[i],
        wind: String((a0.winds || [])[i] || '').replace(/[\s　]+/g, ' ').trim(),
      };
    });
    const pops = {}; // 日付 → [0-6時, 6-12時, 12-18時, 18-24時]
    const ts1 = short.timeSeries[1];
    if (ts1) {
      const a1 = ts1.areas.find((x) => x.area.code === a0.area.code) || ts1.areas[0];
      ts1.timeDefines.forEach((t, i) => {
        const ms = Date.parse(t);
        const k = dk(ms);
        (pops[k] = pops[k] || [null, null, null, null])[Math.floor(new Date(ms).getHours() / 6)] = num(a1.pops[i]);
      });
    }
    const week = {};
    const w = j[1];
    if (w && w.timeSeries && w.timeSeries[0]) {
      const wa = w.timeSeries[0].areas[0];
      const wt = w.timeSeries[1] && (w.timeSeries[1].areas.find((x) => x.area.name === place.name) || w.timeSeries[1].areas[0]);
      w.timeSeries[0].timeDefines.forEach((t, i) => {
        week[dk(Date.parse(t))] = {
          code: wa.weatherCodes[i],
          pop: num((wa.pops || [])[i]),
          rel: (wa.reliabilities || [])[i] || '',
          tmin: wt ? num(wt.tempsMin[i]) : null,
          tmax: wt ? num(wt.tempsMax[i]) : null,
        };
      });
    }
    return { office: short.publishingOffice, at: Date.parse(short.reportDatetime), area: a0.area.name, days, pops, week };
  }

  function omDaily(om) {
    const out = {};
    if (!om || !om.daily || !om.daily.time) return out;
    om.daily.time.forEach((t, i) => {
      out[dk(Date.parse(t + 'T00:00:00+09:00'))] = {
        code: om.daily.weather_code[i],
        tmax: om.daily.temperature_2m_max[i],
        tmin: om.daily.temperature_2m_min[i],
        pop: om.daily.precipitation_probability_max ? om.daily.precipitation_probability_max[i] : null,
      };
    });
    return out;
  }

  // 今日から7日分を、気象庁を優先して組み立てる
  function buildDays(jm, od) {
    const out = [];
    const base = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      const k = dk(d.getTime());
      const s = jm && jm.days[k];
      const w = jm && jm.week[k];
      const o = od[k];
      if (!s && !w && !o) continue;
      const code = (s && s.code) || (w && w.code);
      const pops = jm && jm.pops[k];
      const popMax = pops && pops.some((v) => v != null) ? Math.max(...pops.filter((v) => v != null)) : null;
      out.push({
        ms: d.getTime(),
        i,
        kind: code ? jmaKind(code) : o ? wmoKind(o.code) : 'cloud',
        text: (s && s.text) || (code ? jmaText(code) : o ? WMO[o.code] || '—' : '—'),
        short: code ? jmaText(code) : o ? WMO[o.code] || '—' : '—',
        wind: s ? s.wind : '',
        pops,
        pop: w && w.pop != null ? w.pop : popMax != null ? popMax : o ? o.pop : null,
        tmax: w && w.tmax != null ? w.tmax : o ? o.tmax : null,
        tmin: w && w.tmin != null ? w.tmin : o ? o.tmin : null,
        rel: w ? w.rel : '',
        src: code ? 'jma' : 'om',
      });
    }
    return out;
  }

  function hours(om) {
    if (!om || !om.hourly || !om.hourly.time) return [];
    const h = om.hourly;
    const now = Date.now();
    const out = [];
    for (let i = 0; i < h.time.length; i++) {
      const t = omTime(h.time[i]);
      if (t < now - 3600e3 + 1) continue;
      out.push({ t, temp: h.temperature_2m[i], pop: h.precipitation_probability ? h.precipitation_probability[i] : null, code: h.weather_code[i] });
      if (out.length >= 25) break;
    }
    return out;
  }

  /* ---------- 書式 ---------- */
  const dir16 = (deg) => ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'][Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
  const deg = (v, d) => (v == null || !isFinite(v) ? '—' : (d ? (+v).toFixed(d) : Math.round(v)) + '°');
  const SLOT = ['0〜6時', '6〜12時', '12〜18時', '18〜24時'];

  /* ---------- 画面 ---------- */
  Wx.render = (el, placeName, newsHtml, newsCount) => {
    const place = placeOf(placeName);
    const d = Wx.data && Wx.data.place === place.name ? Wx.data : null;
    if (!d) {
      el.innerHTML = `<div class="empty"><p class="empty-h">${Wx.error ? '天気を取得できませんでした' : '天気を取得しています'}</p>
        <p>${Wx.error ? U.esc(Wx.error) : `${U.esc(place.name)}の予報を気象庁とOpen-Meteoから読み込んでいます。`}</p>
        ${Wx.error ? '<p class="empty-actions"><button class="btn primary" data-act="wx-retry">もう一度取得する</button></p>' : ''}</div>`;
      return;
    }
    const jm = parseJma(d.jma, place);
    const days = buildDays(jm, omDaily(d.om));
    const cur = d.om && d.om.current;
    const today = days[0] && days[0].i === 0 ? days[0] : null;
    const nowKind = cur ? wmoKind(cur.weather_code) : today ? today.kind : 'cloud';
    const opts = P.PLACES.map((p) => `<option ${p.name === place.name ? 'selected' : ''}>${p.name}</option>`).join('');

    const dayCard = (x, label) => {
      if (!x) return '';
      const slots = (x.pops || [null, null, null, null]).map((v, i) =>
        `<li class="${v == null ? 'na' : ''}"><span>${SLOT[i]}</span><b>${v == null ? '—' : v + '<small>%</small>'}</b><i style="--p:${v || 0}%"></i></li>`).join('');
      return `<article class="wx-day">
        <h3>${label}<span>${dayLabel(x.ms)}</span></h3>
        <div class="wx-day-main">${icon(x.kind, 'md')}<p>${U.esc(x.text)}</p></div>
        <p class="wx-day-temp"><span class="hi">${deg(x.tmax)}</span><span class="lo">${deg(x.tmin)}</span></p>
        ${x.pops ? `<ol class="wx-pops" aria-label="6時間ごとの降水確率">${slots}</ol>` : x.pop != null ? `<p class="wx-wind">降水確率 ${x.pop}%</p>` : ''}
        ${x.wind ? `<p class="wx-wind">${U.esc(x.wind)}</p>` : ''}
      </article>`;
    };

    // 週間：気温の幅を1本の目盛りで比べる
    const lo = Math.min(...days.map((x) => x.tmin).filter((v) => v != null));
    const hi = Math.max(...days.map((x) => x.tmax).filter((v) => v != null));
    const span = hi - lo || 1;
    const week = days.map((x) => {
      const a = x.tmin != null ? ((x.tmin - lo) / span) * 100 : 0;
      const b = x.tmax != null ? ((x.tmax - lo) / span) * 100 : 100;
      return `<li class="${x.i === 0 ? 'today' : ''}">
        <span class="wk-d">${x.i === 0 ? '今日' : x.i === 1 ? '明日' : dayLabel(x.ms).replace(/^\d+\//, '')}<small>${x.i <= 1 ? dayLabel(x.ms) : ''}</small></span>
        <span class="wk-w">${icon(x.kind, 'sm')}<span>${U.esc(x.short)}</span></span>
        <span class="wk-p" title="降水確率"><b>${x.pop == null ? '—' : x.pop}</b><small>${x.pop == null ? '' : '%'}</small></span>
        <span class="wk-t"><span class="lo">${deg(x.tmin)}</span><span class="bar"><i style="left:${a.toFixed(1)}%;right:${(100 - b).toFixed(1)}%"></i></span><span class="hi">${deg(x.tmax)}</span></span>
      </li>`;
    }).join('');

    const area = jm ? `${jm.office.replace(/地方気象台|気象台|管区気象台/, '')}・${jm.area}` : '';
    const at = new Date(d.at);
    el.innerHTML = `
      <section class="wx-detail" aria-label="${U.esc(place.name)}の天気">
        <div class="wx-head">
          <div class="wx-nowbox">
            <h2 class="mk-title">${U.esc(place.name)}の天気${area ? `<span>${U.esc(area)}</span>` : ''}</h2>
            <div class="wx-now2">
              ${icon(nowKind, 'lg')}
              <p class="wx-temp">${cur ? (+cur.temperature_2m).toFixed(1) : '—'}<small>°C</small></p>
              <div class="wx-nowtxt">
                <b>${cur ? WMO[cur.weather_code] || '' : ''}</b>
                ${cur ? `<span>体感 ${deg(cur.apparent_temperature)}　湿度 ${cur.relative_humidity_2m}%</span><span>${dir16(cur.wind_direction_10m)}の風 ${(+cur.wind_speed_10m).toFixed(1)}m/s</span>` : ''}
              </div>
            </div>
          </div>
          <label class="wx-place"><span>地点</span><select data-wx-place aria-label="天気の地点">${opts}</select></label>
        </div>
        <div class="wx-days2">${dayCard(today, '今日')}${dayCard(days.find((x) => x.i === 1), '明日')}</div>
      </section>
      <section class="block"><h2 class="block-h">これから24時間</h2>
        <div class="wx-chartbox" id="wxChart" tabindex="0" aria-label="これから24時間の気温と降水確率。左右の矢印キーで1時間ずつ動かせます"></div>
      </section>
      <section class="block"><h2 class="block-h">週間予報</h2>
        <ul class="wx-week">${week}</ul>
        ${days.some((x) => x.rel) ? '<p class="mk-note-src">週間予報の信頼度（A・B・C）は気象庁の発表です。</p>' : ''}
      </section>
      <p class="wx-links">
        <a href="https://www.jma.go.jp/bosai/warning/#area_type=offices&area_code=${place.jma}" target="_blank" rel="noopener noreferrer">気象庁の警報・注意報を見る</a>
        <a href="https://www.jma.go.jp/bosai/nowc/" target="_blank" rel="noopener noreferrer">雨雲の動きを見る</a>
        <a href="https://www.jma.go.jp/bosai/forecast/#area_type=offices&area_code=${place.jma}" target="_blank" rel="noopener noreferrer">気象庁の天気予報を見る</a>
      </p>
      <p class="mk-note-src">今日・明日の天気と6時間ごとの降水確率、週間予報は気象庁${jm ? `（${new Date(jm.at).getHours()}時発表）` : ''}。現在の気温と時間ごとの予報は<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>。${pad(at.getHours())}:${pad(at.getMinutes())}に取得し、ページを開いている間は30分ごとに更新します。</p>
      ${newsHtml ? `<section class="block"><h2 class="block-h">天気・防災に関するニュース<span class="num">${newsCount}</span></h2><div class="stories">${newsHtml}</div></section>` : ''}`;
    drawChart(el, d);
  };

  /* ---------- 24時間のチャート（上：気温、下：降水確率。目盛りはそれぞれ1本） ---------- */
  function drawChart(root, d) {
    const box = root.querySelector('#wxChart');
    if (!box) return;
    const pts = hours(d.om);
    if (pts.length < 2) { box.innerHTML = '<p class="mk-empty">時間ごとの予報を取得できていません。</p>'; return; }
    const W = Math.max(300, Math.round(box.clientWidth || 640));
    const small = W < 520;
    const padL = 8, padR = small ? 40 : 48;
    const iconY = 0, iconH = 26;
    const tTop = iconH + 12, tH = small ? 104 : 128;
    const gap = 30;
    const pTop = tTop + tH + gap, pH = small ? 48 : 58;
    const H = pTop + pH + 24;
    const N = pts.length - 1;
    const x = (i) => padL + (i / N) * (W - padL - padR);
    const temps = pts.map((p) => p.temp);
    let tlo = Math.min(...temps), thi = Math.max(...temps);
    const tpad = Math.max(1, (thi - tlo) * 0.25);
    tlo = Math.floor(tlo - tpad); thi = Math.ceil(thi + tpad);
    const ty = (v) => tTop + (1 - (v - tlo) / (thi - tlo)) * tH;
    const py = (v) => pTop + pH - (v / 100) * pH;

    // 気温の目盛り
    const tstep = thi - tlo > 12 ? 5 : thi - tlo > 5 ? 2 : 1;
    let grid = '';
    for (let v = Math.ceil(tlo / tstep) * tstep; v <= thi; v += tstep) {
      grid += `<line class="g" x1="${padL}" x2="${W - padR}" y1="${ty(v).toFixed(1)}" y2="${ty(v).toFixed(1)}"/><text class="yl" x="${W - padR + 8}" y="${ty(v).toFixed(1)}" dy="4">${v}°</text>`;
    }
    for (const v of [0, 50, 100]) {
      grid += `<line class="g ${v === 0 ? 'base' : ''}" x1="${padL}" x2="${W - padR}" y1="${py(v).toFixed(1)}" y2="${py(v).toFixed(1)}"/><text class="yl" x="${W - padR + 8}" y="${py(v).toFixed(1)}" dy="4">${v}%</text>`;
    }
    const labels = `<text class="pl" x="${padL}" y="${tTop - 4}">気温</text><text class="pl" x="${padL}" y="${pTop - 8}">降水確率</text>`;

    // 降水確率の棒
    const bw = Math.max(3, ((W - padL - padR) / (N + 1)) - 2);
    const bars = pts.map((p, i) => (p.pop == null ? '' : `<rect class="pbar" x="${(x(i) - bw / 2).toFixed(1)}" y="${py(p.pop).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, pTop + pH - py(p.pop)).toFixed(1)}" rx="2"/>`)).join('');

    // 気温の線
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${ty(p.temp).toFixed(1)}`).join('');
    const area = `${line}L${x(N).toFixed(1)},${tTop + tH}L${x(0).toFixed(1)},${tTop + tH}Z`;
    let iMax = 0, iMin = 0;
    pts.forEach((p, i) => { if (p.temp > pts[iMax].temp) iMax = i; if (p.temp < pts[iMin].temp) iMin = i; });
    const mark = (i, cls) => {
      const xx = x(i), yy = ty(pts[i].temp);
      const anchor = i < N * 0.08 ? 'start' : i > N * 0.92 ? 'end' : 'middle';
      return `<circle class="tdot" cx="${xx.toFixed(1)}" cy="${yy.toFixed(1)}" r="3.5"/><text class="tl ${cls}" x="${xx.toFixed(1)}" y="${(cls === 'max' ? yy - 9 : yy + 17).toFixed(1)}" text-anchor="${anchor}">${(+pts[i].temp).toFixed(1)}°</text>`;
    };

    // 時刻とアイコン
    const every = small ? 6 : 3;
    let xl = '', icons = '';
    pts.forEach((p, i) => {
      const h = new Date(p.t).getHours();
      if (i === 0 || h % every === 0) {
        const xx = x(i);
        const anchor = i === 0 ? 'start' : i === N ? 'end' : 'middle';
        const lab = i === 0 ? '今' : h === 0 ? `${new Date(p.t).getDate()}日0時` : `${h}時`;
        if (i === 0 || xx - x(0) > 44) xl += `<text class="xl" x="${xx.toFixed(1)}" y="${H - 6}" text-anchor="${anchor}">${lab}</text>`;
      }
      if (i % (small ? 4 : 3) === 0) icons += `<g transform="translate(${Math.min(W - padR - 22, Math.max(0, x(i) - 11)).toFixed(1)} ${iconY})">${icon(wmoKind(p.code), 'chart').replace('<svg', '<svg width="22" height="23"')}</g>`;
    });

    box.innerHTML = `<svg class="wx-chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="これから24時間の気温は${deg(pts[iMin].temp, 1)}から${deg(pts[iMax].temp, 1)}">
      <defs><linearGradient id="wxfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="f0"/><stop offset="1" class="f1"/></linearGradient></defs>
      ${icons}${grid}${labels}${bars}
      <path class="tarea" d="${area}"/><path class="tline" d="${line}"/>
      ${mark(iMax, 'max')}${iMin !== iMax ? mark(iMin, 'min') : ''}
      ${xl}
      <g class="hover" hidden><line class="cross" y1="${tTop}" y2="${pTop + pH}"/><circle class="hdot" r="4.5"/></g>
      <rect class="hit" x="${padL}" y="0" width="${W - padL - padR}" height="${pTop + pH}"/>
    </svg><div class="mk-tip" hidden></div>`;

    // なぞると、その時刻の値を表示
    const svg = box.querySelector('svg');
    const g = svg.querySelector('.hover');
    const cross = g.querySelector('.cross');
    const dot = g.querySelector('.hdot');
    const tip = box.querySelector('.mk-tip');
    let cur = 0;
    const show = (i) => {
      cur = Math.max(0, Math.min(N, i));
      const p = pts[cur];
      const xx = x(cur), yy = ty(p.temp);
      g.hidden = false;
      cross.setAttribute('x1', xx); cross.setAttribute('x2', xx);
      dot.setAttribute('cx', xx); dot.setAttribute('cy', yy);
      tip.hidden = false;
      tip.textContent = '';
      const t = new Date(p.t);
      const b = document.createElement('b'); b.textContent = `${(+p.temp).toFixed(1)}°　降水確率 ${p.pop == null ? '—' : p.pop + '%'}`;
      const s = document.createElement('span'); s.textContent = `${t.getMonth() + 1}/${t.getDate()} ${t.getHours()}時　${WMO[p.code] || ''}`;
      tip.append(b, s);
      const scale = box.clientWidth / W;
      tip.style.left = Math.min(box.clientWidth - tip.offsetWidth - 4, Math.max(4, xx * scale - tip.offsetWidth / 2)) + 'px';
      tip.style.top = Math.max(0, yy * scale - tip.offsetHeight - 14) + 'px';
    };
    const hide = () => { g.hidden = true; tip.hidden = true; };
    const nearest = (clientX) => {
      const r = svg.getBoundingClientRect();
      const vx = ((clientX - r.left) / r.width) * W;
      return Math.round(((vx - padL) / (W - padL - padR)) * N);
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

  Wx.redraw = (root) => { if (Wx.data) drawChart(root, Wx.data); };
})(window.PRISM);
