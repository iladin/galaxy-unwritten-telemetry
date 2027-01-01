import unittest
from telemetry import shape, changes, Hub

def snapshot(x=0, shield=100, time=1, credits=100):
    return {"state": {"time": time, "player": {"credits": credits},
        "player_ship": {"id": 1, "name": "Test", "class": "Scout",
            "sector": 2, "sector_name": "Test sector", "x": x, "y": 0,
            "z": 0, "shield": shield, "hull": 100, "armor": 100},
        "places": [{"sector": {"id": 2}, "ships": [
            {"id": 1}, {"id": 3, "stance": "hostile"}]}]}}

class TelemetryTests(unittest.TestCase):
    def test_speed_damage_and_credits(self):
        before = shape(snapshot(), None)
        after = shape(snapshot(x=1, shield=90, time=3, credits=200), before)
        self.assertEqual(after["ship"]["speed_ms"], 500)
        self.assertEqual(len(after["hostiles"]), 1)
        self.assertEqual([name for name, _ in changes(before, after)],
                         ["shield_hit", "credits_changed"])

    def test_no_ship(self):
        before = shape(snapshot(), None)
        after = shape({"state": {}}, before)
        self.assertIsNone(after["ship"])
        self.assertEqual(changes(before, after)[0][0], "ship_lost")

    def test_hub(self):
        hub = Hub()
        listener = hub.listen()
        self.assertFalse(listener.get_nowait()[1]["connected"])
        hub.publish("telemetry", {"connected": True})
        self.assertTrue(listener.get_nowait()[1]["connected"])
        hub.forget(listener)
        self.assertNotIn(listener, hub.listeners)

if __name__ == "__main__":
    unittest.main()
