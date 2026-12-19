"""
Configuration for the AI service, read from environment variables (ai-service/.env).
No secrets are hard-coded.
"""
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def _int(name: str, default: int) -> int:
    return int(os.getenv(name, str(default)))


@dataclass(frozen=True)
class Settings:
    database_url: str
    internal_api_key: str
    host: str
    port: int
    environment: str
    # Search tuning
    min_results_before_relaxation: int
    max_relaxation_rounds: int
    vocabulary_cache_seconds: int


def load_settings() -> Settings:
    database_url = os.getenv("DATABASE_URL", "")
    if not database_url:
        raise RuntimeError("DATABASE_URL is not set. Copy ai-service/.env.example to ai-service/.env.")

    environment = os.getenv("AI_ENV", "development")
    internal_api_key = os.getenv("AI_SERVICE_KEY", "")
    if not internal_api_key and environment != "test":
        raise RuntimeError(
            "AI_SERVICE_KEY is not set. Use the same value as AI_SERVICE_KEY in backend/.env."
        )

    return Settings(
        database_url=database_url,
        internal_api_key=internal_api_key,
        host=os.getenv("AI_HOST", "127.0.0.1"),
        port=_int("AI_PORT", 8000),
        environment=environment,
        min_results_before_relaxation=_int("MIN_RESULTS_BEFORE_RELAXATION", 3),
        max_relaxation_rounds=_int("MAX_RELAXATION_ROUNDS", 2),
        vocabulary_cache_seconds=_int("VOCABULARY_CACHE_SECONDS", 60),
    )


settings = load_settings()
