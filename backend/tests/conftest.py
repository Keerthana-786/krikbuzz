import pytest
from app import sim
from app.core import engine
from app.main import seed
from app.models import Base


@pytest.fixture(scope="module", autouse=True)
def _clean_db_per_module():
    """Reset SQLite test DB before each test module so the full pytest suite is order-independent."""
    Base.metadata.drop_all(engine)
    seed()
    sim.reset_rate_limits()
    yield
