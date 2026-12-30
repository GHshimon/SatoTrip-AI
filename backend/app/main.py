"""
FastAPIメインアプリケーション
"""
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from app.config import settings
from app.utils.database import init_db
from app.utils.storage import ensure_upload_dir
from app.api import auth, plans, spots, users, data_collection, admin, hotels, folders, ai_agent, api_keys, favorites, payments, itineraries
from contextlib import asynccontextmanager
from sqlalchemy.exc import OperationalError
import asyncio
import logging

# ロギング設定
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

# データベース初期化
# DB（Supabase 無料枠）は使われないと自動停止する。起動処理の中で接続失敗をそのまま
# 外へ出すと uvicorn が終了コード3で落ちるため、起動とは切り離して裏で再試行する。
DB_RETRY_MAX_DELAY_SEC = 60


async def _init_db_with_retry(app: FastAPI):
    delay = 2
    while True:
        try:
            await asyncio.to_thread(init_db)
            logger.info("データベース初期化完了")
            return
        except OperationalError as exc:
            logger.error("データベースに接続できません。%s秒後に再試行します: %s", delay, exc.orig)
        except Exception:
            logger.exception("データベース初期化に失敗しました。%s秒後に再試行します", delay)
        await asyncio.sleep(delay)
        delay = min(delay * 2, DB_RETRY_MAX_DELAY_SEC)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """アプリケーション起動・終了時の処理"""
    task = asyncio.create_task(_init_db_with_retry(app))
    yield
    task.cancel()


# FastAPIアプリケーション作成
# 本番では API ドキュメント（/docs, /redoc, /openapi.json）を無効化する
_is_production = getattr(settings, "ENVIRONMENT", "development") == "production"
app = FastAPI(
    title="SatoTrip API",
    description="SatoTrip旅行プラン生成API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if _is_production else "/docs",
    redoc_url=None if _is_production else "/redoc",
    openapi_url=None if _is_production else "/openapi.json",
)

# CORS設定
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    # Vercel プレビュー（コミットごとにサブドメインが変わる）を正規表現で許可する。
    # 静的リスト（本番URL）に加え、これにマッチしたオリジンも許可される。
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ルーター登録
app.include_router(auth.router)
app.include_router(plans.router)
app.include_router(itineraries.router)
app.include_router(spots.router)
app.include_router(users.router)
app.include_router(data_collection.router)
app.include_router(admin.router)
app.include_router(hotels.router)
app.include_router(folders.router)
app.include_router(ai_agent.router)
app.include_router(api_keys.router)
app.include_router(favorites.router)
app.include_router(payments.router)

# アップロードされたファイル（アバター等）を /uploads で配信
app.mount("/uploads", StaticFiles(directory=ensure_upload_dir()), name="uploads")


# エラーハンドリング
@app.exception_handler(OperationalError)
async def database_unavailable_handler(request: Request, exc: OperationalError):
    """DBに接続できないときは、落ちずに503を返す"""
    logger.error("データベースに接続できません: %s", exc.orig)
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": "データベースに接続できません。しばらくしてからお試しください"},
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """グローバル例外ハンドラー"""
    logger.error(f"未処理のエラー: {str(exc)}", exc_info=True)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "内部サーバーエラーが発生しました"}
    )


# ヘルスチェック
@app.get("/health")
async def health_check():
    """ヘルスチェックエンドポイント"""
    return {"status": "ok"}


# ルート
@app.get("/")
async def root():
    """ルートエンドポイント"""
    return {
        "message": "SatoTrip API",
        "version": "1.0.0",
        "docs": "/docs"
    }

