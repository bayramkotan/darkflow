"""DarkFlow engine.

A small 2D toy model of dark-matter structure formation:

* NFW-profile initial conditions (dark matter halo + optional baryon disk)
* Barnes-Hut quadtree gravity, Plummer softening
* adaptive global time step with a kick-drift-kick leapfrog
* SPH-like Gaussian-kernel density estimate
* toy gas thermodynamics (conduction, compression heating, cooling)
* optional Hubble flow

The same algorithm is implemented in the Python, Rust and JavaScript
packages. It is a teaching/visualisation model, not a production
cosmology code: it is 2D, uses arbitrary units and G = 1.
"""

from __future__ import annotations

import math

G = 1.0
CX = 500.0
CY = 500.0
M_TOTAL = 2.0e5
BARYON_FRACTION = 0.17
EPS = 6.0
THETA = 0.5
ETA = 0.15
DT_MIN = 0.02
DT_MAX = 0.5
SPH_H = 60.0
SPH_EVERY = 5
MAX_DEPTH = 32

PRESETS = {
    "halo": "Isolated NFW dark matter halo (no baryons)",
    "spiral": "NFW halo with a rotating baryon disk and two spiral arms",
    "merger": "Two NFW halos falling into each other (bullet-cluster style)",
    "collapse": "Cold uniform disc collapsing under its own gravity",
}


def _imul(a: int, b: int) -> int:
    return (a * b) & 0xFFFFFFFF


class Rng:
    """mulberry32: tiny, seedable and identical in Python, Rust and JS."""

    def __init__(self, seed: int):
        self.a = seed & 0xFFFFFFFF

    def random(self) -> float:
        self.a = (self.a + 0x6D2B79F5) & 0xFFFFFFFF
        t = self.a
        t = _imul(t ^ (t >> 15), t | 1)
        t = (t ^ ((t + _imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

    def gauss(self) -> float:
        u1 = max(self.random(), 1e-12)
        u2 = self.random()
        return math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * math.pi * u2)


def _m(x: float) -> float:
    return math.log(1.0 + x) - x / (1.0 + x)


def _sample_nfw(rng: Rng, rs: float, c: float) -> float:
    target = rng.random() * _m(c)
    lo, hi = 0.0, c
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        if _m(mid) < target:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi) * rs


def _vcirc(r: float, rs: float, c: float, mtot: float) -> float:
    x = min(r / rs, c)
    return math.sqrt(G * mtot * _m(x) / _m(c) / max(r, 1e-6))


def _halo(rng, count, cx, cy, rs, c, mtot, bvx, bvy):
    out = []
    for _ in range(count):
        r = _sample_nfw(rng, rs, c)
        th = 2.0 * math.pi * rng.random()
        sign = 1.0 if rng.random() < 0.5 else -1.0
        f = 0.6 + 0.3 * rng.random()
        gx = rng.gauss()
        gy = rng.gauss()
        vc = _vcirc(r, rs, c, mtot)
        x = cx + r * math.cos(th)
        y = cy + r * math.sin(th)
        vx = -math.sin(th) * vc * f * sign + 0.3 * vc * gx + bvx
        vy = math.cos(th) * vc * f * sign + 0.3 * vc * gy + bvy
        out.append((x, y, vx, vy))
    return out


def _round(x: float) -> int:
    return int(math.floor(x + 0.5))


def _initial_conditions(preset: str, n: int, seed: int):
    rng = Rng(seed)
    mp = M_TOTAL / n
    pts = []
    baryon = []
    if preset == "halo":
        pts = _halo(rng, n, CX, CY, 80.0, 4.0, M_TOTAL, 0.0, 0.0)
        baryon = [False] * n
    elif preset == "spiral":
        nb = _round(BARYON_FRACTION * n)
        rd = 35.0
        norm = 1.0 - math.exp(-5.0)
        for _ in range(nb):
            u = rng.random()
            r = -rd * math.log(1.0 - u * norm)
            k = 0.0 if rng.random() < 0.5 else math.pi
            th = k + 0.025 * r + 0.35 * rng.gauss()
            gx = rng.gauss()
            gy = rng.gauss()
            vc = _vcirc(r, 80.0, 4.0, M_TOTAL)
            x = CX + r * math.cos(th)
            y = CY + r * math.sin(th)
            vx = -math.sin(th) * vc * 0.95 + 0.05 * vc * gx
            vy = math.cos(th) * vc * 0.95 + 0.05 * vc * gy
            pts.append((x, y, vx, vy))
        pts += _halo(rng, n - nb, CX, CY, 80.0, 4.0, M_TOTAL, 0.0, 0.0)
        baryon = [True] * nb + [False] * (n - nb)
    elif preset == "merger":
        na = n // 2
        nbh = n - na
        pts += _halo(rng, na, CX - 140.0, CY - 50.0, 55.0, 4.0, mp * na, 3.0, 1.0)
        pts += _halo(rng, nbh, CX + 140.0, CY + 50.0, 55.0, 4.0, mp * nbh, -3.0, -1.0)
        fa = _round(BARYON_FRACTION * na)
        fb = _round(BARYON_FRACTION * nbh)
        baryon = [True] * fa + [False] * (na - fa) + [True] * fb + [False] * (nbh - fb)
    elif preset == "collapse":
        for _ in range(n):
            r = 250.0 * math.sqrt(rng.random())
            th = 2.0 * math.pi * rng.random()
            gx = rng.gauss()
            gy = rng.gauss()
            pts.append((CX + r * math.cos(th), CY + r * math.sin(th), 0.5 * gx, 0.5 * gy))
        nb = _round(BARYON_FRACTION * n)
        baryon = [True] * nb + [False] * (n - nb)
    else:
        raise ValueError(f"unknown preset {preset!r}; choose one of {', '.join(PRESETS)}")

    # zero the total momentum (all masses are equal)
    mvx = sum(p[2] for p in pts) / n
    mvy = sum(p[3] for p in pts) / n
    pts = [(p[0], p[1], p[2] - mvx, p[3] - mvy) for p in pts]
    temp = []
    for b in baryon:
        temp.append(1.0 + 2.0 * rng.random() if b else 0.0)
    return pts, baryon, temp, mp


class _Node:
    __slots__ = ("mass", "cx", "cy", "size", "kids", "items")

    def __init__(self):
        self.mass = 0.0
        self.cx = 0.0
        self.cy = 0.0
        self.size = 0.0
        self.kids = None
        self.items = None


class Simulation:
    """A DarkFlow simulation.

    >>> sim = Simulation("halo", n=100, seed=1)
    >>> sim.run(10)
    >>> sim.stats()["n"]
    100
    """

    def __init__(self, preset: str = "spiral", n: int = 200, seed: int = 42,
                 hubble: float = 0.0):
        if n < 2:
            raise ValueError("n must be at least 2")
        self.preset = preset
        self.seed = seed
        self.hubble = float(hubble)
        pts, baryon, temp, mp = _initial_conditions(preset, n, seed)
        self.n = n
        self.mass = mp
        self.x = [p[0] for p in pts]
        self.y = [p[1] for p in pts]
        self.vx = [p[2] for p in pts]
        self.vy = [p[3] for p in pts]
        self.baryon = baryon
        self.temp = temp
        self.rho = [0.0] * n
        self.ax = [0.0] * n
        self.ay = [0.0] * n
        self.t = 0.0
        self.steps = 0
        self.scale_factor = 1.0
        self._com0 = self._com()
        self._sph()
        self._accel()

    # ------------------------------------------------------------ gravity
    def _build(self, idx, x0, y0, size, depth):
        node = _Node()
        node.size = size
        m = self.mass * len(idx)
        node.mass = m
        sx = 0.0
        sy = 0.0
        for i in idx:
            sx += self.x[i]
            sy += self.y[i]
        node.cx = sx / len(idx)
        node.cy = sy / len(idx)
        if len(idx) == 1 or depth >= MAX_DEPTH:
            node.items = idx
            return node
        h = size / 2.0
        buckets = ([], [], [], [])
        for i in idx:
            q = (1 if self.x[i] >= x0 + h else 0) + (2 if self.y[i] >= y0 + h else 0)
            buckets[q].append(i)
        kids = []
        for q in range(4):
            if buckets[q]:
                kx = x0 + (h if q & 1 else 0.0)
                ky = y0 + (h if q & 2 else 0.0)
                kids.append(self._build(buckets[q], kx, ky, h, depth + 1))
        node.kids = kids
        return node

    def _force(self, node, i, xi, yi):
        ax = 0.0
        ay = 0.0
        if node.items is not None:
            for j in node.items:
                if j == i:
                    continue
                dx = self.x[j] - xi
                dy = self.y[j] - yi
                d2 = dx * dx + dy * dy + EPS * EPS
                f = G * self.mass / (d2 * math.sqrt(d2))
                ax += f * dx
                ay += f * dy
            return ax, ay
        dx = node.cx - xi
        dy = node.cy - yi
        d2r = dx * dx + dy * dy
        if node.size * node.size < THETA * THETA * d2r:
            d2 = d2r + EPS * EPS
            f = G * node.mass / (d2 * math.sqrt(d2))
            return f * dx, f * dy
        for kid in node.kids:
            fx, fy = self._force(kid, i, xi, yi)
            ax += fx
            ay += fy
        return ax, ay

    def _accel(self):
        minx = min(self.x)
        miny = min(self.y)
        size = max(max(self.x) - minx, max(self.y) - miny) * 1.0001 + 1e-6
        root = self._build(list(range(self.n)), minx, miny, size, 0)
        for i in range(self.n):
            self.ax[i], self.ay[i] = self._force(root, i, self.x[i], self.y[i])

    # ------------------------------------------------------------ gas / density
    def _sph(self):
        n = self.n
        h2 = SPH_H * SPH_H
        newt = list(self.temp)
        for i in range(n):
            rho = 0.0
            heat = 0.0
            for j in range(n):
                if j == i:
                    continue
                dx = self.x[i] - self.x[j]
                dy = self.y[i] - self.y[j]
                d2 = dx * dx + dy * dy
                if d2 < h2:
                    q2 = d2 / h2
                    w = math.exp(-3.5 * q2)
                    rho += w
                    if self.baryon[i] and self.baryon[j]:
                        heat += (self.temp[j] - self.temp[i]) * w * 0.012
            self.rho[i] = rho
            if self.baryon[i]:
                t = self.temp[i] + heat + 0.0005 * rho - 0.001 * self.temp[i]
                newt[i] = max(0.05, t)
        self.temp = newt

    # ------------------------------------------------------------ evolution
    def step(self) -> float:
        amax = 0.0
        for i in range(self.n):
            a = math.sqrt(self.ax[i] * self.ax[i] + self.ay[i] * self.ay[i])
            if a > amax:
                amax = a
        dt = ETA * math.sqrt(EPS / max(amax, 1e-12))
        dt = min(max(dt, DT_MIN), DT_MAX)
        h = self.hubble
        for i in range(self.n):
            self.vx[i] += 0.5 * self.ax[i] * dt
            self.vy[i] += 0.5 * self.ay[i] * dt
            self.x[i] += self.vx[i] * dt
            self.y[i] += self.vy[i] * dt
            if h:
                self.x[i] += h * (self.x[i] - CX) * dt
                self.y[i] += h * (self.y[i] - CY) * dt
        self._accel()
        for i in range(self.n):
            self.vx[i] += 0.5 * self.ax[i] * dt
            self.vy[i] += 0.5 * self.ay[i] * dt
            if h:
                self.vx[i] -= h * self.vx[i] * dt
                self.vy[i] -= h * self.vy[i] * dt
        if h:
            self.scale_factor *= 1.0 + h * dt
        self.t += dt
        self.steps += 1
        if self.steps % SPH_EVERY == 0:
            self._sph()
        return dt

    def run(self, steps: int) -> None:
        for _ in range(steps):
            self.step()

    # ------------------------------------------------------------ analysis
    def _com(self):
        return (sum(self.x) / self.n, sum(self.y) / self.n)

    def kinetic(self) -> float:
        s = 0.0
        for i in range(self.n):
            s += self.vx[i] * self.vx[i] + self.vy[i] * self.vy[i]
        return 0.5 * self.mass * s

    def potential(self) -> float:
        s = 0.0
        for i in range(self.n):
            for j in range(i + 1, self.n):
                dx = self.x[i] - self.x[j]
                dy = self.y[i] - self.y[j]
                s += 1.0 / math.sqrt(dx * dx + dy * dy + EPS * EPS)
        return -G * self.mass * self.mass * s

    def stats(self) -> dict:
        ke = self.kinetic()
        pe = self.potential()
        cx, cy = self._com()
        nbar = sum(1 for b in self.baryon if b)
        temps = [self.temp[i] for i in range(self.n) if self.baryon[i]]
        return {
            "step": self.steps,
            "t": self.t,
            "scale_factor": self.scale_factor,
            "n": self.n,
            "dark_fraction": (self.n - nbar) / self.n,
            "kinetic": ke,
            "potential": pe,
            "total_energy": ke + pe,
            "virial": 2.0 * ke / abs(pe) if pe else 0.0,
            "max_density": max(self.rho),
            "max_temp": max(temps) if temps else 0.0,
            "cm_drift": math.hypot(cx - self._com0[0], cy - self._com0[1]),
        }

    def spectrum(self, bins: int = 15, grid: int = 32):
        """Radially binned power spectrum of the projected density contrast.

        Returns a list of ``(k, P)`` pairs. Units are arbitrary.
        """
        minx, maxx = min(self.x), max(self.x)
        miny, maxy = min(self.y), max(self.y)
        span = max(maxx - minx, maxy - miny) + 1e-9
        cells = [[0.0] * grid for _ in range(grid)]
        for i in range(self.n):
            gx = min(grid - 1, int((self.x[i] - minx) / span * grid))
            gy = min(grid - 1, int((self.y[i] - miny) / span * grid))
            cells[gy][gx] += 1.0
        mean = self.n / (grid * grid)
        delta = [[(c - mean) / mean for c in row] for row in cells]
        cs = [math.cos(2.0 * math.pi * k / grid) for k in range(grid)]
        sn = [math.sin(2.0 * math.pi * k / grid) for k in range(grid)]
        # separable DFT: rows first, then columns
        rowre = [[0.0] * grid for _ in range(grid)]
        rowim = [[0.0] * grid for _ in range(grid)]
        for y in range(grid):
            for kx in range(grid):
                re = 0.0
                im = 0.0
                for x in range(grid):
                    idx = (kx * x) % grid
                    re += delta[y][x] * cs[idx]
                    im -= delta[y][x] * sn[idx]
                rowre[y][kx] = re
                rowim[y][kx] = im
        half = grid // 2
        psum = [0.0] * bins
        pcnt = [0] * bins
        for ky in range(grid):
            for kx in range(grid):
                re = 0.0
                im = 0.0
                for y in range(grid):
                    idx = (ky * y) % grid
                    c = cs[idx]
                    s = -sn[idx]
                    re += rowre[y][kx] * c - rowim[y][kx] * s
                    im += rowre[y][kx] * s + rowim[y][kx] * c
                fx = kx if kx <= half else kx - grid
                fy = ky if ky <= half else ky - grid
                k = math.sqrt(fx * fx + fy * fy)
                if k == 0.0 or k > half:
                    continue
                b = int(k / half * bins)
                if b >= bins:
                    continue
                psum[b] += (re * re + im * im) / (grid * grid)
                pcnt[b] += 1
        out = []
        for b in range(bins):
            kc = (b + 0.5) / bins * half
            out.append((kc, psum[b] / pcnt[b] if pcnt[b] else 0.0))
        return out

    def to_csv(self) -> str:
        lines = ["x,y,vx,vy,mass,kind,rho,temp"]
        for i in range(self.n):
            kind = "baryon" if self.baryon[i] else "dark"
            lines.append(
                f"{self.x[i]:.6f},{self.y[i]:.6f},{self.vx[i]:.6f},{self.vy[i]:.6f},"
                f"{self.mass:.6f},{kind},{self.rho[i]:.6f},{self.temp[i]:.6f}"
            )
        return "\n".join(lines) + "\n"
