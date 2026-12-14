from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / "tests" / "samples"


@pytest.fixture(scope="session")
def cfg() -> dict:
    return yaml.safe_load((ROOT / "column_map.yaml").read_text())
