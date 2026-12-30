import io
import json
import math
import unittest
from contextlib import redirect_stdout

from darkflow import PRESETS, Simulation, __version__
from darkflow.cli import main


class EngineTests(unittest.TestCase):
    def test_presets(self):
        self.assertEqual(set(PRESETS), {"halo", "spiral", "merger", "collapse"})

    def test_unknown_preset(self):
        with self.assertRaises(ValueError):
            Simulation("nope")

    def test_deterministic(self):
        a = Simulation("spiral", n=60, seed=5)
        b = Simulation("spiral", n=60, seed=5)
        a.run(15)
        b.run(15)
        self.assertEqual(a.stats(), b.stats())

    def test_seed_changes_result(self):
        a = Simulation("halo", n=60, seed=1).stats()
        b = Simulation("halo", n=60, seed=2).stats()
        self.assertNotEqual(a["potential"], b["potential"])

    def test_zero_momentum(self):
        s = Simulation("merger", n=80, seed=3)
        self.assertAlmostEqual(sum(s.vx) / s.n, 0.0, places=9)
        self.assertAlmostEqual(sum(s.vy) / s.n, 0.0, places=9)

    def test_baryon_fraction(self):
        s = Simulation("spiral", n=100, seed=1).stats()
        self.assertAlmostEqual(s["dark_fraction"], 0.83, places=6)
        self.assertEqual(Simulation("halo", n=50, seed=1).stats()["dark_fraction"], 1.0)

    def test_energy_roughly_conserved(self):
        s = Simulation("halo", n=100, seed=1)
        e0 = s.stats()["total_energy"]
        s.run(80)
        e1 = s.stats()["total_energy"]
        self.assertLess(abs((e1 - e0) / e0), 0.05)

    def test_hubble_grows_scale_factor(self):
        s = Simulation("halo", n=50, seed=1, hubble=0.01)
        s.run(20)
        self.assertGreater(s.stats()["scale_factor"], 1.0)

    def test_spectrum_shape(self):
        s = Simulation("spiral", n=100, seed=1)
        spec = s.spectrum()
        self.assertEqual(len(spec), 15)
        self.assertTrue(all(math.isfinite(p) and p >= 0 for _, p in spec))

    def test_csv(self):
        csv = Simulation("halo", n=10, seed=1).to_csv().splitlines()
        self.assertEqual(len(csv), 11)
        self.assertTrue(csv[0].startswith("x,y,vx,vy"))


class CliTests(unittest.TestCase):
    def test_json(self):
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = main(["run", "--preset", "halo", "-n", "40", "--steps", "5", "--json"])
        self.assertEqual(rc, 0)
        data = json.loads(buf.getvalue())
        self.assertEqual(data["version"], __version__)
        self.assertEqual(data["final"]["step"], 5)

    def test_presets_command(self):
        buf = io.StringIO()
        with redirect_stdout(buf):
            self.assertEqual(main(["presets"]), 0)
        self.assertIn("spiral", buf.getvalue())


if __name__ == "__main__":
    unittest.main()


class UpdateTests(unittest.TestCase):
    def test_version_compare(self):
        from darkflow.update import is_newer, parse_version

        self.assertEqual(parse_version("0.0.3"), (0, 0, 3))
        self.assertTrue(is_newer("0.0.4", "0.0.3"))
        self.assertTrue(is_newer("0.1.0", "0.0.9"))
        self.assertTrue(is_newer("1.0", "0.9.9"))
        self.assertFalse(is_newer("0.0.3", "0.0.3"))
        self.assertFalse(is_newer("0.0.2", "0.0.3"))
        self.assertFalse(is_newer("0.0.3.0", "0.0.3"))
        with self.assertRaises(ValueError):
            parse_version("x")

    def test_install_command(self):
        import sys
        from unittest import mock

        from darkflow import update

        with mock.patch.object(sys, "prefix", "/home/u/.local/share/pipx/venvs/darkflowsim"):
            self.assertEqual(update.install_command(), ["pipx", "upgrade", "darkflowsim"])
        with mock.patch.object(sys, "prefix", "/usr"):
            self.assertEqual(update.install_command()[1:], ["-m", "pip", "install", "--upgrade", "darkflowsim"])

    def test_update_paths(self):
        from unittest import mock

        from darkflow import update, __version__

        with mock.patch.object(update, "latest_version", return_value=__version__):
            self.assertEqual(update.run_update(), 0)
        with mock.patch.object(update, "latest_version", return_value="99.0.0"), \
                mock.patch.object(update.subprocess, "call") as call:
            self.assertEqual(update.run_update(check=True), 0)
            call.assert_not_called()
        with mock.patch.object(update, "latest_version", side_effect=OSError("offline")):
            self.assertEqual(update.run_update(), 2)


class ServeTests(unittest.TestCase):
    def test_serves_only_the_interface(self):
        import threading
        import urllib.error
        import urllib.request

        from darkflow.serve import make_server

        server = make_server("127.0.0.1", 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_address[1]}"
        try:
            with urllib.request.urlopen(base + "/") as r:
                self.assertEqual(r.status, 200)
                self.assertIn("text/html", r.headers["Content-Type"])
                body = r.read().decode()
                self.assertIn("DarkFlow", body)
                self.assertIn('from "/engine.js"', body)
            with urllib.request.urlopen(base + "/engine.js") as r:
                self.assertIn("javascript", r.headers["Content-Type"])
                self.assertIn("export class Simulation", r.read().decode())
            with urllib.request.urlopen(base + "/api/version") as r:
                self.assertEqual(json.load(r), {"version": __version__})
            for bad in ("/pyproject.toml", "/%2e%2e/engine.py", "/nope", "/web/index.html"):
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(base + bad)
                self.assertEqual(ctx.exception.code, 404, bad)
        finally:
            server.shutdown()
            server.server_close()

    def test_bad_port(self):
        self.assertEqual(main(["serve", "--port", "99999"]), 2)
