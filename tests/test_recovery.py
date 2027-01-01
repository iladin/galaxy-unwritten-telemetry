import threading
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import telemetry


class RecoveryTests(unittest.TestCase):
    def test_reconnect_after_transport_or_schema_failure(self):
        for failure in (telemetry.LinkError("timeout"), {"unexpected": True}):
            with self.subTest(failure=failure):
                stop = threading.Event()
                hub = telemetry.Hub()
                first, second = Mock(), Mock()
                first.proc.poll.return_value = None

                def first_call(name, **kwargs):
                    if name == "state":
                        if isinstance(failure, Exception):
                            raise failure
                        return failure

                def second_call(name, **kwargs):
                    if name == "state":
                        stop.set()
                        return {"state": {"time": 1}}

                first.call.side_effect = first_call
                second.call.side_effect = second_call
                args = SimpleNamespace(tool="mock", pilot_dir=None,
                                       name="TELEMETRY", interval=0)
                snapshots = hub.listen()
                with patch.object(telemetry, "PilotLink", side_effect=[first, second]), patch.object(stop, "wait", return_value=False):
                    telemetry.poll(hub, args, stop)
                first.close.assert_called_once()
                second.close.assert_called_once()
                first.call.assert_any_call("release_pilot")
                second.call.assert_any_call("release_pilot")
                frames = []
                while not snapshots.empty():
                    frames.append(snapshots.get_nowait())
                self.assertTrue(any(k == "telemetry" and not d["connected"]
                                    and d["status"] != "starting" for k, d in frames))
                self.assertTrue(hub.latest["connected"])


if __name__ == "__main__":
    unittest.main()
