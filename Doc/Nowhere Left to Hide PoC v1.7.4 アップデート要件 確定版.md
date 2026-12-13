# Nowhere Left to Hide PoC v1.7.4 アップデート要件 確定版

確定日: 2026-12-13（日本時間）

確定時の状態: **要件確定・実装未着手（GO）**。ユーザー判断が必要な未決事項はない（§0）。

確定根拠: 2026-12-13のユーザー指示（LLM向けCLIの盤面PNG、任意チュートリアル、Appを1つ繰り上げ）。要件整理とUI設計・文言は、ユーザーの委任によりOpus（Claude Opus 5.5、要件・UI担当）が行い、本書で確定した。実装はGPT-6.3 Astra（通常、エフォートMax）の別セッションへ引き継ぐ。

関連文書:

- 安定版の唯一の正本は[現行仕様](<Nowhere Left to Hide PoC 現行仕様.md>)（v1.7.3）。実装・検証が完了するまで変更しない。本書の未記載部分は現行仕様に従う。
- 画面・PNGの見た目と全文言は[v1.7.4 UI設計・文言](<Nowhere Left to Hide PoC v1.7.4 UI設計・文言.md>)を正とする（以下「UI設計書」）。
- 実装手順・注意点・停止条件はローカルの実装引継書にまとめる。実装・検証後の仕様は現行仕様18.24を参照。

---

## 0. GO判定

**GO。** 実装に必要な要件はすべて既存メカニクスとユーザー指示の範囲で決まっており、ユーザー判断を待つ事項はない。

- 盤面PNGは専用のオンデマンドコマンド`board-image`を採用する（§4.1で比較）。
- チュートリアルは本編と分離した「練習ゲーム」上で実施する（§5.1で比較）。既存ルールだけで成立し、新ルールを含まない。
- App版は1.7.3→**1.7.4**。Rules／Save／Session／Artifact等の互換Schemaは変えない（§3）。
- 第三者コメントのうち新ルールを要する項目は、今回の実装に含めず将来の判断事項として§10へ分けた。いずれもv1.7.4の実装を止めない。

## 1. 位置付けと範囲

### 1.1 目的

1. 外部AI（LLM）が、人間プレイヤーと同じ公開視点（ヘックス、配置、Fog of War）の盤面を、**必要な時だけ**PNGで受け取れるようにする。LLM自身の目視確認と、人間への途中経過の提示に使う。
2. 本編を邪魔しない任意のチュートリアルで、都市・経済（食料／民需品／電力）・軍事・優先順位（トリアージ）のつながりを、実際に1操作ずつ試せるようにする。

ゲームルール、数値、AIへ公開する情報の範囲は変えない。

### 1.2 変更範囲

| 領域 | v1.7.4の範囲 |
| --- | --- |
| Session CLI | 新コマンド`board-image`（12番目）。既存11コマンドの引数・出力・挙動は不変 |
| 盤面描画の共用 | Phaser・DOMに依存しない純粋な盤面Scene構築と共通描画定数を新設し、通常UIの盤面とPNGで共用する |
| PNG生成 | Node／ブラウザ共通の純TypeScriptラスタライザとPNG符号化（既存依存`fflate`のみ） |
| Portable配布 | 盤面アセットPNG・Manifest・`ASSETS_LICENSE.md`をPlayer ZIPへ同梱 |
| 通常UI | タイトルの「チュートリアル」、練習ゲーム、チュートリアル帯、Helpの「チュートリアルの要点」、初回ガイドへの1文追加 |
| 版・互換 | App 1.7.4。v1.7.3 Saveと公開Replayの継続読込（§3） |
| 文書 | README、PLAY_WITH_AI、現行仕様（完了後）、受入記録 |

### 1.3 維持する契約

- GameAction→GameEngine以外の状態変更経路を作らない。PNG生成とチュートリアル進行はGameState、RNG、Revision、Decision、Event、Saveを変更しない。
- AIの公開情報境界（現行仕様6.6、6.9、15）を維持する。PNGとその応答は公開Observationだけから作る。
- 通常UIの盤面の見た目・操作・性能を維持する（§4.6の共用化は見た目を変えない純粋な整理）。
- 既存の初回ガイド（`guide:v1`）、導入文、Help 12分類＋あらすじの構成を維持する。

### 1.4 対象外

- WebMCP、Live AI Viewer、AIリプレイ観戦画面へのPNG出力・描画変更。
- `play-turn`対話内の画像要求、`step`／EndTurnへの自動出力（§4.1）。
- 補給・視界・候補等の任意Overlay付きPNG、過去任意Revisionの画像、動画・連番出力。
- 練習ゲームの保存・再開、新シナリオ・新マップ、新ルール、Help本文の書き換え。

## 2. 作業規約

1. 着手前にAGENTS.md、現行仕様（5章、6.4〜6.9、14.1、15、18.14.4、18.15.16、18.22〜18.23）、本書、UI設計書、引継書、既存差分を読む。他の変更を巻き戻さない。
2. ユーザーが指示しない限りサブエージェントを使わない。
3. **UI・PNGの見た目・導線・文言はUI設計書を正とし、実装側で再設計しない。** 文言はキーと本文をそのまま使う。画面幅で収まらない、既存規則と衝突する等で実装できない場合は、実測値と案を添えて止まり、ユーザー経由でOpusへ戻す。UI設計書が許す範囲（余白・px値の微調整）を除き、導線・ステップ順・文言・PNG描画規則を変えない。
4. GameState、Observation、Save、Session、Artifactの形式変更が必要になった場合は実装を止めて報告する。本書はそれらを変更しない前提で確定している。
5. main・GitHub・公開サイトは変更しない。commit／push／CI起動／公開はユーザーの指示があるまで行わない。

## 3. 版・互換性（V）

| ID | 要件 |
| --- | --- |
| V-01 | App／Releaseを**1.7.4**へ更新する。`APP_VERSION`、package.json、package-lock.jsonのルート2箇所、タイトル表示、公開API情報、Artifact Manifest、Workflow名、日英の互換説明文、README、PLAY_WITH_AIを揃える。更新箇所の一覧は引継書§4 |
| V-02 | Rules／State／Config 21.0.0、Map ID、Save Format 28、Agent／Observation／Bridge 26.0.0、Artifact 25.0.0、Checkpoint／Session 22.0.0、Action 4.0.0／Summary 2.0.0、Query 1.7.0、AiSession 1.5.0、Play-turn 1.3.0、Balanced 15.0.0／Random 10.0.0、Session Store 1.0.0／Package 2.0.0は**変更しない**。互換性が変わらないため |
| V-03 | 新しい識別子`BOARD_IMAGE_RENDERER_VERSION = '1.0.0'`を`src/core/versions.ts`へ追加する。PNGの描画規則・符号化を変えたら上げる。既存版の更新ではない |
| V-04 | **v1.7.3の通常Save（Save28／Rules21）を移行なしでそのまま読み込む。** 現在の`mapDescriptor.appVersion === APP_VERSION`の完全一致を、Save28で許可するApp版の明示リスト`['1.7.3','1.7.4']`へ置き換える。読込時に`mapDescriptor`の`appVersion`・`build`を書き換えず、作成版の記録として保持する。他の検査（checksum、Config、Map、Descriptor、不変条件）は緩めない |
| V-05 | **自動保存キー`nowhere-left-to-hide:auto-save:v28:v173`を変更しない。** Save形式が同じため、キー名に`v173`が残ってもv1.7.4の正しい保存枠である。キーを変えると「続きから」が見えなくなる |
| V-06 | v1.7.1通常Saveの検証付き移行、v1.7.0以前の通常Saveの拒否、未知の将来版（例: 1.7.5）の拒否を維持する |
| V-07 | AIリプレイ観戦は、Schemaが現行と同一のv1.7.3およびv1.7.4の公開Artifact ZIPを受け付ける。現在の`m.appVersion===APP_VERSION`を同じ許可リストへ置き換える。v1.7.1以前・未知の将来版は従来どおり理由付きで拒否する |
| V-08 | 実行Replay（Action再実行による検証）はApp完全一致を維持する。Session／CheckpointはBuild単位の既存境界を維持し、v1.7.3 Buildで作ったSessionは従来どおり拒否する（新しい救済は作らない） |
| V-09 | 盤面アセットのCache BustingはApp版から自動で変わる。既存どおりとする |

## 4. 盤面PNG（BI）

### 4.1 方式の比較と採用

| 観点 | A: 専用コマンド`board-image`（採用） | B: ターン終了フラグ（例: EndTurn時に出力） | C: `play-turn`内の要求種別 |
| --- | --- | --- | --- |
| 要求時のみ | 呼んだ時だけ出力 | フラグ付きEndTurnのたびに出力。見ない画像も作る | 要求時のみ |
| 既存契約 | 既存コマンドは不変。追加のみ | Action Schema 4.0.0の厳密検証に余分なfieldが通らず、Schema変更が要る | Play-turn Protocolの改版（1.4.0）が要る |
| 失敗の隔離 | 読取専用の別処理。失敗してもターン・Saveに触れない | 状態変更のcommit経路に副作用が混ざる。requestId再送時の再出力の扱いも要る | 同じプロセス内。失敗応答の扱いが要る |
| 視点 | 現在／ターン開始を選べる | ターン開始だけ | 現在だけが自然 |
| 対話中の利用 | 対話中の`play-turn`と別プロセスで並行に使える（§4.5） | — | 同じプロセスで使える |

採用: **A**。B・Cは今回作らない。Cは利用実績を見て将来判断する（§10）。`step`、`play-turn`、`status`、`query`、`new`、`artifact`等の既存コマンドは画像を作らず、画像の情報も応答に加えない。

### 4.2 コマンド契約

```text
run-session.sh board-image --session=ID
  [--view=current|turn-start]          既定 current
  [--frame=full|area]                  既定 full
  [--center=Q,R] [--radius=N]          area のときだけ。center必須、radius 3..12、既定 8
  [--revision=N]                       任意。現在Revisionの照合。不一致は stale_revision
  [--out=PATH.png]                     任意。既定は下記
  [--root=DIR]                         既存と同じ
```

| ID | 要件 |
| --- | --- |
| BI-01 | `--view=current`は現在のcommit済み公開文書を描く。`--view=turn-start`は、Session履歴（分岐元の祖先を含む）で公開`turn`が現在値と等しくなった**最初の**公開文書を描く。Turn 1はRevision 0（分岐SessionはLineage上の該当文書）。終局後も読める |
| BI-02 | `--frame=full`は全マップ、`--frame=area`は`--center`からHex距離`--radius`以内のすべてのHexを完全に含む矩形を描く。centerはMap上のHexでなければ拒否する。centerがFog内でも可（公開画像の切り出しにすぎない） |
| BI-03 | 受け付ける引数は上記だけ。視点・陣営・Fog・診断に関わる引数（例: `--viewer`、`--side`、`--fog`、`--debug`、`--reveal`）は存在せず、未知の引数は`invalid_cli_argument`で拒否する。既存コマンド用の引数（`--input`、`--target`、`--cursor`等）を`board-image`に渡した場合も黙って無視せず拒否する |
| BI-04 | 既定の出力先はカレントディレクトリ基準の`output/board-images/<sessionId>/<sessionId>-r<sourceRevision>-<view>-<frame>[-q<Q>r<R>x<radius>].png`。Session保存領域（`--root`配下）には書かない |
| BI-05 | `--out`は`.png`で終わること。既存Queryの`--out`と同じ安全なPath検査（traversal・symlink）を使う。`.pending`へ書いてからrenameする。同じパスに**同一バイト**のファイルがあれば書かずに`reused: true`で返す。異なる内容があれば`output_exists`で拒否し、上書きしない |
| BI-06 | 標準出力は小さなJSON 1件だけ（UI設計書§2.3のキーに限定、目安2 KiB以下）。画像本体・Base64・Data URLを含めない。エラーは既存CLIと同じく`{ok:false,code,error}`をstderrへ出し、終了コード1 |
| BI-07 | 応答には画像の絶対パス、幅・高さ・バイト数・SHA-256、描画元のRevision／Turn／view／frame、Hex→pixelの座標変換、描画件数（公開されている数だけ）、描画器版、アセットのライセンス表記、アセット代替描画の警告を含める。Unit・施設等のIDは含めない |
| BI-08 | エラーコードは`invalid_cli_argument`、`session_not_found`等の既存コード、`stale_revision`、`output_exists`、`board_image_turn_start_unavailable`、`board_image_render_failed`、`board_image_write_failed`、`board_image_too_large`。文言はUI設計書§2.4 |
| BI-09 | `--help`の`commands`に`board-image`を末尾追加し、`boardImage`説明ブロックを加える。`query api`に`sessionBoardImage`（同内容）を加える。いずれも追加のみで、既存キーの値を変えない |

### 4.3 描画内容

| ID | 要件 |
| --- | --- |
| BI-10 | PNGは、**同じ公開状態を人間の通常盤面で「未選択・補給Overlay OFF・同じZoom」で見た時と同じ**Layer、Asset、図形Marker、Fogを描く。描画順は現行仕様5.6（Terrain→Road→Urban→Facility Base→Facility State→Fog→Obstacle→地上Unit→航空Unit→動的Overlay）。 |
| BI-11 | `full`は人間盤面のZoom 23/60（Hex半径11.5px、LOD表示）、`area`はZoom 1.0（Hex半径30px、PNGアセット表示）に相当する。LOD閾値0.75とLODの図形は人間盤面と共通 |
| BI-12 | 選択・移動候補・攻撃対象・経路・確認UI・補給Overlay・視界Overlay・建設候補・砲撃照準等の操作中表示は描かない |
| BI-13 | Phaser Textで描く文字ラベル（Unit名、HP・攻撃回数・人数等の数値、補給等の文言）は描かない。記号Marker（`⚡×`、`!`、`▲`、`▣`、Drone中心の`D`）は同じ位置にbitmap glyphで描く。HPバー等の図形は描く |
| BI-14 | PNG固有の要素はHeader帯（ASCII大文字・数字のみ）と座標Rulerだけ。日英の言語に依存しない。詳細はUI設計書§2.1 |
| BI-15 | 出力はRGB 8bit・非インターレースのPNG。チャンクは`IHDR`、`IDAT`、`IEND`だけとし、`tEXt`／`iTXt`／`zTXt`／`tIME`／`eXIf`等とIEND後の追加バイトを持たない |

### 4.4 公開境界

| ID | 要件 |
| --- | --- |
| BI-16 | 描画入力は、Sessionの公開文書（`SessionPublicDocument`）と公開Map payloadから作る`PublicBoardFrame`だけ。Private State、GameState、RNG、内部Event、非公開Configを読み込む経路を持たない（importも含め、型と依存で保証する） |
| BI-17 | 公開Observationにない情報を描かない。未発見Zombie、その位置・数・HP・Type、内部Target、Noise反応、Rejected Counter、未確保Survivorの人数、未所有施設の感染人数、将来乱数を、画素・寸法・バイト列・応答JSONのいずれからも推測できないこと。検証は§8 AT-BI-03（非公開情報だけを変えた状態でPNGバイト列と応答が完全一致） |
| BI-18 | 人間盤面の判定と公開Observationの判定が異なる箇所が見つかった場合、PNGは公開側に従う。人間盤面が公開Observationより多く示している差は、PNGへ非公開値を足して揃えない。差の内容を受入記録の「既知の差」へ記録し、ユーザーへ報告する（§10 D-05） |
| BI-19 | 応答の`drawn`件数は公開文書に存在して描いたものだけを数える。Fog内の推定や「非表示の敵がいる」ことを示す値を返さない |

### 4.5 非消費・不変・失敗の隔離

| ID | 要件 |
| --- | --- |
| BI-20 | `board-image`はターン・Decision・Revisionを消費せず、GameState、RNG、Event、requestId台帳、Checkpoint、Session Metrics、公開履歴を変更しない。成功時も失敗時もSession保存領域へ書き込まない（`recordDiagnostic`を呼ばない）。読取の排他は既存`query`と同じ短時間lockを使ってよく、その運用痕跡（lock履歴ディレクトリ）だけは不変比較の対象外とする |
| BI-21 | 画像を作ったSessionと作らないSessionで、同じ入力に対するその後の`step`／`play-turn`の結果、Decision hash chain、Artifactが一致する |
| BI-22 | 対話中の`play-turn`（play-turn lockを保持）と別プロセスで実行でき、互いに待たせたり失敗させたりしない。対話側の次のActionとEndTurnは通常どおり進む |
| BI-23 | 描画・符号化・書込のどこで失敗しても、`.pending`を消して部分ファイルを残さず、Sessionを変更せずにエラーを返す。続く`play-turn`／`step`は通常どおり動く |
| BI-24 | アセット単位の失敗（欠落、破損、未対応形式、hash不一致）は通常UIと同じく、そのアセットだけ既存の図形描画へ代替し、成功として`warnings`に`asset_fallback`と対象パスを返す |

### 4.6 共用アーキテクチャ

| ID | 要件 |
| --- | --- |
| BI-25 | Phaser・DOM・`import.meta.env`に依存しない純粋な共用モジュールを作り、Hex幾何（`HEX_SIZE`=30のpointy-top軸座標）、描画Layer順、Fogの色と透明度、Terrainの代替色、Unit・施設の描画寸法、施設上のUnitのOffsetとStack Offset、LOD閾値とLOD図形の定義、Unitの描画可否判定、Asset Registryと状態別Asset対応、動的Markerの表示条件を置く。`board.ts`の該当privateメソッド・定数はここへ移し、`board.ts`はそれをimportする |
| BI-26 | 共用の`buildBoardScene(source, view)`が、描くもの（Tile・Road・Urban・施設・Checkpoint・壁・Unitと各Asset・図形・Marker・Fog）を純粋なデータ（Scene）として返す。入力`source`は2つのAdapterから作る: 人間盤面用（GameState＋Core算出の視界・予測から、現行の人間盤面と同じ判定）と、公開用（`PublicBoardFrame`から）。 |
| BI-27 | 人間のPhaser盤面は、静的Layer・施設・壁・Unit・FogをSceneから描く。選択・操作候補・補給Overlay・文字ラベル等の操作用表示はPhaser側に残してよい。**移行の前後で人間盤面の見た目を変えない**（AT-BI-15） |
| BI-28 | PNGはSceneを純TypeScriptのラスタライザで画素へ描き、PNGへ符号化する。zlibは既存依存の`fflate`を使う。新しい実行時依存、ネイティブモジュール、ブラウザ、フォントファイルを追加しない |
| BI-29 | アセットPNGの復号は、既存アセットの形式（256×256、8bit RGBA、非インターレース）に限定してよい。それ以外は該当アセットの失敗としてBI-24に従う |
| BI-30 | AIリプレイ観戦・Live AI Viewerの`PublicBoardRenderer`は今回変更しない。公開用Adapterは将来そちらでも使える形にする |

### 4.7 決定性・配布・性能

| ID | 要件 |
| --- | --- |
| BI-31 | 同じBuild・同じ公開文書・同じ引数から、**Windows x64とLinux x64の同梱Nodeで同一バイトのPNG**を出す。描画計算は加減乗除・`Math.sqrt`・丸め（`Math.floor(x + 0.5)`等の固定規則）と定数表だけで行い、`Math.sin`／`cos`／`exp`／`log`／`pow`、日時、環境依存値、`Math.random()`を使わない。回転はBridge等の60°刻みだけで、定数表で行う |
| BI-32 | ネットワークなしで動く。外部URL・フォント・アセットを取得しない |
| BI-33 | Player ZIPに`assets/board/`（Registryが参照する全PNG、`ASSET_MANIFEST.md`）、生成時に作るSHA-256 Manifest、`ASSETS_LICENSE.md`を同梱する。`src`、開発用`node_modules`、fixture、build toolは引き続き同梱しない。CLIはPortableでは同梱ディレクトリ、checkout（`npm run session`／`session:dev`）では`public/assets/board/`を読む |
| BI-34 | 性能目標（CIランナー相当、プロセス起動から終了まで、10回）: `full`はp95 2.5秒以下、`area`（radius 12）はp95 4秒以下。追加のピークRSSは512 MiB以下。PNGは`full`4 MiB以下、`area`6 MiB以下。画素数の上限4,194,304、ファイル16 MiBを超える場合は`board_image_too_large`。目標未達は記録して報告し、黙って緩めない |
| BI-35 | Player ZIPの増分（目安3 MB）、展開後バイト数・ファイル数を証跡へ記録する |

### 4.8 文書

| ID | 要件 |
| --- | --- |
| BI-36 | PLAY_WITH_AIへUI設計書§2.5の節を追加する。画像は任意で、正確な値はJSON・Queryが正であること、使いどころ、画像のトークン費用、公開情報だけであること、ライセンスを書く |
| BI-37 | README（AI Session CLI、Portable）と現行仕様（完了後、§9）へ12コマンド目と同梱物を反映する |

## 5. チュートリアル（TU）

### 5.1 方式の比較と採用

| 観点 | A: 練習ゲーム（採用） | B: 本編の初回プレイ上に案内を重ねる |
| --- | --- | --- |
| 本編への影響 | 本編の保存・進行に触れない | 本編の最初のターンに操作を促す |
| 不可逆の損失 | 練習内だけ。本編で損失を強制しない | 労働者・電源・移動・ターン終了を本編で促すため、配慮しても損失の誘因になる |
| 1操作ずつ試す | 全操作を安全に試せる | 害のない操作に限られ、「電源を切ってみる」等が難しい |
| 実装 | 標準ルールの通常ゲーム＋保存の抑止＋案内帯 | 案内帯＋本編の状態に応じた分岐 |

採用: **A（練習ゲーム）**。練習ゲームは標準UNA Config・固定マップ・固定Seedで始まる普通のゲームで、ルールは本編と同じ。新しいGameState・Save項目・ルールを作らない。

### 5.2 導線

| ID | 要件 |
| --- | --- |
| TU-01 | タイトルに「チュートリアル」ボタンを追加する（UI設計書§3.2の位置）。押すと練習ゲームを開始する。導入文（UNA_INTRO）と初回ガイドは表示しない |
| TU-02 | 初回ガイド（`guide:v1`、本編の初回新規開始時に1回）へ、チュートリアルの場所を案内する1文を加える。表示条件・保存キー・ボタンは変えない |
| TU-03 | HelpにUI設計書§3.8の「チュートリアルの要点」ボタンを加える（タイトル・本編・練習のどのHelpからも開ける）。7手順の要点と、詳しいHelp分類名を読み取り専用で示す。Helpの12分類とあらすじは変えない |
| TU-04 | 練習中はいつでも: 現在の手順をスキップ、手順一覧から任意の手順へ移動（再確認）、ガイドを閉じて自由に練習、練習を終了してタイトルへ戻る、ができる |
| TU-05 | 全手順の後に完了カードを出し、「本編を始める」（シナリオ選択へ）、「練習を続ける」（ガイドなしで練習を継続）、「タイトルへ」を選べる |

### 5.3 手順

文言はUI設計書§3.5。完了条件は練習ゲーム内の受理されたGameAction、またはUI上の操作で判定する。

| # | 題 | 実際の操作 | 完了条件 | つながり（要旨） |
| --- | --- | --- | --- | --- |
| 1 | 州都と人口（都市） | 州都を選ぶ | 州都が選択された | 住民→民需品・労働者・部隊。上限超過は維持費と衛生に響く。人口は検問所から増える |
| 2 | 食料と労働者（経済） | 農場の労働者を変えて「配置を更新」 | `AssignWorkers`が受理された（増減どちらでも、どの生産施設でも可） | 労働者は都市住民から移る。食料が増え都市の民需品が減る |
| 3 | 電力と生産（ライフライン） | 農場の電力供給を「停止」→食料の見込みを確認→「稼働」へ戻す | 同じ施設で`SetPowerSupply`の停止と稼働がこの順に受理された | 電力→生産→食料・民需品→衛生 |
| 4 | 衛生と感染予測 | 内政を開き、予測の欄を開く | 内政で`forecast`欄が開いた状態になった（既に開いていた場合も含む） | 不足と過密が衛生ストレスと感染確率を上げる。感染人数は見込み |
| 5 | 部隊を動かす（軍事） | 部隊を選び「移動」→移動先→✓ | `Move`が受理された | 部隊は拠点の盾。部隊も食料を消費し、補給圏外では補充されない。見えない敵は表示されない |
| 6 | 優先順位（トリアージ） | 内政の「危機」を開いて先頭を読む | 内政で`crisis`欄が開いた状態になった（既に開いていた場合も含む） | 危機は重大度順。足りない時は先に対応するものと後回しを決める |
| 7 | ターンを終える | 「ターン終了」 | EndTurnが受理され、次のターンが表示された | 電力→生産→消費→衛生と感染→ゾンビの順に処理。結果は通知と重要イベント |

| ID | 要件 |
| --- | --- |
| TU-06 | 完了判定はControllerのUIイベントと受理結果だけを入力にする純粋なReducerで行う。関係のない操作は完了にしない。手順と無関係な操作も禁止しない |
| TU-07 | 「場所を表示」は対象Hexへ盤面を移動するだけで、選択・操作はしない。対象は1: 州都、2・3: 操作可能な所有農場のうち施設IDの安定順で最初（なければ操作可能な所有生産施設）、5: 合法Moveを持つ味方Unitのうち州都に最も近いもの（同距離はID順）、6: 危機の先頭項目に位置があればそこ。4・7は対象なし |
| TU-08 | 手順の前提が今の練習状態で満たせない場合（例: 操作できる施設がない）は、UI設計書の「実行できません」文言を出してスキップを促す。Reducerは止まらない |
| TU-09 | 言語切替で現在の手順と完了状況を保ち、表示だけ切り替える |

### 5.4 保存・状態の境界

| ID | 要件 |
| --- | --- |
| TU-10 | 練習ゲームは自動保存・手動保存・セーブコード・JSON出力・JSON読込を行わない。メニューの該当項目は無効化し、理由を表示する（UI設計書§3.3）。保存状態の点（未保存表示）は練習中は出さない |
| TU-11 | 練習の開始・進行・終了で、本編の自動保存枠のバイト列、「続きから」の可否、`guide:v1`の値、その他既存のlocalStorageキーを変更しない |
| TU-12 | チュートリアルの進行状態はController内のUI状態だけに置き、GameState、Save、Replay、Agent API、Browser Bridgeへ含めない。新しいlocalStorageキーも作らない |
| TU-13 | 練習中にページを再読込・終了した場合はタイトルへ戻り、練習は残らない。本編の保存はそのまま |
| TU-14 | 練習ゲームの開始条件: シナリオUNAの標準Config、`mapMode: fixed`、root Seed 1（map／gameplay Seedは省略）。TU-17の前提を満たさない場合に限り別Seedを選び、受入記録へ理由と値を残す（設計変更ではない） |
| TU-15 | 練習で勝敗が確定した場合は既存の結果画面を出し、見出しに「練習」を付ける。結果は保存しない |

### 5.5 開示・安全・重複の最小化

| ID | 要件 |
| --- | --- |
| TU-16 | チュートリアルは新しい情報を開示しない。見えない敵・非公開値・特殊Zombieの存在を示唆しない。敵の性能は既存Helpの範囲のままとし、チュートリアル独自の敵解説を作らない |
| TU-17 | 7手順はいずれも練習開始ターン（Turn 1）の状態から実行できること。自動テストで、練習開始状態から各手順の操作を順に適用して受理されることを確かめる（AT-TU-03） |
| TU-18 | チュートリアル文言にゲーム数値を書かない（数字を含めない）。値は既存UIが表示するその場の値を見てもらう。手順番号「2/7」等は生成表示で、文言には含めない |
| TU-19 | 各「つながり」は3文以内とし、ルールの詳細は既存Help分類への参照で示す。Helpの「チュートリアルの要点」は同じ文言を再利用し、新しい解説を増やさない |
| TU-20 | 架空のゲーム内指標（食料、民需品、電力、衛生ストレス、感染予測、危機等）だけを扱い、現実の医療・公衆衛生の手順や助言として読める表現を使わない。「トリアージ」はゲーム内の対応の優先順位を指す |

### 5.6 レイアウト・アクセシビリティ

| ID | 要件 |
| --- | --- |
| TU-21 | 390×844、360×740、1280×720の日英で、チュートリアル帯は盤面上部に重ねて表示し、盤面のレイアウト高を変えない。帯の高さは標準状態72 CSS px以下、詳細状態は`min(盤面高の45%, 240px)`以下（UI設計書§3.4）。文字11px以上、操作域44×44px以上、横はみ出しなし |
| TU-22 | 帯は補給トグル、Unit Action Menu、対象付近の✓／×確認UI、上部の重ね表示、Bottom Sheetの操作と重ならない。練習中はAction Menuと確認UIの配置上端を帯の下へ下げる。重ね表示やModalを開いている間、帯は小さなバッジへ縮む（UI設計書§3.4） |
| TU-23 | 手順の切替と完了は`aria-live="polite"`で通知し、フォーカスを奪わない。強調表示の点滅は`prefers-reduced-motion`で止める。色だけに頼らず「✓」等の文字を併用する |
| TU-24 | 現行仕様5.1の盤面比率・上部高さの合格条件は、練習中も（帯を重ね表示として）満たす |

### 5.7 第三者コメントの扱い

第三者のコメントは検討素材であり、新ルールの指示ではない。既存仕様と提案を分ける。

| コメントの要素 | 現行仕様での扱い | v1.7.4 |
| --- | --- | --- |
| 食料／民需品の供給不足 | 食料不足は飢餓蓄積と民間人口の死亡、食料・民需品不足は衛生ストレス経由で感染確率に作用する（現行仕様10.8、18.13.5） | 手順2〜4で既存表示を使って体験させる |
| ユニットHP喪失 | 物資不足で部隊HPは減らない。部隊は補給圏外で回復しない、軍需不足で攻撃・射程が下がる、燃料0で緊急移動になる | 新ルールは作らない。手順5で「補給圏外では補充されない」ことだけ触れる。§10 D-01 |
| ゲーム内免疫指標 | 存在しない。最も近いのは衛生ストレス（0..1）で、直接感染への免疫ではない（18.13.5） | 新しい指標は作らない。§10 D-01 |
| 都市／経済／軍事／トリアージの説明 | 各要素は既存。トリアージという名のルールはない | 手順1〜7。トリアージは危機一覧の優先順位として扱う |
| 強敵の情報は初接触や研究で段階開示 | 研究要素はない。Helpは全Unitの基礎性能をConfigから表示する（5.5）。未発見の敵は表示しない | 開示規則を変えない。§10 D-02 |
| 公衆衛生・推定感染とライフライン維持 | 電力→生産→物資→衛生ストレス→感染確率、住宅停電の追加維持費、Forecastの期待人数（18.13.13） | 手順3〜4 |

## 6. 不変条件

1. `board-image`とチュートリアルの有無で、同じ操作列に対するCore State、RNG、Event、Decision hash chain、Save、Artifactは一致する。
2. PNG・応答は、同じ公開文書と引数に対して決定的で、非公開情報を変えても変わらない。
3. 人間盤面の見た目はv1.7.3と同じ（共用化による差はない）。
4. 練習ゲームは本編の保存と既存localStorageに書かない。
5. 既存11コマンド、WebMCP 9 Tool、Browser Bridge、Replay観戦の契約は不変（V-07の許可リスト拡張を除く）。

## 7. 実装フェーズ

| Phase | 内容 | 完了条件 |
| --- | --- | --- |
| P0 | 文書整理（引継書§2）、v1.7.3でのSave／公開Artifact fixture生成 | fixtureと生成元commitの記録 |
| P1 | 版更新・互換（V-01〜V-09） | AT-V-01〜05 |
| P2 | 共用Scene・純粋モジュール抽出、Phaser盤面の移行 | AT-BI-02、AT-BI-15、既存盤面試験 |
| P3 | ラスタライザ・PNG codec・`board-image`コマンド | AT-BI-01、03〜14 |
| P4 | Portable同梱・決定性・性能 | AT-BI-P1〜P5 |
| P5 | 練習ゲーム・チュートリアル帯・Help・タイトル | AT-TU-01〜07、AT-TU-B1〜B4 |
| P6 | 文書（README、PLAY_WITH_AI）、全体回帰、受入記録、現行仕様への反映（§9） | §8.5 |

P2は人間盤面に触れるため、P3より先に人間盤面の見た目不変（AT-BI-15）を確立する。

## 8. 受入テスト

結果は`validation/v174-acceptance.md`に、実行範囲・結果・失敗・skip・未実施とその理由を区別して記録する。バグ修正を伴った場合は修正前の失敗と修正後の成功を残す。恒真のassert、期待値の都合合わせ、検証対象のモックを禁止する。

### 8.1 版・互換（自動）

| ID | 内容 |
| --- | --- |
| AT-V-01 | `APP_VERSION`、package／lock、タイトル表示、`getApiInfo().appVersion`、Artifact Manifest、新規Mapの`mapDescriptor.appVersion`が1.7.4 |
| AT-V-02 | `src/core/versions.ts`のApp以外の全定数がv1.7.3と同値（スナップショット比較）。`BOARD_IMAGE_RENDERER_VERSION`が追加されている |
| AT-V-03 | v1.7.3のコードで作った本物の通常Save（途中・勝利・敗北、自動保存・セーブコード・JSONの各形式）がv1.7.4で移行なしに読み込め、`mapDescriptor`が元のまま、続けてEndTurnでき、保存先キーが`v28:v173`のまま。v1.7.1の移行、v1.7.0以前の拒否、`appVersion: 1.7.5`の改変Saveの拒否も確かめる |
| AT-V-04 | v1.7.3のコードで作った公開Artifact ZIPを観戦画面のReaderで開け、先頭・中間・終局へseekできる。v1.7.1以前と未知の将来版は理由付きで拒否。実行ReplayはApp不一致を従来どおり拒否 |
| AT-V-05 | v1.7.3 Buildで作ったSession／Checkpointは従来どおりBuild不一致で状態不変のまま拒否 |

### 8.2 盤面PNG（自動）

| ID | 内容 |
| --- | --- |
| AT-BI-01 | 引数: 正常の組合せ、各不正（view・frame・center欠落／範囲外／非整数、radius 2・13、area以外でのcenter／radius、`.png`以外のout、他コマンド用引数、`--viewer`・`--fog=off`・`--debug`等）が`invalid_cli_argument`。拒否時にファイルを作らずSession不変 |
| AT-BI-02 | **人間視点との同条件比較（Scene）**: fixture F1〜F6（§8.4）で、人間盤面Adapterから作ったSceneと公開Adapterから作ったSceneが、文字ラベルを除く全Layerで一致する。差があればBI-18に従い「既知の差」として列挙し、許可リストに理由付きで載せたもの以外は失敗とする |
| AT-BI-03 | **非公開情報の負例**: F2・F3から、非公開情報だけを変えた状態（未発見Zombieの追加・削除・移動・HP・Type、内部Target、RNG状態、Rejected Counter、未確保Survivor人数、未所有施設の感染人数、Noise状態）を作り、公開Observationが変わらないこと（前提）と、PNGバイト列と応答JSONが完全一致することを確かめる。陽性対照として、Zombieを可視Hexへ置くとPNGが変わることも確かめる |
| AT-BI-04 | PNG構造: チャンクがIHDR／IDAT／IENDだけ、RGB 8bit、IEND後のバイトなし、復号でき、寸法とSHA-256が応答と一致 |
| AT-BI-05 | 決定性: 同じ入力で同一プロセス2回・別プロセスで同一バイト |
| AT-BI-06 | 不変: 成功時と各失敗時の前後で、Session保存領域の全ファイルの内容hash（lock履歴ディレクトリを除く）、Revision、Decision、trace head、commit hash、requestId台帳、Checkpoint一覧、Session Metricsが同一 |
| AT-BI-07 | 同じSeed・同じ操作列の2 Sessionで、一方だけ各ターンで`board-image`を呼んでも、Decision hash chainとArtifact（Build ID等の同一条件下）が一致 |
| AT-BI-08 | 失敗の隔離: 書込失敗（EACCES／ENOSPC相当を依存注入）、描画例外、アセット欠落・CRC破損・インターレースPNGで、それぞれ期待どおりエラーまたは`asset_fallback`。部分ファイルなし、Session不変、続く`play-turn`と`step`が成功 |
| AT-BI-09 | turn-start: Turn 1（Revision 0）、複数EndTurn後、拒否されたEndTurnを含む履歴、終局後、分岐Session（分岐後にEndTurnあり／なし）で、描画元Revisionが§BI-01の定義どおり |
| AT-BI-10 | 並行: 対話`play-turn`を開いたまま別プロセスで`board-image`が成功し、対話側がその後Actionと EndTurnを完了する。対話途中の`current`画像は、同じRevisionを後から描いた画像と同一バイト |
| AT-BI-11 | 出力先: traversal／symlinkの拒否、同一内容の`reused: true`、異なる内容の`output_exists`、既定パスの形式 |
| AT-BI-12 | 応答JSONのキーがUI設計書§2.3の集合と一致し、IDを含まず、2 KiB以下。`drawn`件数が公開文書と一致 |
| AT-BI-13 | 既存契約: `--help`と`query api`は追加のみで既存キーの値が不変。既存11コマンドの代表応答が不変 |
| AT-BI-14 | 通常の`new`／`status`／`step`／`play-turn`／`query`／`artifact`の実行で、画像ファイルが作られず描画モジュールも呼ばれない |

### 8.3 盤面PNG（ブラウザ・配布）

| ID | 内容 |
| --- | --- |
| AT-BI-15 | **人間盤面の見た目不変**: P2着手前に、F1〜F3を390×844と1280×720、Zoom fit・23/60・1.0で人間盤面を撮影し、移行後に同条件で撮影して比較する。画素差は描画の非決定性（WebGL）による許容内とし、許容値と差分画像を記録する。加えて開発用の描画一覧hook（Production Buildに含めない）でPhaserが描いた内容がSceneと一致することを確かめる |
| AT-BI-16 | **人間視点との同条件比較（画像）**: F1〜F3で、人間盤面（未選択・補給OFF・`full`／`area`相当のZoomと中心）のスクリーンショットとPNGを並べた比較画像を`validation/v174-board-*.png`へ保存し、Hex・配置・Fogの一致を目視確認した結果を記録する |
| AT-BI-P1 | Windows x64とLinux x64のPlayer ZIPを組み立て、同梱Nodeだけで、Seed 1と7について`full`／`area`（州都中心）×`current`／`turn-start`（Turn 1と3ターン後）のPNGを出し、SHA-256がWindows・Linux・checkoutで一致 |
| AT-BI-P2 | ネットワークなし: Linuxはネットワーク名前空間なし（`unshare -rn`または`docker --network none`）で成功。加えて全プラットフォームで、`fetch`・`net`・`http(s)`・`dns`を例外化した状態のNode試験で成功 |
| AT-BI-P3 | 性能: BI-34の各値を10回計測し、中央値・p95・ピークRSS・PNGバイト数を記録 |
| AT-BI-P4 | 同梱物: `assets/board/`の全PNG、Manifest、`ASSETS_LICENSE.md`があり、`src`・開発用`node_modules`がない。ZIP増分を記録 |
| AT-BI-P5 | 既存Portable smoke（全コマンド、Seed 1／7の終局、Artifact／Replay一致）が引き続き成功 |

Linux環境がローカルで使えない場合、AT-BI-P1・P2のLinux側は「未実施（理由）」と記録し、成功扱いにしない。CIでの実施はユーザーの承認後とする。

### 8.4 fixture

| ID | 状態 |
| --- | --- |
| F1 | fixed、Seed 1、Revision 0 |
| F2 | fixed、Seed 1、3ターン進行後。Fog、可視・不可視Zombie |
| F3 | random、Seed 7、中盤。Active／Standby／Remnant／Ruined Checkpoint、可視・不可視の有刺鉄線、感染した所有施設、未所有施設、陥落施設 |
| F4 | 飛行中ヘリ（搭乗あり）、着陸ヘリ、展開砲兵、IFV、軍用ドローン有効 |
| F5 | Horde予告中（方向あり）、可視Horde Zombie（periodic・final）、Spawn Reserve |
| F6 | 電力不足予測（`⚡×`と`!`）、および終局（勝利または敗北）文書 |

Headless Engineと決定的な操作列で生成し、Seed・操作列・State hashを記録する。

### 8.5 チュートリアル

| ID | 内容 |
| --- | --- |
| AT-TU-01 | Reducer: 各手順が指定のイベントだけで完了し、無関係なイベントでは完了しない。スキップ、手順一覧からの移動、ガイドを閉じる、再開、言語切替での状態保持 |
| AT-TU-02 | 練習の隔離: 練習開始前後・EndTurn後・終了後で、本編の自動保存枠のバイト列、`hasSave()`、`guide:v1`、全localStorageキー集合が不変。保存系メニューが無効で理由を表示 |
| AT-TU-03 | 前提: 練習開始状態（TU-14）から、手順1〜7の代表操作を実Controller（または同じCore経路）で順に行い、各GameActionが受理される |
| AT-TU-04 | 文言: 日英の全キーが存在し、チュートリアル文言に数字（ASCII・全角）を含まず、長さがUI設計書§3.5の上限内 |
| AT-TU-05 | 初回ガイドに1文が加わり、表示条件・キーは不変 |
| AT-TU-06 | 本編（練習でない新規開始・続きから）では帯・練習表示が出ず、自動保存が従来どおり |
| AT-TU-07 | チュートリアル状態がGameState・Save・Agent Observation・Bridgeに現れない |
| AT-TU-B1 | 390×844、360×740、1280×720の日英で、各手順・完了カード・バッジ状態について、帯の高さ、文字サイズ、操作域、横はみ出し、補給トグル・Action Menu・確認UI・重ね表示との非重なり、盤面比率（5.1）を計測 |
| AT-TU-B2 | 日英で全手順を実際のタップで完了。スキップ経路、ガイドを閉じる、手順一覧から戻る、言語切替、終了確認、完了カードの3ボタン、練習中の再読込でタイトルに戻り本編の保存が不変 |
| AT-TU-B3 | `aria-live`通知、フォーカス非奪取、Escapeで詳細を閉じる、reduced-motionで点滅なし |
| AT-TU-B4 | タイトル画面が360×740で横はみ出しなく、全ボタンが44px以上 |

### 8.6 回帰と仕上げ

- 横断変更（版、Phaser盤面、Session CLI、Portable）を含むため、最後に全体回帰を1回行う: `npm run typecheck`、`npm test`（従来どおり長時間専用ファイルの扱いは過去の受入記録の方針に従い、除外する場合は明記）、`npm run build`、`npm run test:browser-bridge`、Portable smoke。
- 同じ差分で成功済みの全体回帰を根拠なく繰り返さない。

## 9. 文書配置と完了後の反映

- 本書、UI設計書を`Doc/`直下に置く。引継書と受入記録は`validation/`に置く。
- 実装・検証完了後、現行仕様を更新する: ヘッダ（v1.7.4、基準日）、2.1（盤面PNG・チュートリアル）、5.0／5.5（タイトル、チュートリアル、Help）、6.5・15・18.15.16（App 1.7.4、Save28のApp許可リスト、自動保存キー不変、観戦の許可リスト、`BOARD_IMAGE_RENDERER_VERSION`）、14.1（12コマンド、`board-image`、Player Portableの同梱物。14.1内の「Play Turn Protocolは1.2.0」の記述は実装値1.3.0へ訂正）、新節18.24（v1.7.4の詳細と検証範囲・未確認事項）。
- 反映後、本書・UI設計書と現行仕様の整合を確認する。本書とUI設計書は次の更新まで比較用に`Doc/`へ残す。

## 10. 判断事項（今回の実装に含めない・GOを止めない）

| ID | 事項 | 推奨 | 選択肢 |
| --- | --- | --- | --- |
| D-01 | 物資不足による部隊HP喪失と「免疫指標」（第三者案） | 採用しない（現行の飢餓・衛生ストレス・補給の仕組みで足りる） | a) 採用しない ／ b) 将来のRules改版で検討（Rules／State／Save更新とバランス検証が必要） |
| D-02 | 強敵情報の初接触・研究による段階開示（第三者案） | 採用しない。現行Helpは全性能を開示しており、AIの公開ルールとも整合している | a) 採用しない ／ b) 初接触で記録される「図鑑」をUIだけで追加（Helpの扱いの再設計が必要） ／ c) 研究要素を新ルールとして追加 |
| D-03 | `play-turn`内の画像要求（Protocol 1.4.0） | v1.7.4のLLM利用状況を見てから | a) 追加しない ／ b) 追加する |
| D-04 | PNGの任意Overlay（補給・視界） | 要望が出てから | a) 追加しない ／ b) `--overlay=supply`等を追加 |
| D-05 | 同条件比較で人間盤面が公開情報より多く示す差が見つかった場合（例: 未所有施設の感染Overlay） | 見つかった時点でユーザーへ報告し、個別に判断 | a) 人間盤面を公開判定へ揃える ／ b) 公開情報として仕様化しObservationへ加える（Schema改版） ／ c) 差を仕様として残す |
| D-06 | Replay・Live観戦の描画を共用Sceneへ統一 | 将来 | a) 現状維持 ／ b) 統一 |
| D-07 | 練習ゲームの保存・再開 | 不要 | a) 不要 ／ b) 別保存枠で追加 |

## 11. 本書作成時の確認範囲

2026-12-13、作業ツリー`plastichyena/nlth-board-png-tutorial-20261213`（基点69178c4、clean）で、AGENTS.md、現行仕様（1〜6章、10.1〜10.8、14〜16章、18.13.5、18.13.13、18.14.4、18.15.16、18.19、18.21〜18.23）、`src/core/versions.ts`、`src/session/session-cli.ts`・`service.ts`（lockとquery経路）、`src/ui/board.ts`（描画・幾何・LOD）、`src/ui/publicBoard.ts`、`src/ui/boardAssets.ts`、`src/core/public-entities.ts`、`src/replay/view.ts`・`package.ts`、`src/persistence/save.ts`、`src/ui/controller.ts`（タイトル・初回ガイド・Help・内政）、`src/ui/i18n.ts`、`scripts/build-portable.mjs`・`assemble-portable.mjs`、`ASSETS_LICENSE.md`、`public/assets/board/`（54ファイル、全て256×256 RGBA 8bit、計2.9 MB）を読んだ。node_modulesがなく、コードの実行・試験はしていない。ここに書いた既存挙動の記述は読んだコードに基づく。
