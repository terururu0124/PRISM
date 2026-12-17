/* =========================================================
   PRISM 設定ファイル
   ジャンル・配信元（RSS）・媒体の分類・除外ワードの初期値をまとめています。
   配信元を追加・削除したいときは、このファイルの FEEDS を編集するか、
   画面右上の「設定 › 配信元」から追加してください。
   ========================================================= */
window.PRISM = window.PRISM || {};

(function (P) {
  'use strict';

  const GN = 'hl=ja&gl=JP&ceid=JP:ja';
  const gTopic = (t) => `https://news.google.com/rss/headlines/section/topic/${t}?${GN}`;
  const gSearch = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${GN}`;
  P.gSearch = gSearch;

  /* ---------- ジャンル ----------
     priority: true … サイドバー（スマホではジャンルの一覧）の上段にまとまります
     special: true  … 記事の一覧ではない専用の画面（天気・マーケット）。画面上部のボタンから開きます
     key … キーボードで切り替えるときのキー */
  P.GENRES = [
    { id: 'all',      name: '総合',        key: '1' },
    { id: 'economy',  name: '経済',        key: '2', priority: true },
    { id: 'domestic', name: '国内情勢',    key: '3', priority: true },
    { id: 'world',    name: '国際情勢',    key: '4', priority: true },
    { id: 'climate',  name: '気候・環境',  key: '5', priority: true },
    { id: 'okayama',  name: '岡山',        key: '6', priority: true },
    { id: 'tech',     name: 'テクノロジー', key: '7' },
    { id: 'science',  name: '科学',        key: '8' },
    { id: 'local',    name: '地域',        key: '9' },
    { id: 'weather',  name: '天気',        key: 'w', special: true },
    { id: 'markets',  name: 'マーケット',  key: 'm', special: true },
  ];

  /* ---------- 岡山ジャンルの判定 ----------
     OKAYAMA_RE … 岡山の話題とみなす地名など。ほかのジャンルの記事も、見出しにこれがあれば岡山に並べます
     NEIGHBOR_RE … 岡山以外の地名（山陽新聞の記事のうち、近県だけの話題を外すため）
     ADMIN_NOISE_RE … 県・市の新着情報のうち、入札結果などの事務的なお知らせ */
  P.OKAYAMA_RE = /岡山|倉敷|津山|玉野|笠岡|井原市|総社|そうじゃ|高梁|新見市|備前|備中|吉備|瀬戸内市|赤磐|真庭|美作|浅口|和気町|早島|里庄|矢掛|鏡野|勝央|奈義|西粟倉|久米南|美咲町|蒜山|(?<!鹿)児島|玉島|牛窓|湯郷|宇野港|鷲羽山|天満屋|両備|ファジアーノ|トライフープ|シーガルズ|美観地区/;
  P.NEIGHBOR_RE = /香川|かがわ|讃岐|高松|丸亀|坂出|善通寺|観音寺|さぬき市|東かがわ|三豊|土庄|小豆島|直島|宇多津|綾川|琴平|多度津|まんのう|琴参|ことでん|JR四国|四国|栗林公園|カマタマーレ|ファイブアローズ|徳島|愛媛|高知|広島県|福山|尾道|鳥取|米子|兵庫|姫路/;
  P.ADMIN_NOISE_RE = /入札|落札|賃貸借|修繕|告示|公告|実績報告|行旅死亡人|随意契約|プロポーザル|契約の締結/;
  // 岡山の話題か（岡山以外の地名だけが出てくる記事は外す）
  P.isOkayamaNews = (t) => P.OKAYAMA_RE.test(t) || !P.NEIGHBOR_RE.test(t);

  // 天気の画面に並べる「天気・防災」のニュース
  P.WEATHER_NEWS_RE = /天気|気象|大雨|豪雨|大雪|積雪|降雪|台風|猛暑|酷暑|熱中症|寒波|寒気|冷え込|最低気温|最高気温|真夏日|真冬日|梅雨|雷雨|竜巻|暴風|強風|突風|波浪|高潮|洪水|氾濫|土砂災害|地震|津波|噴火|警報|線状降水帯|避難指示|黄砂|花粉/;

  /* ---------- マーケット（相場） ----------
     symbol … Yahoo!ファイナンスの銘柄コード（GitHub上の自動収集で取得）
     isin/code … 投資信託のISINコードと協会コード（投信総合検索ライブラリーの基準価額）
     cont … 24時間取引の銘柄（「1日」の表示を直近24時間にする）
     digits … 表示する小数点以下の桁数 */
  P.MARKET_GROUPS = [
    { id: 'fx',    name: '為替' },
    { id: 'index', name: '株価指数' },
    { id: 'fund',  name: '投資信託' },
    { id: 'other', name: '商品・暗号資産・金利' },
  ];
  P.MARKETS = [
    { id: 'usdjpy', group: 'fx', name: '米ドル/円', symbol: 'JPY=X', digits: 2, unit: '円', cont: true },
    { id: 'eurjpy', group: 'fx', name: 'ユーロ/円', symbol: 'EURJPY=X', digits: 2, unit: '円', cont: true },
    { id: 'gbpjpy', group: 'fx', name: '英ポンド/円', symbol: 'GBPJPY=X', digits: 2, unit: '円', cont: true },
    { id: 'audjpy', group: 'fx', name: '豪ドル/円', symbol: 'AUDJPY=X', digits: 2, unit: '円', cont: true },
    { id: 'cnyjpy', group: 'fx', name: '人民元/円', symbol: 'CNYJPY=X', digits: 3, unit: '円', cont: true },
    { id: 'eurusd', group: 'fx', name: 'ユーロ/ドル', symbol: 'EURUSD=X', digits: 4, unit: 'ドル', cont: true },
    { id: 'n225',   group: 'index', name: '日経平均', symbol: '^N225', digits: 2, unit: '円' },
    { id: 'topix',  group: 'index', name: 'TOPIX連動ETF', note: '1306', symbol: '1306.T', digits: 1, unit: '円' },
    { id: 'dji',    group: 'index', name: 'NYダウ', symbol: '^DJI', digits: 2, unit: 'ドル' },
    { id: 'spx',    group: 'index', name: 'S&P500', symbol: '^GSPC', digits: 2, unit: '' },
    { id: 'ixic',   group: 'index', name: 'ナスダック総合', symbol: '^IXIC', digits: 2, unit: '' },
    { id: 'sox',    group: 'index', name: 'SOX指数', note: '米国の半導体株', symbol: '^SOX', digits: 2, unit: '' },
    { id: 'acwi',   group: 'index', name: '全世界株ETF', note: 'ACWI', symbol: 'ACWI', digits: 2, unit: 'ドル' },
    { id: 'orukan', group: 'fund', name: 'オルカン', note: 'eMAXIS Slim 全世界株式', isin: 'JP90C000H1T1', code: '0331418A', digits: 0, unit: '円' },
    { id: 'slimsp', group: 'fund', name: 'eMAXIS Slim S&P500', note: '米国株式', isin: 'JP90C000GKC6', code: '03311187', digits: 0, unit: '円' },
    { id: 'gold_f', group: 'fund', name: '純金ファンド', note: '三菱UFJ ファインゴールド', isin: 'JP90C0007G10', code: '03311112', digits: 0, unit: '円' },
    { id: 'gold',   group: 'other', name: '金', note: '先物・1オンスあたり', symbol: 'GC=F', digits: 1, unit: 'ドル', cont: true },
    { id: 'wti',    group: 'other', name: 'WTI原油', note: '先物・1バレルあたり', symbol: 'CL=F', digits: 2, unit: 'ドル', cont: true },
    { id: 'btc',    group: 'other', name: 'ビットコイン', symbol: 'BTC-JPY', digits: 0, unit: '円', cont: true },
    // 分散型取引所（DEX）で取引されるトークン：GeckoTerminal のドル建て価格を円に換算。sig は表示する有効数字の桁数
    { id: 'c114514', group: 'other', name: '114514コイン', note: 'Solanaのミームコイン', dex: { chain: 'solana', token: 'AGdGTQa8iRnSx4fQJehWo4Xwbh1bzTazs55R6Jwupump' }, sig: 4, digits: 4, unit: '円', cont: true },
    { id: 'us10y',  group: 'other', name: '米10年国債利回り', symbol: '^TNX', digits: 3, unit: '%' },
  ];
  // 相場に関係するニュースを見分ける言葉
  P.MARKET_NEWS_RE = /株価|株式|日経平均|TOPIX|東証|NYダウ|ダウ平均|ナスダック|S&P|為替|円安|円高|ドル円|円相場|金利|利回り|国債|日銀|FRB|利上げ|利下げ|金価格|金相場|原油|ビットコイン|暗号資産|仮想通貨|投資信託|NISA|オルカン|相場|株高|株安|上場/;

  /* ---------- 配信元（RSS） ----------
     kind:   'gnews' … Googleニュース（見出し末尾の媒体名と関連記事を読み取る）
             'paren' … 見出し末尾の（媒体名）を読み取る（Yahoo!ニュースのカテゴリ）
             省略     … source に書いた媒体名をそのまま使う
     genre:  'top' は総合にだけ表示されます
     region: true のものは「地域ジャンルの地名」設定から検索語を作ります
     optional: true のものは、取得できなくても画面上部に警告を出しません
     （NHKの旧RSSは2025年10月のNHK ONE移行後に止まっている可能性があるため） */
  P.FEEDS = [
    // 総合（主要ニュース）
    { id: 'gn-top',   genre: 'top', name: 'Googleニュース トップ',   kind: 'gnews', url: `https://news.google.com/rss?${GN}` },
    { id: 'yt-top',   genre: 'top', name: 'Yahoo!ニュース 主要',     source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/topics/top-picks.xml' },
    { id: 'nhk-top',  genre: 'top', name: 'NHKニュース 主要',        source: 'NHK', optional: true, url: 'https://www.nhk.or.jp/rss/news/cat0.xml' },
    { id: 'asahi-top',genre: 'top', name: '朝日新聞 主要',           source: '朝日新聞', url: 'http://rss.asahi.com/rss/asahi/newsheadlines.rdf' },

    // 経済
    { id: 'gn-biz',     genre: 'economy', name: 'Googleニュース ビジネス', kind: 'gnews', url: gTopic('BUSINESS') },
    { id: 'gn-q-econ',  genre: 'economy', name: 'Googleニュース 金融・市場', kind: 'gnews', url: gSearch('日銀 OR 金利 OR 為替 OR 株価 OR 物価 OR 賃上げ when:1d') },
    { id: 'yt-biz',     genre: 'economy', name: 'Yahoo!ニュース 経済トピックス', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/topics/business.xml' },
    { id: 'yc-biz',     genre: 'economy', name: 'Yahoo!ニュース 経済', kind: 'paren', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/categories/business.xml' },
    { id: 'asahi-biz',  genre: 'economy', name: '朝日新聞 経済', source: '朝日新聞', url: 'http://rss.asahi.com/rss/asahi/business.rdf' },
    { id: 'toyokeizai', genre: 'economy', name: '東洋経済オンライン', source: '東洋経済オンライン', url: 'https://toyokeizai.net/list/feed/rss' },
    { id: 'nhk-econ',   genre: 'economy', name: 'NHKニュース 経済', source: 'NHK', optional: true, url: 'https://www.nhk.or.jp/rss/news/cat5.xml' },
    { id: 'boj',        genre: 'economy', name: '日本銀行 新着情報', source: '日本銀行', url: 'https://www.boj.or.jp/rss/whatsnew.xml' },

    // 国内情勢
    { id: 'gn-nation',   genre: 'domestic', name: 'Googleニュース 日本', kind: 'gnews', url: gTopic('NATION') },
    { id: 'gn-q-pol',    genre: 'domestic', name: 'Googleニュース 政治', kind: 'gnews', url: gSearch('国会 OR 首相 OR 内閣 OR 与党 OR 野党 OR 法案 when:1d') },
    { id: 'yt-dom',      genre: 'domestic', name: 'Yahoo!ニュース 国内トピックス', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/topics/domestic.xml' },
    { id: 'yc-dom',      genre: 'domestic', name: 'Yahoo!ニュース 国内', kind: 'paren', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/categories/domestic.xml' },
    { id: 'asahi-pol',   genre: 'domestic', name: '朝日新聞 政治', source: '朝日新聞', url: 'http://rss.asahi.com/rss/asahi/politics.rdf' },
    { id: 'nhk-pol',     genre: 'domestic', name: 'NHKニュース 政治', source: 'NHK', optional: true, url: 'https://www.nhk.or.jp/rss/news/cat4.xml' },

    // 国際情勢
    { id: 'gn-world',   genre: 'world', name: 'Googleニュース 世界', kind: 'gnews', url: gTopic('WORLD') },
    { id: 'gn-q-geo',   genre: 'world', name: 'Googleニュース 外交・安全保障', kind: 'gnews', url: gSearch('外交 OR 安全保障 OR 停戦 OR 制裁 OR 首脳会談 when:1d') },
    { id: 'yt-world',   genre: 'world', name: 'Yahoo!ニュース 国際トピックス', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/topics/world.xml' },
    { id: 'yc-world',   genre: 'world', name: 'Yahoo!ニュース 国際', kind: 'paren', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/categories/world.xml' },
    { id: 'asahi-intl', genre: 'world', name: '朝日新聞 国際', source: '朝日新聞', url: 'http://rss.asahi.com/rss/asahi/international.rdf' },
    { id: 'nhk-intl',   genre: 'world', name: 'NHKニュース 国際', source: 'NHK', optional: true, url: 'https://www.nhk.or.jp/rss/news/cat6.xml' },

    // 気候・環境
    { id: 'gn-q-climate', genre: 'climate', name: 'Googleニュース 気候変動', kind: 'gnews', url: gSearch('気候変動 OR 脱炭素 OR 温暖化 OR 温室効果ガス OR COP when:3d') },
    { id: 'gn-q-weather', genre: 'climate', name: 'Googleニュース 気象・災害', kind: 'gnews', url: gSearch('異常気象 OR 猛暑 OR 豪雨 OR 大雪 OR 台風 OR 気象庁 when:2d') },
    { id: 'gn-q-energy',  genre: 'climate', name: 'Googleニュース エネルギー', kind: 'gnews', url: gSearch('再生可能エネルギー OR 電力需給 OR 原発 OR GX OR 排出量取引 when:3d') },

    // テクノロジー
    { id: 'gn-tech', genre: 'tech', name: 'Googleニュース テクノロジー', kind: 'gnews', url: gTopic('TECHNOLOGY') },
    { id: 'yt-it',   genre: 'tech', name: 'Yahoo!ニュース ITトピックス', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/topics/it.xml' },
    { id: 'itmedia', genre: 'tech', name: 'ITmedia 総合', source: 'ITmedia', url: 'https://rss.itmedia.co.jp/rss/2.0/itmedia_all.xml' },

    // 科学
    { id: 'gn-sci',   genre: 'science', name: 'Googleニュース 科学', kind: 'gnews', url: gTopic('SCIENCE') },
    { id: 'yt-sci',   genre: 'science', name: 'Yahoo!ニュース 科学トピックス', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/topics/science.xml' },

    // 岡山（県内の新聞・放送局・県と市の新着情報）
    // filter: 'okayama-only' … 見出しに岡山の地名がある記事だけを残す（岡山・香川を一緒に扱う放送局、Googleニュース）
    //         'okayama'      … 近県だけの話題を外す（県内の話題が中心の山陽新聞）
    { id: 'yh-sanyo', genre: 'okayama', name: '山陽新聞デジタル', kind: 'paren', source: '山陽新聞', filter: 'okayama', url: 'https://news.yahoo.co.jp/rss/media/sanyo/all.xml' },
    { id: 'yh-rsk',   genre: 'okayama', name: 'RSK山陽放送', kind: 'paren', source: 'RSK山陽放送', filter: 'okayama-only', url: 'https://news.yahoo.co.jp/rss/media/rsk/all.xml' },
    { id: 'yh-ohk',   genre: 'okayama', name: 'OHK岡山放送', kind: 'paren', source: 'OHK岡山放送', filter: 'okayama-only', url: 'https://news.yahoo.co.jp/rss/media/ohk/all.xml' },
    { id: 'yh-ksb',   genre: 'okayama', name: 'KSB瀬戸内海放送', kind: 'paren', source: 'KSB瀬戸内海放送', filter: 'okayama-only', url: 'https://news.yahoo.co.jp/rss/media/ksbv/all.xml' },
    { id: 'yh-tsc',   genre: 'okayama', name: 'TSCテレビせとうち', kind: 'paren', source: 'TSCテレビせとうち', filter: 'okayama-only', url: 'https://news.yahoo.co.jp/rss/media/tsc/all.xml' },
    { id: 'gn-q-okayama', genre: 'okayama', name: 'Googleニュース 岡山', kind: 'gnews', filter: 'okayama-only', url: gSearch('岡山県 OR 岡山市 OR 倉敷市 OR 津山市 when:2d') },
    { id: 'pref-okayama', genre: 'okayama', name: '岡山県 新着情報', source: '岡山県', filter: 'admin', url: 'https://www.pref.okayama.lg.jp/rss/10/list1.xml' },
    { id: 'city-okayama', genre: 'okayama', name: '岡山市 新着情報', source: '岡山市', filter: 'admin', url: 'https://www.city.okayama.jp/rss/rss.xml' },

    // 地域（地名は設定で変更できます）
    { id: 'gn-q-local', genre: 'local', name: 'Googleニュース 地域', kind: 'gnews', region: true, url: '' },
    { id: 'yt-local',   genre: 'local', name: 'Yahoo!ニュース 地域トピックス', source: 'Yahoo!ニュース', url: 'https://news.yahoo.co.jp/rss/topics/local.xml' },
  ];

  /* ---------- 媒体の種別（LEDの色） ----------
     並び順＝帯に並ぶ順番。実際の色は css/style.css の --t-○○ で決まります */
  P.OUTLET_TYPES = [
    { id: 'wire',   name: '通信社',          color: 'var(--t-wire)' },
    { id: 'paper',  name: '新聞',            color: 'var(--t-paper)' },
    { id: 'tv',     name: '放送',            color: 'var(--t-tv)' },
    { id: 'pro',    name: '専門メディア',    color: 'var(--t-pro)' },
    { id: 'mag',    name: '雑誌・Web',       color: 'var(--t-mag)' },
    { id: 'gov',    name: '公的機関',        color: 'var(--t-gov)' },
    { id: 'portal', name: 'ポータル・その他', color: 'var(--t-portal)' },
  ];

  // 上から順に判定します（最初に当てはまったもの）
  P.OUTLET_RULES = [
    ['gov',    /日本銀行|^日銀|気象庁|環境省|内閣府|首相官邸|財務省|経済産業省|経産省|金融庁|総務省|外務省|防衛省|国土交通省|厚生労働省|文部科学省|農林水産省|消費者庁|デジタル庁|政府広報|宮内庁|警察庁|\.go\.jp|県庁|市役所|都庁|^岡山県$|^岡山市$/],
    ['wire',   /共同通信|時事通信|時事ドットコム|ロイター|Reuters|Bloomberg|ブルームバーグ|AFP|NNA|聯合ニュース|新華社|47NEWS|AP通信/i],
    ['pro',    /日経ビジネス|日経クロステック|日経xTECH|日経BP|東洋経済|ダイヤモンド|プレジデント|PRESIDENT|Forbes|NewsPicks|エコノミスト|会社四季報|株探|みんかぶ|ザイ|ZUU|Yahoo!ファイナンス|MONEY|マネー|モーニングスター|トレーダーズ|ITmedia|Impress|インプレス|GIGAZINE|ギズモード|Gizmodo|CNET|ZDNET|ASCII|アスキー|Watch$|マイナビ|ナゾロジー|sorae|TechCrunch|WIRED|Engadget|窓の杜|Publickey|日刊工業|日刊自動車|鉄道ジャーナル|電気新聞|環境ビジネス|スマートジャパン|EE Times|MONOist|オートメーション|日経エネルギー|ニュースイッチ|ウェザーニュース|tenki\.jp|ウェザーマップ|ナショナル ジオグラフィック|National Geographic|日経サイエンス|帝国データバンク|東京商工リサーチ/i],
    ['tv',     /NHK|TBS|日テレ|日本テレビ|テレ朝|テレビ朝日|フジテレビ|FNN|ANN|JNN|NNN|テレビ東京|テレ東|MBS|ABC|関西テレビ|カンテレ|読売テレビ|讀賣テレビ|RSK|OHK|KSB|TSC|RCC|テレビ|放送|ラジオ|ABEMA/i],
    ['paper',  /新聞|新報|日報|タイムス|毎日|読売|朝日|産経|日経|東京新聞|中日|河北|西日本|山陽|神戸|京都|中国新聞|琉球|デーリー|ジャパンタイムズ|Japan Times|The Japan News|nippon\.com/i],
    ['mag',    /文春|新潮|週刊|現代ビジネス|AERA|女性自身|FRIDAY|FLASH|ゲンダイ|東スポ|ポストセブン|Business Journal|BuzzFeed|ハフポスト|HuffPost|弁護士ドットコム|J-CAST|Wedge|東亜日報|中央日報|ハンギョレ|朝鮮日報|Record China|レコードチャイナ|Newsweek|ニューズウィーク|クーリエ|日刊SPA|SPA!|オトナンサー|まいどなニュース|集英社|講談社|小学館|ITmedia ビジネス/i],
    ['portal', /Yahoo|ヤフー|ライブドア|livedoor|gooニュース|Infoseek|エキサイト|Excite|MSN|SmartNews|LINE NEWS|LINEヤフー|dメニュー|au Webポータル|@nifty/i],
  ];

  /* ---------- 媒体名の名寄せ ----------
     同じ会社の別名義をひとつにまとめ、「○社」を正しく数えます */
  P.OUTLET_ALIASES = [
    [/^時事(ドットコム|通信)/, '時事通信'],
    [/^(共同通信|47NEWS)/, '共同通信'],
    [/^(ロイター|Reuters)/i, 'ロイター'],
    [/^(Bloomberg|ブルームバーグ)/i, 'Bloomberg'],
    [/^NHK/, 'NHK'],
    [/^(日テレ|日本テレビ)/, '日本テレビ'],
    [/^(テレ朝|テレビ朝日)/, 'テレビ朝日'],
    [/^TBS/, 'TBS'],
    [/^(FNN|フジテレビ)/, 'フジテレビ'],
    [/^(テレ東|テレビ東京)/, 'テレビ東京'],
    [/^朝日新聞/, '朝日新聞'],
    [/^毎日新聞/, '毎日新聞'],
    [/^読売新聞/, '読売新聞'],
    [/^産経(ニュース|新聞)/, '産経新聞'],
    [/^(日本経済新聞|日経電子版)/, '日本経済新聞'],
    [/^東京新聞/, '東京新聞'],
    [/^中日新聞/, '中日新聞'],
    [/^ITmedia/, 'ITmedia'],
    [/^Yahoo!?ニュース/, 'Yahoo!ニュース'],
    [/^山陽新聞/, '山陽新聞'],
    [/^RSK/, 'RSK山陽放送'],
    [/^OHK/, 'OHK岡山放送'],
    [/^KSB/, 'KSB瀬戸内海放送'],
    [/^TSC/, 'TSCテレビせとうち'],
  ];

  /* ---------- 除外（ミュート）の初期プリセット ---------- */
  P.MUTE_PRESETS = {
    gossip: {
      name: '芸能・スキャンダルの話題',
      words: ['不倫', '熱愛', '交際報道', '交際を発表', '破局', '離婚', '結婚を発表', '電撃婚', '第1子', '第2子', '第一子', '妊娠を発表', '芸能', '俳優', '女優', 'アイドル', 'タレント', 'お笑い', '芸人', '紅白', 'ドラマ', '主演', '共演', '写真集', 'グラビア', 'YouTuber', 'ユーチューバー', 'ゴシップ', '文春砲', 'スキャンダル', '激白', '号泣', '美脚', '私服', 'インスタ', 'SNSで話題', '炎上'],
    },
    sports: {
      name: 'スポーツの話題',
      words: ['野球', 'プロ野球', '大リーグ', 'MLB', 'サッカー', 'Jリーグ', 'W杯', 'ゴルフ', 'テニス', '相撲', '大相撲', '箱根駅伝', 'ラグビー', 'バスケ', 'Bリーグ', 'フィギュア', '五輪', 'オリンピック', 'パラリンピック', '甲子園', 'ドラフト', '大谷', '日本代表', '監督', '優勝', '決勝', '準決勝', '本塁打', '先発'],
    },
    entOutlets: {
      name: '芸能・スポーツ系の媒体',
      outlets: /スポニチ|スポーツ報知|日刊スポーツ|サンケイスポーツ|サンスポ|デイリースポーツ|東スポ|東京スポーツ|中日スポーツ|女性自身|女性セブン|週刊女性|FRIDAY|FLASH|オリコン|ORICON|モデルプレス|クランクイン|シネマトゥデイ|映画\.com|ザテレビジョン|TVガイド|ナタリー|エンタメ|ENCOUNT|芸能|Smart FLASH|ABEMA TIMES|スポーツ|Number|ゲキサカ|サッカーキング|フルカウント|ベースボール|THE ANSWER|Full-Count|webスポルティーバ|J SPORTS/i,
    },
  };

  /* ---------- 天気の地点 ----------
     jma … 気象庁の予報区（府県予報区のコード）。今日・明日の天気と降水確率、週間予報に使います
     pref … この地点の都道府県名（天気の画面で、地元のニュースを先に並べるため） */
  P.PLACES = [
    { name: '札幌',   lat: 43.0618, lon: 141.3545, jma: '016000', pref: '北海道' },
    { name: '仙台',   lat: 38.2682, lon: 140.8694, jma: '040000', pref: '宮城' },
    { name: '東京',   lat: 35.6895, lon: 139.6917, jma: '130000', pref: '東京' },
    { name: '名古屋', lat: 35.1815, lon: 136.9066, jma: '230000', pref: '愛知' },
    { name: '大阪',   lat: 34.6937, lon: 135.5023, jma: '270000', pref: '大阪' },
    { name: '岡山',   lat: 34.6551, lon: 133.9195, jma: '330000', pref: '岡山' },
    { name: '広島',   lat: 34.3853, lon: 132.4553, jma: '340000', pref: '広島' },
    { name: '高松',   lat: 34.3401, lon: 134.0434, jma: '370000', pref: '香川' },
    { name: '福岡',   lat: 33.5904, lon: 130.4017, jma: '400000', pref: '福岡' },
    { name: '那覇',   lat: 26.2124, lon: 127.6809, jma: '471000', pref: '沖縄' },
  ];

  /* ---------- 設定の初期値 ---------- */
  P.DEFAULT_SETTINGS = {
    design: 'server',           // デザインのプリセット（theme.js の P.DESIGNS）
    theme: 'dark',              // サーバールームの明るさ：dark | light | auto
    font: 'auto',               // 本文のフォント（theme.js の P.FONTS）。auto はデザインに合わせる
    refreshMin: 15,             // 自動更新の間隔（分）。0でオフ
    showSummary: true,
    region: '岡山',             // 地域ジャンルの検索語
    place: '岡山',              // 天気の地点
    mutePresets: { gossip: true, sports: false, entOutlets: true },
    muteWords: [],
    watchWords: ['日銀', '利上げ', '円安', '気候変動'],
    providers: [
      { id: 'codetabs', on: true },
      { id: 'allorigins', on: true },
      { id: 'rss2json', on: true },
      { id: 'corsproxy', on: true },
    ],
    customProxy: '',            // 例: https://example.workers.dev/?url={url}
    rss2jsonKey: '',
    disabledFeeds: [],
    customFeeds: [],
    keepHours: 72,
  };
})(window.PRISM);
