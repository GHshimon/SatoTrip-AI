# オーナー作業チェックリスト（コード外の手作業）

コードでは対応できない、**オーナー本人の操作が必要な項目**の一覧と手順。
完了したら `[x]` にしてコミットしてよい（このファイルは進捗管理を兼ねる）。

最終更新: 2026-07-11

---

## 🔴 最優先（セキュリティ）

### 1. [ ] Places APIキーのローテーション（約10分）

旧キーは過去に写真URL経由で全ユーザーに露出済み。現在はコード側が
サーバー内だけで使う形（`/api/spots/photos`）に変わっており、キーが外に出ない構造に
なっているため、**新キーへ差し替えれば完了**する。

1. [Google Cloud Console → 認証情報](https://console.cloud.google.com/apis/credentials) で新しいAPIキーを作成
2. 新キーに **API制限** を設定。許可するのは次の4つだけ:
   - Places API (New)
   - Places API
   - Geocoding API
   - Directions API
   - ※ アプリケーション制限は「なし」でよい（Render無料プランは固定IPがなく、キーはサーバー内でしか使われない）
3. Render ダッシュボード → `satotrip-api` → Environment で `GOOGLE_MAPS_API_KEY` を新キーに更新
   （`GOOGLE_PLACES_API_KEY` も設定している場合は同じく更新）。保存すると自動再デプロイ
4. 再デプロイ後、スポット一覧で写真が表示されることを確認
   （過去プランのURLも応答時にプロキシへ変換されるため、旧キー削除で壊れない）
5. Cloud Console で **旧キーを削除**

### 2. [ ] 管理者パスワードの変更（約2分）

git履歴に平文パスワードが残っており、誰でも試せる状態。

1. 本番フロントで管理者アカウントでログイン
2. 設定 → プライバシーとセキュリティ → パスワードの変更（8文字以上・記号必須）
3. 注意: JWT失効機構が未実装のため、変更前に発行されたトークンは**最大24時間有効なまま**

### 3. [ ] git履歴のシークレット抹消（`git filter-repo`）

`backend/.env.production`（旧JWT鍵）と `login.json`（管理者平文PW）が履歴に残存。
1と2（キー・PWの無効化）を先に済ませれば実害は消えるので、その後落ち着いて実施でよい。

```bash
pip install git-filter-repo
git clone --mirror https://github.com/GHshimon/SatoTrip-AI.git satotrip-mirror
cd satotrip-mirror
git filter-repo --invert-paths --path backend/.env.production --path login.json
git push --force --all && git push --force --tags
```

※ 履歴が書き換わるため、実行後は各自のローカルクローンを取り直すこと。

---

## 🟡 法務（有料プラン公開の前提）

### 4. [ ] 特定商取引法表記の運営者情報を記入

`pages/LegalPages.tsx` 先頭の `OPERATOR` 定数に以下4つを記入する
（値を Claude に伝えれば代わりに記入・コミット可能）:

| 項目 | 記入内容 |
|---|---|
| `seller` 販売事業者 | 個人なら戸籍上の氏名（屋号のみは法律上不可） |
| `manager` 運営統括責任者 | 個人事業主なら販売事業者と同じでよい |
| `email` メールアドレス | 問い合わせ用。専用アドレス推奨（Gmailエイリアス等でも可） |
| `contactHours` 受付時間 | 例: 平日 10:00〜18:00 |

※ 所在地・電話番号は「請求があれば遅滞なく開示」の記載を既定にしてあるため
自宅住所の公開は不要。ただし**実際に請求されたら遅滞なく開示する運用が条件**。

---

## 🟢 インフラ設定（機能の有効化）

### 5. [ ] Stripe 本番キーの設定（決済・解約ボタンの有効化）

設定画面の決済UI（アップグレード／解約ボタン）はサーバー側の設定が済むと自動で有効になる。

1. Stripe ダッシュボードで本番APIキーを取得
2. Render → Environment に設定:
   - `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY`
   - `STRIPE_WEBHOOK_SECRET`（次のWebhook追加時に発行される）
   - ※ 価格IDの登録は不要（プラン価格はコード内定義の `price_data` 方式）
3. Stripe → Developers → Webhooks でエンドポイント
   `https://satotrip-ai-backend.onrender.com/api/payments/webhook` を追加し、
   イベント: `checkout.session.completed` / `invoice.paid` /
   `customer.subscription.deleted` / `invoice.payment_failed` を購読
4. Stripe → 設定 → Billing → カスタマーポータル を有効化（解約ボタンの遷移先）

### 6. [ ] Render に `REDIS_URL` を設定（レート制限の共有ストア）

無料の Upstash 等で Redis を作成し、Render → Environment に `REDIS_URL` を設定。
未設定でも動くが、インスタンス再起動でレート制限カウントがリセットされる。

### 7. [ ] SMTP 設定（パスワードリセットメールの送信）

Render → Environment に SMTP 系変数（`SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` /
`SMTP_PASSWORD` / `SMTP_FROM`）を設定。未設定の間、パスワードリセットメールは
送信されず、リセットリンクはサーバーログに出力される。

### 9. [ ] 地図を Google Maps に替える（画面用の鍵）

鍵を入れるまでは、今までの地図（OpenStreetMap）のまま動く。鍵の値は Vercel の設定にだけ入れ、
チャット、リポジトリ、PR、記録のどこにも書かない。1番のサーバー用の鍵とは**必ず別に作る**（画面用の鍵は、見る人のブラウザから見えるため）。

**Google Cloud コンソール**（サーバー用の鍵と同じプロジェクト）

1. 上の検索で「Maps JavaScript API」を開き、「有効にする」を押す
2. 1日の上限を下げる: 「IAM と管理」→「割り当てとシステム上限」で、サービスが Maps JavaScript API の「Map loads per day」を選び、「編集」→ 新しい値 `300` → 送信
3. 予算の知らせ: 「お支払い」→「予算とアラート」→「予算の作成」。月単位、目標額 500円、メール通知を入れる（知らせるだけで、止めはしない）
4. 鍵を作る: 「API とサービス」→「認証情報」→「認証情報を作成」→「API キー」
   - アプリケーションの制限: 「ウェブサイト」（または「HTTP リファラー」）。次の2つを足す
     - `https://sato-trip-ai.vercel.app`
     - `https://sato-trip-ai.vercel.app/*`
   - API の制限: 「Maps JavaScript API」だけ

**Vercel**

5. サトリップのプロジェクト →「Environment Variables」で追加。名前 `VITE_GOOGLE_MAPS_BROWSER_KEY`、値は4の鍵、環境は **Production だけ**
   （`VITE_` の値はブラウザから見える、という注意が出るのは想定どおり。守りは4の制限）
6. 「Deployments」→ いちばん新しい本番の「…」→「Redeploy」（ビルドのときに入る値なので、これをしないと変わらない）

**上限を300回にした根拠**（2027-01-01 に Google の料金表で確認）: 地図の表示は月10,000回まで無料、超えると1,000回ごとに7ドル。
300回 × 31日 = 9,300回なので、毎日上限まで使っても無料枠に収まる。上限は太平洋時間の0時（日本の17時、夏時間は16時）に戻る。
上限に達した日は、画面が自動で今までの地図に戻る。無料枠は請求先アカウント全体で1つなので、ほかのサイトでも地図を使うときは上限を分ける。

**プレビューのURL** には鍵を入れない。今までの地図で動く。`*.vercel.app` は他人のサイトも含むので、鍵の制限に入れてはいけない。

**元に戻すとき** は、Vercel の変数を消して Redeploy する。

---

## ⚪ 掃除（任意）

### 8. [ ] Supabase のテストユーザー削除

本番検証で作成した `e2etest*@example.com` / `e2etest-atasks@example.com` が残っている。
Supabase の Table Editor から users テーブルで該当行を削除（関連データはカスケード削除）。
