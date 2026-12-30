//! DarkFlow engine.
//!
//! A small 2D toy model of dark-matter structure formation:
//!
//! * NFW-profile initial conditions (dark matter halo + optional baryon disk)
//! * Barnes-Hut quadtree gravity, Plummer softening
//! * adaptive global time step with a kick-drift-kick leapfrog
//! * SPH-like Gaussian-kernel density estimate
//! * toy gas thermodynamics (conduction, compression heating, cooling)
//! * optional Hubble flow
//!
//! The same algorithm is implemented in the Python, Rust and JavaScript
//! packages. It is a teaching/visualisation model, not a production
//! cosmology code: it is 2D, uses arbitrary units and G = 1.
//!
//! ```
//! use darkflow::Simulation;
//! let mut sim = Simulation::new("halo", 100, 1, 0.0).unwrap();
//! sim.run(10);
//! assert_eq!(sim.stats().n, 100);
//! ```

#![allow(clippy::needless_range_loop)]

use std::f64::consts::PI;

pub mod web;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

pub const G: f64 = 1.0;
pub const CX: f64 = 500.0;
pub const CY: f64 = 500.0;
pub const M_TOTAL: f64 = 2.0e5;
pub const BARYON_FRACTION: f64 = 0.17;
pub const EPS: f64 = 6.0;
pub const THETA: f64 = 0.5;
pub const ETA: f64 = 0.15;
pub const DT_MIN: f64 = 0.02;
pub const DT_MAX: f64 = 0.5;
pub const SPH_H: f64 = 60.0;
pub const SPH_EVERY: usize = 5;
pub const MAX_DEPTH: usize = 32;

/// Built-in presets: `(name, description)`.
pub const PRESETS: [(&str, &str); 4] = [
    ("halo", "Isolated NFW dark matter halo (no baryons)"),
    ("spiral", "NFW halo with a rotating baryon disk and two spiral arms"),
    ("merger", "Two NFW halos falling into each other (bullet-cluster style)"),
    ("collapse", "Cold uniform disc collapsing under its own gravity"),
];

fn parse_version(v: &str) -> Vec<u64> {
    v.split(['-', '+'])
        .next()
        .unwrap_or("")
        .split('.')
        .map(|p| p.trim().parse().unwrap_or(0))
        .collect()
}

/// True when version `latest` is newer than `current` (numeric parts only).
pub fn is_newer(latest: &str, current: &str) -> bool {
    let a = parse_version(latest);
    let b = parse_version(current);
    for i in 0..a.len().max(b.len()) {
        let x = a.get(i).copied().unwrap_or(0);
        let y = b.get(i).copied().unwrap_or(0);
        if x != y {
            return x > y;
        }
    }
    false
}

/// Pull the version of crate `name` out of `cargo search` output.
pub fn parse_cargo_search(output: &str, name: &str) -> Option<String> {
    let prefix = format!("{} = \"", name);
    output
        .lines()
        .find_map(|line| line.strip_prefix(&prefix))
        .and_then(|rest| rest.split('"').next())
        .map(str::to_string)
}

/// mulberry32: tiny, seedable and identical in Python, Rust and JS.
pub struct Rng {
    a: u32,
}

impl Rng {
    pub fn new(seed: u32) -> Self {
        Rng { a: seed }
    }

    pub fn random(&mut self) -> f64 {
        self.a = self.a.wrapping_add(0x6D2B79F5);
        let mut t = self.a;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4294967296.0
    }

    pub fn gauss(&mut self) -> f64 {
        let u1 = self.random().max(1e-12);
        let u2 = self.random();
        (-2.0 * u1.ln()).sqrt() * (2.0 * PI * u2).cos()
    }
}

fn m(x: f64) -> f64 {
    (1.0 + x).ln() - x / (1.0 + x)
}

fn sample_nfw(rng: &mut Rng, rs: f64, c: f64) -> f64 {
    let target = rng.random() * m(c);
    let mut lo = 0.0;
    let mut hi = c;
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if m(mid) < target {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi) * rs
}

fn vcirc(r: f64, rs: f64, c: f64, mtot: f64) -> f64 {
    let x = (r / rs).min(c);
    (G * mtot * m(x) / m(c) / r.max(1e-6)).sqrt()
}

type Pt = [f64; 4];

#[allow(clippy::too_many_arguments)]
fn halo(rng: &mut Rng, count: usize, cx: f64, cy: f64, rs: f64, c: f64, mtot: f64, bvx: f64, bvy: f64) -> Vec<Pt> {
    let mut out = Vec::with_capacity(count);
    for _ in 0..count {
        let r = sample_nfw(rng, rs, c);
        let th = 2.0 * PI * rng.random();
        let sign = if rng.random() < 0.5 { 1.0 } else { -1.0 };
        let f = 0.6 + 0.3 * rng.random();
        let gx = rng.gauss();
        let gy = rng.gauss();
        let vc = vcirc(r, rs, c, mtot);
        out.push([
            cx + r * th.cos(),
            cy + r * th.sin(),
            -th.sin() * vc * f * sign + 0.3 * vc * gx + bvx,
            th.cos() * vc * f * sign + 0.3 * vc * gy + bvy,
        ]);
    }
    out
}

fn round(x: f64) -> usize {
    (x + 0.5).floor() as usize
}

fn flags(parts: &[(bool, usize)]) -> Vec<bool> {
    let mut v = Vec::new();
    for &(value, count) in parts {
        v.extend(std::iter::repeat(value).take(count));
    }
    v
}

struct Initial {
    pts: Vec<Pt>,
    baryon: Vec<bool>,
    temp: Vec<f64>,
    mp: f64,
}

fn initial_conditions(preset: &str, n: usize, seed: u32) -> Result<Initial, String> {
    let mut rng = Rng::new(seed);
    let mp = M_TOTAL / n as f64;
    let mut pts: Vec<Pt> = Vec::new();
    let baryon: Vec<bool>;
    match preset {
        "halo" => {
            pts = halo(&mut rng, n, CX, CY, 80.0, 4.0, M_TOTAL, 0.0, 0.0);
            baryon = flags(&[(false, n)]);
        }
        "spiral" => {
            let nb = round(BARYON_FRACTION * n as f64);
            let rd = 35.0;
            let norm = 1.0 - (-5.0f64).exp();
            for _ in 0..nb {
                let u = rng.random();
                let r = -rd * (1.0 - u * norm).ln();
                let k = if rng.random() < 0.5 { 0.0 } else { PI };
                let th = k + 0.025 * r + 0.35 * rng.gauss();
                let gx = rng.gauss();
                let gy = rng.gauss();
                let vc = vcirc(r, 80.0, 4.0, M_TOTAL);
                pts.push([
                    CX + r * th.cos(),
                    CY + r * th.sin(),
                    -th.sin() * vc * 0.95 + 0.05 * vc * gx,
                    th.cos() * vc * 0.95 + 0.05 * vc * gy,
                ]);
            }
            pts.extend(halo(&mut rng, n - nb, CX, CY, 80.0, 4.0, M_TOTAL, 0.0, 0.0));
            baryon = flags(&[(true, nb), (false, n - nb)]);
        }
        "merger" => {
            let na = n / 2;
            let nbh = n - na;
            pts.extend(halo(&mut rng, na, CX - 140.0, CY - 50.0, 55.0, 4.0, mp * na as f64, 3.0, 1.0));
            pts.extend(halo(&mut rng, nbh, CX + 140.0, CY + 50.0, 55.0, 4.0, mp * nbh as f64, -3.0, -1.0));
            let fa = round(BARYON_FRACTION * na as f64);
            let fb = round(BARYON_FRACTION * nbh as f64);
            baryon = flags(&[(true, fa), (false, na - fa), (true, fb), (false, nbh - fb)]);
        }
        "collapse" => {
            for _ in 0..n {
                let r = 250.0 * rng.random().sqrt();
                let th = 2.0 * PI * rng.random();
                let gx = rng.gauss();
                let gy = rng.gauss();
                pts.push([CX + r * th.cos(), CY + r * th.sin(), 0.5 * gx, 0.5 * gy]);
            }
            let nb = round(BARYON_FRACTION * n as f64);
            baryon = flags(&[(true, nb), (false, n - nb)]);
        }
        other => {
            let names: Vec<&str> = PRESETS.iter().map(|p| p.0).collect();
            return Err(format!("unknown preset '{}'; choose one of {}", other, names.join(", ")));
        }
    }

    // zero the total momentum (all masses are equal)
    let mut mvx = 0.0;
    let mut mvy = 0.0;
    for p in &pts {
        mvx += p[2];
        mvy += p[3];
    }
    mvx /= n as f64;
    mvy /= n as f64;
    for p in pts.iter_mut() {
        p[2] -= mvx;
        p[3] -= mvy;
    }
    let temp = baryon
        .iter()
        .map(|&b| if b { 1.0 + 2.0 * rng.random() } else { 0.0 })
        .collect();
    Ok(Initial { pts, baryon, temp, mp })
}

struct Node {
    mass: f64,
    cx: f64,
    cy: f64,
    size: f64,
    kids: Vec<Node>,
    items: Option<Vec<usize>>,
}

/// Summary numbers of a simulation state.
#[derive(Clone, Debug)]
pub struct Stats {
    pub step: usize,
    pub t: f64,
    pub scale_factor: f64,
    pub n: usize,
    pub dark_fraction: f64,
    pub kinetic: f64,
    pub potential: f64,
    pub total_energy: f64,
    pub virial: f64,
    pub max_density: f64,
    pub max_temp: f64,
    pub cm_drift: f64,
}

pub struct Simulation {
    pub preset: String,
    pub seed: u32,
    pub hubble: f64,
    pub n: usize,
    pub mass: f64,
    pub x: Vec<f64>,
    pub y: Vec<f64>,
    pub vx: Vec<f64>,
    pub vy: Vec<f64>,
    pub baryon: Vec<bool>,
    pub temp: Vec<f64>,
    pub rho: Vec<f64>,
    ax: Vec<f64>,
    ay: Vec<f64>,
    pub t: f64,
    pub steps: usize,
    pub scale_factor: f64,
    com0: (f64, f64),
}

impl Simulation {
    pub fn new(preset: &str, n: usize, seed: u32, hubble: f64) -> Result<Self, String> {
        if n < 2 {
            return Err("n must be at least 2".to_string());
        }
        let ic = initial_conditions(preset, n, seed)?;
        let mut sim = Simulation {
            preset: preset.to_string(),
            seed,
            hubble,
            n,
            mass: ic.mp,
            x: ic.pts.iter().map(|p| p[0]).collect(),
            y: ic.pts.iter().map(|p| p[1]).collect(),
            vx: ic.pts.iter().map(|p| p[2]).collect(),
            vy: ic.pts.iter().map(|p| p[3]).collect(),
            baryon: ic.baryon,
            temp: ic.temp,
            rho: vec![0.0; n],
            ax: vec![0.0; n],
            ay: vec![0.0; n],
            t: 0.0,
            steps: 0,
            scale_factor: 1.0,
            com0: (0.0, 0.0),
        };
        sim.com0 = sim.com();
        sim.sph();
        sim.accel();
        Ok(sim)
    }

    fn build(&self, idx: Vec<usize>, x0: f64, y0: f64, size: f64, depth: usize) -> Node {
        let mut sx = 0.0;
        let mut sy = 0.0;
        for &i in &idx {
            sx += self.x[i];
            sy += self.y[i];
        }
        let len = idx.len() as f64;
        let mut node = Node {
            mass: self.mass * len,
            cx: sx / len,
            cy: sy / len,
            size,
            kids: Vec::new(),
            items: None,
        };
        if idx.len() == 1 || depth >= MAX_DEPTH {
            node.items = Some(idx);
            return node;
        }
        let h = size / 2.0;
        let mut buckets: [Vec<usize>; 4] = [Vec::new(), Vec::new(), Vec::new(), Vec::new()];
        for &i in &idx {
            let q = usize::from(self.x[i] >= x0 + h) + 2 * usize::from(self.y[i] >= y0 + h);
            buckets[q].push(i);
        }
        for (q, bucket) in buckets.into_iter().enumerate() {
            if !bucket.is_empty() {
                let kx = x0 + if q & 1 != 0 { h } else { 0.0 };
                let ky = y0 + if q & 2 != 0 { h } else { 0.0 };
                node.kids.push(self.build(bucket, kx, ky, h, depth + 1));
            }
        }
        node
    }

    fn force(&self, node: &Node, i: usize, xi: f64, yi: f64) -> (f64, f64) {
        let mut ax = 0.0;
        let mut ay = 0.0;
        if let Some(items) = &node.items {
            for &j in items {
                if j == i {
                    continue;
                }
                let dx = self.x[j] - xi;
                let dy = self.y[j] - yi;
                let d2 = dx * dx + dy * dy + EPS * EPS;
                let f = G * self.mass / (d2 * d2.sqrt());
                ax += f * dx;
                ay += f * dy;
            }
            return (ax, ay);
        }
        let dx = node.cx - xi;
        let dy = node.cy - yi;
        let d2r = dx * dx + dy * dy;
        if node.size * node.size < THETA * THETA * d2r {
            let d2 = d2r + EPS * EPS;
            let f = G * node.mass / (d2 * d2.sqrt());
            return (f * dx, f * dy);
        }
        for kid in &node.kids {
            let (fx, fy) = self.force(kid, i, xi, yi);
            ax += fx;
            ay += fy;
        }
        (ax, ay)
    }

    fn accel(&mut self) {
        let fold = |v: &[f64], init: f64, f: fn(f64, f64) -> f64| v.iter().copied().fold(init, f);
        let minx = fold(&self.x, f64::INFINITY, f64::min);
        let maxx = fold(&self.x, f64::NEG_INFINITY, f64::max);
        let miny = fold(&self.y, f64::INFINITY, f64::min);
        let maxy = fold(&self.y, f64::NEG_INFINITY, f64::max);
        let size = (maxx - minx).max(maxy - miny) * 1.0001 + 1e-6;
        let root = self.build((0..self.n).collect(), minx, miny, size, 0);
        let mut ax = vec![0.0; self.n];
        let mut ay = vec![0.0; self.n];
        for i in 0..self.n {
            let (fx, fy) = self.force(&root, i, self.x[i], self.y[i]);
            ax[i] = fx;
            ay[i] = fy;
        }
        self.ax = ax;
        self.ay = ay;
    }

    fn sph(&mut self) {
        let n = self.n;
        let h2 = SPH_H * SPH_H;
        let mut newt = self.temp.clone();
        for i in 0..n {
            let mut rho = 0.0;
            let mut heat = 0.0;
            for j in 0..n {
                if j == i {
                    continue;
                }
                let dx = self.x[i] - self.x[j];
                let dy = self.y[i] - self.y[j];
                let d2 = dx * dx + dy * dy;
                if d2 < h2 {
                    let w = (-3.5 * (d2 / h2)).exp();
                    rho += w;
                    if self.baryon[i] && self.baryon[j] {
                        heat += (self.temp[j] - self.temp[i]) * w * 0.012;
                    }
                }
            }
            self.rho[i] = rho;
            if self.baryon[i] {
                let t = self.temp[i] + heat + 0.0005 * rho - 0.001 * self.temp[i];
                newt[i] = t.max(0.05);
            }
        }
        self.temp = newt;
    }

    /// Advance one step; returns the time step used.
    pub fn step(&mut self) -> f64 {
        let mut amax = 0.0f64;
        for i in 0..self.n {
            let a = (self.ax[i] * self.ax[i] + self.ay[i] * self.ay[i]).sqrt();
            if a > amax {
                amax = a;
            }
        }
        let mut dt = ETA * (EPS / amax.max(1e-12)).sqrt();
        dt = dt.clamp(DT_MIN, DT_MAX);
        let h = self.hubble;
        for i in 0..self.n {
            self.vx[i] += 0.5 * self.ax[i] * dt;
            self.vy[i] += 0.5 * self.ay[i] * dt;
            self.x[i] += self.vx[i] * dt;
            self.y[i] += self.vy[i] * dt;
            if h != 0.0 {
                self.x[i] += h * (self.x[i] - CX) * dt;
                self.y[i] += h * (self.y[i] - CY) * dt;
            }
        }
        self.accel();
        for i in 0..self.n {
            self.vx[i] += 0.5 * self.ax[i] * dt;
            self.vy[i] += 0.5 * self.ay[i] * dt;
            if h != 0.0 {
                self.vx[i] -= h * self.vx[i] * dt;
                self.vy[i] -= h * self.vy[i] * dt;
            }
        }
        if h != 0.0 {
            self.scale_factor *= 1.0 + h * dt;
        }
        self.t += dt;
        self.steps += 1;
        if self.steps % SPH_EVERY == 0 {
            self.sph();
        }
        dt
    }

    pub fn run(&mut self, steps: usize) {
        for _ in 0..steps {
            self.step();
        }
    }

    fn com(&self) -> (f64, f64) {
        let mut sx = 0.0;
        let mut sy = 0.0;
        for i in 0..self.n {
            sx += self.x[i];
            sy += self.y[i];
        }
        (sx / self.n as f64, sy / self.n as f64)
    }

    pub fn kinetic(&self) -> f64 {
        let mut s = 0.0;
        for i in 0..self.n {
            s += self.vx[i] * self.vx[i] + self.vy[i] * self.vy[i];
        }
        0.5 * self.mass * s
    }

    pub fn potential(&self) -> f64 {
        let mut s = 0.0;
        for i in 0..self.n {
            for j in (i + 1)..self.n {
                let dx = self.x[i] - self.x[j];
                let dy = self.y[i] - self.y[j];
                s += 1.0 / (dx * dx + dy * dy + EPS * EPS).sqrt();
            }
        }
        -G * self.mass * self.mass * s
    }

    pub fn stats(&self) -> Stats {
        let ke = self.kinetic();
        let pe = self.potential();
        let (cx, cy) = self.com();
        let mut nbar = 0usize;
        let mut max_t = 0.0f64;
        let mut max_rho = f64::NEG_INFINITY;
        for i in 0..self.n {
            if self.baryon[i] {
                nbar += 1;
                if self.temp[i] > max_t {
                    max_t = self.temp[i];
                }
            }
            if self.rho[i] > max_rho {
                max_rho = self.rho[i];
            }
        }
        Stats {
            step: self.steps,
            t: self.t,
            scale_factor: self.scale_factor,
            n: self.n,
            dark_fraction: (self.n - nbar) as f64 / self.n as f64,
            kinetic: ke,
            potential: pe,
            total_energy: ke + pe,
            virial: if pe != 0.0 { 2.0 * ke / pe.abs() } else { 0.0 },
            max_density: max_rho,
            max_temp: max_t,
            cm_drift: (cx - self.com0.0).hypot(cy - self.com0.1),
        }
    }

    /// Radially binned power spectrum of the projected density contrast: `(k, P)` pairs.
    pub fn spectrum(&self, bins: usize, grid: usize) -> Vec<(f64, f64)> {
        let fold = |v: &[f64], init: f64, f: fn(f64, f64) -> f64| v.iter().copied().fold(init, f);
        let minx = fold(&self.x, f64::INFINITY, f64::min);
        let maxx = fold(&self.x, f64::NEG_INFINITY, f64::max);
        let miny = fold(&self.y, f64::INFINITY, f64::min);
        let maxy = fold(&self.y, f64::NEG_INFINITY, f64::max);
        let span = (maxx - minx).max(maxy - miny) + 1e-9;
        let mut cells = vec![vec![0.0f64; grid]; grid];
        for i in 0..self.n {
            let gx = (((self.x[i] - minx) / span * grid as f64).floor() as usize).min(grid - 1);
            let gy = (((self.y[i] - miny) / span * grid as f64).floor() as usize).min(grid - 1);
            cells[gy][gx] += 1.0;
        }
        let mean = self.n as f64 / (grid * grid) as f64;
        let delta: Vec<Vec<f64>> = cells
            .iter()
            .map(|row| row.iter().map(|c| (c - mean) / mean).collect())
            .collect();
        let cs: Vec<f64> = (0..grid).map(|k| (2.0 * PI * k as f64 / grid as f64).cos()).collect();
        let sn: Vec<f64> = (0..grid).map(|k| (2.0 * PI * k as f64 / grid as f64).sin()).collect();
        let mut rowre = vec![vec![0.0f64; grid]; grid];
        let mut rowim = vec![vec![0.0f64; grid]; grid];
        for y in 0..grid {
            for kx in 0..grid {
                let mut re = 0.0;
                let mut im = 0.0;
                for x in 0..grid {
                    let idx = (kx * x) % grid;
                    re += delta[y][x] * cs[idx];
                    im -= delta[y][x] * sn[idx];
                }
                rowre[y][kx] = re;
                rowim[y][kx] = im;
            }
        }
        let half = grid / 2;
        let mut psum = vec![0.0f64; bins];
        let mut pcnt = vec![0usize; bins];
        for ky in 0..grid {
            for kx in 0..grid {
                let mut re = 0.0;
                let mut im = 0.0;
                for y in 0..grid {
                    let idx = (ky * y) % grid;
                    let c = cs[idx];
                    let s = -sn[idx];
                    re += rowre[y][kx] * c - rowim[y][kx] * s;
                    im += rowre[y][kx] * s + rowim[y][kx] * c;
                }
                let fx = if kx <= half { kx as f64 } else { kx as f64 - grid as f64 };
                let fy = if ky <= half { ky as f64 } else { ky as f64 - grid as f64 };
                let k = (fx * fx + fy * fy).sqrt();
                if k == 0.0 || k > half as f64 {
                    continue;
                }
                let b = (k / half as f64 * bins as f64).floor() as usize;
                if b >= bins {
                    continue;
                }
                psum[b] += (re * re + im * im) / (grid * grid) as f64;
                pcnt[b] += 1;
            }
        }
        (0..bins)
            .map(|b| {
                let kc = (b as f64 + 0.5) / bins as f64 * half as f64;
                (kc, if pcnt[b] > 0 { psum[b] / pcnt[b] as f64 } else { 0.0 })
            })
            .collect()
    }

    pub fn to_csv(&self) -> String {
        let mut out = String::from("x,y,vx,vy,mass,kind,rho,temp\n");
        for i in 0..self.n {
            let kind = if self.baryon[i] { "baryon" } else { "dark" };
            out.push_str(&format!(
                "{:.6},{:.6},{:.6},{:.6},{:.6},{},{:.6},{:.6}\n",
                self.x[i], self.y[i], self.vx[i], self.vy[i], self.mass, kind, self.rho[i], self.temp[i]
            ));
        }
        out
    }
}
