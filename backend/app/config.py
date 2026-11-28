from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://prozorro:change_me@localhost:5432/prozorro"

    # --- Синхронізатор Prozorro API (ANU-9) ---
    # Production-хости (не sandbox): https://prozorro-api-docs.readthedocs.io
    prozorro_api: str = "https://public-api.prozorro.gov.ua/api/2.5"
    prozorro_audit_api: str = "https://audit-api.prozorro.gov.ua/api/2.5"

    # Вибірка дослідження (docs/sample-selection.md)
    # Регіони замовника через кому (ANU-21: додано Львівську область)
    sync_regions: str = "Київська область,Львівська область"
    sync_years: str = "2024,2025"               # рік створення тендера
    # З якої дати змін починати стрічку при першому запуску
    sync_start: str = "2024-01-01T00:00:00+02:00"
    # Типи процедур, які не беремо: звіти про договір без конкуренції
    sync_exclude_method_types: str = "reporting"

    sync_workers: int = 8                        # паралельних запитів за картками
    sync_page_limit: int = 1000                  # записів на сторінку стрічки

    @property
    def sync_regions_set(self) -> set[str]:
        return {r.strip() for r in self.sync_regions.split(",") if r.strip()}

    @property
    def sync_years_set(self) -> set[str]:
        return {y.strip() for y in self.sync_years.split(",") if y.strip()}

    @property
    def sync_excluded_types(self) -> set[str]:
        return {t.strip() for t in self.sync_exclude_method_types.split(",") if t.strip()}

    @property
    def psycopg_dsn(self) -> str:
        return self.database_url.replace("postgresql+psycopg://", "postgresql://")


settings = Settings()
