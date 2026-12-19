"""
PostgreSQL access for the AI service (psycopg 3 connection pool).

The AI service only READS from the database (products, categories, synonyms).
Task tracking is written by the Express backend, which owns the task lifecycle.
"""
from contextlib import contextmanager

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.config import settings

_pool: ConnectionPool | None = None


def get_pool() -> ConnectionPool:
    global _pool
    if _pool is None:
        _pool = ConnectionPool(
            conninfo=settings.database_url,
            min_size=1,
            max_size=5,
            kwargs={"row_factory": dict_row},
            open=True,
            timeout=5,
        )
    return _pool


@contextmanager
def connection():
    with get_pool().connection() as conn:
        # Read-only transaction: the AI layer cannot modify data by mistake.
        conn.read_only = True
        yield conn


def fetch_all(sql: str, params: tuple | dict | None = None) -> list[dict]:
    with connection() as conn, conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def fetch_one(sql: str, params: tuple | dict | None = None) -> dict | None:
    rows = fetch_all(sql, params)
    return rows[0] if rows else None


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None
