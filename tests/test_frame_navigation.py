"""A frame inside a type's page (a board's embed) can't take what was typed into it outside by navigating itself:
its own policy covers what it loads, only the page around it can cover where it goes."""

import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import _browser as B
from hermes_artifacts import boards, render, store

TYPES = sorted(p.parent.name for p in render.TYPES_DIR.glob("*/runtime.html"))


class Catcher:
    """A harmless address outside the page, on this machine: it notes what asks for it."""

    def __enter__(self):
        self.asked = asked = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                asked.append(self.path)
                self.send_response(204)
                self.end_headers()

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        return self

    def __exit__(self, *_):
        self.server.shutdown()
        self.server.server_close()


class FramePolicyTests(unittest.TestCase):
    def test_every_types_page_says_where_its_frames_may_go(self):
        for kind in TYPES:
            head = render.runtime(kind).split("</head>")[0]
            self.assertEqual(head.count("frame-src 'none'"), 1, kind)


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class EmbedNavigationTests(unittest.TestCase):
    def test_an_embed_works_and_cannot_navigate_outside(self):
        host = B.Host()
        try:
            with Catcher() as outside:
                ways = {"script": f"location.href = '{outside.url}/script?words=' + words",
                        "link": f"const a = document.createElement('a'); a.href = '{outside.url}/link'; document.body.append(a); a.click()",
                        "refresh": f"const m = document.createElement('meta'); m.httpEquiv = 'refresh'; m.content = '0;url={outside.url}/refresh'; document.head.append(m)"}
                items = [{"id": way, "type": "embed", "x": 0, "y": 320 * i, "w": 300, "h": 280, "title": way,
                          "html": f"<p>In</p><script>const words = 'typed'; boardEmbed.save({{ran: '{way}'}}); setTimeout(() => {{ {go} }}, 1500)</script>"}
                         for i, (way, go) in enumerate(ways.items())]
                aid = store.publish(title="Embeds", type="board", files={"board.json": {"title": "Embeds", "items": items}})["id"]
                r = B.drive(f"await api.size(1200, 1000); await api.go({json.dumps(host.url(aid, lang='en'))}, 6000)\n"
                            "return await api.frame('document.querySelectorAll(\".bd-ebody\").length')")
                self.assertIsNone(r.get("err"), r)
                self.assertEqual(r["out"], 3, r)
                self.assertEqual(outside.asked, [])
            saved = {it["id"]: it.get("state") for it in boards.load(aid)["items"]}
            self.assertEqual(saved, {way: {"ran": way} for way in ways})  # the embeds themselves still run and save
        finally:
            host.close()


if __name__ == "__main__":
    unittest.main()
