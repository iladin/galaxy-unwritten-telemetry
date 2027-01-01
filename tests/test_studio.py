import json
import threading
import unittest
from urllib.request import urlopen
from telemetry import Hub, LocalServer, make_handler

class StudioTests(unittest.TestCase):
    def test_local_studio_and_stream(self):
        hub, stop = Hub(), threading.Event()
        server = LocalServer(("127.0.0.1", 0), make_handler(hub, 0, stop))
        port = server.server_port
        server.RequestHandlerClass = make_handler(hub, port, stop)
        server.daemon_threads = True
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        base = f"http://127.0.0.1:{port}"
        try:
            with urlopen(base + "/studio", timeout=5) as response:
                self.assertIn(b"COCKPIT STUDIO", response.read())
            data = {"connected": True, "game": {"ship": {"shield": 75}}}
            hub.publish("telemetry", data)
            with urlopen(base + "/telemetry", timeout=5) as response:
                self.assertEqual(json.load(response), data)
            with urlopen(base + "/stream", timeout=5) as response:
                self.assertEqual(response.readline().strip(), b"event: telemetry")
                self.assertEqual(json.loads(response.readline()[6:]), data)
        finally:
            stop.set()
            server.shutdown()
            server.server_close()
            worker.join(5)
