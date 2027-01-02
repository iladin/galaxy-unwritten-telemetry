import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from telemetry import read_export, changes


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "Telemetry.json"
        self.data = {"schema": 1, "game_time": 42, "credits": 100,
                     "ship": {"id": 1, "sector": 2, "x": 1, "y": 2, "z": 3,
                              "shield": 90, "hull": 100, "speed": 125},
                     "ships": [{"id": 1}, {"id": 3, "hostile": True}]}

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
        with self.assertRaisesRegex(ValueError, "stale"):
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
