"""Isolate the suite BEFORE anything imports `app`.

`app.core` builds the SQLAlchemy engine at import time and loads backend/.env. The fixtures drop
every table, so if the engine were built from .env they would wipe the developer's real database.
"""
import os
import tempfile
from pathlib import Path

_DB = Path(tempfile.mkdtemp(prefix="boundaryverse-tests-")) / "test.db"
os.environ.update(
    DATABASE_URL=f"sqlite:///{_DB}",
    JWT_SECRET="s" * 48,
    ADMIN_EMAIL="admin@boundaryverse.test",
    ADMIN_PASSWORD="AdminPassword123!",
    GEMINI_API_KEY="",
    GEMINI_MODEL="",
    VAPID_PUBLIC_KEY="",
    VAPID_PRIVATE_KEY="",
    VAPID_SUBJECT="",
    SIM_INTERVAL_SECONDS="0.05",
    DEMO_AUTOSTART="0",
)

import pytest  # noqa: E402

from app import sim  # noqa: E402
from app.core import engine  # noqa: E402
from app.main import seed  # noqa: E402
from app.models import Base  # noqa: E402

if engine.url.get_backend_name() != "sqlite" or "boundaryverse-tests-" not in str(engine.url):
    raise RuntimeError(f"Refusing to run destructive test fixtures against {engine.url!r}")


@pytest.fixture(scope="module", autouse=True)
def _clean_db_per_module():
    Base.metadata.drop_all(engine)
    seed()
    sim.reset_rate_limits()
    yield
