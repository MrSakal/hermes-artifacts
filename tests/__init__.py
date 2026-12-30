"""Run as a package (python -m unittest tests.test_x): the test modules import their helpers (_tmp, _browser,
_dom) by bare name, as they do when discovered from this folder."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
