# PRISM — ひとつの出来事を、いくつもの見出しで。

ニュースを多角的に集め、ジャンル別に表示する個人用ニュースリーダーです。
GitHub Actions が30分ごとにニュースを集め、GitHub Pages でサイトとして公開します。

---

## 初回の設定（最初の1回だけ）

### 1. リポジトリを作る
1. GitHub にログインし、右上の「＋」→「New repository」
2. Repository name：`prism`（ほかの名前でも可。サイトのURLになります）
3. 「Public」を選ぶ
4. 「Add a README file」にチェックを入れる（次の手順で設定画面を開けるようにするため）
5. 「Create repository」

### 2. 公開方法を設定する（ファイルを置く前に）
1. リポジトリ上部の「Settings」→ 左のメニューの「Pages」
2. 「Build and deployment」の Source を **「GitHub Actions」** に変更

### 3. ファイルをアップロードする
1. リポジトリのトップ（「Code」タブ）で「Add file」→「Upload files」
2. zip を解凍してできた `prism` フォルダを開き、**中身をすべて選択して**ドラッグ＆ドロップ
   （`prism` フォルダごとではなく、中の `.github`・`collector`・`css`・`js`・`index.html`・`README.md` など）
3. 下の「Commit changes」を押す

### 4. 公開を待つ
1. 上部の「Actions」タブを開くと「ニュースを集めて公開」が動いています
2. 2〜3分で緑のチェックが付けば完了
3. `https://（あなたのユーザー名）.github.io/prism/` を開き、ブックマークする

以降は30分ごとに自動で更新されます。

---

## うまくいかないとき

| 症状 | 対処 |
|---|---|
| Actions タブに何も表示されない | `.github` フォルダがアップロードされていません。下の「ワークフローを手作業で作る」を参照 |
| 赤い×が付いた | ×を押して、赤くなった手順のログを確認。多くは手順2（Source を GitHub Actions に）が未設定です。設定後、Actions タブの「ニュースを集めて公開」→「Run workflow」で再実行 |
| サイトが 404 になる | 初回の実行が終わるまで数分かかります。Actions タブで緑のチェックを確認してから開き直す |
| 「自動収集が○時間止まっています」と出る | Actions タブを開き、黄色い帯で「This scheduled workflow is disabled…」と出ていれば「Enable workflow」を押す |

### ワークフローを手作業で作る
1. リポジトリのトップで「Add file」→「Create new file」
2. ファイル名の欄に `.github/workflows/collect.yml` と入力（`/` を打つとフォルダになります）
3. 解凍したフォルダの `.github\workflows\collect.yml` をメモ帳で開き、中身をすべてコピーして貼り付け
4. 「Commit changes」

---

## 知っておいてほしいこと

- **公開範囲**：URL を知っている人は誰でも見られます。検索結果に出ないよう指示（noindex）は入れてありますが、完全に隠せるわけではありません。公開版には記事の要約を載せず、見出しとリンクだけにしています。
- **60日ルール**：公開リポジトリは60日間動きがないと定期実行が止まります。最後の更新から45日たつと自動で記録を残す仕組みを入れてありますが、止まった場合は Actions タブで「Enable workflow」を押してください。
- **時間のずれ**：GitHub が混雑していると、30分ごとの実行が遅れることがあります。
- **料金**：公開リポジトリでの実行は無料です。

---

## カスタマイズ

- **配信元・ジャンル・除外ワードの初期値**：`js/config.js` を GitHub 上で開き、鉛筆アイコンで編集 →「Commit changes」。保存すると自動で再公開されます。
- **地域ジャンルの地名**：`js/config.js` の `region: '岡山'` を変更（サイトの設定画面で変えた場合は、その地域だけブラウザ側で取得します）。
- **実行間隔**：`.github/workflows/collect.yml` の `cron: '7,37 * * * *'`（毎時7分と37分）。

サイトの設定画面（左下の「設定」）で変えたテーマ・除外・ウォッチなどは、そのブラウザの中だけに保存されます。

---

## ファイル構成

```
index.html                      画面の骨組み
css/style.css                   見た目
js/config.js                    ジャンル・配信元・除外ワード（ここを編集）
js/util.js, parser.js, cluster.js, fetcher.js, app.js   本体
collector/collect.mjs           自動収集スクリプト（GitHub上で実行）
collector/package.json, package-lock.json              収集スクリプトの部品リスト
.github/workflows/collect.yml   30分ごとの自動実行の設定
```

手元で `index.html` を直接開いた場合は、これまでどおり変換サービス経由で取得して動きます。
