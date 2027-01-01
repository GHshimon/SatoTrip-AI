# PR 1　枠とアカウント

対象: 共通部品 / ヘッダ・メニュー・フッタ / 通知 / 06-1・06-2 ログイン・登録 / パスワード再設定 / プロフィール / 設定 / 情報ページ4つ / 見つからないページ / エラー画面 / 使わない道の整理。
ブランチ `claude/manga-1-frame`（`claude/manga-guide` から）。PR の宛先は `main`。

## 1. 共通部品（`components/manga/`）

`index.ts` は作らず、1つずつ import する。見た目は kit.css だけ。`kit.css` は `App.tsx` で `manga.css` のあとに読む。

| ファイル | 役目と決まり |
|---|---|
| `Icon.tsx` | `<Icon name="…">`。線画の SVG を自前で描く（24×24、`fill:none`、`currentColor`、線の太さ2.2、角は丸、`aria-hidden`、class `mg-icon`）。要る名前: search, filter, list, map, clip, plus, close, back, next, person, calendar, clock, pin, car, train, bus, walk, star, folder, share, trash, check, warning, external, menu。Material Symbols の文字アイコンは、マンガ版の画面では使わない（読み込みに失敗すると英単語が出るため） |
| `PageTitle.tsx` | `title`、`icon?`、`children?`（右側の操作）。`.mg-title` と h1 を出し、`data-manga-route-title tabIndex={-1}` を付け、`document.title` を「題｜サトリップ」にする |
| `Sheet.tsx` | `isOpen`、`title`、`onClose`、`children`、`footer?`、`keepOnBackdrop?`。`<dialog className="mg-sheet st-manga">` を `showModal()` で開く。Esc（`cancel` イベント）と背景で閉じ、開いたボタンへ焦点を戻す。開いている間は後ろを動かさない |
| `ConfirmSheet.tsx` | `Sheet` を使った確認。題、説明、実行の言葉、`danger?`、実行中の表示、失敗の文 |
| `Loading.tsx` | `label`。`role="status"`。5秒たったら「サーバーを起こしています。1分ほどかかることがあります。」を足す。下に空の短冊を3つ（網点）出して、読み込み後に位置がずれないようにする |
| `Failed.tsx` | `message`、`onRetry?`、`children?`。`role="alert"` の `.mg-notice--error` |
| `Empty.tsx` | `message`（吹き出し）、`children`（次の操作） |
| `Notice.tsx` | `kind`、`children`、`action?` |
| `Stepper.tsx` | `label`、`value`、`min`、`max`、`unit`、`onChange`。`<output aria-live="polite">`、端でボタンを止める |
| `LoginInvite.tsx` | `title`、`reason`。ログインが要る画面で、ログインしていないときに出す。ボタン「ログインする」「新しく登録する」は今の場所を `next` に付ける |

`src/data/loginPath.ts` に、次の2つとテストを置く。
- `loginPath(next?: string)` … `/login?next=…`。
- `safeNext(value)` … `/` で始まり `//` と `/\` で始まらず、`/login` でないものだけを返す。ほかは `/`。**外の住所へ飛ばさないための守り**なので、必ずこれを通す。

## 2. ヘッダ、メニュー、フッタ

`components/Shared.tsx` の `Layout` と `Header` を作り直す（使う側の書き方は変えない）。外枠は `<div className="mg-page st-manga">`。先頭に「本文へ移る」リンクを置き、本文は `<main id="main">`。画面側の一番外は `<div className="mg-main">`。

- ヘッダの高さは56px。左にロゴ（表紙と同じ `manga-brand`）、右に「プランを作る」（ふつうの黒い枠、44px）とメニュー。**ヘッダでは赤を使わない**（赤は、その画面の主役のボタンに残す）。幅340px以下ではヘッダの「プランを作る」を隠す（メニューにある）。`/create` にいる間も隠す。
- 広い画面（52rem〜）は `mg-nav` に「スポットを探す」「マイスポット」「マイしおり」。今いる所に `aria-current="page"`。
- メニューは全幅で使える。`manga-menu` と同じ開き方（`details`）にし、項目を選ぶ、外を押す、Esc で閉じる。
  - ログイン後: スポットを探す / マイスポット / マイしおり / プランを作る / プロフィール / 設定 / ログアウトする（管理者だけ「管理画面」）。
  - ログイン前: スポットを探す / プランを作る / ログインする / 新しく登録する。
- 管理者のボタンの判定は今のまま。
- フッタは1段: 利用規約 / プライバシー / 特定商取引法に基づく表記 / お問い合わせ、その下に「© 2026 SatoTrip」ではなく `new Date().getFullYear()` を使った年。
- 表紙（`LandingPage.tsx`）は、メニューの言葉だけ同じにする（「プラン一覧」→「マイしおり」、「はじめる」→ ログイン前は「ログインする」、後は「プランを作る」）。「気になる場所をクリップ」の行き先は、スポットを探す画面に変える。フッタの「プラン一覧を見る」は「マイしおりを見る」。ほかの見た目は変えない。

`App.tsx`:
- 画面が変わったときの先頭戻しと h1 への焦点を、`/plan/{id}/order` と `/stay` 以外のすべての画面に広げる。
- `/home` → `/`、`/favorites` → `/myspots`、`/plan/{id}/edit` → `/plan/{id}`、`/hotels/…` → `/plans` に置き換える（`location.replace` で、戻るボタンに残さない）。`Home`、`PlanEditor`、`HotelList` と、そこでしか使わない部品と mock を消す。`FavoriteSpots` は PR 2 で消す。`/myspots` はこの PR の間だけ `FavoriteSpots` を表示する（クリップした一覧が見られなくなる期間を作らない）。
- ログインが要る画面（`/plans`、`/myspots`、`/profile`、`/settings`、`/plan/…`）は、`useAuth().isLoading` の間は `Loading`、ログイン前は `LoginInvite` を出す。サーバーに聞いてから追い出さない。`/create` は開けるままにする（PR 3 で扱う）。

`src/api/client.ts`:
- 401 のとき `#/login` へ送る所は、`loginPath(今のハッシュ)` にする（`upload` も同じ）。ただしログインの要求そのものが 401 のとき（ユーザー名かパスワードの間違い）は、サーバーの文を出して、画面を移さない。今は「認証が必要です」と出て間違いが分からない。
- GET の待ち時間を 30 秒から 75 秒にする（サーバーが起きるのに最大1分かかるため）。ほかは今のまま。

`index.html`:
- 文字の読み込みを `Noto Sans JP` の 400・700・900 だけにする。Space Grotesk は管理画面でも使わないなら外し、`index.css` の見出しの指定は「`'Noto Sans JP', sans-serif`」に変える。Material Symbols は管理画面が使うので残す。明朝（`--st-serif`）は `#/design-preview` が端末の書体で使っているので、変数は残す。
- `<title>` を「サトリップ｜寄り道から、旅がはじまる。」に。
- マンガ版の書体の並びは `"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",system-ui,sans-serif`。`tokens.css` の `--st-gothic` が違うときは、`tokens.ts` と必ず一緒に直す。

## 3. 通知（`components/Toast.tsx`）

- 見た目を `.mg-toasts` / `.mg-toast` に。`showSuccess(message, options?)` などに `action?: { label, onClick }` を2つまで渡せるようにする（今の呼び方はそのまま動くこと）。
- 5秒で消える。操作付きは8秒、失敗は閉じるまで残す。指が乗っている間と、中に焦点がある間は消さない。成功は `role="status"`、失敗は `role="alert"`。同じ文は重ねない。一度に出すのは2つまで。

## 4. 06-1・06-2　ログインと登録（`pages/LoginPage.tsx`）

`.mg-main--form`。題は「ログイン」／「新しく登録」。`#/login?next=…` と `&mode=register` を読む。

ログイン: ユーザー名 → パスワード（「表示する」切り替え付き）→ 赤「ログインする」→ リンク「パスワードを忘れたとき」→ 区切り → 「はじめての方」「新しく登録する」。
登録: お名前 → メールアドレス → ユーザー名（「ログインするときに使います」）→ パスワード（決まりを下に常に書く。サーバーは大文字・小文字・数字・記号も求めるので、`src/data/newPassword.ts` で足りないものをまとめて知らせる）→ 同意のチェック → 赤「登録する」→ 「ログインする」。

- ラベルは `<label>` で結ぶ。placeholder をラベル代わりにしない。`autocomplete` は username / email / name / current-password / new-password、メールは `inputMode="email"`、ユーザー名は `autoCapitalize="none"`。
- 間違いは、その欄の下に書いて `aria-invalid` と `aria-describedby` で結び、最初の欄へ焦点を移す。サーバーの文は上に `Failed`。切り替えても入力は残す。
- 登録は同意が無いと進めない（今と同じ）。リンクは新しいタブ。ボタンは押せるままにし、同意が無ければその場で知らせる。
- 終わったら `safeNext(next)` へ。前の画面の入力や選んだスポットが残っていること（消さない）。
- パスワードを忘れたときは `Sheet`。「登録のメールアドレスに、設定し直すためのリンクを送ります。」→「リンクを送る」→「登録があれば、メールが届きます。」。**登録の有無は言わない。**
- 消す: 「Googleで続ける」、「ログイン状態を保持」、鍵のアイコン。`googleLogin` の API は残してよい。

`pages/ResetPasswordPage.tsx`: 同じ形。題「パスワードの再設定」。token が無いときは「リンクが途中で切れています。」と、ログイン画面からやり直す道。

## 5. プロフィール、設定

`pages/ProfilePage.tsx`（題「プロフィール」、`--form`）
- 写真（72px、「写真を変える」）、お名前、メールアドレス（空なら変えない、の説明は今と同じ）、赤「変更を保存する」。変えていなければ押せず、その理由を書く。
- 「Premium Plan / Active」は消す。うその表示なので。今のプランは `getPlanUsage()` の `plan_name` から、free → 無料、basic → ベーシック、premium → プレミアム。読めなければ何も出さない。残り回数（`remaining`）が0以上のときだけ（-1 は制限なしの意味なので何も出さない）「今月あと○回、プランを作れます」。

`pages/SettingsPage.tsx`（題「設定」、`--form`）
- 並び: パスワードを変える → お支払い・ご契約（特定商取引法の表記がこの名前を指すため）→ お問い合わせ → 退会。
- 消す: 通知の切り替えと言語（どこにも使われていない）。`/preferences` は呼ばない。
- ご契約は `paymentConfigured` が true のときだけ出す。中の値段・説明・Stripe への移動は今のまま変えない。false のときは何も出さない（「準備中」も出さない）。
- 退会は `ConfirmSheet`（danger）。今ある3つの注意とユーザー名の入力、`deleteAccount(ユーザー名)` はそのまま。文の「旅行プラン・お気に入り」は「しおり・クリップ」。

## 6. 情報ページ、見つからない、エラー

- `LegalPages.tsx`: 枠と文字だけを `PageTitle`・`.mg-heading`・`.mg-main--reading`・`.mg-facts` に替える。**本文、日付、事業者情報の文字は1字も変えない**（未記入の所も、そのまま出す）。「トップに戻る」は消してよい（ロゴで戻れる）。
- 見つからないページ: 題「ページが見つかりません」、吹き出し「この先は、まだ道がないようです。」、赤「スポットを探す」と「表紙へ」。
- `ErrorBoundary.tsx`: 題「画面を表示できませんでした」、「読み込み直す」（赤）、「表紙へ」。`declare props:` の書き方は残す。この部品だけは、ほかの部品に頼らず class だけで書く（部品の失敗でエラー画面まで壊れないように）。

## できあがりの条件

- [ ] `tsc` の新しいエラー 0、`package.json`・`dist`・`node_modules` の差分 0
- [ ] `/plans` をログイン前に開く → 誘い → ログイン → `/plans` に戻る
- [ ] 間違ったパスワードで、サーバーの文が出て、画面が移らない
- [ ] `#/login?next=https://…`、`//…` を渡しても、外へ出ない（`safeNext` のテストあり）
- [ ] 古い4つの道が新しい道へ移り、戻るボタンで行き来が止まらない
- [ ] 対象の画面に、動かない設定・「準備中」・英語のメニューが残っていない
- [ ] 情報ページの本文の差分が、タグと class だけ
- [ ] 表紙、順番、過ごし方、管理画面の見た目と動きが変わらない
- [ ] 320px と文字200%で、ヘッダとログインが横にはみ出さない
