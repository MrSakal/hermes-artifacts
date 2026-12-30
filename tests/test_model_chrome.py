"""The model viewer tells the host's Edit menu and shortcut list only keys its own handler answers."""

import re
import unittest
from pathlib import Path

MODEL_JS = Path(__file__).resolve().parent.parent / "plugin" / "hermes_artifacts" / "types" / "model" / "model.js"


class ModelChromeTests(unittest.TestCase):
    def test_declared_shortcuts_are_handled(self):
        source = MODEL_JS.read_text(encoding="utf-8")
        declaration = source[source.index("window.hermes.chrome({ edit: [\"undo\", \"redo\""):]
        declaration = declaration[:declaration.index(".catch(")]
        declared_keys = re.findall(r'keys: "([^"]+)"', declaration)
        self.assertIn("Ctrl+Z", declared_keys)
        handler = source[source.index("// ------------------------------------------------------------------ keys"):]
        action_map = handler[handler.index("var act = {"):handler.index("}[lk]")]
        handled_single_keys = set(re.findall(r'[\s{,]"?([a-z0-9])"?: ', action_map))
        for key in declared_keys:
            if "\\u2190" in key:
                self.assertIn("ArrowLeft", handler)
            elif key.startswith("Shift+"):
                self.assertRegex(action_map, r"\b%s: e\.shiftKey \?" % key[-1].lower())
            elif key.startswith("Ctrl+"):
                self.assertIn('lk === "%s"' % key.split("+")[-1].lower(), handler, key)
            elif key == "Delete":
                self.assertIn('k === "Delete"', handler)
            else:
                self.assertIn(key.lower(), handled_single_keys, key)


if __name__ == "__main__":
    unittest.main()
