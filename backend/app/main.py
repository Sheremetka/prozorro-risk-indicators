from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api import router as api_router
from app.db import engine

app = FastAPI(
    title="Prozorro Risk Indicators",
    description="Порівняльне оцінювання ризик-індикаторів публічних закупівель (Prozorro, E-Data)",
    version="0.2.0",
)
app.include_router(api_router)


@app.get("/health")
def health():
    """Перевіряє, що бекенд живий і має з'єднання з базою."""
    try:
        with engine.connect() as conn:
            version = conn.execute(text("SELECT version()")).scalar_one()
            schemas = conn.execute(
                text(
                    "SELECT schema_name FROM information_schema.schemata "
                    "WHERE schema_name IN ('raw', 'core', 'analytics') ORDER BY 1"
                )
            ).scalars().all()
        return {"status": "ok", "database": version.split(",")[0], "schemas": schemas}
    except Exception as exc:  # noqa: BLE001
        return JSONResponse(status_code=503, content={"status": "error", "detail": str(exc)})
