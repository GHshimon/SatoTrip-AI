-- 独自スポットデータベースの新しい表（docs/design/SPOT_CATALOG.md）
--
-- 自動では実行されない。サーバーの起動処理（init_db）からも呼ばれない。
-- 本番へは、オーナーの承認を得てから手で実行する。何度実行しても同じ結果になる。
BEGIN;

-- 値ごとの出どころ。1つのスポットの1つの項目につき1行
CREATE TABLE IF NOT EXISTS spot_facts (
    spot_id          VARCHAR NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    field            VARCHAR NOT NULL,  -- address / phone / position / website / hours / closed / fee
    value            JSONB,             -- 確かめられないときは NULL（推測で埋めない）
    status           VARCHAR NOT NULL CHECK (status IN ('confirmed', 'open_data_only', 'unconfirmed')),
    source_name      VARCHAR,
    source_url       TEXT,
    license          VARCHAR,           -- 公開データの利用条件
    open_data_value  JSONB,             -- 公開データの値が公式と違ったときの元の値
    note             TEXT,
    checked_at       DATE,
    review_due       DATE,              -- この日を過ぎたら「要確認」
    PRIMARY KEY (spot_id, field),
    CHECK ((status = 'unconfirmed') = (value IS NULL)),
    CHECK (status <> 'confirmed' OR (source_url IS NOT NULL AND checked_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ix_spot_facts_review_due ON spot_facts (review_due);

-- 臨時休館。ends_on が NULL なら終わりは未定
CREATE TABLE IF NOT EXISTS spot_closures (
    spot_id     VARCHAR NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    starts_on   DATE NOT NULL,
    ends_on     DATE,
    scope       VARCHAR NOT NULL,       -- 「全館」か、休む部分の名前
    is_full     BOOLEAN NOT NULL,       -- 全体が休みなら TRUE
    reason      VARCHAR,
    source_url  TEXT NOT NULL,
    PRIMARY KEY (spot_id, starts_on, scope),
    CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

-- 人が見つけた話題。動画のデータ、再生数、順位、点数は入れない
CREATE TABLE IF NOT EXISTS spot_topics (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    word         VARCHAR NOT NULL,      -- 自分の言葉で書いた話題
    city         VARCHAR,
    spot_id      VARCHAR REFERENCES spots(id) ON DELETE CASCADE,
    seen_on      DATE NOT NULL,
    seen_at      VARCHAR NOT NULL,      -- 見た場所（Instagram、YouTube、現地など）
    hide_after   DATE NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (hide_after >= seen_on)
);

-- Google の場所のID。写真を出すときだけ使う。ほかの Google の値は入れない
CREATE TABLE IF NOT EXISTS spot_google_links (
    spot_id    VARCHAR PRIMARY KEY REFERENCES spots(id) ON DELETE CASCADE,
    place_id   VARCHAR NOT NULL,
    linked_on  DATE NOT NULL DEFAULT CURRENT_DATE
);

-- Supabase の公開APIから読み書きできないようにする
ALTER TABLE spot_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE spot_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE spot_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE spot_google_links ENABLE ROW LEVEL SECURITY;

COMMIT;
