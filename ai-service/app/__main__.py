"""
Start the AI service:   python -m app
(equivalent to: uvicorn app.main:app --host 127.0.0.1 --port 8000)
"""
import logging

import uvicorn

from app.config import settings

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.environment == "development",
    )
