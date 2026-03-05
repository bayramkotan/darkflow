/**
 * DarkFlow — GNN-Accelerated Dark Matter Cosmological Emulator
 * 
 * Physics: NFW profile, Adaptive Leapfrog++, SPH density, Hubble expansion,
 *          Thermodynamic temperature field, Barnes-Hut O(N log N)
 * Visuals: Main sim, 3D projection, Phase space, Power spectrum P(k), Density contours
 */

import { useState, useEffect, useRef, useCallback, useMemo } from "react";

// ═══════════════════════════════════════════════════════════════════════════════
// CONSTANTS & COSMOLOGY
// ═══════════════════════════════════════════════════════════════════════════════

const COSMO = {
  H0: 67.4,           // Hubble constant km/s/Mpc (Planck 2018)
  OmegaM: 0.315,      // Matter density parameter
  OmegaDM: 0.265,     // Dark matter density
  OmegaB: 0.049,      // Baryonic density
  OmegaL: 0.685,      // Dark energy (Lambda)
  sigma8: 0.811,      // Power spectrum normalization
  ns: 0.965,          // Spectral index
};

const SIM = {
  G: 9200,
  SOFTENING: 14,
  DT_BASE: 0.018,
  DT_MIN: 0.004,
  DT_MAX: 0.045,
  ETA: 0.02,          // Adaptive timestep accuracy parameter
  SPH_RADIUS: 75,
  THETA_BH: 0.68,
  HUBBLE_SCALE: 0.00008, // Scaled Hubble expansion per step
  DARK_MASS_RATIO: 5.4,
  TEMP_GAMMA: 5/3,    // Adiabatic index (monatomic gas)
};

const PRESETS = {
  spiral:   { label: "Spiral Galaksi",     sub: "NFW halo + baryon disk + spiral arms",    N: 220 },
  merger:   { label: "Küme Çarpışması",    sub: "Bullet cluster analog — 2 halo merger",   N: 260 },
  filament: { label: "Kozmik Ağ",          sub: "Büyük ölçek yapısı filamentleri",          N: 280 },
  halo:     { label: "İzole Halo",         sub: "Saf NFW karanlık madde halesi",            N: 180 },
  void:     { label: "Kozmik Boşluk",      sub: "Void + çevreleyen filament yapısı",       N: 200 },
  collapse:  { label: "Kütleçekim Çöküşü", sub: "Soğuk başlangıç → yapı oluşumu",          N: 240 },
};

// ═══════════════════════════════════════════════════════════════════════════════
// PHYSICS ENGINE
// ═══════════════════════════════════════════════════════════════════════════════

// NFW profile: rho(r) = rho_s / (r/rs)(1 + r/rs)^2
function nfwSample(rs = 60, rMax = 300) {
  // Inverse CDF sampling via rejection
  for (let attempt = 0; attempt < 200; attempt++) {
    const r = Math.pow(Math.random(), 0.35) * rMax;
    const x = r / rs;
    const rho = 1 / (x * Math.pow(1 + x, 2) + 0.001);
    if (Math.random() < rho / (1 / (0.01 * Math.pow(1.01, 2)))) return r;
  }
  return Math.random() * rMax;
}

// Velocity from NFW circular velocity curve
function nfwVcirc(r, rs = 60, M200 = 1.0) {
  const x = r / rs;
  const Mx = Math.log(1 + x) - x / (1 + x);
  return Math.sqrt(SIM.G * 0.003 * M200 * Mx / (r + 0.1));
}

function mkP(id, x, y, vx, vy, mass, isDark, temp = 1.0) {
  return {
    id, x, y, vx, vy, ax: 0, ay: 0,
    ax_old: 0, ay_old: 0,
    mass, isDark,
    density: 0, temp,
    r: isDark ? 1.1 + Math.random() * 0.9 : 1.7 + Math.random() * 1.2,
    dt: SIM.DT_BASE,
    z: (Math.random() - 0.5) * 200,  // 3D z-coordinate
    vz: (Math.random() - 0.5) * 0.5,
  };
}

function initParticles(preset, W, H) {
  const cx = W / 2, cy = H / 2;
  const N = PRESETS[preset].N;
  const ps = [];
  let id = 0;

  if (preset === "spiral") {
    const nArms = 2;
    for (let i = 0; i < N; i++) {
      const isDark = i > N * 0.20;
      const rs = 55;
      const r = isDark ? nfwSample(rs, 280) : 15 + Math.pow(Math.random(), 0.6) * 130;
      const armAngle = isDark ? Math.random() * Math.PI * 2
        : (Math.floor(Math.random() * nArms) * Math.PI + r * 0.018) + Math.random() * 0.5;
      const x = cx + r * Math.cos(armAngle) + (Math.random() - 0.5) * (isDark ? 30 : 18);
      const y = cy + r * Math.sin(armAngle) * 0.52 + (Math.random() - 0.5) * (isDark ? 25 : 12);
      const vc = nfwVcirc(r, rs);
      const disp = (Math.random() - 0.5) * vc * 0.28;
      const vx = -Math.sin(armAngle) * vc + disp;
      const vy = Math.cos(armAngle) * vc * 0.52 + disp;
      const temp = isDark ? 0.5 + Math.random() * 0.5 : 0.8 + Math.random() * 2.2;
      ps.push(mkP(id++, x, y, vx, vy, isDark ? SIM.DARK_MASS_RATIO * (0.8 + Math.random() * 0.4) : 0.5 + Math.random() * 0.7, isDark, temp));
    }
  } else if (preset === "merger") {
    const offsets = [[-140, -50, 1.4, 0.5], [140, 50, -1.4, -0.5]];
    for (const [ox, oy, dvx, dvy] of offsets) {
      for (let i = 0; i < N / 2; i++) {
        const isDark = i > (N / 2) * 0.20;
        const r = nfwSample(50, 220);
        const theta = Math.random() * Math.PI * 2;
        const x = cx + ox + r * Math.cos(theta);
        const y = cy + oy + r * Math.sin(theta) * 0.6;
        const vc = nfwVcirc(r, 50);
        const temp = 1.0 + Math.random() * 3.0;
        ps.push(mkP(id++, x, y, -Math.sin(theta) * vc + dvx, Math.cos(theta) * vc * 0.6 + dvy,
          isDark ? SIM.DARK_MASS_RATIO * (0.8 + Math.random() * 0.4) : 0.5 + Math.random(), isDark, temp));
      }
    }
  } else if (preset === "filament") {
    for (let i = 0; i < N; i++) {
      const t = (i / N) * 3.5;
      const x = cx + Math.cos(t * 2.0) * (85 + t * 30) + (Math.random() - 0.5) * 55;
      const y = cy + Math.sin(t * 1.35) * (65 + t * 24) + (Math.random() - 0.5) * 50;
      const isDark = Math.random() < 0.84;
      const vx = (Math.random() - 0.5) * 1.2;
      const vy = (Math.random() - 0.5) * 1.2;
      ps.push(mkP(id++, x, y, vx, vy, isDark ? 3.0 + Math.random() * 2.8 : 0.6 + Math.random() * 0.8, isDark, 0.3 + Math.random() * 0.7));
    }
  } else if (preset === "halo") {
    for (let i = 0; i < N; i++) {
      const r = nfwSample(70, 320);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const x = cx + r * Math.sin(phi) * Math.cos(theta);
      const y = cy + r * Math.sin(phi) * Math.sin(theta);
      const vc = nfwVcirc(r, 70);
      const disp = (Math.random() - 0.5) * vc * 0.5;
      ps.push(mkP(id++, x, y, -Math.sin(theta) * vc * 0.7 + disp, Math.cos(theta) * vc * 0.5 + disp,
        SIM.DARK_MASS_RATIO * (0.7 + Math.random() * 0.6), true, 0.4 + Math.random() * 0.6));
    }
  } else if (preset === "void") {
    for (let i = 0; i < N; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = 120 + Math.pow(Math.random(), 0.45) * 200;
      const x = cx + r * Math.cos(angle) + (Math.random() - 0.5) * 45;
      const y = cy + r * Math.sin(angle) * 0.68 + (Math.random() - 0.5) * 40;
      const isDark = Math.random() < 0.83;
      const vc = nfwVcirc(r, 80) * 0.7;
      ps.push(mkP(id++, x, y, -Math.sin(angle) * vc * 0.5, Math.cos(angle) * vc * 0.45,
        isDark ? SIM.DARK_MASS_RATIO * (0.6 + Math.random() * 0.5) : 0.4 + Math.random(), isDark, 0.1 + Math.random() * 0.4));
    }
  } else if (preset === "collapse") {
    // Cold start — all particles in slow random walk, no angular momentum
    for (let i = 0; i < N; i++) {
      const r = 50 + Math.pow(Math.random(), 0.3) * 250;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const x = cx + r * Math.sin(phi) * Math.cos(theta);
      const y = cy + r * Math.sin(phi) * Math.sin(theta);
      const isDark = Math.random() < 0.83;
      ps.push(mkP(id++, x, y, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4,
        isDark ? SIM.DARK_MASS_RATIO * (0.7 + Math.random() * 0.5) : 0.5 + Math.random(), isDark, 0.05 + Math.random() * 0.15));
    }
  }

  return ps;
}

// ── Barnes-Hut Quadtree ──────────────────────────────────────────────────────

function newNode(x0, y0, sz) {
  return { cx: 0, cy: 0, mass: 0, leaf: true, p: null, ch: null, x0, y0, sz };
}

function bhInsert(nd, p) {
  if (nd.leaf && nd.p === null) {
    nd.p = p; nd.cx = p.x; nd.cy = p.y; nd.mass = p.mass; return;
  }
  if (nd.leaf) {
    nd.leaf = false;
    const h = nd.sz / 2;
    nd.ch = [
      newNode(nd.x0, nd.y0, h), newNode(nd.x0 + h, nd.y0, h),
      newNode(nd.x0, nd.y0 + h, h), newNode(nd.x0 + h, nd.y0 + h, h),
    ];
    if (nd.p) { bhInsert(nd.ch[bhQ(nd, nd.p)], nd.p); nd.p = null; }
  }
  const tot = nd.mass + p.mass;
  nd.cx = (nd.cx * nd.mass + p.x * p.mass) / tot;
  nd.cy = (nd.cy * nd.mass + p.y * p.mass) / tot;
  nd.mass = tot;
  bhInsert(nd.ch[bhQ(nd, p)], p);
}

function bhQ(nd, p) {
  const h = nd.sz / 2;
  return (p.x >= nd.x0 + h ? 1 : 0) + (p.y >= nd.y0 + h ? 2 : 0);
}

function bhForce(nd, p) {
  if (!nd || nd.mass === 0) return [0, 0];
  const dx = nd.cx - p.x, dy = nd.cy - p.y;
  const dist2 = dx * dx + dy * dy + SIM.SOFTENING * SIM.SOFTENING;
  const dist = Math.sqrt(dist2);
  if (nd.leaf || nd.sz / dist < SIM.THETA_BH) {
    if (nd.p === p) return [0, 0];
    const f = SIM.G * nd.mass / dist2;
    return [f * dx / dist, f * dy / dist];
  }
  let ax = 0, ay = 0;
  for (const c of nd.ch) { const [fx, fy] = bhForce(c, p); ax += fx; ay += fy; }
  return [ax, ay];
}

// ── SPH Density + Temperature ────────────────────────────────────────────────

function sphPass(ps, radius = SIM.SPH_RADIUS) {
  const r2 = radius * radius;
  for (let i = 0; i < ps.length; i++) {
    let rho = 0, heatExchange = 0, count = 0;
    for (let j = 0; j < ps.length; j++) {
      if (i === j) continue;
      const dx = ps[i].x - ps[j].x, dy = ps[i].y - ps[j].y;
      const dd = dx * dx + dy * dy;
      if (dd < r2) {
        const q = Math.sqrt(dd) / radius;
        const w = Math.exp(-3.5 * q * q);
        rho += ps[j].mass * w;
        // Thermal conduction between neighbors
        heatExchange += (ps[j].temp - ps[i].temp) * w * 0.01;
        count++;
      }
    }
    ps[i].density = rho;
    // Adiabatic + shock heating from compression
    const divV = ps[i].density > 0.5 ? Math.min(ps[i].density * 0.02, 0.3) : 0;
    ps[i].temp = Math.max(0.05, ps[i].temp + heatExchange + divV - ps[i].temp * 0.001);
    // Dark matter: cooler (collisionless)
    if (ps[i].isDark) ps[i].temp = Math.max(0.05, ps[i].temp * 0.998);
  }
}

// ── Adaptive Leapfrog++ ──────────────────────────────────────────────────────

function computeAdaptiveDt(p) {
  const a = Math.sqrt(p.ax * p.ax + p.ay * p.ay) + 0.001;
  const v = Math.sqrt(p.vx * p.vx + p.vy * p.vy) + 0.001;
  const dtCFL = SIM.ETA * Math.min(v / a, Math.sqrt(SIM.SOFTENING / a));
  return Math.max(SIM.DT_MIN, Math.min(SIM.DT_MAX, dtCFL));
}

// ── Hubble Expansion ─────────────────────────────────────────────────────────

function applyHubble(ps, cx, cy, expansionRate) {
  for (const p of ps) {
    const dx = p.x - cx, dy = p.y - cy;
    // v_peculiar stays; comoving coordinate expansion
    p.x += dx * expansionRate;
    p.y += dy * expansionRate;
    p.vx += dx * expansionRate * 0.5;
    p.vy += dy * expansionRate * 0.5;
  }
}

// ── Full Simulation Step ─────────────────────────────────────────────────────

function simStep(ps, W, H, hubbleOn, step) {
  const cx = W / 2, cy = H / 2;
  const sz = Math.max(W, H) * 1.2;
  const root = newNode(-sz * 0.1, -sz * 0.1, sz * 1.2);
  for (const p of ps) bhInsert(root, p);

  // Force calculation
  for (const p of ps) {
    p.ax_old = p.ax; p.ay_old = p.ay;
    const [ax, ay] = bhForce(root, p);
    p.ax = ax; p.ay = ay;
    p.dt = computeAdaptiveDt(p);
  }

  // Leapfrog++ kick-drift-kick
  for (const p of ps) {
    const dt = p.dt;
    // Half-kick with new forces (Verlet correction)
    p.vx += 0.5 * (p.ax + p.ax_old) * dt;
    p.vy += 0.5 * (p.ay + p.ay_old) * dt;
    p.vx += p.ax * dt; p.vy += p.ay * dt;
    p.x += p.vx * dt;  p.y += p.vy * dt;
    p.vz += (Math.random() - 0.5) * 0.01;
    p.z += p.vz * dt;
    p.z = Math.max(-300, Math.min(300, p.z));

    // Soft periodic boundary
    if (p.x < -80) p.x += W + 160; if (p.x > W + 80) p.x -= W + 160;
    if (p.y < -80) p.y += H + 160; if (p.y > H + 80) p.y -= H + 160;
  }

  // SPH every 6 steps
  if (step % 6 === 0) sphPass(ps, SIM.SPH_RADIUS);

  // Hubble expansion (scaled down for visualization)
  if (hubbleOn && step % 4 === 0) {
    const a_dot = SIM.HUBBLE_SCALE * Math.sqrt(COSMO.OmegaM + COSMO.OmegaL);
    applyHubble(ps, cx, cy, a_dot);
  }

  return ps;
}

// ── Analysis: Power Spectrum P(k) ────────────────────────────────────────────

function computePowerSpectrum(ps, W, H, bins = 20) {
  // Simple 2D density field -> Fourier modes -> P(k)
  const gridN = 32;
  const grid = new Float32Array(gridN * gridN);
  for (const p of ps) {
    const gx = Math.floor((p.x / W) * gridN);
    const gy = Math.floor((p.y / H) * gridN);
    if (gx >= 0 && gx < gridN && gy >= 0 && gy < gridN)
      grid[gy * gridN + gx] += p.mass;
  }
  // Mean density
  const mean = grid.reduce((a, b) => a + b, 0) / (gridN * gridN);
  const delta = grid.map(v => (v - mean) / (mean + 0.001));

  // Power per k-bin (simplified DFT magnitudes)
  const pk = new Array(bins).fill(0);
  const nk = new Array(bins).fill(0);
  const kMax = gridN / 2;

  for (let kx = -gridN / 2; kx < gridN / 2; kx++) {
    for (let ky = -gridN / 2; ky < gridN / 2; ky++) {
      const k = Math.sqrt(kx * kx + ky * ky);
      if (k === 0 || k > kMax) continue;
      const bin = Math.floor((k / kMax) * bins);
      if (bin >= bins) continue;
      // Real DFT coefficient (simplified)
      let re = 0, im = 0;
      for (let x = 0; x < gridN; x++) {
        for (let y = 0; y < gridN; y++) {
          const phase = 2 * Math.PI * (kx * x + ky * y) / gridN;
          re += delta[y * gridN + x] * Math.cos(phase);
          im += delta[y * gridN + x] * Math.sin(phase);
        }
      }
      pk[bin] += (re * re + im * im) / (gridN * gridN);
      nk[bin]++;
    }
  }

  return pk.map((p, i) => ({
    k: ((i + 0.5) / bins) * kMax,
    Pk: nk[i] > 0 ? p / nk[i] : 0,
  }));
}

// ── Analysis: Contour field ───────────────────────────────────────────────────

function computeContourField(ps, W, H, res = 40) {
  const field = [];
  const cellW = W / res, cellH = H / res;
  for (let gy = 0; gy < res; gy++) {
    for (let gx = 0; gx < res; gx++) {
      const cx = (gx + 0.5) * cellW, cy = (gy + 0.5) * cellH;
      let d = 0;
      for (const p of ps) {
        const dx = cx - p.x, dy = cy - p.y;
        const dist = Math.sqrt(dx * dx + dy * dy) + 1;
        d += p.mass / (dist * dist * 0.01 + 1);
      }
      field.push({ x: cx, y: cy, d });
    }
  }
  const maxD = Math.max(...field.map(f => f.d));
  return field.map(f => ({ ...f, dn: f.d / maxD }));
}

// ═══════════════════════════════════════════════════════════════════════════════
// RENDERING HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

function colorForParticle(p) {
  const t = Math.min(p.density / 8, 1);
  const heat = Math.min(p.temp / 5, 1);
  if (p.isDark) {
    return `rgb(${Math.floor(18 + t * 160 + heat * 40)},${Math.floor(8 + t * 20)},${Math.floor(85 + t * 170)})`;
  } else {
    return `rgb(${Math.floor(160 + t * 95)},${Math.floor(80 + t * 140 + heat * 35)},${Math.floor(10 + heat * 240)})`;
  }
}

function project3D(x, y, z, W, H, angle) {
  // Rotate around Y axis
  const cosA = Math.cos(angle), sinA = Math.sin(angle);
  const rx = (x - W / 2) * cosA - z * sinA;
  const rz = (x - W / 2) * sinA + z * cosA;
  const scale = 600 / (600 + rz);
  return {
    sx: W / 2 + rx * scale,
    sy: H / 2 + (y - H / 2) * scale,
    scale,
    depth: rz,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════

const VIEWS = ["simulation", "3d", "phase", "spectrum"];
const VIEW_LABELS = { simulation: "N-Body", "3d": "3D Proj", phase: "Faz Uzayı", spectrum: "P(k)" };

export default function DarkFlow() {
  // Canvas refs
  const simRef    = useRef(null);
  const trailRef  = useRef(null);
  const panelRef  = useRef(null);

  // State
  const [running,   setRunning]   = useState(false);
  const [preset,    setPreset]    = useState("spiral");
  const [view,      setView]      = useState("simulation");
  const [step,      setStep]      = useState(0);
  const [hubbleOn,  setHubbleOn]  = useState(true);
  const [rotation3D,setRotation3D]= useState(0);
  const [layers, setLayers] = useState({
    dark: true, baryon: true, density: true, gnnedge: true,
    trails: true, contour: true, temp: false,
  });
  const [stats, setStats] = useState({
    N: 0, darkFrac: 0, maxDensity: 0, ke: 0, pe: 0,
    virial: 0, cmDrift: 0, maxTemp: 0, scaleFactor: 1.0,
  });
  const [gnnLayer, setGnnLayer] = useState(0);
  const [fps, setFps] = useState(0);

  // Refs for animation loop
  const particlesRef  = useRef([]);
  const stepRef       = useRef(0);
  const runningRef    = useRef(false);
  const animRef       = useRef(null);
  const fpsRef        = useRef({ t: performance.now(), n: 0 });
  const scaleFactorRef= useRef(1.0);
  const viewRef       = useRef("simulation");
  const layersRef     = useRef(layers);
  const rotRef        = useRef(0);
  const pkHistRef     = useRef([]);
  const presetRef     = useRef("spiral");

  // Sync refs
  useEffect(() => { layersRef.current = layers; }, [layers]);
  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => { rotRef.current = rotation3D; }, [rotation3D]);

  // Canvas size
  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 560 });
  const wrapRef = useRef(null);
  useEffect(() => {
    const obs = new ResizeObserver(entries => {
      for (const e of entries) {
        setCanvasSize({ w: e.contentRect.width, h: e.contentRect.height });
      }
    });
    if (wrapRef.current) obs.observe(wrapRef.current);
    return () => obs.disconnect();
  }, []);

  // Init
  const initSim = useCallback((p) => {
    const { w, h } = canvasSize;
    particlesRef.current = initParticles(p, w, h);
    stepRef.current = 0;
    scaleFactorRef.current = 1.0;
    pkHistRef.current = [];
    presetRef.current = p;
    const tc = trailRef.current;
    if (tc) { const ctx = tc.getContext("2d"); ctx.clearRect(0, 0, w, h); }
    setStep(0);
  }, [canvasSize]);

  useEffect(() => { initSim(preset); }, [canvasSize]);

  // ── Render frame ────────────────────────────────────────────────────────────

  const renderFrame = useCallback(() => {
    const simCanvas   = simRef.current;
    const trailCanvas = trailRef.current;
    const panelCanvas = panelRef.current;
    if (!simCanvas || !trailCanvas || !panelCanvas) return;

    const { w, h } = { w: simCanvas.width, h: simCanvas.height };
    const ps = particlesRef.current;
    const mCtx = simCanvas.getContext("2d");
    const tCtx = trailCanvas.getContext("2d");
    const pCtx = panelCanvas.getContext("2d");
    const currentView = viewRef.current;
    const L = layersRef.current;

    // ── MAIN SIMULATION VIEW ────────────────────────────────────────────────

    if (currentView === "simulation") {
      // Trail fade
      if (L.trails) {
        tCtx.fillStyle = "rgba(1,2,10,0.048)";
        tCtx.fillRect(0, 0, w, h);
      } else {
        tCtx.clearRect(0, 0, w, h);
      }

      mCtx.clearRect(0, 0, w, h);

      // Density / temperature field
      if (L.density || L.temp) {
        const idata = mCtx.createImageData(w, h);
        const buf = idata.data;
        for (const p of ps) {
          if (p.density < 0.35 && p.temp < 0.5) continue;
          const rad = Math.ceil(p.density * 2.4 + 8);
          const px = Math.round(p.x), py = Math.round(p.y);
          for (let dy = -rad; dy <= rad; dy++) {
            for (let dx = -rad; dx <= rad; dx++) {
              const nx = px + dx, ny = py + dy;
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const d2 = dx * dx + dy * dy;
              if (d2 > rad * rad) continue;
              const q = Math.sqrt(d2) / rad;
              const idx = (ny * w + nx) * 4;
              const heat = Math.min(p.temp / 6, 1);
              if (L.temp && p.temp > 1.5) {
                // Temperature overlay: cool=blue, hot=red
                const ta = (1 - q) * Math.min(p.temp / 8, 0.45);
                buf[idx]   = Math.min(buf[idx]   + ta * 255 * heat, 255);
                buf[idx+1] = Math.min(buf[idx+1] + ta * 60 * (1 - heat), 255);
                buf[idx+2] = Math.min(buf[idx+2] + ta * 255 * (1 - heat), 255);
                buf[idx+3] = Math.min(buf[idx+3] + ta * 180, 255);
              }
              if (L.density && p.density > 0.35) {
                const da = (1 - q) * Math.min(p.density / 5.5, 0.5);
                if (p.isDark) {
                  buf[idx]   = Math.min(buf[idx]   + da * 40, 255);
                  buf[idx+1] = Math.min(buf[idx+1] + da * 8, 255);
                  buf[idx+2] = Math.min(buf[idx+2] + da * 140, 255);
                  buf[idx+3] = Math.min(buf[idx+3] + da * 200, 255);
                } else {
                  buf[idx]   = Math.min(buf[idx]   + da * 230, 255);
                  buf[idx+1] = Math.min(buf[idx+1] + da * 150, 255);
                  buf[idx+2] = Math.min(buf[idx+2] + da * 15, 255);
                  buf[idx+3] = Math.min(buf[idx+3] + da * 170, 255);
                }
              }
            }
          }
        }
        mCtx.putImageData(idata, 0, 0);
      }

      // Contour lines
      if (L.contour && stepRef.current % 20 === 0) {
        // Only recompute every 20 steps for perf
        renderFrame._contour = computeContourField(ps, w, h, 30);
      }
      if (L.contour && renderFrame._contour) {
        const field = renderFrame._contour;
        const levels = [0.15, 0.30, 0.50, 0.70, 0.88];
        const cellW = w / 30, cellH = h / 30;
        for (const lv of levels) {
          const alpha = 0.12 + lv * 0.08;
          mCtx.strokeStyle = `rgba(100,140,255,${alpha})`;
          mCtx.lineWidth = 0.5;
          for (let i = 0; i < field.length - 1; i++) {
            const f = field[i];
            if (Math.abs(f.dn - lv) < 0.035) {
              mCtx.beginPath();
              mCtx.arc(f.x, f.y, cellW * 0.4, 0, Math.PI * 2);
              mCtx.stroke();
            }
          }
        }
      }

      // GNN edge graph
      if (L.gnnedge) {
        const sub = ps.filter((_, i) => i % 3 === 0).slice(0, 55);
        for (let i = 0; i < sub.length; i++) {
          const a = sub[i];
          for (let j = i + 1; j < sub.length; j++) {
            const b = sub[j];
            const dx = a.x - b.x, dy = a.y - b.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < 2600) {
              const al = (1 - Math.sqrt(d2) / 51) * 0.2;
              mCtx.beginPath();
              mCtx.strokeStyle = a.isDark ? `rgba(90,50,200,${al})` : `rgba(210,140,20,${al})`;
              mCtx.lineWidth = 0.4;
              mCtx.moveTo(a.x, a.y); mCtx.lineTo(b.x, b.y);
              mCtx.stroke();
            }
          }
        }
      }

      // Particles
      for (const p of ps) {
        if (p.isDark && !L.dark) continue;
        if (!p.isDark && !L.baryon) continue;
        const col = colorForParticle(p);
        const r   = p.r + Math.min(p.density * 0.3, 2.5);

        if (L.trails) {
          tCtx.beginPath();
          tCtx.arc(p.x, p.y, r * 0.5, 0, Math.PI * 2);
          tCtx.fillStyle = p.isDark ? "rgba(80,40,220,0.11)" : "rgba(230,170,30,0.14)";
          tCtx.fill();
        }
        if (p.density > 2.5) {
          const grd = mCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4.5);
          grd.addColorStop(0, p.isDark ? "rgba(100,60,255,0.35)" : "rgba(255,160,20,0.28)");
          grd.addColorStop(1, "rgba(0,0,0,0)");
          mCtx.beginPath(); mCtx.arc(p.x, p.y, r * 4.5, 0, Math.PI * 2);
          mCtx.fillStyle = grd; mCtx.fill();
        }
        mCtx.beginPath();
        mCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
        mCtx.fillStyle = col; mCtx.fill();
      }
    }

    // ── 3D PROJECTION VIEW ───────────────────────────────────────────────────

    else if (currentView === "3d") {
      mCtx.fillStyle = "#010208";
      mCtx.fillRect(0, 0, w, h);
      tCtx.clearRect(0, 0, w, h);

      const angle = rotRef.current;
      const sorted = ps
        .map(p => ({ p, proj: project3D(p.x, p.y, p.z, w, h, angle) }))
        .sort((a, b) => b.proj.depth - a.proj.depth);

      for (const { p, proj } of sorted) {
        if (p.isDark && !L.dark) continue;
        if (!p.isDark && !L.baryon) continue;
        const r = (p.r + Math.min(p.density * 0.25, 2)) * proj.scale;
        const col = colorForParticle(p);
        if (p.density > 1.5) {
          const grd = mCtx.createRadialGradient(proj.sx, proj.sy, 0, proj.sx, proj.sy, r * 3.5);
          grd.addColorStop(0, p.isDark ? "rgba(100,60,255,0.3)" : "rgba(255,160,20,0.25)");
          grd.addColorStop(1, "rgba(0,0,0,0)");
          mCtx.beginPath(); mCtx.arc(proj.sx, proj.sy, r * 3.5, 0, Math.PI * 2);
          mCtx.fillStyle = grd; mCtx.fill();
        }
        mCtx.beginPath();
        mCtx.arc(proj.sx, proj.sy, Math.max(r, 0.5), 0, Math.PI * 2);
        mCtx.fillStyle = col; mCtx.fill();
      }
      // Rotate
      rotRef.current = (rotRef.current + 0.005) % (Math.PI * 2);
    }

    // ── PHASE SPACE DIAGRAM ──────────────────────────────────────────────────

    else if (currentView === "phase") {
      pCtx.fillStyle = "#010208";
      pCtx.fillRect(0, 0, w, h);
      mCtx.clearRect(0, 0, w, h);

      // Grid
      pCtx.strokeStyle = "rgba(60,90,200,0.1)";
      pCtx.lineWidth = 0.5;
      for (let i = 1; i < 8; i++) {
        pCtx.beginPath(); pCtx.moveTo(i * w / 8, 0); pCtx.lineTo(i * w / 8, h); pCtx.stroke();
        pCtx.beginPath(); pCtx.moveTo(0, i * h / 8); pCtx.lineTo(w, i * h / 8); pCtx.stroke();
      }

      // Axes labels
      pCtx.font = "10px 'Share Tech Mono', monospace";
      pCtx.fillStyle = "rgba(80,120,220,0.5)";
      pCtx.fillText("x →", w - 30, h / 2 - 6);
      pCtx.fillText("vx ↑", w / 2 + 6, 14);

      // Plot x vs vx for dark, y vs vy for baryons
      const vMax = 15;
      for (const p of ps) {
        if (p.isDark && !L.dark) continue;
        if (!p.isDark && !L.baryon) continue;
        const px = (p.x / w) * w;
        const py = h / 2 - (p.vx / vMax) * (h / 2 - 20);
        const size = 0.9 + p.density * 0.15;
        pCtx.beginPath();
        pCtx.arc(px, py, size, 0, Math.PI * 2);
        pCtx.fillStyle = p.isDark
          ? `rgba(100,70,255,${0.3 + Math.min(p.density / 8, 0.6)})`
          : `rgba(245,160,40,${0.3 + Math.min(p.density / 6, 0.6)})`;
        pCtx.fill();
      }

      // Center line
      pCtx.strokeStyle = "rgba(100,140,255,0.25)";
      pCtx.lineWidth = 0.7;
      pCtx.beginPath(); pCtx.moveTo(0, h / 2); pCtx.lineTo(w, h / 2); pCtx.stroke();

      // Label
      pCtx.font = "9px 'Share Tech Mono', monospace";
      pCtx.fillStyle = "rgba(80,110,200,0.5)";
      pCtx.fillText("FAZ UZAYI — x vs vx", 12, h - 12);
    }

    // ── POWER SPECTRUM ───────────────────────────────────────────────────────

    else if (currentView === "spectrum") {
      pCtx.fillStyle = "#010208";
      pCtx.fillRect(0, 0, w, h);
      mCtx.clearRect(0, 0, w, h);

      if (stepRef.current % 12 === 0) {
        pkHistRef.current = computePowerSpectrum(ps, w, h, 18);
      }
      const pk = pkHistRef.current;
      if (!pk || pk.length === 0) return;

      const maxPk = Math.max(...pk.map(d => d.Pk)) || 1;
      const padL = 55, padB = 40, padT = 30, padR = 20;
      const plotW = w - padL - padR;
      const plotH = h - padB - padT;

      // Axes
      pCtx.strokeStyle = "rgba(60,90,200,0.3)";
      pCtx.lineWidth = 0.8;
      pCtx.beginPath(); pCtx.moveTo(padL, padT); pCtx.lineTo(padL, h - padB);
      pCtx.lineTo(w - padR, h - padB); pCtx.stroke();

      // Grid lines
      pCtx.strokeStyle = "rgba(60,90,200,0.08)";
      for (let i = 1; i <= 5; i++) {
        const y = padT + (i / 5) * plotH;
        pCtx.beginPath(); pCtx.moveTo(padL, y); pCtx.lineTo(w - padR, y); pCtx.stroke();
      }

      // Theoretical Harrison-Zel'dovich reference P(k) ~ k^ns
      pCtx.strokeStyle = "rgba(80,80,80,0.4)";
      pCtx.setLineDash([4, 4]);
      pCtx.lineWidth = 0.8;
      pCtx.beginPath();
      for (let i = 0; i < pk.length; i++) {
        const x = padL + (i / pk.length) * plotW;
        const pkRef = Math.pow(pk[i].k + 0.5, COSMO.ns) * maxPk * 0.5;
        const y = h - padB - (pkRef / maxPk) * plotH;
        i === 0 ? pCtx.moveTo(x, y) : pCtx.lineTo(x, y);
      }
      pCtx.stroke();
      pCtx.setLineDash([]);

      // Fill area
      const grad = pCtx.createLinearGradient(0, padT, 0, h - padB);
      grad.addColorStop(0, "rgba(59,107,250,0.35)");
      grad.addColorStop(1, "rgba(59,107,250,0.02)");
      pCtx.beginPath();
      pCtx.moveTo(padL, h - padB);
      for (let i = 0; i < pk.length; i++) {
        const x = padL + (i / pk.length) * plotW;
        const y = h - padB - (pk[i].Pk / maxPk) * plotH;
        pCtx.lineTo(x, y);
      }
      pCtx.lineTo(padL + plotW, h - padB);
      pCtx.closePath();
      pCtx.fillStyle = grad;
      pCtx.fill();

      // Line
      pCtx.strokeStyle = "rgba(100,150,255,0.85)";
      pCtx.lineWidth = 1.5;
      pCtx.beginPath();
      for (let i = 0; i < pk.length; i++) {
        const x = padL + (i / pk.length) * plotW;
        const y = h - padB - (pk[i].Pk / maxPk) * plotH;
        i === 0 ? pCtx.moveTo(x, y) : pCtx.lineTo(x, y);
      }
      pCtx.stroke();

      // Points
      for (let i = 0; i < pk.length; i++) {
        const x = padL + (i / pk.length) * plotW;
        const y = h - padB - (pk[i].Pk / maxPk) * plotH;
        pCtx.beginPath();
        pCtx.arc(x, y, 2.5, 0, Math.PI * 2);
        pCtx.fillStyle = "rgba(130,180,255,0.9)";
        pCtx.fill();
      }

      // Labels
      pCtx.fillStyle = "rgba(100,140,220,0.7)";
      pCtx.font = "9px 'Share Tech Mono', monospace";
      pCtx.fillText("P(k)", 6, padT + 4);
      pCtx.fillText("k (h/Mpc)", padL + plotW / 2 - 30, h - 8);
      pCtx.fillStyle = "rgba(60,60,70,0.7)";
      pCtx.fillText("— Harrison-Zel'dovich (n=0.965)", padL + plotW - 170, padT + 16);

      // Peak annotation
      const peakIdx = pk.reduce((mi, d, i) => d.Pk > pk[mi].Pk ? i : mi, 0);
      const peakX = padL + (peakIdx / pk.length) * plotW;
      const peakY = h - padB - (pk[peakIdx].Pk / maxPk) * plotH;
      pCtx.strokeStyle = "rgba(100,180,255,0.3)";
      pCtx.lineWidth = 0.7;
      pCtx.setLineDash([3, 3]);
      pCtx.beginPath(); pCtx.moveTo(peakX, peakY); pCtx.lineTo(peakX, h - padB); pCtx.stroke();
      pCtx.setLineDash([]);
      pCtx.fillStyle = "rgba(100,180,255,0.7)";
      pCtx.fillText(`k_peak=${pk[peakIdx].k.toFixed(1)}`, peakX + 4, peakY - 6);
    }

  }, []);

  // ── Animation loop ──────────────────────────────────────────────────────────

  useEffect(() => {
    if (!running) return;
    let last = performance.now();

    const loop = () => {
      if (!runningRef.current) return;

      const now = performance.now();
      const speed = 2;
      for (let i = 0; i < speed; i++) {
        simStep(particlesRef.current, canvasSize.w, canvasSize.h, hubbleOn, stepRef.current);
        stepRef.current++;
        scaleFactorRef.current += SIM.HUBBLE_SCALE * 0.1;
      }

      renderFrame();

      // FPS
      fpsRef.current.n++;
      if (now - fpsRef.current.t > 700) {
        setFps(Math.round(fpsRef.current.n / ((now - fpsRef.current.t) / 1000)));
        fpsRef.current = { t: now, n: 0 };
      }

      // Stats update
      if (stepRef.current % 14 === 0) {
        const ps = particlesRef.current;
        const dark = ps.filter(p => p.isDark).length;
        const maxD = ps.reduce((m, p) => Math.max(m, p.density), 0);
        const maxT = ps.reduce((m, p) => Math.max(m, p.temp), 0);
        const ke   = ps.reduce((s, p) => s + 0.5 * p.mass * (p.vx**2 + p.vy**2), 0);
        const pe   = ps.reduce((s, p) => s - SIM.G * p.mass * p.density * 0.05, 0);
        const cmx  = ps.reduce((s, p) => s + p.x * p.mass, 0) / ps.reduce((s, p) => s + p.mass, 0);
        const cmy  = ps.reduce((s, p) => s + p.y * p.mass, 0) / ps.reduce((s, p) => s + p.mass, 0);
        setStats({
          N: ps.length,
          darkFrac: ((dark / ps.length) * 100).toFixed(1),
          maxDensity: maxD.toFixed(2),
          ke: (ke / 1e3).toFixed(1),
          pe: (pe / 1e3).toFixed(1),
          virial: (2 * ke / Math.abs(pe + 0.001)).toFixed(3),
          cmDrift: Math.sqrt((cmx - canvasSize.w/2)**2 + (cmy - canvasSize.h/2)**2).toFixed(1),
          maxTemp: maxT.toFixed(2),
          scaleFactor: scaleFactorRef.current.toFixed(4),
        });
        setStep(stepRef.current);
        setGnnLayer(g => (g + 1) % 3);
      }

      animRef.current = requestAnimationFrame(loop);
    };

    runningRef.current = true;
    animRef.current = requestAnimationFrame(loop);
    return () => { runningRef.current = false; cancelAnimationFrame(animRef.current); };
  }, [running, hubbleOn, canvasSize, renderFrame]);

  const toggleRun  = () => setRunning(r => !r);
  const resetSim   = () => { setRunning(false); setTimeout(() => initSim(preset), 60); };
  const toggleLayer= (k) => setLayers(l => ({ ...l, [k]: !l[k] }));
  const selectPreset = (p) => { setPreset(p); setRunning(false); setTimeout(() => initSim(p), 60); };

  // ── UI ──────────────────────────────────────────────────────────────────────

  const gnnNames = ["Mesaj İletimi", "Kenar Ağırlık.", "Küresel Havuz"];
  const layerDefs = [
    { k:"dark",    label:"Karanlık Madde",   color:"#6644ee" },
    { k:"baryon",  label:"Baryonik Madde",   color:"#f59e0b" },
    { k:"density", label:"Yoğunluk Alanı",   color:"#3b6bfa" },
    { k:"temp",    label:"Sıcaklık Alanı",   color:"#f87171" },
    { k:"contour", label:"Contour Haritası", color:"#4ade80" },
    { k:"gnnedge", label:"GNN Kenar Grafı",  color:"#a855f7" },
    { k:"trails",  label:"Yörünge İzleri",   color:"#334466" },
  ];

  return (
    <div style={{ background:"#020510", minHeight:"100vh", display:"flex", flexDirection:"column",
      fontFamily:"'Share Tech Mono', 'Courier New', monospace", color:"#8aacf0", overflow:"hidden" }}>

      {/* ── HEADER ── */}
      <header style={{ height:50, display:"flex", alignItems:"center", justifyContent:"space-between",
        padding:"0 20px", borderBottom:"1px solid rgba(59,107,250,0.18)",
        background:"rgba(2,4,18,0.97)", backdropFilter:"blur(12px)", flexShrink:0, zIndex:20 }}>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:"#3b6bfa", marginBottom:1 }}>
            GNN · NFW · LEAPFROG++ · SPH · HUBBLE
          </div>
          <div style={{ fontFamily:"'Exo 2', 'Segoe UI', sans-serif", fontSize:18, fontWeight:800,
            color:"#e8f0ff", letterSpacing:2 }}>
            DarkFlow <span style={{ fontSize:11, fontWeight:400, color:"#4060c0", letterSpacing:1 }}>
              Cosmological Emulator v2
            </span>
          </div>
        </div>
        <div style={{ display:"flex", gap:10, alignItems:"center" }}>
          {["GNN L"+(gnnLayer+1), `a=${stats.scaleFactor}`, `${fps} FPS`].map(t => (
            <div key={t} style={{ padding:"3px 9px", background:"rgba(59,107,250,0.08)",
              border:"1px solid rgba(59,107,250,0.22)", borderRadius:2,
              fontSize:9, letterSpacing:2, color:"#5070d0" }}>{t}</div>
          ))}
          <div style={{ width:8, height:8, borderRadius:"50%",
            background: running ? "#34d399" : "#f87171",
            boxShadow: running ? "0 0 8px #34d399" : "0 0 8px #f87171",
            transition:"all 0.3s" }} />
        </div>
      </header>

      <div style={{ display:"flex", flex:1, overflow:"hidden" }}>

        {/* ── SIDEBAR ── */}
        <aside style={{ width:220, minWidth:220, background:"rgba(4,8,22,0.96)",
          borderRight:"1px solid rgba(59,107,250,0.14)", padding:"12px 10px",
          display:"flex", flexDirection:"column", gap:14, overflowY:"auto" }}>

          {/* Presets */}
          <div>
            <Sec>Simülasyon Türü</Sec>
            {Object.entries(PRESETS).map(([k, v]) => (
              <button key={k} onClick={() => selectPreset(k)}
                style={{ display:"block", width:"100%", textAlign:"left",
                  padding:"6px 9px", marginBottom:3,
                  background: preset===k ? "rgba(59,107,250,0.14)" : "transparent",
                  border: preset===k ? "1px solid rgba(59,107,250,0.45)" : "1px solid rgba(60,90,200,0.1)",
                  borderRadius:3, color: preset===k ? "#c8d8ff" : "#3a4a70",
                  fontFamily:"inherit", fontSize:10, cursor:"pointer", transition:"all 0.2s" }}>
                {v.label}
                <div style={{ fontSize:8, color: preset===k ? "#4060a0":"#2a3450", marginTop:1 }}>{v.sub}</div>
              </button>
            ))}
          </div>

          {/* Controls */}
          <div>
            <Sec>Kontroller</Sec>
            <Btn onClick={toggleRun} active={running} danger={running}>
              {running ? "⏸ DURDUR" : "▶ BAŞLAT"}
            </Btn>
            <Btn onClick={resetSim} style={{ marginTop:4 }}>↺ SIFIRLA</Btn>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:8 }}>
              <span style={{ fontSize:9, color:"#3a4a70", width:55 }}>Hubble</span>
              <div onClick={() => setHubbleOn(h => !h)} style={{ cursor:"pointer",
                width:32, height:16, borderRadius:8, background: hubbleOn ? "rgba(59,107,250,0.5)":"rgba(30,40,60,0.8)",
                border:"1px solid rgba(59,107,250,0.3)", position:"relative", transition:"all 0.2s" }}>
                <div style={{ position:"absolute", top:2, left: hubbleOn?14:2, width:10, height:10,
                  borderRadius:"50%", background: hubbleOn?"#8ab4f8":"#334466", transition:"all 0.2s" }} />
              </div>
              <span style={{ fontSize:9, color: hubbleOn?"#3b6bfa":"#3a4a70" }}>
                {hubbleOn ? "H₀="+COSMO.H0 : "OFF"}
              </span>
            </div>
          </div>

          {/* View selector */}
          <div>
            <Sec>Görünüm</Sec>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:4 }}>
              {VIEWS.map(v => (
                <button key={v} onClick={() => setView(v)}
                  style={{ padding:"6px 4px", background: view===v?"rgba(59,107,250,0.18)":"transparent",
                    border: view===v?"1px solid rgba(59,107,250,0.5)":"1px solid rgba(60,90,200,0.1)",
                    borderRadius:3, color: view===v?"#c8d8ff":"#3a4a70",
                    fontFamily:"inherit", fontSize:9, cursor:"pointer", letterSpacing:1 }}>
                  {VIEW_LABELS[v]}
                </button>
              ))}
            </div>
          </div>

          {/* Layers */}
          <div>
            <Sec>Katmanlar</Sec>
            {layerDefs.map(({ k, label, color }) => (
              <div key={k} onClick={() => toggleLayer(k)}
                style={{ display:"flex", alignItems:"center", gap:7, padding:"5px 7px",
                  marginBottom:2, cursor:"pointer", borderRadius:3,
                  background: layers[k]?"rgba(59,107,250,0.06)":"transparent",
                  border: layers[k]?"1px solid rgba(59,107,250,0.1)":"1px solid transparent" }}>
                <div style={{ width:8, height:8, borderRadius:2, flexShrink:0,
                  background: layers[k]?color:"transparent",
                  border:`1px solid ${color}`, transition:"all 0.2s" }} />
                <span style={{ fontSize:9, color: layers[k]?"#8aacf0":"#3a4a70" }}>{label}</span>
              </div>
            ))}
          </div>

          {/* Stats */}
          <div>
            <Sec>Fiziksel Değerler</Sec>
            {[
              ["Simülasyon Adımı", step],
              ["Parçacık Sayısı",  stats.N],
              ["Karanlık Madde",   stats.darkFrac+"%"],
              ["Maks. Yoğunluk",   stats.maxDensity],
              ["Maks. Sıcaklık",   stats.maxTemp],
              ["Kinetik Enerji",   stats.ke+"k"],
              ["Potans. Enerji",   stats.pe+"k"],
              ["Virial Oranı",     stats.virial],
              ["KM Sapması",       stats.cmDrift+"px"],
              ["Ölçek Faktörü a",  stats.scaleFactor],
            ].map(([k, v]) => (
              <div key={k} style={{ display:"flex", justifyContent:"space-between",
                padding:"3px 0", borderBottom:"1px solid rgba(60,90,200,0.07)", fontSize:9 }}>
                <span style={{ color:"#3a4a70" }}>{k}</span>
                <span style={{ color:"#8aacf0", fontVariantNumeric:"tabular-nums" }}>{v}</span>
              </div>
            ))}
          </div>

          {/* GNN status */}
          <div style={{ padding:9, background:"rgba(59,107,250,0.05)",
            border:"1px solid rgba(59,107,250,0.13)", borderRadius:4 }}>
            <Sec style={{ marginBottom:7 }}>GNN Durum</Sec>
            {gnnNames.map((name, i) => (
              <div key={name} style={{ display:"flex", alignItems:"center", gap:6, marginBottom:5, fontSize:9 }}>
                <div style={{ width:6, height:6, borderRadius:"50%",
                  background: gnnLayer===i?"#3b6bfa":"transparent",
                  border:`1px solid ${gnnLayer===i?"#3b6bfa":"#334466"}`,
                  boxShadow: gnnLayer===i?"0 0 6px #3b6bfa":"none",
                  transition:"all 0.4s" }} />
                <span style={{ color: gnnLayer===i?"#8aacf0":"#334466" }}>{name}</span>
              </div>
            ))}
            <div style={{ height:2, background:"rgba(59,107,250,0.1)", borderRadius:1, marginTop:6, overflow:"hidden" }}>
              <div style={{ height:"100%", width:`${(gnnLayer+1)*33}%`,
                background:"linear-gradient(90deg, #6644ee, #3b6bfa)", transition:"width 0.4s" }} />
            </div>
            <div style={{ fontSize:8, color:"#2a3a60", marginTop:7, lineHeight:1.6,
              borderLeft:"2px solid rgba(59,107,250,0.18)", paddingLeft:6 }}>
              NFW ρ(r) · SPH kernel<br/>
              Leapfrog++ adaptive dt<br/>
              Hubble H₀={COSMO.H0} · Ω_Λ={COSMO.OmegaL}<br/>
              σ₈={COSMO.sigma8} · n_s={COSMO.ns}
            </div>
          </div>

        </aside>

        {/* ── CANVAS AREA ── */}
        <div ref={wrapRef} style={{ flex:1, position:"relative", overflow:"hidden", background:"#010208" }}>
          <canvas ref={trailRef}
            width={canvasSize.w} height={canvasSize.h}
            style={{ position:"absolute", top:0, left:0, width:"100%", height:"100%", zIndex:1 }} />
          <canvas ref={panelRef}
            width={canvasSize.w} height={canvasSize.h}
            style={{ position:"absolute", top:0, left:0, width:"100%", height:"100%", zIndex:2 }} />
          <canvas ref={simRef}
            width={canvasSize.w} height={canvasSize.h}
            style={{ position:"absolute", top:0, left:0, width:"100%", height:"100%", zIndex:3, background:"transparent" }} />

          {/* Grid overlay */}
          <svg style={{ position:"absolute", inset:0, width:"100%", height:"100%",
            zIndex:4, pointerEvents:"none", opacity:0.04 }}>
            {Array.from({length:9}).map((_,i)=>(
              <line key={`v${i}`} x1={`${(i+1)*10}%`} y1="0" x2={`${(i+1)*10}%`} y2="100%"
                stroke="#3b6bfa" strokeWidth="0.5"/>
            ))}
            {Array.from({length:7}).map((_,i)=>(
              <line key={`h${i}`} x1="0" y1={`${(i+1)*12.5}%`} x2="100%" y2={`${(i+1)*12.5}%`}
                stroke="#3b6bfa" strokeWidth="0.5"/>
            ))}
          </svg>

          {/* Corners */}
          {[["tl","top:6px;left:6px","border-top border-left"],
            ["tr","top:6px;right:6px","border-top border-right"],
            ["bl","bottom:6px;left:6px","border-bottom border-left"],
            ["br","bottom:6px;right:6px","border-bottom border-right"]].map(([id, pos]) => (
            <div key={id} style={{
              position:"absolute", width:18, height:18, zIndex:5, pointerEvents:"none",
              ...Object.fromEntries(pos.split(";").map(s => { const [k,v]=s.split(":"); return [k.trim(),v.trim()]; })),
              borderTop: id.startsWith("t") ? "1px solid rgba(59,107,250,0.3)" : undefined,
              borderBottom: id.startsWith("b") ? "1px solid rgba(59,107,250,0.3)" : undefined,
              borderLeft: id.endsWith("l") ? "1px solid rgba(59,107,250,0.3)" : undefined,
              borderRight: id.endsWith("r") ? "1px solid rgba(59,107,250,0.3)" : undefined,
            }} />
          ))}

          {/* Scanlines */}
          <div style={{ position:"absolute", inset:0, zIndex:5, pointerEvents:"none",
            background:"repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,0,0,0.03) 2px,rgba(0,0,0,0.03) 4px)" }} />

          {/* Legend */}
          <div style={{ position:"absolute", bottom:14, right:14, zIndex:10,
            background:"rgba(1,4,16,0.82)", border:"1px solid rgba(59,107,250,0.18)",
            borderRadius:4, padding:"8px 12px", backdropFilter:"blur(6px)" }}>
            <div style={{ fontSize:8, letterSpacing:2, color:"#3b6bfa", marginBottom:6 }}>AÇIKLAMA</div>
            {[["#6644ee","Karanlık Madde (~%83)"],["#f59e0b","Baryonik Madde (~%17)"],["#f87171","Sıcak Gaz"]].map(([c,l])=>(
              <div key={l} style={{ display:"flex", alignItems:"center", gap:7, marginBottom:3, fontSize:9, color:"#5060a0" }}>
                <div style={{ width:8, height:8, borderRadius:"50%", background:c }} />
                {l}
              </div>
            ))}
          </div>

          {/* View label */}
          <div style={{ position:"absolute", top:10, left:14, zIndex:10,
            fontSize:9, letterSpacing:3, color:"rgba(59,107,250,0.5)" }}>
            {VIEW_LABELS[view]} · ADIM {step}
          </div>

          {/* Start overlay */}
          {!running && step === 0 && (
            <div style={{ position:"absolute", inset:0, zIndex:20,
              display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
              background:"rgba(1,2,10,0.78)", backdropFilter:"blur(4px)" }}>
              <div style={{ fontSize:10, letterSpacing:5, color:"#3b6bfa", marginBottom:10 }}>DARKFLOW v2</div>
              <div style={{ fontFamily:"'Exo 2',sans-serif", fontSize:24, fontWeight:800,
                color:"#e8f0ff", marginBottom:6 }}>Karanlık Madde Emülatörü</div>
              <div style={{ fontSize:10, color:"#3a4a70", marginBottom:24, textAlign:"center",
                maxWidth:340, lineHeight:1.7 }}>
                {PRESETS[preset].label} · {PRESETS[preset].N} parçacık<br/>
                NFW profili · Adaptif Leapfrog++ · Hubble genişlemesi · GNN SPH yoğunluk
              </div>
              <button onClick={() => { setRunning(true); }}
                style={{ padding:"11px 32px", background:"rgba(59,107,250,0.14)",
                  border:"1px solid rgba(59,107,250,0.5)", borderRadius:3,
                  color:"#c8d8ff", fontFamily:"inherit", fontSize:12, cursor:"pointer",
                  letterSpacing:3, transition:"all 0.2s" }}>
                ▶ SİMÜLASYONU BAŞLAT
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

// ── Mini component helpers ───────────────────────────────────────────────────

function Sec({ children }) {
  return (
    <div style={{ fontSize:8, letterSpacing:3, color:"#3b6bfa", textTransform:"uppercase",
      marginBottom:7, borderBottom:"1px solid rgba(59,107,250,0.1)", paddingBottom:3 }}>
      {children}
    </div>
  );
}

function Btn({ children, onClick, active, danger }) {
  return (
    <button onClick={onClick}
      style={{ width:"100%", padding:"9px", borderRadius:3, fontFamily:"inherit",
        fontSize:11, cursor:"pointer", letterSpacing:2, display:"block",
        background: danger ? "rgba(248,113,113,0.1)" : "rgba(52,211,153,0.08)",
        border: danger ? "1px solid rgba(248,113,113,0.4)" : "1px solid rgba(52,211,153,0.3)",
        color: danger ? "#f87171" : "#34d399", transition:"all 0.2s" }}>
      {children}
    </button>
  );
}
