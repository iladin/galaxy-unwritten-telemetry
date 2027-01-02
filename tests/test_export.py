import json
import os
import tempfile
import time
import unittest
import threading
from pathlib import Path
from types import SimpleNamespace
from telemetry import EXPORT, Hub, changes, poll_export, read_export


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "Telemetry.json"
        self.data = {"schema": 1, "game_time": 42, "credits": 100,
                     "ship": {"id": 1, "sector": 2, "x": 1, "y": 2, "z": 3,
                              "shield": 90, "hull": 100, "speed": 125},
                     "sector": {"id": 2, "name": "Haven", "owner": "Helion"}, "ships_total": 75,
                     "ships": [{"id": 1}, {"id": 3, "x": 1, "y": 2, "z": 6, "hostile": True},
                               {"id": 4, "x": 1, "y": 2, "z": 9, "km": 6.01, "hostile": False}],
                     "stations": [{"id": 9, "name": "Dock", "x": 4, "y": 6, "z": 3}]}

    def write(self):
        self.path.write_text(json.dumps(self.data), encoding="utf-8")

    def test_schema(self):
        self.write()
        now = read_export(self.path, 10)
        self.assertEqual(now["ship"]["speed_ms"], 125)
        self.assertIsNone(now["ship"]["armor"])
        self.assertEqual(now["sector"]["id"], 2)
        self.assertEqual(len(now["hostiles"]), 1)
        self.data["ship"]["shield"] = 80
        self.write()
        self.assertEqual(changes(now, read_export(self.path, 10))[0][0], "shield_hit")

    def test_stale(self):
        self.write()
        old = time.time() - 60
        os.utime(self.path, (old, old))
        with self.assertRaisesRegex(ValueError, "No fresh data"):
            read_export(self.path, 10)

    def test_invalid(self):
        self.path.write_text("{", encoding="utf-8")
        with self.assertRaises(ValueError):
            read_export(self.path, 10)
        self.data["schema"] = 2
        self.write()
        with self.assertRaises(ValueError):
            read_export(self.path, 10)

    def test_no_ship(self):
        self.data.pop("ship")
        self.write()
        self.assertIsNone(read_export(self.path, 10)["ship"])

    def test_same_words_as_companion_link(self):
        """The dashboard sorts by distance and colours by stance; both backends must give them."""
        self.write()
        now = read_export(self.path, 10)
        self.assertEqual([(s["id"], s["distance"], s["stance"]) for s in now["ships"]],
                         [(3, 3.0, "hostile"), (4, 6.01, None)])
        self.assertEqual(now["sector"], {"id": 2, "name": "Haven", "owner": "Helion"})
        self.assertEqual(now["stations"][0]["distance"], 5.0)
        self.assertEqual(now["ships_total"], 75)

    def test_docked(self):
        self.write()
        before = read_export(self.path, 10)
        self.data["ship"].update(docked_at=0, docked_name="Haven Dock")
        self.write()
        now = read_export(self.path, 10)
        self.assertTrue(now["ship"]["docked"])
        self.assertEqual(changes(before, now), [("docked", {"where": "Haven Dock"})])

    def test_missing_file_says_what_to_do(self):
        hub, stop = Hub(), threading.Event()
        args = SimpleNamespace(export_file=self.path, stale_after=10, interval=0.01)
        worker = threading.Thread(target=poll_export, args=(hub, args, stop))
        q = hub.listen()
        q.get(timeout=5)
        worker.start()
        try:
            status = q.get(timeout=5)[1]
            self.assertFalse(status["connected"])
            self.assertIn("GalaxyTelemetry mod", status["status"])
            self.write()
            while not status["connected"]:
                status = q.get(timeout=5)[1]
            self.assertEqual(status["game"]["ship"]["id"], 1)
        finally:
            stop.set()
            worker.join(5)

    def test_mod_package(self):
        """The game names the file after the mod's id, and the reader looks for that name."""
        mod = Path(__file__).resolve().parents[1] / "mod" / "GalaxyTelemetry"
        info = json.loads((mod / "mod.json").read_text(encoding="utf-8"))
        self.assertEqual(info["id"] + ".json", EXPORT.name)
        self.assertEqual(info["format"], 2)
        self.assertTrue((mod / "Scripts" / "telemetry.lua").is_file())
