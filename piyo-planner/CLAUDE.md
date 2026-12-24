# piyo-planner — 作業メモ（セッションが切れても続けられるように）

## 目標
長女（小2）がiPadで「きょう／あした」の予定をドラッグで組み立て、やることが終わったら
ひよこにご飯をあげられるPWA。サーバー・AI APIなし。データはiPad内（localStorage）。

## 進め方のルール（ユーザー指示）
- 作業フォルダ：本来は `~/Documents/claude-projects/piyo-planner`。
  **このセッションはクラウドのコンテナで動いており、そのパスは消えてしまうため、
  リポジトリ `byshirahase-dot/ipad-photo-frame` の `piyo-planner/` フォルダで作業し、
  ブランチ `claude/jolly-tesla-c1oajg` に commit & push して保存する。**
- 確認はできるだけ減らし、自律的に進める（auto mode）
- 自分でテストを実行し、エラーを直す
- API消費が少ない方法を選ぶ（ビルド不要のバニラJS、テストはまとめて実行）
- 大事な設計方針はOpusが決め、単純な実装・テストはSonnetのサブエージェントに任せる
- 進捗をこの `CLAUDE.md` に定期的に記録する
- iPhoneからも操作できるよう Remote Control を On（ユーザー側の設定。クラウドセッションは claude.ai/code とアプリから操作可能）
- Netlifyへのデプロイでログインが必要になったらユーザーに聞く
- 完成したら NetlifyのURL と iPadでホーム画面に追加する手順を伝える

## 環境メモ
- クラウド環境 `ipad-photo-frame`（個人用）を作成し、cdn.playwright.dev / api.netlify.com を許可済み
- WebKit: `npx -y playwright@1.63.0 install webkit`（Playwright 1.63 はグローバルに入っている）

## 設計（Opus決定）
- 構成：ビルドなし・ES modules。`index.html` + `css/app.css` + `js/*.js` + `sw.js` + `manifest.webmanifest`
- 保存：localStorage キー `piyo-planner-v1`（JSON 1つ）。設定画面からJSONで書き出し／読み込み
- 純粋ロジックは `js/logic.js`（DOMなし）→ `node --test tests/unit` で検査
- 画面：`#plan`（タイムライン）/ `#road`（みち）/ `#collection`（コレクション）/ `#settings`（せってい）
- 時刻はすべて「0時からの分」(整数) で持つ。日付キーはローカル `YYYY-MM-DD`
- データ構造（state）
  ```
  settings: { viewStart, viewEnd, closeTime, schoolStart, milestones:[7,14,30,60,100], milestoneEvery:100 }
  weekly: { 0..6: { schoolEnd: 分|null, events:[{id,name,start,end}] } }   // 0=日曜
  templates: [{id,name,duration,color}]
  days: { 'YYYY-MM-DD': { overrides:{ [fixedId]: {start,end}|{removed:true} },
                          tasks:[{id,name,color,start,duration,done,rewarded}],
                          extras:[{id,name,duration,color}],   // その日だけのパレット項目
                          result: 'complete'|'failed'|'empty' } }
  chick: { food, fedCount, crying }
  streak: { count, best, lastEvaluated }
  items: [{ itemId, date, milestone }]  equipped: { head, face, neck, room:[...] }
  ```
- 固定予定：曜日ごとの `schoolEnd`（がっこう＝schoolStart〜下校）と `events`。日ごとの上書きは `overrides`（デフォルトは変えない）
- 判定（evaluateDays）：`lastEvaluated` の翌日から、締め時刻を過ぎた日まで順番に判定（開かなかった日もさかのぼる）
  - やることなし → 何もしない / 全部おわった → 連続+1（マイルストーンならアイテム）/ 残りあり → 連続0・ひよこ泣く
  - 判定済みの日は配置の変更不可。おわったにするとご飯はもらえる（連続には影響しない）
- ご飯：おわった→ food+1（1つのやることにつき1回だけ）。あげると fedCount+1、crying=false
- 成長段階：fedCount 0/10/25/50/100/200
- マイルストーン：settings.milestones と、最後の値以降は milestoneEvery ごと
- テスト時の時刻は Playwright の `page.clock` で動かす（アプリ側に特別なフックは不要）

## 進捗
- [x] 骨組み（index.html / css / app.js / store / logic）
- [x] タイムライン＋ドラッグ（plan.js）
- [x] ひよこ（chick.js / panel.js：SVG・成長・ご飯・泣く）
- [x] みち（road.js）＋演出（celebrate.js）
- [x] アイテムSVG（items.js, Sonnet作）・コレクション（collection.js）
- [x] 設定画面・バックアップ（settings.js）
- [x] PWA（manifest / sw.js / icons / netlify.toml）
- [x] 単体テスト（判定ロジック）21件 合格
- [x] Playwright WebKit iPad テスト（Sonnet）21件 合格（`npm test`、事前に `npm run serve`）
- [x] 公開：GitHub Pages（mainにマージ済み 4c31138、ビルド成功）https://byshirahase-dot.github.io/ipad-photo-frame/piyo-planner/
  - 更新するときは作業ブランチで直してテスト → ユーザーの許可を得て main にマージ → Pagesが自動で再公開

## v2 変更（2026-12-12 ユーザー要望）
- 「きょうやること」トレイ（左上）と「こうほ／せいかつ」（左下）を分けた
  - day.todos = [{id,name,color,total,rewarded,chunk?,carriedFrom?}] ／ day.tasks = タイムラインのブロック {todoId|null, kind:'todo'|'life'}
  - こうほ → トレイ（または直接タイムライン）、トレイ → タイムライン。ブロックを左の列にもどすと外れる
- 曜日ごとのプリセット：weekly[w].presets = [templateId]。その日を初めて開いたとき ensureDay() で入る（day.init）
- 終わらなかった分：締めの判定で失敗した日の のこり時間を、次の日の todos に carriedFrom つきで追加
- 分割：ブロックを短くする／「はんぶんに わける」→ のこりはトレイへ。トレイの項目をタップ→「いっかいに おく じかん」(todo.chunk)
- ごはん：やること（todo）が全部の時間「おわった」になったら +1（分割しても1つ）
- 判定：todos が0なら何もしない／全部完了で+1／残りがあればリセット
- せいかつ（kind:'life'）：おひるごはん・ばんごはん・おふろ・いどう・おやつ。置くだけ、判定やごはんに関係なし
- 豆知識：js/trivia.js（Sonnet作）triviaFor(dateKey) でその日の1つ。ひよこパネルに表示
- 保存データは version 2。v1 は normalizeState() で自動変換

- v2 テスト：unit 52件・e2e 31件 合格。main にマージして公開済み（5a17016）

## v3 変更（2026-12-12 ユーザー要望）
- きょうやること：✕ボタン・パレットへドラッグで外せる。こうほタップ／ドラッグで入れる
- ブロックの上の つまみ（中央の小さいタブ）で はじまり、下の つまみで おわりを変更。resizeBlock()：
  おわったブロックを ちぢめる＝はやく終わった（合計もへる）／まだのブロックを ちぢめる＝のこりはトレイへ／のばす＝合計がふえる
- ブロックのダイアログ：「いま おわった！」(finishNow)・「－5ふん／＋5ふん」
- この日だけの よてい：day.events（「＋ この日の よてい」ボタン）。fixedForDay に dayOnly で入る
- あさごはん（lf6）を追加。保存データ version 3（v2→v3 で あさごはん追加・表示開始 9:00 だった人は 6:00 に）
- バグ修正：ブロックをタップしてダイアログが開いた直後の ゴーストクリックが「はずす」などを押してしまう問題（app.js の modal で、開いた位置と同じ所への click を捨てる）
- テスト：unit 58件・e2e 36件 合格
- v3 を main にマージして公開済み（eb98a45、Pagesビルド成功）

## v4 変更（ユーザー要望）
- 重なっても置ける：ドラッグ中のプレビューは オレンジ（.warn「かさなるけど おけるよ」）。置いたら トースト「かさなって いるよ！」
- 重なったブロックは layoutColumns() で よこに ならべ、.clash（赤い点線＋⚠）。findOverlaps() の結果を ぴよちゃんの ふきだし（.bubble.alert）で「16:15から 16:30が かさなっちゃってるよ！」
- canPlace() は「空いているか」の判定として残す（あいている じかんに おく／いま おわった の延長で使用）。置く・動かす・のばす・決まった予定の変更は 重なりOK
- ひよこパネルを overflow-y:auto にして まめちしきを最後まで読めるように
- テスト：unit 61件・e2e 37件 合格
- v4 を main にマージして公開済み（809a021、Pagesビルド成功）

## v5 変更（ユーザー要望）
- ドラッグ中の「かさなるけど おけるよ」表示を けした（オレンジの点線だけ残す）
- きょうやること の ならび：まだ おいていないもの → おいたけど まだ → おわったもの（同じ中は 入れた順）
- えいごカード：js/eiken.js（Sonnet作・Opusが確認して修正）英検3級レベル 237語 {word,pos,meaning,example,translation}。wordFor(dateKey) で毎日1つ
  - 🔊ボタン・単語・例文をタップで よみあげ（speechSynthesis en-US, 0.8倍速）
- ひよこパネルの ならび：ひよこ → ごはん → ことわざ → えいご（ごはんが スクロールなしで見えるように）
- sw.js VERSION piyo-v5
- テスト：unit 61件・e2e 39件 合格
- v5 を main にマージして公開済み（6309cb4、Pagesビルド成功）

## v6 変更（ユーザー要望：おでかけ などの その日だけの よていが「やること」に入ってしまう）
- 「＋ あたらしく つくる」の しゅるいに「よてい（おでかけ など）」を追加 → はじまり／おわり を入れて addDayEvent（やることには入らない）
- 上の ボタンを「📅 よていを いれる（おでかけ など）」に大きく・青く。ダイアログの初期値 13:00〜17:00、れい：みんなで おでかけ
- その日だけの よていブロックに .dayonly クラスが付いていなかったのを直し、青色で表示
- sw.js VERSION piyo-v6
- テスト：unit 61件・e2e 40件 合格

## v7 変更（ユーザー要望：おまかせで ならべる／じゅんばんだけ きめる／フォトンは交互／ピアノは分割）
- ✨「おまかせで ならべる」：autoSchedule(state,k,nowMin)。autoStart（きょうは いま以降／学校の日は下校後／休みは settings.autoFrom=9:00）から
  締め時刻まで、あいている所へ。ブロックの あいだに settings.autoGap=5分。おいてある物（ごはん・おでかけ・置いたやること）はさける
  - piecesOf：todo.chunk があれば その長さ、split なら20分以上で2こ（45分以上で3こ）。同じやことが続かないように「のこり数が多い順・同じのは連続させない」
  - 結果ダイアログ「こんなふうに ならべたよ！」→「もとに もどす」で全部はずせる。入らなかった物は表示してトレイに残す
- 👆「じゅんばんを きめる」：orderDialog。「つぎは なにを やる？」→ タップした順に placeNext／nextCursor。「ひとつ もどす」「おしまい」
- テンプレート：split（分ける）・cycle（交互 [{label,duration}×2]）。フォトン＝しゅくだい45／せつめい60、ピアノ＝分ける（初期値・v3→v4 移行で付与）
  - addTodo で cycle なら nextVariant（それより前の日の いちばん新しい同じテンプレの回の つぎ）。todo に tplId・variant・split。くりこしも引き継ぐ
  - トレイのダイアログで「◯◯回に かえる」（まだ置いていない時だけ）。こうほチップに つぎの回と長さを表示
  - せってい：表に「分け方」列（分ける／交互ボタン→ダイアログで名前と分）。時間の設定に autoFrom・autoGap
- 保存データ version 4。sw.js VERSION piyo-v7
- テスト：unit 72件（tests/unit/auto.test.js 追加）・e2e 44件 合格
- v6・v7 を main にマージして公開済み（e8fc0b0、Pagesビルド成功）

## v8 変更（ユーザー要望：ぜんぶ置いたあとも ならべなおしたい・ボタンは増やしすぎない）
- ぜんぶ置いたあと（まだの やることブロックが ある とき）は「🔄 ならべなおす」1つだけ表示
  → redoDialog「どうやって ならべなおす？」で ✨おまかせ／👆じゅんばん を えらぶ
- clearUndone(state,k)：まだ おわっていない やることブロックを はずして コピーを かえす（おわったもの・せいかつ・おでかけは そのまま）
- restoreUndone(state,k,saved)：autoDialog／orderDialog の「もとに もどす」で ならべなおす まえに もどす
- sw.js VERSION piyo-v8
- テスト：unit 73件・e2e 45件 合格
- v8 を main にマージして公開済み（c51c6a0、Pagesビルド成功）

## v9（やりなおし版）変更（ユーザー要望：フォトンの交互・分けるの設定は ややこしいので ぜんぶ やめる。計算プリントは5分。すきま不足で並ばないのが ストレス → 全部 適当に分割）
- 一度作った「組（ペア）」案（59a91cf）は 公開前に revert（e88e151）。v7 の cycle（交互）・split（分ける）も 全部 削除
  - 設定画面の「分け方」列・交互ダイアログ・トレイの「◯◯回に かえる」・こうほの回表示 なし。フォトンは ふつうの やること（初期値 20分）
  - 移行 v4→v5：templates の cycle/split、todos の variant/split を消す。計算プリントは 5分（初期値も 5分）
- おまかせ の わけかた：きまった分け方は しない（ユーザー指定：15+15 などに せず、すきまに はまるように 5+20 でも よい）
  - piecesOf：ふつうは のこり まるごと。todo.chunk（トレイの「いっかいに おく じかん」）が あれば それ
  - ならべる順：やることの ならび順（上から）
  - placeNext：すきまが みじかい ときは はいるぶん（5分いじょう）だけ おいて、のこりは つぎの あいている所へ（autoSchedule が先頭に もどして つづける）
  - 締め時刻まで ほんとうに 時間が ない ときだけ トレイに のこる
- じゅんばんを きめる も 同じ わけかた・すきま入れ
- 保存データ version 5。sw.js VERSION piyo-v9
- テスト：unit 73件・e2e 43件 合格（きまった分け方を やめた版）
- この版（v9）を main にマージして公開済み（7b6da9a、Pagesビルド成功）

## v10 変更（ユーザー要望：平日は朝6:40から並べる／ごほうびの ミニゲーム／えいごカードは タップで つぎの たんご）
- autoStart：へいじつ（月〜金）は settings.autoFromWeekday=6:40、どにちは autoFrom=9:00（きょうは いま以降）。がっこうは canPlace で さける
  → 朝 6:40〜8:00 に はいるぶん、のこりは 下校後。せっていの「時間の設定」で 2つとも かえられる
- ゲーム（#games タブ、js/games.js＋js/quiz.js）
  - 遊べる条件 gameUnlocked：settings.gameRule 'done'（初期値：きょうの やることが ぜんぶ おわったら／やることが ない日は OK）か 'always'。せっていの「ゲーム」カードで きりかえ
  - えいご → いみ／いみ → えいご（eiken.js の WORDS から 10もん・4たく。いみが かさなる ものは まちがいに しない）。🔊よみあげ、せいかいで よみあげ
  - わりざん（九九の ぎゃく a×b ÷ a、a=2〜9、こたえ 1〜9、10もん・おなじ もんだい なし）。1〜9 の ボタンで こたえる。じかんも はかる
  - けっか：state.games[kind] = {plays, best, bestMs}（bestMs は ぜんもん せいかいの ときの はやさ）。しんきろく表示
  - ボタンに data-ok="1"（テスト用に せいかいを しめす）
- えいごカード：カードを タップで つぎの たんご（ctx.ui.wordShift。wordFor(dateKey, shift)）、🔊は よみあげだけ
- sw.js VERSION piyo-v10（quiz.js・games.js を追加）
- テスト：unit 79件（tests/unit/quiz.test.js 追加）・e2e 46件 合格
- v10 を main にマージして公開済み（5c91946、Pagesビルド成功）

## v11 変更（ユーザー要望：ドラッグで うごかすとき 長さが かわって しまうのが うっとおしい）
- ブロックの つまみ（.grip／.grip-top）と ゆびで なぞって 長さを かえる機能（resize／resize-top モード）を 削除。ドラッグは いどう だけ
- 長さを かえるのは ブロックを タップ →「－5ふん／＋5ふん」だけ（resizeBlock は ダイアログで 使用）
- sw.js VERSION piyo-v11
- テスト：unit 79件・e2e 46件 合格（つまみの テストを「つまみが ない・したの はしを つかんでも いどうだけ」「±5ふんで 長さが かわる」に置きかえ）
- v11 を main にマージして公開済み（e74e09b、Pagesビルド成功）

## v12 変更（ユーザー要望：きょうの よていを いんさつ したい・シンプルに）
- js/print.js：printRows(state,key)（決まった予定＋ブロックを 時間じゅん。分けたものは（1/2））・printHtml・updatePrintSheet
  - body の さいごに #print-sheet（画面では display:none）。renderPlan の たびに いま見ている日の内容に 更新（Safari の 共有→プリント でも 同じ紙面）
  - @media print：#print-sheet だけ 表示。A4たて・タイトル「12がつ22にち（か）の よてい」・じかん｜なまえ（左に色の線）｜やることは ☐（おわったら ☑）
  - まだ時間が きまっていない やることが あれば 下に「じかんが まだ きまっていない やること」
- 上のバーに「🖨️ いんさつ」ボタン（window.print()）。たて向きでは 🖨️ だけの まるボタン・「（おでかけ など）」を かくして 1行に おさめる
- sw.js VERSION piyo-v12（print.js 追加）
- テスト：unit 79件・e2e 47件 合格
- v12 を main にマージして公開済み（6b231ca、Pagesビルド成功）

## v13 変更（ユーザー要望：冬休み。曜日だけでなく「学校が休みの日」も設定したい）
- state.holidays = [{id,name,from,to}]（'YYYY-MM-DD'）・state.holidayProfile = {events, presets, weekdayEvents}（normalize で補完。古いデータの presets は 月曜の presets を コピー。VERSION は 5 のまま）
- isSchoolHoliday(state,k)：期間内の 月〜金だけ（土日は いつもの 土日の設定）。holidayOf・presetsFor
  - fixedForDay：がっこう なし。weekdayEvents=true なら その曜日の 予定（習いごと）も＋ holidayProfile.events
  - ensureDay：presetsFor の やること・day.profile='holiday'|'weekday' を記録。autoStart は 土日と同じ autoFrom
  - syncPresets(state,today,{force})：きょう以降で もう ひらいた日の profile が かわったら（force なら やすみの日も）
    まだ置いていない・おわっていない・くりこしでない preset の やることを 入れかえ（自分で入れた物・おいた物は のこす）
- せってい：曜日タブの さいごに「学校やすみ」タブ（青）。休みの期間の表（名前・から・まで、＋で 今日から14日間の「冬休み」）、
  「曜日の決まった予定（習いごと など）も入れる」、やすみの日の予定・「きょうやること」。期間や やることを かえると syncPresets → トースト
- 「土日・学校やすみの日に『おまかせ』で並べ始める時刻」に名前変更
- sw.js VERSION piyo-v13
- テスト：unit 85件（tests/unit/holiday.test.js 追加）・e2e 48件 合格
- v13 を main にマージして公開済み（9c27eb9。Pagesが古いsha 6b231ca をビルドしたため、メモの commit を main に入れて再ビルド）
