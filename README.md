# Nowhere Left to Hide

v1.7.4は、外部AI向けの盤面PNG出力（`board-image`）と、本編の保存に影響しない練習用チュートリアルを追加します。ルール・保存形式・各APIの版は変わらず、v1.7.3の保存データと公開リプレイをそのまま読み込めます。

v1.7.3は未公開v1.7.2の終局スコアとセキュリティ更新を統合します。健康人口、健全な初期施設、初期部隊の人員維持を評価し、勝利は正・敗北は負、過密は参考表示のみです。v1.7.1通常Saveは検証付き移行、旧終了結果は未計測として保持します。Vite・source-map-jsの修正版、portableのNode最低版チェック、lockの不整合修復を含みます。[v1.7.3受入記録](validation/v173-final-acceptance.md) と [評価・更新計画](<Doc/Nowhere Left to Hide PoC v1.7.3 セキュリティ更新計画.md>) に成立条件・ローカル試験・未検証範囲を記録します。元の [v1.7.2検証記録](validation/v172-acceptance.md) は履歴として保持します。

v1.5.2で行ったPC Chromeの比較証跡は[`v152-performance-evidence.json`](src/testing/fixtures/v152-performance-evidence.json)、AI CLIは[`play-turn-performance-evidence.json`](src/session/play-turn-performance-evidence.json)に記録しています。390×844の同一Saveで、序盤の選択中央値は849→98ms、Turn 51の移動先確認は4,146→108ms、ターン終了操作全体は6,881→987msでした。Core単体のTurn 51は683→372msで、旧新版144回のStepResult hashが一致しています。ブラウザ値には自動操作と描画待ちが含まれ、SOG05の実測値ではありません。パン・ピンチ・人口スライダーは概ね横ばいで、選択・プレビュー・確定・資源／シート表示が主に改善しました。

v1.5.2のAI CLI測定では、同一30手は起動30→10回、約92→49秒でした。一方、10ターン比較のpeak exit RSSは旧経路144.6MBに対して対話156.9MB／有限計画174.9MBでした。観測範囲では大きなターン間累積増加はありませんが、ピーク削減や他アプリとの併用時のメモリ不足解消を保証しません。入力・出力・履歴保持の上限と測定条件は証跡を参照してください。

v1.5.3の固定fixture測定は[`v153-performance-evidence.json`](src/testing/fixtures/v153-performance-evidence.json)に記録しています。Gas連鎖、基地迎撃、Zombie Phase、編成予測を各5回測定したPCの参照値であり、旧版との速度比較やSOG05実機の改善を示すものではありません。

v1.5.2の再現用Core比較は`npx vite-node --script src/testing/v152-core-validation.ts --baseline=<v1.5.1 checkout>`で検証済みの序盤・Turn 20／50／51 fixtureを生成します。`v152-agent-comparison.ts`、`v152-endturn-benchmark.ts`は同じfixtureを再利用します。`v152-capacity-benchmark.ts`は追加APIの算定時間・応答bytesを測ります。`python scripts/prepare-browser-fixtures.py`はPlaywright CLI用の式を生成します。隔離したテストブラウザを使ってください（そのプロファイルの共通保存枠をfixtureで置換します）。`scripts/browser-supplement-performance.js`は人口スライダーと到達したTurn 4の攻撃確認用です。

モバイル縦画面を基準にした、ターン制ゾンビ・ヘックス戦略ゲームのPoCです。限られた人口・部隊・物資で施設と生産力を広げながら、予告されたHordeに備えます。

公開ページ（GitHub Pages）: <https://plastichyena.github.io/nowherelefttohide/>

ブラウザAgent向けAPI説明: <https://plastichyena.github.io/nowherelefttohide/agent-api.html>

## PoCの範囲

- 51×51ヘックスのランダム／固定モード、Army BaseとAir Baseを含む28恒久施設、東西南北の道路支線とHorde入口、外周2列392 HexのHorde Spawn Reserve
- Plain／Forest／Mountain／Waterと連続した川・湖、重み付き移動、Urban／Forest防御、共通VisibilityとFog of War
- 州都、地方都市、農場、工場、製油所、発電所の確保・稼働・感染・陥落・復旧
- Police Movement 15／Soldier Movement 10／Riot Police Movement 10、機種別Fuel、Fuel 0 Emergency Movement、Unit別携行軍需品、補給、迎撃、攻撃、反撃、待機、自然回復
- 食料・民需品・軍需品・燃料・電力Capacityの生産と不足処理
- Fuel不要のWind Power Plant、Supply内に建設できるSimple Farm／Civilian Drone Base／Temporary Housing／Wind Power Plant／Relief Supply Center
- Fuel／電力、Single Point of Failure、確定経済敗北、Checkpoint供給効果、Queue PressureのForecast
- 所在地を持つ都市住民・生産施設労働者、都市間移住、都市過密
- 検問所、避難民の到着・審査・Turn Away、waiting / screening / approved、潜伏感染、拒絶由来Horde増援
- 道路方面ごとの独立到着予定、複数Checkpoint Post、Active / Standby / Dormant、Automatic Fallback
- 州都を起点とし稼働中検問所までの距離で広がる方面別供給範囲、セクター境界、供給外Actionの理由表示
- Seed付き乱数によるゾンビAI、避難民、感染、Hordeの再現
- 戦闘地点・Horde移動地点から通常系Zombieを誘引する共通Noise Pulseと、Horde／人口Targetとの優先順位
- Recruit／Regular／Veteran熟練度、Attack Charge、Recon Team／Special Forces／Field Artillery／Multipurpose Helicopter／IFV、Riot Police／Riot Zombie／Hunter Zombie／Gas Zombie／Screamer Zombie／Pack Zombie、Army Base迎撃、特殊Zombie混成を含む固定Multi-direction Wave（Turn 10 / 20 / 35 / 50 / 70）
- 公開ObservationのCrisis Summary／EndTurn Risk、AI Portable Session応答のState Delta
- Core生成の全道路Checkpoint候補と、Human／Agent共通の利用不能理由
- 自動保存、セーブコード、JSON保存・復元
- 日本語（デフォルト）/英語切り替え、初回ガイド、常設ヘルプ、終了統計
- ブラウザJavaScriptから利用できる、通常UI・保存領域と分離したDeveloper / Browser Bridge
- 公開Observationだけで動くBalanced Agent、同一Seed比較、Metrics、Replay／Failure Artifactを持つBatch CLI
- 1 Turnを同じNodeプロセスで対話できる`play-turn`、単発・復旧用の10コマンド、Active Session、Public Decision Log、履歴Checkpoint、分岐Session、Compact応答と詳細query

ゲームルールの正本は [`Doc/Nowhere Left to Hide PoC 現行仕様.md`](Doc/Nowhere%20Left%20to%20Hide%20PoC%20現行仕様.md) です。v1.7.4の盤面PNG・チュートリアルと検証範囲は現行仕様18.24を参照してください。v1.7.3の変更規則と検証範囲は現行仕様18.22〜18.23と[受入記録](validation/v173-final-acceptance.md)に記録しています。v1.7.1の実績・後続確認は18.21に履歴として保持しています。過去版の実測値はその版の記録であり、現行版の性能・検証成功を示しません。READMEや変更記録が正本と矛盾する場合は現行仕様を優先します。

## v1.5.5 公開検証（履歴）

この節はv1.5.5当時の記録です。現在の公開先のCommitや現行版の検証結果は示しません。

感染連鎖による施設陥落の二重処理を修正した公開Pagesは `5b6325d` です。[CIとPages公開](https://github.com/plastichyena/nowherelefttohide/actions/runs/34291663498) は672テスト成功・11件Skip、Balanced Seed 1～30、通常1,000判断を含め完了しました。[Linux/Windows AI Portable](https://github.com/plastichyena/nowherelefttohide/actions/runs/34300922082) は `95f1c14` で両方成功し、Bundled NodeでSeed 1/7の終局・Artifact・Replayを確認しています。公開Pagesでも不具合のSeed 3 Action列、通常UIのターン進行、autosaveと390×844表示を再確認しました。

[最終Release Validation](https://github.com/plastichyena/nowherelefttohide/actions/runs/34296947610) は成功しました。Random／Balanced各100 Seedの全200ゲームとReplayが一致し、技術的失敗と上限到達は0件です。物理512 MiB超のPackage・ZIPについても読込、Replay、シーク、中止を確認しました。[追補検証記録](src/testing/fixtures/v155-validation-followup.json) に元Run・Commit・実測値を保存しています。Balancedの最大到達はTurn 25、Final Horde到達は0/100であり、このBatchによる最終波の実戦検証はありません。以前の[公開時検証記録](src/testing/fixtures/v155-release-validation.json)は当時の記録として保持します。

## ローカルで起動する

Node.js 26.15.1 を推奨します（CI・配布ビルドの固定版は `.node-version`）。[2026年12月のセキュリティ更新](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)を適用した 22.24.0、24.24.0、26.15.1 以降を各メジャー内で許可します。26系には[JSON.parseの追加修正](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability)を適用した26.15.1以上が必要です。

```bash
npm ci
npm run dev
```

表示されたlocalhostのURLをPC Chromeで開いてください。同じ信頼できるLANのスマートフォンで確認する場合だけ `npm run dev -- --host 0.0.0.0` を明示し、縦向きで表示します。

本番ビルドと確認用サーバー:

```bash
npm run build
npm run preview
```

## Browser Agent Bridge

ゲームページでは、追加設定やクエリパラメータなしで `window.NLTH` を利用できます。APIの説明ページは [Agent API](https://plastichyena.github.io/nowherelefttohide/agent-api.html) です。Bridgeは通常UIとは別のインメモリセッションで動作し、自動保存・`localStorage`・セーブコードへアクセスしません。

最小プロンプト例:

```text
Open https://plastichyena.github.io/nowherelefttohide/ and use the documented window.NLTH browser bridge. Read getApiInfo(), reset with seed 1, then repeatedly inspect getObservation() and getLegalActions(), submit exactly one legal action per step(), and continue until Game Over. Finally report getResult() and getRunArtifact().
```

公開APIは `getApiInfo`、`reset`、`getObservation`、`getLegalActions`、`step`、`isGameOver`、`getResult`、`getRunArtifact`、`getArtifactPage` です。`getApiInfo()` はVersion、公開メソッド、Fair Play境界、回復・感染・射程・検問所方針・Checkpoint候補Schema／Reason Code・生産/電力の静的ルールを返します。`getRunArtifact()` は既存の完全互換の公開Artifactを返します。大きな履歴は読み取り専用の `getArtifactPage({ target, offset?, pageSize?, expectedRevision? })` で、`manifest`、`observations`、`actions`、`events`、`invalid-attempts`を既定100件・最大500件ずつ取得できます。応答はRevision、件数、総数、続き、次Offset、item列を含み、State変更後の古いRevisionは状態不変で拒否します。`getState`、`LoadSnapshot`、保存操作、ファイル操作、ネットワークアクセス、Batch実行は公開しません。

Human UIとAgentは同じCore Visibility／Crisis Summary／EndTurn Riskを使い、Checkpointの新設・移設には対象地点と州都側からの幹線道路全区間の現在視界が必要です。Hidden Zombieは候補や実行を妨害せず、可視Zombieだけが妨害理由になります。Ground VisionはForest／Mountainで遮蔽され、Civilian Drone BaseのAerial Visionは遮蔽を無視します。ObservationはGround／Aerial種別と最新50件の重要Site Eventを返します。初期ZombieはSeedで位置が決まるNormal 40体、Hunter 4体、Gas 4体、Screamer 2体の合計50体です。全初期Zombieは選択されたArmy BaseとAir BaseのZombie視界外です。Police Zombie／Soldier Zombie／Riot Zombie／Hunter Zombie／Gas Zombie／Screamer Zombieを含む敵は可視時だけ公開します。拒絶Counter、Screamerの内部Radius、未確定の増援数は非公開です。Wave開始後は基礎人数・Bonus込み確定人数・出現済み人数・Pending人数を公開します。Human Unitの熟練度、Attack Charge、Hordeのvariant slot数と抽選候補も公開Observationへ含まれますが、未確定の抽選結果、Hidden Enemyの反応数・ID・Target・非可視Spawn位置は公開しません。

## Agent Simulation CLI

Random／Balancedは共通RunnerとAgentGameを使います。BalancedはGameStateを参照せず、公開Observationと合法手だけから完全に決定的なActionを選びます。

```bash
npx --no-install vite-node --script src/agent/sim-cli.ts --agent=balanced --games=100 --seed=1 --summary-only --out=output/simulations/balanced-run
npx --no-install vite-node --script src/agent/sim-cli.ts --agent=random,balanced --seeds=1,2,3 --summary-only --out=output/simulations/comparison
```

出力先には正本`run.json`、固定列UTF-8の`games.csv`を生成します。既定では成功・敗北・技術的失敗を含むゲーム単位Artifactも生成し、ローカル／CIの完全Artifactだけは`verificationEvents`へMixed Hordeの内部Group・Type別生成数・Unit所属を保持してReplayで内部Event列まで照合します。100ゲーム以上の集計検証では`--summary-only`により指標・成否・比較を`run.json`／`games.csv`へ残しつつ、巨大な完全Replayだけを省略できます。Browser Bridgeの`getRunArtifact()`には内部情報を含めません。既存の非空出力先は既定で上書きしません。上書きする場合だけ`--overwrite`を明示してください。ゲーム内敗北は正常完遂であり、技術的失敗が1件でもある場合だけExit Codeが非0になります。

## AI Session CLI

Session CLIは、外部AIが同じゲームを安全に続けるための永続入口です。通常は`play-turn`を1 Turnにつき1回起動し、行単位JSONで結果を読んでから次のActionを決めます。対話接続を保持できない環境では、有限のAction計画を同じ入口へ渡せます。途中の新しい敵、移動中断、想定外の損害、危機の発生・悪化、拒否、Game Overでは残りを停止して再判断します。通常のSave Format 28とは分離したSessionディレクトリに、Actionごとに更新するActive状態、圧縮・分割された損失なしの公開履歴、既定5完了Turnごとの履歴Checkpointを保存します。Compact応答と`query`は公開情報だけを返し、Private Checkpoint内の完全GameState、RNG、Rejected CounterなどのHidden情報は再開専用です。

ローカルリポジトリでは次のように実行します。

```bash
npm run session -- new --session-id=my-game --seed=1
npm run session -- status --session=my-game
npm run session -- board-image --session=my-game
printf '%s\n' '{"action":{"type":"EndTurn"},"decisionSummary":"No higher-priority legal action remains.","expectedRevision":0}' | npm run session -- step --session=my-game
npm run session -- save-checkpoint --session=my-game
npm run session -- list-checkpoints --session=my-game
npm run session -- load-checkpoint --session=my-game --checkpoint=PASTE_RETURNED_CHECKPOINT_ID --new-session-id=my-branch
npm run session -- query --session=my-branch --target=legal-actions --page-size=100
npm run session -- artifact --session=my-branch --out=my-branch.nlth-artifact
```

`play-turn`が標準入口で、`new`、`status`、`step`、`preview`、`preview-batch`、`save-checkpoint`、`list-checkpoints`、`load-checkpoint`、`query`、`artifact`の10コマンドは互換・復旧用に維持します。`status`が同じSession IDのActive復帰入口で、`load-checkpoint`は親を巻き戻さず必ず別IDの分岐Sessionを作ります。`step`はJSONの`action`を必須とし、1～500 Unicode code pointの公開`decisionSummary`を任意で受け付け、任意の`expectedRevision`が不一致ならAction適用・Decision採番前に`stale_revision`で拒否します。不正Actionも状態とRNGを変えず理由付きDecisionとして記録します。`query`はRevisionに結び付き、標準100件・最大500件のPageで`api`、`context-handoff`、`map`、`units`、`enemies`、`facilities`、`checkpoints`、`branches`、`construction`、`legal-actions`、`production-candidates`、`attack-candidates`、`population-transfers`、`worker-assignments`、`strategic-map`、`route`、`forecast`、`history`、`full-snapshot`を取得します。target別のfilterと応答形式は`api.queryContract`が正本です。`artifact --out`は巨大な本文ではなく小さなManifestを標準出力へ返し、自己完結したPublic Artifact ZIPだけを指定先へ出力します。`--keep-directory`を明示した場合だけ同内容のディレクトリも残します。`artifactPath`／`replayZipPath`は実在するZIP、`artifactDirectoryPath`は既定nullです。破損時は暗黙に巻き戻さず、Checkpoint一覧から明示的に分岐復旧します。入力schemaと再送・停止条件は[`PLAY_WITH_AI.md`](PLAY_WITH_AI.md)を参照してください。

`board-image`は、プレイヤーと同じ公開視点の盤面をPNGで保存します。要求した時だけ作成し、ターン・Revision・乱数・Sessionを変えません。使い方は[PLAY_WITH_AI.md](PLAY_WITH_AI.md)を参照してください。

## AI Portable Player Package

`CI and GitHub Pages`のmain向けpush実行が成功し、そのCommitが現在のmainと一致すると、`AI Portable Player Package v1.7.4` Workflowが同じCommitからLinux x64／Windows x64のZIPを生成します。対象refで手動実行することもできます。

Player ZIPは対象OSのBundled Node、bundle済みSession CLI、launcher、プレイ文書と公開APIの利用例・報告補助、Version／Build情報、ライセンスを含みます。盤面アセット（`assets/board/`）と`ASSETS_LICENSE.md`を同梱します（盤面PNG出力用、CC BY-NC 4.0）。ゲームソース、開発用node_modules、fixture、ビルドツールは同梱しません。展開先へのNode.js追加インストールやnpm ciは不要です。

GitHub Actionsの該当WorkflowからArtifactをダウンロードし、展開後に実行します。

```bash
# Linux
./run-session.sh new --session-id=my-game --seed=1
./run-session.sh play-turn --session=my-game

# Windows PowerShell
.\run-session.cmd new --session-id=my-game --seed=1
.\run-session.cmd play-turn --session=my-game
```

Checkout側の型検査・テスト・ビルド・組み込みAgent検証と、配布物側のBundled Nodeによる全12コマンド（play-turn＋11単発コマンド）、JSONL内Preview、Seed 1／7の終局・Action列Replay・公開Artifact一致を分けて検証します。起動と合格は別であり、実行結果・未確認項目は受入記録を参照してください。入力schema、Active復帰、Checkpoint分岐、公開APIだけを使うプレイ手順は[PLAY_WITH_AI.md](PLAY_WITH_AI.md)に記載しています。

## 操作

盤面をタップして施設またはユニットを選択します。ユニット選択後は近傍の`Move / Attack / Wait`メニューから行動Modeを明示的に選びます。Moveでは合法な移動先、AttackではVisibilityを維持した合法対象が強調され、対象Hex近傍の`× / ✓`でキャンセルまたは確定します。Waitはその場で行動を確定します。通常攻撃後は移動できませんが、残Attack Chargeと軍需があれば追加攻撃できます。移動時の迎撃・反撃でもChargeを消費するため、行動後の残量を確認してください。Waitは能動行動を終え、残Chargeを反撃・迎撃・自動鎮圧へ保持します。

画面下部の情報パネルは次の3状態です。上部の供給範囲ボタンは常時利用でき、施設・検問所・建設/移設の確認時には自動表示されます。

- 折りたたみ: 選択対象と最重要情報だけを表示
- 標準: 要約、資源収支、主要Actionを表示
- 展開: 労働者、駐留部隊、感染推移、詳細Actionを表示

パネルのハンドルまたはヘッダーをタップ/ドラッグして切り替えます。本文スクロールと盤面パンを分離し、タッチ対象は原則44 CSS px以上を確保します。ターン終了前には、スライダーと数値入力による生産施設の労働者配置、都市間移住、検問所方針、都市での編成予約を調整できます。人口は所在地のないプールへ退避できず、施設から撤収した労働者は安全な都市へ原子的に帰還します。道路方面ごとの到着予定は検問所がない場合も表示され、到着人数の将来実値は表示せず範囲だけを示します。

## 目的と敗北条件

Turn 70のFinal Waveは4方向・基本80体です。別枠Pack1体と参加方向の拒絶Bonusを加えた全rosterをWave開始時に確定し、混雑で配置できない分はPendingとして後続Turnに出現します。非HordeのTypeは確定時に抽選し、Gas Zombieは全Waveで抽選対象です。Final WaveのPendingが0、かつ盤面のFinal所属Unitが0になれば勝利します。非Final ZombieやSupply内感染は勝利条件に含めません。ゲームはTurn 71以降も勝敗まで続き、同時成立時は敗北を優先します。次のいずれかが成立した時点で即敗北です。

1. 州都が陥落する
2. 所有中の州都・地方都市・仮設住宅・生産施設・Army Base／Air Baseにいる健全民間人口の合計が0になる

検問所の3健常者プール、施設内感染者、ユニット人口・搭乗人口・編成待ち人口は健全民間人口0の判定には数えません。都市はソフトキャップを超えて受け入れられますが、民需品生産はソフトキャップで止まり、食料・民需品の追加消費が発生します。Warning Leadは2 Turnです。標準WaveはTurn 10（1方向・5 Horde＋5 slot）、Turn 20（2方向・3＋8）、Turn 35（1方向・8＋11）、Turn 50（3方向・5＋11）、Turn 70（4方向・8＋12 Final）で出現します。1方向の基本総数は10／11／19／16／20、全Scheduleの固定Hordeは66、Variant slotは113、合計179です。抽選WeightはNormal40／Police10／Soldier10／Riot5／Hunter15／Gas15／Screamer5で、Wave内のNormal結果はHordeへ正規化します。Riotだけ各方向・Waveで最大1体、HunterとGasに上限はありません。ゲームルール上のTurn上限はありません。

## ConfigとSeed

新規ゲーム開始時に使用した `GameConfig` の完全なコピーを `GameState` に保存します。途中再開したゲームへ、後から変更したオプションを適用しません。

基盤の既定値は `src/core/config.ts` の `DEFAULT_CONFIG` です。`createDefaultConfig()` はネストした設定を複製してから上書きするため、既定値を共有して変更しません。主な変更項目は次のとおりです。

- `horde.warningLeadTurns` / `horde.waves`（Final Turnは`final: true` Waveから導出）
- `terrain` / `vision`
- `checkpoint.maxPreparedPostsPerDirection` / `noise`
- `facilities.*.production.powerMode`（`required`または`none`）とWaveの方向別Composition
- 避難民の到着間隔・人数・審査枠
- ユニット性能、施設の労働者上限、生産式
- 感染、鎮圧、検問所建設、人口・資源消費

ゲームルール内では `Math.random()` を使いません。通常は `seed` 一つで開始し、詳細設定では `mapSeed` と `gameplaySeed` を個別指定できます。省略した個別seedは通常seedを使います。全入口で `mapMode` の省略は `random`、`fixed` は明示指定です。同じ版・実効Config・seedから同じ地図と進行を再現します。保存時は地図実体・再現descriptor・Config・RNG snapshotを保持し、ロードで地図を生成し直しません。版番号の正本は [versions.ts](src/core/versions.ts) です。App 1.7.4、Rules/State/Config 21、Save 28、Agent/Observation/Bridge 26、Artifact 25、Session/Checkpoint 22、Action 4、Query 1.7、Summary 2。v1.7.1通常Saveは明示移行します。v1.7.0以前のSaveとv1.7.1以前のSession・Checkpoint・公開Replayは、元データを変更せず拒否します。

## CoreとHeadless API

Phaser/UIは表示と入力に限定し、状態変更は `GameAction` を `GameEngine` へ渡す経路だけで行います。CoreはDOM、描画、音響へ依存しません。

概念的なHeadless契約は次のとおりです。

```ts
interface HeadlessGame {
  reset(seed: number, config: GameConfig): Readonly<GameState>;
  getState(): Readonly<GameState>;
  getLegalActions(): GameAction[];
  getCheckpointPositionCandidates(): CheckpointPositionCandidate[];
  getConstructibleFacilityPositionCandidates(type: ConstructibleFacilityType): ConstructibleFacilityPositionCandidate[];
  step(action: GameAction): StepResult;
  isGameOver(): boolean;
  getResult(): GameResult | null;
}
```

UIとRandom Test Agentは同じ `GameAction`、合法手検証、`GameEngine` を使用します。不正ActionやGame Over後の `step` は状態を変更せず、理由付きエラーを返します。`GameState` は `Map`、`Set`、`Date`、関数を含まないJSON互換データです。

## 現行の公開契約

互換境界は上記の中央定義を使用します。Play-turn 1.3、AiSession 1.5、Store 1.0、ZIP Package 2.0は外側のプロトコルを維持します。内包する状態・API・Artifact版で旧版を拒否します。固定Map IDは `fixed-51x51-v9`、ランダムMap IDは `inland-51x51-v1` です。

CLIの `preview-batch --session=ID --revision=N --input=actions.json` は1～100件のAction配列を同一Revisionから独立評価します。WebMCPは `nlth_preview_actions` を提供します。詳細は [PLAY_WITH_AI.md](PLAY_WITH_AI.md) を参照してください。

## 保存と復元

新規ゲーム、正常なEndTurnで次の自ターンへ進んだ状態、またはGame Overの確定状態をローカル領域へ自動保存します。ターン途中を残すときは手動保存を使い、どちらも同じ1枠の最後に成功した保存を更新します。タイトル画面から続きのゲームを読み込めます。

App 1.7.4、Rules／State／Config 21.0.0、Save Format 28を使用し、自動保存領域は`v28:v173`です。保存済みの実Map、Descriptor、Config、RNG、各Unit・施設・Checkpointと公開契約の整合性を検証し、導出値を再計算します。ロードで地図を再生成しません。v1.7.1 Saveは原本を保持して限定移行し、途中ゲームは以後採点、旧終了結果は未計測です。新枠への保存は旧読込だけでは行いません。v1.7.0以前のSaveとv1.7.1以前のSession／Checkpoint／公開Artifactは非破壊拒否。同一Buildの終了済みSessionの読取・公式ZIP出力は可能ですが、新たな進行Actionは拒否します。

## テスト

v1.7.3の検証環境は修復したlockからのclean `npm ci`です。元v1.7.2のEUSAGE・コピーしたnode_modulesでの検証は履歴として保持し、今回の成功で読み替えません。基点と同一lockの今回のWindows再試験では以前のEUSAGEは再現せず、実tarballと記載版の不一致3件を修復しました。開発用Vitest系のaudit指摘は成立条件付きの残リスクとして[計画書](<Doc/Nowhere Left to Hide PoC v1.7.3 セキュリティ更新計画.md>)に記録しています。GitHub Actions／CI結果は監視・待機しません。

```bash
npm run typecheck
npm test
npx --no-install vite-node --script src/agent/sim-cli.ts --agent=random --games=100 --seed=1 --summary-only --out=output/simulations/random-smoke --overwrite
npx --no-install vite-node --script src/agent/sim-cli.ts --agent=balanced --games=100 --seed=1 --summary-only --out=output/simulations/balanced-smoke --overwrite
npx --no-install vite-node --script src/testing/session-release-validation.ts --decisions=1000 --json-out=output/session-release/normal-1000.json
npm run build
npm run test:browser-bridge
```

Coreテストでは、移動・戦闘、資源・電力、不足被害、感染・鎮圧・陥落・復旧、避難民、Horde、勝敗、保存往復、不変条件、Seed再現性を確認します。Random／Balancedは公開Observationと合法手だけを使う統一Runnerで実行し、失敗時にはVersion、Config、Map ID、Seed、Action列、直前Observationとデバッグ用Stateを出力します。

リリース検証は現行Configと明示的なfixed MapでRandom／BalancedをそれぞれSeed 1～100、Runner上限100 Turnで実行し、各Runの技術的失敗とReplay再現を確認します。旧ルール版との結果完全一致は要求しません。random Mapの受入検証は別Workflow（`.github/workflows/v170-map-acceptance.yml`）で扱います。Sessionは実Coreの51×51・Human Unit 21体を使い、1,000件の受理Action、Compact／旧full比率、保存容量、RSS、status p50/p95、I/O、Page query、分岐復帰、Artifact read/replayを検証します。長履歴と同一現在状態のゼロ履歴を別fresh processで比較し、履歴Decision数、展開済み履歴bytes、RSS／peak RSSの差分と比率をReportへ残します。この比較には固定MBの合格値を設けず、単一の比較Reportが成功してもRAM改善または有界な増加を証明したとは扱いません。専用Release jobは有効な完全Snapshot履歴とArtifact Packageの実体が512 MiBを超えることも確認します。Workflowの起動と検証成功は区別し、完了したJobのReportに基づいて結果を記録します。

上記の`--summary-only`は集計用の実行例であり、完全Replay検証の代わりにはなりません。Map指定を省略するとrandomになります。`test:random`と`test:balanced`も共通Batch CLIを使います。通常CIはUnit／Invariant、Observation境界、Replay、Production Bridge smokeに加え、独立したBalanced Seed `1..30` jobと、Pagesを待たせないSession 1,000 Action jobを検証します。Random／Balanced各100 Seed検証とSession 512 MiB Package境界は手動Release検証へ分離します。

`.github/workflows/v140-release-validation.yml` はファイル名を維持したv1.7.4手動Release検証です。v1.7.4のRandom／Balanced各100ゲームを固定Seed 1～100、同じ100 Turn上限、明示的な`--map-mode=fixed`で実行し、技術的失敗0件、全Replay一致、JSON／CSV Reportと各Replay Artifactを保存します。v1.6.6以前のbaseline完全一致はルール変更のため要求しません。Sessionの512 MiB Package境界も専用JobでReportを保存します。各Agentを10 Seedずつの20 Jobへ分割し、全200ゲームの終局と全Replay一致を集約確認します。ゲーム内敗北は正常完了です。Final Horde到達は実測値として記録し、未到達を技術的失敗には分類しません。長時間BatchはPages公開を待たせません。

手動入力`reuse_run_id`を空にすると全件を新規実行します。Report検証だけを修正した場合は、同じリポジトリの完了済みRun IDを指定できます。元Runの20 Seed Jobと大容量Jobの成功、ゲーム実行コード・依存関係・耐久試験コードの不変、ReportのBuild IDと全Seed・Replay・物理容量の証跡を再検証します。再利用元RunとCommitを集約Artifactへ記録し、条件を満たさない場合は失敗します。

## GitHub ActionsとPages

`.github/workflows/ci-pages.yml` はPull Request、`main`へのpush、手動実行で次を順番に行います。

1. Node.js 22をセットアップ
2. `npm ci`（lockfile固定）
3. `npm run typecheck`
4. 長時間Batchを除くUnit／Invariant Test
5. `npm run build`
6. `npm run test:browser-bridge`
7. `main`へのpush時だけGitHub Pagesへデプロイ

Workflowは`actions/configure-pages`でPagesの有効化を要求し、相対asset URLで生成した`dist`を公開します。リポジトリ/組織ポリシーが自動有効化を拒否した場合だけ、Pages設定のSourceを「GitHub Actions」に変更してください。

Pages公開後は実ブラウザでゲームURLを開き、`window.NLTH`をSeed 1でGame Overまで実行します。`appVersion` 1.7.4、Game Rules 21.0.0、各26.0.0 API、Artifact 25.0.0、51×51 Map、Checkpoint偵察ゲート、Ground／Aerial Vision、Crisis Summary／EndTurn Risk、生産余力、熟練度／Attack Charge、Riot／Hunter／Gas Zombie、Army Base、混成HordeのWarning公開境界、Turn Awayの公開境界、重要Site Event、`verificationEvents`とHidden Spawn／Rejected Counter情報の非公開、Action列Replay一致を確認します。勝利は合格条件ではありません。

## 実機確認条件と既知の問題

完成判定では、少なくとも次の環境で手動確認します。

- PC Chrome（安定版）: 新規ゲーム、Final Horde後の勝利または敗北、マウス操作、パン/ズーム、保存復元
- iPhone Safari（対応するiOSの安定版）: 縦向き、Safe Area、44pxタッチ対象、3状態パネル、スクロール競合、ページ再読込
- Android Chrome（対応するAndroidの安定版）: 縦向き、タッチ操作、パン/ピンチズーム、3状態パネル、保存復元

ブラウザの実機確認はローカルのNode/Vitestだけでは代替できません。GitHub Pagesのデプロイ後に上記環境で実施し、端末/OS/ブラウザ版と確認日時を記録します。Random／Balanced各100ゲームは前述の手動Release検証で実行し、失敗時のJSONをWorkflow artifactとして保存します。

## Design influences

Nowhere Left to Hide は個人によって独立に開発されているゲームプロジェクトです。ゲームデザイン上、ターン制ヘックス戦略ゲーム、特に「大戦略」シリーズ、および `They Are Billions` に代表されるHorde-survivalのダイナミクスから影響を受けています。

これらは設計上の影響元であり、本リポジトリにはそれらのゲームのコード、アート、文章その他の素材を含めていません。また、本プロジェクトはそれらの開発元・権利者と提携、後援、承認関係にありません。第三者のゲーム名その他の名称に関する権利は、それぞれの権利者に帰属します。

## ライセンス

本プロジェクトは **source-available** です。利用条件に制限があるため、OSIの定義によるオープンソースとしては提供していません。

- **ソフトウェア本体**: [`LICENSE`](LICENSE) の PolyForm Noncommercial License 1.0.0 を基本条件とします。
- **追加許諾**: [`ADDITIONAL_PERMISSIONS.md`](ADDITIONAL_PERMISSIONS.md) により、人間・AI/LLMによるプレイ、収益化された動画・配信、営利企業を含む研究、AI評価、有料ベンチマーク等を明示的に許可します。
- **禁止する商品化**: ゲームそのもの、または派生ゲームそのものを販売・有料配布したり、ゲームを遊ぶこと自体を主目的とする有料アクセスを提供したりすることは許可していません。
- **画像素材**: 対象となる人間向けUI・盤面・アイコン画像は生成AIを用いて作成しています。対象範囲、来歴、CC BY-NC 4.0による非商用再利用条件、および実況・研究・ベンチマーク向けの商用例外は [`ASSETS_LICENSE.md`](ASSETS_LICENSE.md) を参照してください。
- **第三者依存物**: 実際の `package-lock.json` に記録された依存と各ライセンスは [`THIRD_PARTY_NOTICES`](THIRD_PARTY_NOTICES) にまとめています。

要約すると、**このゲームを使って遊ぶ・研究する・評価する・動画やサービスを作って収益を得ることは広く許可し、ゲームまたは派生ゲームそのものを商品として再販売することは許可しない**、という方針です。詳細条件は上記各ライセンス文書を優先してください。

## 継続する地形ルールとv1.6.3の制作証跡

Capitalからの任意の人口移送・労働者割当・生産は健康住民1人を残します。食料不足は0〜7の蓄積へ加算し、2を超えると健康人口だけに飢餓死亡率が生じます。全量供給で死亡率0・蓄積0.5回復。CG不足は直接死亡させず衛生を悪化させます。過密追加維持費は都市ごとに計算します。

生活環境・waiting・審査による新規感染は、発生ターンの感染拡大には参加せず翌EndTurnから参加します。施設停止・健康人口0での陥落は即時です。Strictや駐留で環境由来感染を防ぐことはできません。画面の衛生予測は確率と期待人数を、飢餓は全国端数と確定配分を区別します。

原発はSupply内の健康な稼働worker1人につき電力500（最大2500）、Fuel不要。Turn10までに初確保すると即行動できる特殊部隊が合流します。未確保のままTurn11になるとPackが出現します。特殊部隊はRegular3回／Veteran4回の共通攻撃権を持ち、死亡するとPack1隊になります。PackはHP50・攻撃15・5回攻撃・移動10で、平地のRiotを倒し得ます。

引継ぎは5完了Turnまたは前の自動checkpointから128正式Decisionで生成します。status、play-turn開始、context-handoff queryは最新Revisionを使い、履歴・locale・Fair Playを維持します。手動読取は自動基点を変えません。

地形証跡の再生成: `npx vite-node --script scripts/v163-map-evidence.ts`。新アセット原本とプロンプトは `Art/reference/v1.6.3-concepts/`、実行時256px画像の生成は `python scripts/build-v163-assets.py`。
