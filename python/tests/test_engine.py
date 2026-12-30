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
