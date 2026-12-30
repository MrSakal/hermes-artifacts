"""The dashboard and the host's own chrome: one version bar (the host's)."""

import unittest
from pathlib import Path

DASHBOARD = Path(__file__).resolve().parent.parent / "plugin" / "hermes_artifacts" / "types" / "dashboard"


class DashboardChromeTests(unittest.TestCase):
    def test_no_second_version_bar(self):
        source = (DASHBOARD / "dashboard.js").read_text(encoding="utf-8")
        css = (DASHBOARD / "dashboard.css").read_text(encoding="utf-8")
        self.assertNotIn("dash-version-bar", source + css)
        # the one thing the host's bar can't say stays in the History panel
        self.assertIn("n === shownVersion ? h(\"p\", { \"class\": \"src-meta\", style: \"margin:8px 0 0\", text: T.hEarlier })", source)


if __name__ == "__main__":
    unittest.main()
