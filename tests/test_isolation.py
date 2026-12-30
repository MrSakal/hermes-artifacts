"""The tests never use the user's own Hermes: 177 test artifacts once landed in its data folder."""

import sys
import unittest
from pathlib import Path

import _tmp

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "plugin"))
from hermes_artifacts import store


class IsolationTests(unittest.TestCase):
    def test_artifacts_and_the_hermes_home_are_in_the_runs_own_folder(self):
        run_dir = Path(_tmp.tempfile.gettempdir()).resolve()
        for folder in (store.root(), store.hermes_home()):
            self.assertIn(run_dir, folder.resolve().parents, folder)


if __name__ == "__main__":
    unittest.main()
