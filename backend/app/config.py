"""Application settings loaded from environment variables."""

from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


def _default_data_dir() -> Path:
    """Resolve the repository data directory for both local dev and Docker layouts."""
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "data"
        if candidate.is_dir():
            return candidate
    return here.parents[2] / "data"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    cors_origins: str = "http://localhost:3000,http://localhost:5173"
    log_level: str = "INFO"
    data_dir: Path = _default_data_dir()
    csa_db_path: Path | None = None

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def demo_dir(self) -> Path:
        return self.data_dir / "demo"

    @property
    def templates_dir(self) -> Path:
        return self.data_dir / "templates"

    @property
    def db_path(self) -> Path:
        if self.csa_db_path is not None:
            return self.csa_db_path
        return self.data_dir / "local" / "analytics.db"


settings = Settings()
