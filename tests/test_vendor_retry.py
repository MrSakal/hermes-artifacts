"""A library a page could not load (the host was away for a moment) is asked for again by the next export."""

import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

TYPES = Path(__file__).resolve().parent.parent / "plugin/hermes_artifacts/types"


class VendorRetryTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_a_failed_load_is_not_kept(self):
        for page, function in (("slides/slides.js", "lib"), ("design/design.js", "lib"), ("design-system/ds-page.js", "lib"), ("doc/exports.js", "library")):
            with self.subTest(page):
                source = (TYPES / page).read_text(encoding="utf-8")
                loader = re.search(rf"( +)var \w+ = \{{\}};\n\1function {function}\(.*?\n\1\}}\n", source, re.S).group(0) + f"\nvar hm = {{ vendor: name => window.hermes.vendor(name) }}, load = {function};\n"
                script = "const T = { noLib: 'none' }; let asked = 0; globalThis.window = globalThis;\n" + loader + """
                  window.hermes = { vendor: () => ++asked === 1 ? Promise.reject(new Error("away")) : Promise.resolve("globalThis.Library = { made: 1 }") };
                  (async () => {
                    const first = await load("library.js", "Library").catch(error => error.message);
                    const both = await Promise.all([load("library.js", "Library"), load("library.js", "Library")]);
                    process.stdout.write(JSON.stringify([first, both[0].made, asked]));
                  })();"""
                run = subprocess.run(["node", "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=60)
                self.assertEqual((run.returncode, run.stdout), (0, json.dumps(["away", 1, 2], separators=(",", ":"))), run.stderr)


if __name__ == "__main__":
    unittest.main()
