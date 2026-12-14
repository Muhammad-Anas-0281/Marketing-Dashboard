from pathlib import Path

import pytest

from src.readers import load_config

ROOT = Path(__file__).parents[1]
FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(scope="session")
def config():
    return load_config(ROOT / "config" / "column_map.yaml")
