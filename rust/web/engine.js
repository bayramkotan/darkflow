// DarkFlow engine.
//
// A small 2D toy model of dark-matter structure formation:
//   * NFW-profile initial conditions (dark matter halo + optional baryon disk)
//   * Barnes-Hut quadtree gravity, Plummer softening
//   * adaptive global time step with a kick-drift-kick leapfrog
//   * SPH-like Gaussian-kernel density estimate
//   * toy gas thermodynamics (conduction, compression heating, cooling)
//   * optional Hubble flow
//
// The same algorithm is implemented in the Python, Rust and JavaScript
// packages. It is a teaching/visualisation model, not a production
// cosmology code: it is 2D, uses arbitrary units and G = 1.

export const G = 1.0;
export const CX = 500.0;
export const CY = 500.0;
export const M_TOTAL = 2.0e5;
export const BARYON_FRACTION = 0.17;
export const EPS = 6.0;
export const THETA = 0.5;
export const ETA = 0.15;
export const DT_MIN = 0.02;
export const DT_MAX = 0.5;
export const SPH_H = 60.0;
export const SPH_EVERY = 5;
export const MAX_DEPTH = 32;

export const PRESETS = {
  halo: "Isolated NFW dark matter halo (no baryons)",
  spiral: "NFW halo with a rotating baryon disk and two spiral arms",
  merger: "Two NFW halos falling into each other (bullet-cluster style)",
  collapse: "Cold uniform disc collapsing under its own gravity",
};

/** mulberry32: tiny, seedable and identical in Python, Rust and JS. */
export class Rng {
  constructor(seed) {
    this.a = seed >>> 0;
  }
  random() {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t = (t ^ ((t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296.0;
  }
  gauss() {
    const u1 = Math.max(this.random(), 1e-12);
    const u2 = this.random();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }
}

const m = (x) => Math.log(1.0 + x) - x / (1.0 + x);

function sampleNfw(rng, rs, c) {
  const target = rng.random() * m(c);
  let lo = 0.0;
  let hi = c;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (m(mid) < target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi) * rs;
}

function vcirc(r, rs, c, mtot) {
  const x = Math.min(r / rs, c);
  return Math.sqrt((G * mtot * m(x)) / m(c) / Math.max(r, 1e-6));
}

function halo(rng, count, cx, cy, rs, c, mtot, bvx, bvy) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = sampleNfw(rng, rs, c);
    const th = 2.0 * Math.PI * rng.random();
    const sign = rng.random() < 0.5 ? 1.0 : -1.0;
    const f = 0.6 + 0.3 * rng.random();
    const gx = rng.gauss();
    const gy = rng.gauss();
    const vc = vcirc(r, rs, c, mtot);
    out.push([
      cx + r * Math.cos(th),
      cy + r * Math.sin(th),
      -Math.sin(th) * vc * f * sign + 0.3 * vc * gx + bvx,
      Math.cos(th) * vc * f * sign + 0.3 * vc * gy + bvy,
    ]);
  }
  return out;
}

const round = (x) => Math.floor(x + 0.5);

function repeat(value, count) {
  return new Array(count).fill(value);
}

function initialConditions(preset, n, seed) {
  const rng = new Rng(seed);
  const mp = M_TOTAL / n;
  let pts = [];
  let baryon = [];
  if (preset === "halo") {
    pts = halo(rng, n, CX, CY, 80.0, 4.0, M_TOTAL, 0.0, 0.0);
    baryon = repeat(false, n);
  } else if (preset === "spiral") {
    const nb = round(BARYON_FRACTION * n);
    const rd = 35.0;
    const norm = 1.0 - Math.exp(-5.0);
    for (let i = 0; i < nb; i++) {
      const u = rng.random();
      const r = -rd * Math.log(1.0 - u * norm);
      const k = rng.random() < 0.5 ? 0.0 : Math.PI;
      const th = k + 0.025 * r + 0.35 * rng.gauss();
      const gx = rng.gauss();
      const gy = rng.gauss();
      const vc = vcirc(r, 80.0, 4.0, M_TOTAL);
      pts.push([
        CX + r * Math.cos(th),
        CY + r * Math.sin(th),
        -Math.sin(th) * vc * 0.95 + 0.05 * vc * gx,
        Math.cos(th) * vc * 0.95 + 0.05 * vc * gy,
      ]);
    }
    pts = pts.concat(halo(rng, n - nb, CX, CY, 80.0, 4.0, M_TOTAL, 0.0, 0.0));
    baryon = repeat(true, nb).concat(repeat(false, n - nb));
  } else if (preset === "merger") {
    const na = Math.floor(n / 2);
    const nbh = n - na;
    pts = halo(rng, na, CX - 140.0, CY - 50.0, 55.0, 4.0, mp * na, 3.0, 1.0).concat(
      halo(rng, nbh, CX + 140.0, CY + 50.0, 55.0, 4.0, mp * nbh, -3.0, -1.0),
    );
    const fa = round(BARYON_FRACTION * na);
    const fb = round(BARYON_FRACTION * nbh);
    baryon = repeat(true, fa).concat(repeat(false, na - fa), repeat(true, fb), repeat(false, nbh - fb));
  } else if (preset === "collapse") {
    for (let i = 0; i < n; i++) {
      const r = 250.0 * Math.sqrt(rng.random());
      const th = 2.0 * Math.PI * rng.random();
      const gx = rng.gauss();
      const gy = rng.gauss();
      pts.push([CX + r * Math.cos(th), CY + r * Math.sin(th), 0.5 * gx, 0.5 * gy]);
    }
    const nb = round(BARYON_FRACTION * n);
    baryon = repeat(true, nb).concat(repeat(false, n - nb));
  } else {
    throw new Error(`unknown preset '${preset}'; choose one of ${Object.keys(PRESETS).join(", ")}`);
  }

  // zero the total momentum (all masses are equal)
  let mvx = 0.0;
  let mvy = 0.0;
  for (const p of pts) {
    mvx += p[2];
    mvy += p[3];
  }
  mvx /= n;
  mvy /= n;
  pts = pts.map((p) => [p[0], p[1], p[2] - mvx, p[3] - mvy]);
  const temp = baryon.map((b) => (b ? 1.0 + 2.0 * rng.random() : 0.0));
  return { pts, baryon, temp, mp };
}

export class Simulation {
  constructor(preset = "spiral", n = 200, seed = 42, hubble = 0.0) {
    if (!(n >= 2)) throw new Error("n must be at least 2");
    this.preset = preset;
    this.seed = seed;
    this.hubble = Number(hubble);
    const ic = initialConditions(preset, n, seed);
    this.n = n;
    this.mass = ic.mp;
    this.x = ic.pts.map((p) => p[0]);
    this.y = ic.pts.map((p) => p[1]);
    this.vx = ic.pts.map((p) => p[2]);
    this.vy = ic.pts.map((p) => p[3]);
    this.baryon = ic.baryon;
    this.temp = ic.temp;
    this.rho = new Array(n).fill(0.0);
    this.ax = new Array(n).fill(0.0);
    this.ay = new Array(n).fill(0.0);
    this.t = 0.0;
    this.steps = 0;
    this.scaleFactor = 1.0;
    this._com0 = this._com();
    this._sph();
    this._accel();
  }

  _build(idx, x0, y0, size, depth) {
    const node = { mass: this.mass * idx.length, cx: 0, cy: 0, size, kids: null, items: null };
    let sx = 0.0;
    let sy = 0.0;
    for (const i of idx) {
      sx += this.x[i];
      sy += this.y[i];
    }
    node.cx = sx / idx.length;
    node.cy = sy / idx.length;
    if (idx.length === 1 || depth >= MAX_DEPTH) {
      node.items = idx;
      return node;
    }
    const h = size / 2.0;
    const buckets = [[], [], [], []];
    for (const i of idx) {
      const q = (this.x[i] >= x0 + h ? 1 : 0) + (this.y[i] >= y0 + h ? 2 : 0);
      buckets[q].push(i);
    }
    node.kids = [];
    for (let q = 0; q < 4; q++) {
      if (buckets[q].length) {
        node.kids.push(
          this._build(buckets[q], x0 + (q & 1 ? h : 0.0), y0 + (q & 2 ? h : 0.0), h, depth + 1),
        );
      }
    }
    return node;
  }

  _force(node, i, xi, yi) {
    let ax = 0.0;
    let ay = 0.0;
    if (node.items !== null) {
      for (const j of node.items) {
        if (j === i) continue;
        const dx = this.x[j] - xi;
        const dy = this.y[j] - yi;
        const d2 = dx * dx + dy * dy + EPS * EPS;
        const f = (G * this.mass) / (d2 * Math.sqrt(d2));
        ax += f * dx;
        ay += f * dy;
      }
      return [ax, ay];
    }
    const dx = node.cx - xi;
    const dy = node.cy - yi;
    const d2r = dx * dx + dy * dy;
    if (node.size * node.size < THETA * THETA * d2r) {
      const d2 = d2r + EPS * EPS;
      const f = (G * node.mass) / (d2 * Math.sqrt(d2));
      return [f * dx, f * dy];
    }
    for (const kid of node.kids) {
      const [fx, fy] = this._force(kid, i, xi, yi);
      ax += fx;
      ay += fy;
    }
    return [ax, ay];
  }

  _accel() {
    let minx = Infinity;
    let miny = Infinity;
    let maxx = -Infinity;
    let maxy = -Infinity;
    for (let i = 0; i < this.n; i++) {
      if (this.x[i] < minx) minx = this.x[i];
      if (this.x[i] > maxx) maxx = this.x[i];
      if (this.y[i] < miny) miny = this.y[i];
      if (this.y[i] > maxy) maxy = this.y[i];
    }
    const size = Math.max(maxx - minx, maxy - miny) * 1.0001 + 1e-6;
    const idx = Array.from({ length: this.n }, (_, i) => i);
    const root = this._build(idx, minx, miny, size, 0);
    for (let i = 0; i < this.n; i++) {
      const [ax, ay] = this._force(root, i, this.x[i], this.y[i]);
      this.ax[i] = ax;
      this.ay[i] = ay;
    }
  }

  _sph() {
    const n = this.n;
    const h2 = SPH_H * SPH_H;
    const newt = this.temp.slice();
    for (let i = 0; i < n; i++) {
      let rho = 0.0;
      let heat = 0.0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const dx = this.x[i] - this.x[j];
        const dy = this.y[i] - this.y[j];
        const d2 = dx * dx + dy * dy;
        if (d2 < h2) {
          const w = Math.exp(-3.5 * (d2 / h2));
          rho += w;
          if (this.baryon[i] && this.baryon[j]) heat += (this.temp[j] - this.temp[i]) * w * 0.012;
        }
      }
      this.rho[i] = rho;
      if (this.baryon[i]) {
        const t = this.temp[i] + heat + 0.0005 * rho - 0.001 * this.temp[i];
        newt[i] = Math.max(0.05, t);
      }
    }
    this.temp = newt;
  }

  step() {
    let amax = 0.0;
    for (let i = 0; i < this.n; i++) {
      const a = Math.sqrt(this.ax[i] * this.ax[i] + this.ay[i] * this.ay[i]);
      if (a > amax) amax = a;
    }
    let dt = ETA * Math.sqrt(EPS / Math.max(amax, 1e-12));
    dt = Math.min(Math.max(dt, DT_MIN), DT_MAX);
    const h = this.hubble;
    for (let i = 0; i < this.n; i++) {
      this.vx[i] += 0.5 * this.ax[i] * dt;
      this.vy[i] += 0.5 * this.ay[i] * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      if (h) {
        this.x[i] += h * (this.x[i] - CX) * dt;
        this.y[i] += h * (this.y[i] - CY) * dt;
      }
    }
    this._accel();
    for (let i = 0; i < this.n; i++) {
      this.vx[i] += 0.5 * this.ax[i] * dt;
      this.vy[i] += 0.5 * this.ay[i] * dt;
      if (h) {
        this.vx[i] -= h * this.vx[i] * dt;
        this.vy[i] -= h * this.vy[i] * dt;
      }
    }
    if (h) this.scaleFactor *= 1.0 + h * dt;
    this.t += dt;
    this.steps += 1;
    if (this.steps % SPH_EVERY === 0) this._sph();
    return dt;
  }

  run(steps) {
    for (let i = 0; i < steps; i++) this.step();
  }

  _com() {
    let sx = 0.0;
    let sy = 0.0;
    for (let i = 0; i < this.n; i++) {
      sx += this.x[i];
      sy += this.y[i];
    }
    return [sx / this.n, sy / this.n];
  }

  kinetic() {
    let s = 0.0;
    for (let i = 0; i < this.n; i++) s += this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i];
    return 0.5 * this.mass * s;
  }

  potential() {
    let s = 0.0;
    for (let i = 0; i < this.n; i++) {
      for (let j = i + 1; j < this.n; j++) {
        const dx = this.x[i] - this.x[j];
        const dy = this.y[i] - this.y[j];
        s += 1.0 / Math.sqrt(dx * dx + dy * dy + EPS * EPS);
      }
    }
    return -G * this.mass * this.mass * s;
  }

  stats() {
    const ke = this.kinetic();
    const pe = this.potential();
    const [cx, cy] = this._com();
    let nbar = 0;
    let maxT = 0.0;
    let maxRho = -Infinity;
    for (let i = 0; i < this.n; i++) {
      if (this.baryon[i]) {
        nbar += 1;
        if (this.temp[i] > maxT) maxT = this.temp[i];
      }
      if (this.rho[i] > maxRho) maxRho = this.rho[i];
    }
    return {
      step: this.steps,
      t: this.t,
      scale_factor: this.scaleFactor,
      n: this.n,
      dark_fraction: (this.n - nbar) / this.n,
      kinetic: ke,
      potential: pe,
      total_energy: ke + pe,
      virial: pe ? (2.0 * ke) / Math.abs(pe) : 0.0,
      max_density: maxRho,
      max_temp: maxT,
      cm_drift: Math.hypot(cx - this._com0[0], cy - this._com0[1]),
    };
  }

  /** Radially binned power spectrum of the projected density contrast: [[k, P], ...]. */
  spectrum(bins = 15, grid = 32) {
    let minx = Infinity;
    let miny = Infinity;
    let maxx = -Infinity;
    let maxy = -Infinity;
    for (let i = 0; i < this.n; i++) {
      minx = Math.min(minx, this.x[i]);
      maxx = Math.max(maxx, this.x[i]);
      miny = Math.min(miny, this.y[i]);
      maxy = Math.max(maxy, this.y[i]);
    }
    const span = Math.max(maxx - minx, maxy - miny) + 1e-9;
    const cells = Array.from({ length: grid }, () => new Array(grid).fill(0.0));
    for (let i = 0; i < this.n; i++) {
      const gx = Math.min(grid - 1, Math.floor(((this.x[i] - minx) / span) * grid));
      const gy = Math.min(grid - 1, Math.floor(((this.y[i] - miny) / span) * grid));
      cells[gy][gx] += 1.0;
    }
    const mean = this.n / (grid * grid);
    const delta = cells.map((row) => row.map((c) => (c - mean) / mean));
    const cs = [];
    const sn = [];
    for (let k = 0; k < grid; k++) {
      cs.push(Math.cos((2.0 * Math.PI * k) / grid));
      sn.push(Math.sin((2.0 * Math.PI * k) / grid));
    }
    const rowre = Array.from({ length: grid }, () => new Array(grid).fill(0.0));
    const rowim = Array.from({ length: grid }, () => new Array(grid).fill(0.0));
    for (let y = 0; y < grid; y++) {
      for (let kx = 0; kx < grid; kx++) {
        let re = 0.0;
        let im = 0.0;
        for (let x = 0; x < grid; x++) {
          const idx = (kx * x) % grid;
          re += delta[y][x] * cs[idx];
          im -= delta[y][x] * sn[idx];
        }
        rowre[y][kx] = re;
        rowim[y][kx] = im;
      }
    }
    const half = Math.floor(grid / 2);
    const psum = new Array(bins).fill(0.0);
    const pcnt = new Array(bins).fill(0);
    for (let ky = 0; ky < grid; ky++) {
      for (let kx = 0; kx < grid; kx++) {
        let re = 0.0;
        let im = 0.0;
        for (let y = 0; y < grid; y++) {
          const idx = (ky * y) % grid;
          const c = cs[idx];
          const s = -sn[idx];
          re += rowre[y][kx] * c - rowim[y][kx] * s;
          im += rowre[y][kx] * s + rowim[y][kx] * c;
        }
        const fx = kx <= half ? kx : kx - grid;
        const fy = ky <= half ? ky : ky - grid;
        const k = Math.sqrt(fx * fx + fy * fy);
        if (k === 0.0 || k > half) continue;
        const b = Math.floor((k / half) * bins);
        if (b >= bins) continue;
        psum[b] += (re * re + im * im) / (grid * grid);
        pcnt[b] += 1;
      }
    }
    const out = [];
    for (let b = 0; b < bins; b++) {
      out.push([((b + 0.5) / bins) * half, pcnt[b] ? psum[b] / pcnt[b] : 0.0]);
    }
    return out;
  }

  toCsv() {
    const lines = ["x,y,vx,vy,mass,kind,rho,temp"];
    for (let i = 0; i < this.n; i++) {
      const kind = this.baryon[i] ? "baryon" : "dark";
      lines.push(
        [this.x[i], this.y[i], this.vx[i], this.vy[i], this.mass].map((v) => v.toFixed(6)).join(",") +
          `,${kind},${this.rho[i].toFixed(6)},${this.temp[i].toFixed(6)}`,
      );
    }
    return lines.join("\n") + "\n";
  }
}
