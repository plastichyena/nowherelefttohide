# Nowhere Left to Hide PoC v1.7.4 UI設計・文言

確定日: 2026-12-13（日本時間）／設計・文言責任: Opus（要件・UI担当）

本書は[v1.7.4アップデート要件 確定版](<Nowhere Left to Hide PoC v1.7.4 アップデート要件 確定版.md>)（以下「要件書」）の画面・PNG・文言の正本である。要件書と本書が食い違う場合は、挙動は要件書、見た目と文言は本書を優先し、食い違い自体を報告する。

## 1. 変更管理

1. 文言は本書のキーと本文をそのまま使う（句読点・括弧・記号を含む）。i18nの構造に合わせたキー名の調整は可。本文の言い換えは不可。
2. 余白・角丸・影・px値は、本書の上限・下限を守る範囲で調整してよい。導線、手順の順序、ボタンの種類と数、表示条件、PNGの描画規則は変えない。
3. 実測で上限を守れない、既存規則と衝突する、文言が収まらない場合は、実装を止めて、計測値・スクリーンショット・案を添えてユーザーへ報告する（Opusが文言・設計を直す）。
4. 既存の画面・文言は、本書で指定した箇所以外を変えない。

---

## 2. 盤面PNG

### 2.1 画像の構成

```text
┌──────────────────────────────────────────────────────────┐
│ NOWHERE LEFT TO HIDE  TURN 12  TURN START  REV 300       │ Header 32px
├────┬─────────────────────────────────────────────────────┤
│    │  0    5    10   15  ...                     (q)     │ 上Ruler 20px
│  0 │ ⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡                     │
│    │  ⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡⬡                    │
│  5 │   ⬡⬡⬡⬡ 盤面（人間の盤面と同じLayer・Fog）⬡⬡         │
│ .. │                                                     │
│ (r)│                     ...   25   30   35  ...   (q)  │ 下Ruler 20px
└────┴─────────────────────────────────────────────────────┘
 左Ruler 32px                                      右余白12px
```

| 要素 | 仕様 |
| --- | --- |
| 背景 | `#071019`（人間盤面の背景色） |
| Header帯 | 高さ32px、塗り`#0d1a22`、文字`#d8e3e8`。左余白12px、縦中央 |
| 文字 | リポジトリ内で作る5×7のbitmap等幅font（第三者fontを使わない）。2倍拡大（1字10×14px、字間2px）。Header・Rulerとも同じ大きさ |
| 使える文字 | `A–Z`、`0–9`、空白、`-`、`,`、`!`、記号glyph `⚡`、`×`、`▲`、`▣` |
| Header内容 | 区切りは空白2つ。`NOWHERE LEFT TO HIDE`、`TURN {turn}`、`CURRENT`または`TURN START`、`REV {revision}`、areaのとき`AREA Q{q} R{r} RADIUS {n}`、終局文書なら`VICTORY`または`DEFEAT`。幅が足りない時は優先度の低い順に省く: `NOWHERE LEFT TO HIDE` → `AREA …` → `REV …` → `VICTORY/DEFEAT` → `CURRENT/TURN START` → `TURN …`（最後まで残す）。表示順は上記の並びのまま |
| Ruler | 上下帯は高さ20px、左帯は幅32px。文字色`#8fa3ad`。`full`は5の倍数のr（左）と、最上段・最下段の行の5の倍数のq（上・下）。`area`は全行のrと、最上段・最下段の全q。数字だけを書き、左上の角に`Q`（上帯の左端）と`R`（左帯の上端）を置く |
| 盤面 | Hex中心は`x = X0 + 半径 × √3 × (q + r/2)`、`y = Y0 + 半径 × 1.5 × r`（pointy-top、人間盤面と同じ）。全描画Hexの外形＋4pxが内容領域に収まるようX0・Y0を決める |
| Zoom | `full`: 23/60（Hex半径11.5px、LOD）。`area`: 1.0（Hex半径30px、アセット） |
| 線・図形 | 人間盤面の世界座標（`HEX_SIZE`=30）での寸法×Zoom。輪郭はアンチエイリアスする（方式は実装に任せるが決定的であること） |

`full`の概算寸法は約1,560×990px（長辺1,568px以下に収める）。`area` radius 8で約930×850px、radius 12で約1,350×1,210px。

### 2.2 描くもの・描かないもの

| 区分 | 内容 |
| --- | --- |
| 描く | Terrain（LOD色またはアセット）、Road（接続辺の線）、橋（area時はアセットを60°刻みで回転）、Urban、施設とCheckpointの本体・状態Overlay、Fog（`#02070b` α0.57、輪郭`#142b34` α0.75）、可視の有刺鉄線、地上Unit、航空Unit、Unitの状態Overlay（Horde・Final）、LOD図形、HPバー等の図形、施設上Unit・同Hex複数UnitのOffset、Horde予告の経路・入口、Spawn Reserve、軍用ドローン範囲、記号Marker（`⚡×`、`!`、`▲`、`▣`、`D`） |
| 描かない | Phaser Textの文字ラベル（Unit名、HP等の数値、攻撃回数、人数、補給等の文言）、選択枠、移動候補、経路、攻撃対象、確認UI、補給Overlay、視界Overlay、建設・移設候補、砲撃照準、開発用Noise診断、凡例 |
| 記号Marker | 人間盤面で同じ条件のときに表示される場合だけ、同じ位置に、人間盤面の文字高に最も近い整数倍のglyphで描く |
| 判定の出どころ | すべて共用Scene（要件書BI-25〜26）から。PNG側で独自に「見える／見えない」を判定しない |

### 2.3 応答JSON

キーは次の集合に限る（`warnings`が空でもキーは出す）。数値の小数は3桁で丸める。

```json
{
  "ok": true,
  "command": "board-image",
  "sessionId": "my-game",
  "revision": 345,
  "source": { "view": "turn-start", "revision": 300, "turn": 12, "gameOver": false },
  "frame": { "kind": "area", "center": { "q": 24, "r": 25 }, "radius": 8 },
  "image": {
    "path": "/abs/output/board-images/my-game/my-game-r300-turn-start-area-q24r25x8.png",
    "mediaType": "image/png", "width": 931, "height": 850, "bytes": 812345,
    "sha256": "…", "reused": false
  },
  "coordinates": {
    "layout": "pointy-axial", "hexRadiusPx": 30,
    "hex00CenterPx": { "x": -612.336, "y": -655 },
    "formula": "x = hex00CenterPx.x + hexRadiusPx * sqrt(3) * (q + r / 2); y = hex00CenterPx.y + hexRadiusPx * 1.5 * r"
  },
  "drawn": { "visibleTiles": 210, "fogTiles": 79, "playerUnits": 5, "visibleEnemies": 3, "facilities": 4, "checkpoints": 1, "barbedWire": 0 },
  "renderer": { "version": "1.0.0", "zoom": 1, "lod": false },
  "warnings": [],
  "assetLicense": "Board artwork: CC BY-NC 4.0. See ASSETS_LICENSE.md."
}
```

- `frame`は`full`のとき`{ "kind": "full" }`。
- `drawn`は画像の内容領域に中心があるものだけを数える。
- `warnings`の要素は`{ "code": "asset_fallback", "assets": ["units/…png"] }`。

### 2.4 CLIの説明と文言（英語）

`--help`へ追加する`boardImage`ブロック（`query api`の`sessionBoardImage`も同内容）:

```json
{
  "command": "board-image",
  "purpose": "Write a PNG of the board as the player sees it (hexes, units, facilities, Fog of War), only when you ask. step, play-turn, status and query never create images.",
  "usage": "run-session.sh board-image --session=ID [--view=current|turn-start] [--frame=full|area --center=Q,R --radius=3..12] [--revision=N] [--out=PATH.png]",
  "defaults": { "view": "current", "frame": "full", "radius": 8, "out": "output/board-images/<session>/<session>-r<sourceRevision>-<view>-<frame>.png" },
  "views": { "current": "The committed state now.", "turn-start": "The first public state of the current turn." },
  "frames": { "full": "Whole map, zoomed out with simplified unit shapes.", "area": "Board artwork around --center within --radius hexes." },
  "publicOnly": "Draws only public information, the same Observation as query. There is no option to change the viewpoint or remove Fog of War.",
  "stateEffect": "Read-only. Uses no Decision or Revision, does not advance RNG and does not write to the Session.",
  "output": "One small JSON object with the image path, size, sha256 and a hex-to-pixel formula. Image bytes are never printed.",
  "overwrite": "Never overwrites. An identical existing file is reused (reused: true).",
  "failure": "On failure nothing is written and the Session is unchanged; continue playing.",
  "license": "Board artwork is CC BY-NC 4.0; see ASSETS_LICENSE.md.",
  "rendererVersion": "1.0.0"
}
```

エラー文言:

| code | error |
| --- | --- |
| `invalid_cli_argument` | `--view must be current or turn-start` |
| 〃 | `--frame must be full or area` |
| 〃 | `--frame=area requires --center=Q,R` |
| 〃 | `--center must be two integers Q,R on the map` |
| 〃 | `--radius must be an integer from 3 to 12` |
| 〃 | `--center and --radius are only valid with --frame=area` |
| 〃 | `--out must end with .png` |
| 〃 | `{option} is not valid for board-image` |
| `output_exists` | `Refusing to overwrite a different file at {path}` |
| `board_image_turn_start_unavailable` | `The public state at the start of turn {turn} is not available in this Session's history` |
| `board_image_too_large` | `The image would exceed {limit}` |
| `board_image_render_failed` | `Board image rendering failed; the Session is unchanged` |
| `board_image_write_failed` | `Could not write the board image; nothing was saved and the Session is unchanged` |

### 2.5 PLAY_WITH_AI.md へ追加する節（英語、そのまま）

````markdown
## v1.7.4 board images (optional)

`board-image` writes a PNG of the board as the player sees it — hexes, units, facilities and Fog of War — only when you ask. `play-turn`, `step`, `status` and `query` never create images, and `board-image` never uses a Decision, a Revision or RNG.

```bash
./run-session.sh board-image --session=my-game
./run-session.sh board-image --session=my-game --view=turn-start
./run-session.sh board-image --session=my-game --frame=area --center=24,25 --radius=8
```

On Windows PowerShell use `.\run-session.cmd` with the same arguments.

The command prints one small JSON object: the absolute image path, width, height, bytes, sha256, the Revision and turn that were drawn, and a hex-to-pixel formula. Open the PNG with your own image tool when you need it; the image bytes are never printed.

- `--view=current` (default) draws the committed state now. `--view=turn-start` draws the first public state of the current turn.
- `--frame=full` (default) shows the whole map zoomed out, with simplified unit shapes. `--frame=area` shows board artwork around `--center=Q,R` within `--radius` hexes (3–12, default 8).
- Images contain only public information, the same as `query`. Enemies outside vision are not drawn. There is no option to change the viewpoint or remove Fog of War.
- Names, numbers and IDs are not written on the image. The JSON state and `query` remain the source of exact values; use the image to orient yourself or to show progress to a person.
- Images cost many input tokens. Good moments: once at a turn start, before a large move, after an unexpected loss, or when your operator asks to see the board.
- You can run it from a second process while an interactive `play-turn` is open. If it fails, nothing was written and the Session is unchanged; keep playing.
- Files are never overwritten. Asking again for the same image returns the existing file with `reused: true`. Use `--out=PATH.png` to choose the path.
- Board artwork is licensed CC BY-NC 4.0 (see `ASSETS_LICENSE.md` in the package).

## v1.7.4 compatibility

v1.7.4 keeps Game Rules 21.0.0, Save Format 28 and every Session, Artifact and API schema from v1.7.3. Sessions and Checkpoints continue only on the build that created them, as before. v1.7.3 public Artifacts can still be watched in the replay viewer.
````

### 2.6 README へ追加する文（日本語、そのまま）

- 「AI Session CLI」節の末尾: `board-image`は、プレイヤーと同じ公開視点の盤面をPNGで保存します。要求した時だけ作成し、ターン・Revision・乱数・Sessionを変えません。使い方は[PLAY_WITH_AI.md](PLAY_WITH_AI.md)を参照してください。
- 「AI Portable Player Package」節の同梱物: 盤面アセット（`assets/board/`）と`ASSETS_LICENSE.md`を同梱します（盤面PNG出力用、CC BY-NC 4.0）。
- 冒頭の版説明（v1.7.3の段落の前）: v1.7.4は、外部AI向けの盤面PNG出力（`board-image`）と、本編の保存に影響しない練習用チュートリアルを追加します。ルール・保存形式・各APIの版は変わらず、v1.7.3の保存データと公開リプレイをそのまま読み込めます。

---

## 3. チュートリアル

### 3.1 流れ

```text
タイトル ─[チュートリアル]→ 練習ゲーム開始（保存しない）
   │                          │
   │                          ├ 帯: 手順1 州都と人口 → 2 食料と労働者 → 3 電力と生産
   │                          │     → 4 衛生と感染予測 → 5 部隊を動かす → 6 優先順位 → 7 ターンを終える
   │                          │     （各手順: 実際に1回操作 → ✓できました → 次へ。いつでもスキップ）
   │                          ├ 手順一覧: 任意の手順へ移動／ガイドを閉じる／練習を終了
   │                          └ 完了カード: [本編を始める] [練習を続ける] [タイトルへ]
   │
   ├ ヘルプ ─[チュートリアルの要点]→ 7手順の要点（読むだけ）
   └ 本編の初回新規開始 → 既存の初回ガイド（チュートリアルの場所を1文で案内）
```

### 3.2 タイトル画面

- ボタン順: `ゲームスタート`（primary）、`続きから`（secondary）、**`チュートリアル`（ghost large、新規）**、`AIリプレイ観戦`、`ロード`、`オプション`、`ヘルプ`、言語切替。
- 押すと`tutorial.preparing`をステータス行に出し、練習ゲームを開始する。シナリオ選択・導入文・初回ガイドを経由しない。

### 3.3 練習ゲームの外枠

- 上部HUD・下部ナビ・Bottom Sheetは本編と同じ。HUDに新しいチップを足さない。
- メニュー: 保存状態の行を`tutorial.notSaved`に置き換える。手動保存・セーブコード・JSON出力・ロードは無効化し、その下に`tutorial.saveDisabled`を1行表示する。項目`ガイドを閉じる`（ガイド表示中）または`ガイドを再開`（閉じている時）と`練習を終了`を追加する。Help・言語切替は通常どおり。
- メニューボタンの未保存の点は出さない。
- 練習を終了（メニュー、手順一覧、バッジのメニュー、完了カードの`タイトルへ`以外）では終了確認（§3.7）を出す。完了カードの`タイトルへ`と`本編を始める`は確認なしで移動する。
- 練習中の勝敗確定時は既存の結果画面の見出しの前に`tutorial.resultPrefix`と` · `を付ける（例: `練習 · 州の安全化`）。

### 3.4 チュートリアル帯

盤面の上部に重ねる（盤面のレイアウト高は変えない）。位置: 盤面上端から8px、左端から8px、右端は補給トグルを避けて盤面右端から60px。PCでは幅を`min(420px, 盤面幅 − 68px)`とする。

```text
390×844（標準状態）
┌──────────────────────────────────────────┐
│ 上部HUD（既存）                            │
├──────────────────────────────────────────┤
│┌─────────────────────────────────┐ ┌────┐│
││[練習 2/7] 食料と労働者       ┌──┐│ │◎供給││
││農場を選び、労働者を増やして   │▾ ││ └────┘│
││「配置を更新」を押してください。└──┘│       │
│└─────────────────────────────────┘       │
│                  盤面                     │

詳細を開いた状態
│┌─────────────────────────────────┐       │
││[練習 2/7] 食料と労働者       [▴]│       │
││農場を選び、労働者を増やして       │       │
││「配置を更新」を押してください。   │       │
││─────────────────────────────── │       │
││労働者は都市の住民から移ります。…  │ ← 内部スクロール可
││詳しくは ヘルプ › 経済と人口       │       │
││[場所を表示] [スキップ] [手順一覧] │ ← 固定
│└─────────────────────────────────┘       │
```

| 状態 | 内容 | 寸法 |
| --- | --- | --- |
| 標準 | 1行目: バッジ`{練習} {n}/{7}`（12px）＋題（13px太字）。2〜3行目: 指示（12px、行高1.4、最大2行）。右上に詳細ボタン`▾`（44×44、本文が回り込む） | 高さ72px以下。指示は360px幅で2行に収まること |
| 詳細 | 標準の内容＋区切り線＋「つながり」（12px）＋`tutorial.helpRef`（11px、`#8fa3ad`）＋ボタン行（`場所を表示`、`スキップ`、`手順一覧`、各44px高）。補助指示がある手順は指示の下に補助指示（12px、琥珀色）を出す | 高さは`min(盤面高の45%, 240px)`以下。「つながり」と参照行だけ内部スクロール、ボタン行は固定 |
| 完了直後 | 1行目の題を`tutorial.doneBadge`（緑＋✓）に替え、1.5秒後に次の手順へ。帯をタップすると即座に次へ。`prefers-reduced-motion`でも同じ（アニメーションなし） | 標準と同じ |
| バッジ | 重ね表示（資源・人口・Horde・ほかN件・メニュー）、Modal、Bottom Sheetの展開状態の間は、左上の44×44以上のバッジ`{n}/{7}`だけにする。タップで重ね表示を閉じて標準へ戻す | 44×44以上 |
| ガイドを閉じた後 | 左上のバッジ`練習`だけを表示。タップで小メニュー`ガイドを再開`／`練習を終了` | 44×44以上 |

- 帯の背景は盤面と区別できる不透明の`#102029`、枠線1px `#77ddff`（Advisoryの青系）。文字色は既存の通常文字色。
- 練習中は、Unit Action Menuと✓／×確認UIの配置上端を「帯の下端＋8px」へ下げる（既存の画面端クランプの上端だけを変える）。帯がバッジ状態のときは通常の上端。
- 帯は盤面のパン・ズーム・タップを妨げない（帯の外は通常どおり操作できる）。帯の上のタップは帯の操作だけを行う。

### 3.5 文言（日英）

上限: 題 日本語11字・英語20字、指示 日本語38字・英語76字、つながり 日本語120字・英語260字（いずれも記号・括弧を含む）。**数字を含めない**（要件書TU-18）。

#### 3.5.1 共通

| キー | 日本語 | English |
| --- | --- | --- |
| `tutorial.titleButton` | チュートリアル | Tutorial |
| `tutorial.preparing` | 練習ゲームを準備しています… | Preparing the practice game… |
| `tutorial.practiceLabel` | 練習 | Practice |
| `tutorial.notSaved` | 練習ゲーム · 保存されません | Practice game · not saved |
| `tutorial.saveDisabled` | 練習ゲームは保存できません。 | Practice games can't be saved. |
| `tutorial.details` | 詳しく | Details |
| `tutorial.hideDetails` | 閉じる | Hide |
| `tutorial.showOnMap` | 場所を表示 | Show on map |
| `tutorial.skip` | スキップ | Skip |
| `tutorial.allSteps` | 手順一覧 | All steps |
| `tutorial.closeGuide` | ガイドを閉じる | Close guide |
| `tutorial.resumeGuide` | ガイドを再開 | Resume guide |
| `tutorial.leave` | 練習を終了 | Leave practice |
| `tutorial.doneBadge` | ✓ できました | ✓ Done |
| `tutorial.helpRef` | 詳しくは ヘルプ › {topic} | More in Help › {topic} |
| `tutorial.unavailable` | この練習の今の状況では実行できません。スキップできます。 | This step isn't possible in the practice game right now. You can skip it. |
| `tutorial.resultPrefix` | 練習 | Practice |

バッジの`{n}/{7}`は生成表示（文言に数字を書かない）。`{topic}`には既存Helpの分類名をそのまま入れる。

#### 3.5.2 手順

| # | キー | 日本語 | English |
| --- | --- | --- | --- |
| 1 | `tutorial.step.capital.title` | 州都と人口 | Capital and people |
| 1 | `…capital.instruction` | 盤面の州都を選んでください。 | Select the Capital on the board. |
| 1 | `…capital.why` | 住民は民需品を生み、労働者や部隊の人員にもなります。上限を超えると維持費が増え、衛生も悪化します。人口は検問所を通って増えます。 | Residents produce Civilian Goods and become workers or unit personnel. Going over capacity raises upkeep and worsens health. New people arrive through checkpoints. |
| 1 | `…capital.done` | 州都を確認しました。 | Capital checked. |
| 1 | `…capital.topic` | 経済と人口 | Economy and population |
| 2 | `tutorial.step.workers.title` | 食料と労働者 | Food and workers |
| 2 | `…workers.instruction` | 農場を選び、労働者を増やして「配置を更新」を押してください。 | Select a Farm, add workers, then tap Update workers. |
| 2 | `…workers.hint` | 増やせないときは減らしてもかまいません。 | If you can't add any, removing some also works. |
| 2 | `…workers.why` | 労働者は都市の住民から移ります。農場の食料が増える一方、都市の民需品は減ります。食料は市民と部隊が毎ターン消費します。 | Workers come from city residents. The Farm makes more Food, while the city makes fewer Civilian Goods. Citizens and units eat Food every turn. |
| 2 | `…workers.done` | 労働者を配置しました。 | Workers assigned. |
| 2 | `…workers.topic` | 経済と人口 | Economy and population |
| 3 | `tutorial.step.power.title` | 電力と生産 | Power and production |
| 3 | `…power.instruction` | 農場の電力を「停止」にし、食料の見込みを見たら「稼働」に戻してください。 | Turn the Farm's power OFF, check the Food forecast, then turn it back ON. |
| 3 | `…power.hint` | 「稼働」に戻すと完了です。 | Turn it back ON to finish. |
| 3 | `…power.why` | 電力が届かない施設は生産を止めます。食料や民需品が足りなくなると衛生ストレスが上がり、感染が起きやすくなります。電源の切替は同じターン中なら何度でもやり直せます。 | Facilities without power stop producing. Food or Civilian Goods shortages raise health stress and make infections more likely. You can switch power as often as you like during the same turn. |
| 3 | `…power.done` | 電力の切替を試しました。 | Power switch tried. |
| 3 | `…power.topic` | 電力 | Electricity |
| 4 | `tutorial.step.health.title` | 衛生と感染予測 | Health forecast |
| 4 | `…health.instruction` | 下の「内政」を開き、予測の欄を開いてください。 | Open Domestic below, then open the forecast section. |
| 4 | `…health.why` | 衛生ストレスは食料・民需品の不足や過密で上がり、施設内で新しい感染が起きる確率を高めます。表示される感染人数は見込みで、確定ではありません。 | Health stress rises with Food or Civilian Goods shortages and crowding, raising the chance of new infections inside facilities. Projected infections are estimates, not certainties. |
| 4 | `…health.done` | 予測を確認しました。 | Forecast checked. |
| 4 | `…health.topic` | 経済と人口 | Economy and population |
| 5 | `tutorial.step.move.title` | 部隊を動かす | Moving units |
| 5 | `…move.instruction` | 「作戦図」に戻って部隊を選び、「移動」→移動先→「✓」で移動してください。 | Go back to Map, select a unit, then choose Move, a destination and ✓. |
| 5 | `…move.why` | 部隊は施設と住民を守ります。部隊の人員も食料を消費し、補給圏の外では燃料や軍需品が補充されません。見えていない敵は盤面に表示されません。 | Units protect facilities and residents. Unit personnel eat Food too, and outside Supply they get no Fuel or Military Goods. Enemies you can't see aren't shown on the board. |
| 5 | `…move.done` | 部隊を移動しました。 | Unit moved. |
| 5 | `…move.topic` | 人間部隊 | Human units |
| 6 | `tutorial.step.priority.title` | 優先順位（トリアージ） | Priorities (triage) |
| 6 | `…priority.instruction` | 「内政」の「危機」を開き、いちばん上の項目を確かめてください。 | Open Domestic, then Crisis, and read the top item. |
| 6 | `…priority.why` | 危機は重大度の高い順に並びます。人も物資も足りないときは、先に対応するものと後回しにするものを決めます。危機がなければ、そのことが表示されます。 | Crises are listed from most to least severe. When people and supplies run short, decide what to handle first and what can wait. If there are none, the list says so. |
| 6 | `…priority.done` | 危機を確認しました。 | Crises checked. |
| 6 | `…priority.topic` | 勝敗と基本操作 | Victory, defeat and controls |
| 7 | `tutorial.step.endTurn.title` | ターンを終える | Ending the turn |
| 7 | `…endTurn.instruction` | 「ターン終了」を押してください。確認が出たら内容を読んで進めます。 | Tap End Turn. If a confirmation appears, read it and continue. |
| 7 | `…endTurn.why` | ターン終了で、電力の割当→生産→消費→衛生と感染→ゾンビの行動の順に処理されます。結果は通知と「内政」の重要イベントで確かめられます。 | Ending the turn resolves power, production, consumption, health and infection, then Zombie moves, in that order. See the results in notifications and in Domestic's important events. |
| 7 | `…endTurn.done` | ターンが進みました。 | The turn advanced. |
| 7 | `…endTurn.topic` | 勝敗と基本操作 | Victory, defeat and controls |

`…topic`はHelpの既存分類名と一致させる（日本語`経済と人口`／`電力`／`人間部隊`／`勝敗と基本操作`、英語`Economy and population`／`Electricity`／`Human units`／`Victory, defeat and controls`）。

#### 3.5.3 完了・一覧・終了

| キー | 日本語 | English |
| --- | --- | --- |
| `tutorial.completeTitle` | チュートリアル完了 | Tutorial complete |
| `tutorial.completeBody` | 都市・経済・電力・衛生・軍事・優先順位は、ターンごとにつながっています。この練習は保存されません。 | Cities, the economy, power, health, units and priorities connect every turn. This practice game isn't saved. |
| `tutorial.startGame` | 本編を始める | Start a game |
| `tutorial.keepPracticing` | 練習を続ける | Keep practicing |
| `tutorial.toTitle` | タイトルへ | Title |
| `tutorial.listTitle` | チュートリアルの手順 | Tutorial steps |
| `tutorial.status.done` | 完了 | Done |
| `tutorial.status.skipped` | スキップ | Skipped |
| `tutorial.status.current` | 現在 | Current |
| `tutorial.status.todo` | 未実施 | Not yet |
| `tutorial.goToStep` | この手順へ | Go to step |
| `tutorial.leaveTitle` | 練習を終了しますか？ | Leave practice? |
| `tutorial.leaveBody` | 練習の進行は保存されません。本編の保存データはそのままです。 | Practice progress isn't saved. Your main save stays as it is. |
| `tutorial.leaveConfirm` | 終了してタイトルへ | Leave to title |
| `tutorial.leaveCancel` | 練習を続ける | Keep practicing |
| `tutorial.helpRecapButton` | チュートリアルの要点 | Tutorial summary |
| `tutorial.helpRecapIntro` | 練習チュートリアルで扱う内容です。ルールの詳細は各ヘルプ項目にあります。チュートリアルはタイトル画面から始められます。 | What the practice tutorial covers. Full rules are in each Help topic. Start the tutorial from the title screen. |

### 3.6 手順一覧（Modal）

既存の`modal-card floating-card`を使う。見出し`tutorial.listTitle`。7行、各行に題・状態（`完了`／`スキップ`／`現在`／`未実施`、文字で表示）・ボタン`この手順へ`（現在の行は無効）。下部に`ガイドを閉じる`と`練習を終了`（終了確認へ）、右上に既存の閉じるボタン。移動した手順は前の完了状態に関係なく再び実行できる（再確認）。

### 3.7 終了確認・完了カード

- 終了確認: 既存Modal。見出し`tutorial.leaveTitle`、本文`tutorial.leaveBody`、ボタン`終了してタイトルへ`（primary）と`練習を続ける`。
- 完了カード: 手順7の完了表示の後、新しいターンの描画が終わってから既存Modalで表示。見出し`tutorial.completeTitle`、本文`tutorial.completeBody`、縦並びボタン`本編を始める`（primary、シナリオ選択へ）、`練習を続ける`（ガイドを閉じて練習継続）、`タイトルへ`。

### 3.8 Help「チュートリアルの要点」

Help上部、既存の`盤面アイコン / Board Legend`ボタンの隣（狭い幅では下）に`tutorial.helpRecapButton`を置く。開くModalは、`tutorial.helpRecapIntro`の後に7手順を並べ、各手順の題・つながり・`tutorial.helpRef`を表示する（指示文は出さない）。タイトル・本編・練習のどのHelpからも同じ内容。練習を始めるボタンは置かない。

### 3.9 初回ガイドへの追加

既存の初回ガイドModal（`guideTitle`、`guideBody`、`guideSteps`、原発の1段落）の最後の段落の後、閉じるボタンの前に1段落を追加する。

| キー | 日本語 | English |
| --- | --- | --- |
| `guideTutorialHint` | 操作を1つずつ試せる練習用のチュートリアルは、タイトルの「チュートリアル」から開けます。本編の保存には影響しません。 | To try actions one at a time, open Tutorial on the title screen. It never affects your main save. |

### 3.10 手順ごとの強調

強調はCSSのクラス（例: `.tutorial-target`）で、2px `#77ddff`の輪郭と1.2秒周期の点滅（opacity 0.45↔1）。`prefers-reduced-motion: reduce`では点滅なしの輪郭だけ。暗転・全画面覆いは使わない。

| # | 強調する場所 | 「場所を表示」の対象 |
| --- | --- | --- |
| 1 | なし（盤面） | 州都 |
| 2 | 対象施設のSheetにある労働者の入力欄と`配置を更新` | 操作可能な所有農場（要件書TU-07） |
| 3 | 対象施設のSheetの電力供給ボタン。停止後は上部の食料ボタン | 同上 |
| 4 | 下部ナビの`内政`、内政表示後は予測欄の見出し | なし |
| 5 | 下部ナビの`作戦図`（内政表示中のみ）、Unit近傍メニューの`移動` | 合法Moveを持つ州都に最も近い味方Unit |
| 6 | 下部ナビの`内政`、内政表示後は`危機`の見出し | 危機の先頭項目に位置があればそこ |
| 7 | `ターン終了` | なし |

強調対象が画面に存在しない時は何もしない（エラーにしない）。

### 3.11 アクセシビリティ

- 帯は`role="region"`、`aria-label`=`tutorial.practiceLabel`。指示文の更新は`aria-live="polite"`で、完了時は「`{done}` `{次の題}`」を読み上げる。
- 帯の表示・更新でフォーカスを移さない。詳細を開いた時だけ、詳細内の最初のボタンへ移せる（Escapeで閉じて`▾`へ戻す）。
- 状態は色だけで示さず、`✓`、`完了`等の文字を併用する。

---

## 4. 版・互換の文言更新

v1.7.4で次の既存文言を置き換える（日英とも）。キーは既存のまま。

| 場所 | 日本語 | English |
| --- | --- | --- |
| `i18n.legacySaveNotice` | v1.7.0以前の自動保存・セーブコード・JSONはv1.7.4で読み込めません。v1.7.3のSaveはそのまま、v1.7.1のSaveは検証付きの移行で読み込めます。元データは削除・上書きされません。 | Autosaves, save codes, and JSON from v1.7.0 or earlier cannot be loaded by v1.7.4. v1.7.3 Saves load as they are; v1.7.1 Saves load through validated migration. Source data is never deleted or overwritten. |
| `i18n.legacySaveError` | 互換性のない保存版はv1.7.4で読み込めません。v1.7.0以前は対応外、v1.7.1のSaveは検証付きの移行のみ、v1.7.3のSaveはそのまま読み込めます。現在状態と元データは保持されます。 | An incompatible save version cannot be loaded by v1.7.4. v1.7.0 or earlier is unsupported; v1.7.1 Saves require validated migration; v1.7.3 Saves load as they are. Current state and source data are retained. |
| `i18n.migrationSaveError` | v1.7.0以前のセーブはv1.7.4へ移行できないため読み込めません。現在の状態と元データは変更されていません。 | v1.7.0-or-earlier saves cannot be migrated to v1.7.4. The current state and source data were not changed. |
| `i18n.tipSave`（先頭2文だけ置換、以降は既存のまま） | v1.7.4はルール版 21.0.0／保存形式 28を使用します。v1.7.3のSaveはそのまま読み込め、v1.7.1の途中Saveは検証付きで移行し、旧終了結果は未計測のまま保持します。 | v1.7.4 uses Game Rules 21.0.0 and Save Format 28. v1.7.3 Saves load as they are; ongoing v1.7.1 Saves have validated migration, and legacy terminal results remain unmeasured. |
| `i18n.tipSave`（「手動保存も可能です。」の直後に追加） | 練習チュートリアルは保存しません。 | The practice tutorial is never saved. |
| `rules-v169`の`compatibility` | v1.7.4はv1.7.3の通常Saveと公開Replayをそのまま読み込み、v1.7.1の通常Saveだけを検証付きで移行します。旧終了結果は未計測で保持します。v1.7.0以前のSaveと、v1.7.1以前のSession・Checkpoint・公開Replayは非対応です。SessionとCheckpointは作成したビルドでだけ続けられます。元データを保持してください。 | v1.7.4 reads v1.7.3 normal Saves and public Replays as they are and migrates only validated v1.7.1 normal Saves; completed legacy results remain unmeasured. v1.7.0-or-earlier Saves and v1.7.1-or-earlier Sessions, Checkpoints and public Replays are unsupported. Sessions and Checkpoints continue only on the build that created them. Keep the original data. |
| `src/replay/package.ts`の拒否文 | — | Unsupported replay version: v1.7.4 can watch v1.7.3 and v1.7.4 public Artifacts; v1.7.1 and earlier are incompatible. Keep the original ZIP. Save migration is a separate contract; Replay never migrates recorded rules or performance. |
| `src/persistence/save.ts`の版不一致文 | 既存の文に「v1.7.3 Saves load as they are」を加え、`v${APP_VERSION}`の表示は1.7.4になる | 同左 |

`tipSave`の既存の他の文（Session・Checkpoint・Replayの非対応、自動保存の時点、終局スコアの説明）は変えない。
