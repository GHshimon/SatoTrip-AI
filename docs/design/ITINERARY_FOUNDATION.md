# 旅程の土台

旅程（`plans.spots` と `plans.days`）を、画面、AI、今後のMCPのどこから変えても、同じ計算と同じ守りを通すための仕組み。
設計の元は `docs/manga-ux-20261228` ブランチの `docs/planning/2026-12-28-manga-ux/`（03-wires.md の 04-2、04-3、深夜の例）。

## 置き場所

| 役割 | ファイル |
|---|---|
| 時刻の計算と変更（DBも外部APIも使わない） | `backend/app/services/itinerary_engine.py` |
| 版、反映、取り消し、経路の問い合わせ | `backend/app/services/itinerary_service.py` |
| API | `backend/app/api/itineraries.py`、`backend/app/schemas/itinerary.py` |
| テスト | `backend/tests/itinerary/` |

`plans.spots` と `plans.days` は、必ず `itinerary_service.save_itinerary` で書き換える。

## API

すべて `/api/plans/{plan_id}/itinerary` の下。本人のプランだけに使え、他の人のプランは 404。

| 呼び出し | 内容 |
|---|---|
| `GET /` | 今の旅程と版 |
| `POST /preview` | 変更案。何も保存しない。`days` は変わった日だけ（`all_days: true` で全日程） |
| `POST /changes` | 反映。`base_revision` が古ければ 409。同じ `request_id` は1回だけ反映 |
| `GET /revisions` | 戻せる版（新しい順に10件まで） |
| `POST /restore` | 前の版に戻す。戻した内容は新しい版になるので、取り消しも取り消せる |

変更（`changes`、1回に20件まで。1つでも正しくなければ全部やめる）:

| type | 内容 |
|---|---|
| `move` | 別の日や位置へ動かす。訪問のIDは変わらない |
| `add` | 公開中のスポットを足す |
| `remove` | 外す |
| `set_stay` | 滞在の分数、予定した体験、メモ |
| `fix_start` | 開始の固定、締切、その日の始まりの時刻 |

```json
{
  "base_revision": 3,
  "request_id": "この依頼の番号（8文字以上、やり直しても同じ番号）",
  "changes": [{"type": "move", "visit_id": "…", "day": 3, "before_visit_id": "…"}]
}
```

## 計算のきまり

- 固定した予定の開始は動かさない。間に合わなければ、遅れの分数を `issues` に出す。
- 移動や体験の長さが分からない区間の先は、正確な時刻を出さない（`start` などは `null`）。分かっている分だけで遅れが決まるときは「少なくとも○分」（`at_least`）にする。
- `estimated_start` は、並べるための仮の時刻。画面に確かな時刻として出さない。
- 24時を過ぎた予定は、始まった日に属する1件のまま。時刻は `25:00` のように書き、翌日に `continued_from` を出す。
- 先頭の予定が入れ替わっても、その日の開始時刻は保つ。空の日に置いた予定は「時刻未定」。
- 新しく隣り合った区間だけ、移動時間を調べ直す。車は道路の所要時間、徒歩は道のり（分速80m、60分まで）。電車とバスは時刻表が無いので未確認。

## 保存の形

`plans.revision`（版）と、変更前の旅程を残す `plan_revisions` を足した。予定ごとの新しい項目は、`plans.spots` の各要素に足した任意の項目で、無ければこれまでのプランとして読む。項目の意味は `itinerary_engine.py` の先頭にある。

これまでのプランは版1として、時刻の順に読む。初めて変更したときに、新しい形で保存する。

## 今の画面との関係

`PUT /api/plans/{id}` は、これまでの形のまま受け取り、同じ計算を通す。変わるのは次の点。

- 保存しても、その日の開始が9:00に戻らない。
- `base_revision` を送ると、編集中に別の画面で変わっていた場合に 409 で止まる。送らない画面は、これまでどおり後の保存が残る。
- 今の画面が知らない項目（固定、締切、体験、メモ）は、送られてこなくても消えない。

プラン詳細の「○日目の始まり」（`components/DayStartEditor.tsx`）は、旅程のAPIを直接使う最初の画面。時刻を変えるたびに `preview` で後ろの予定を見せ、保存は `changes`、取り消しは `restore` を呼ぶ。保存すると版が進むため、編集モードに未保存の変更がある間は使えない。

## 順番を変える画面

`#/plan/{id}/order`（`pages/PlanOrder.tsx`、部品は `components/order/`）。設計の 04-2。

- 「移動」で日付と位置を選ぶ → `preview` で変更案 →「旅程に反映」→「しおりを保存」。反映は画面の中の下書きで、保存で `changes` に**まとめて1回**送る（20回分まで）。
- 下書きは変更の一覧だけを持ち、時刻は毎回 `preview` で全部を計算してもらう。画面では時刻を計算しない。
- 下書きは `sessionStorage` に残り、同じタブで戻ると最新の旅程に当て直して見せる。版が古くて止まったときも同じ。確かめて保存するまで、サーバーの旅程は変わらない。
- 保存の返事が届かなければ「保存結果を確認中」。同じ `request_id` で確かめるので、二重には保存されない。
- 時刻が分からない予定は「未確認」「未定」と書く（`src/data/itineraryView.ts`）。プラン詳細も同じ。
- 固定した予定と宿は動かせない。泊まる宿と翌朝の「出発」は組なので、片方だけ動かさない。
- 地図は Leaflet で、番号のピンだけ。道のりの線は、区間ごとの線を API が返さないので引かない。Google の写真は一緒に出せないため、種類の図を使う。

## テスト

```bash
cd backend
pip install -r requirements.txt pytest httpx
python -m pytest tests/itinerary
# 本番と同じ PostgreSQL で確かめるとき（空のテスト用DB。表を消して作り直すので本番は指定しない）
TEST_DATABASE_URL=postgresql://localhost/satotrip_test python -m pytest tests/itinerary
```

## まだしていないこと

- AIでの生成（`plans.py`、`ai_agent.py`）は、これまでの時刻計算のまま。`plans.py` は未取り込みの PR #9 が同じ場所を直しているため、その後にまとめる。
- 体験と滞在、予定ごとの開始の固定を操作する画面（設計の 04-3）、日ごとに見る画面（04-4）と、MCP。順番の画面からの入口も、それぞれの画面ができてから足す。
