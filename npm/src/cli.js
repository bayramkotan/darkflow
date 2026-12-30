import { writeFileSync } from "node:fs";
import { Simulation, PRESETS } from "./engine.js";
import { version } from "./index.js";
import { startServer, openBrowser } from "./serve.js";
import { update } from "./update.js";

const USAGE = `darkflow ${version} - 2D toy dark matter N-body simulator

Usage:
  darkflow presets
  darkflow run [options]        run a simulation and print its statistics
  darkflow spectrum [options]   run a simulation and print its power spectrum P(k)
  darkflow serve [--port N] [--host H] [--open]
                                open the interactive web interface (default http://127.0.0.1:8321)
  darkflow update [--check]     install the newest release from npm (--check only looks)
  darkflow -V | --version

Options:
  --preset NAME     halo | spiral | merger | collapse   (default: spiral)
  -n, --particles N number of particles                  (default: 200)
  --steps N         number of steps                      (default: 300)
  --seed N          random seed                          (default: 42)
  --hubble H        Hubble rate, 0 = off                 (default: 0)
  --every N         print every N steps (run)
  --json            print the result as JSON (run)
  --csv PATH        write the final particles to a CSV file (run)
`;

function parse(argv) {
  const o = { preset: "spiral", n: 200, steps: 300, seed: 42, hubble: 0, every: 0, json: false, csv: null };
  const need = (i, name) => {
    if (i + 1 >= argv.length) throw new Error(`${name} needs a value`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--preset") o.preset = need(i++, a);
    else if (a === "-n" || a === "--particles") o.n = parseInt(need(i++, a), 10);
    else if (a === "--steps") o.steps = parseInt(need(i++, a), 10);
    else if (a === "--seed") o.seed = parseInt(need(i++, a), 10);
    else if (a === "--hubble") o.hubble = parseFloat(need(i++, a));
    else if (a === "--every") o.every = parseInt(need(i++, a), 10);
    else if (a === "--csv") o.csv = need(i++, a);
    else if (a === "--json") o.json = true;
    else throw new Error(`unknown option ${a}`);
  }
  if (!Object.hasOwn(PRESETS, o.preset)) {
    throw new Error(`unknown preset '${o.preset}'; choose one of ${Object.keys(PRESETS).join(", ")}`);
  }
  return o;
}

const pad = (v, w) => String(v).padStart(w);
const fix = (v, d, w) => pad(v.toFixed(d), w);
const drift = (e0, e) => (e0 ? ((e - e0) / Math.abs(e0)) * 100.0 : 0.0);

function cmdRun(o) {
  const sim = new Simulation(o.preset, o.n, o.seed, o.hubble);
  const s0 = sim.stats();
  const every = o.every > 0 ? o.every : Math.max(1, Math.floor(o.steps / 5));
  if (!o.json) {
    console.log(
      `DarkFlow ${version}  preset=${o.preset} n=${o.n} steps=${o.steps} seed=${o.seed} hubble=${o.hubble}`,
    );
    console.log(`${pad("step", 6)} ${pad("t", 9)} ${pad("E_drift%", 9)} ${pad("virial", 8)} ${pad("max_rho", 8)} ${pad("max_T", 7)}`);
    console.log(
      `${pad(0, 6)} ${fix(s0.t, 2, 9)} ${fix(0, 4, 9)} ${fix(s0.virial, 4, 8)} ${fix(s0.max_density, 3, 8)} ${fix(s0.max_temp, 3, 7)}`,
    );
  }
  for (let i = 1; i <= o.steps; i++) {
    sim.step();
    if (!o.json && (i % every === 0 || i === o.steps)) {
      const s = sim.stats();
      console.log(
        `${pad(i, 6)} ${fix(s.t, 2, 9)} ${fix(drift(s0.total_energy, s.total_energy), 4, 9)} ${fix(s.virial, 4, 8)} ${fix(s.max_density, 3, 8)} ${fix(s.max_temp, 3, 7)}`,
      );
    }
  }
  const s = sim.stats();
  if (o.csv) writeFileSync(o.csv, sim.toCsv());
  if (o.json) {
    console.log(
      JSON.stringify(
        {
          version,
          preset: o.preset,
          n: o.n,
          steps: o.steps,
          seed: o.seed,
          hubble: o.hubble,
          initial: s0,
          final: s,
          energy_drift_percent: drift(s0.total_energy, s.total_energy),
        },
        null,
        2,
      ),
    );
  } else if (o.csv) {
    console.log(`particles written to ${o.csv}`);
  }
}

function cmdSpectrum(o) {
  const sim = new Simulation(o.preset, o.n, o.seed, o.hubble);
  sim.run(o.steps);
  const spec = sim.spectrum();
  const top = Math.max(...spec.map((p) => p[1])) || 1.0;
  console.log(`DarkFlow ${version}  P(k)  preset=${o.preset} n=${o.n} steps=${o.steps} seed=${o.seed}`);
  console.log(`${pad("k", 7)} ${pad("P(k)", 12)}`);
  for (const [k, p] of spec) {
    console.log(`${fix(k, 3, 7)} ${fix(p, 4, 12)} ${"#".repeat(Math.round((p / top) * 40))}`);
  }
}

function cmdServe(argv) {
  let port = 8321;
  let host = "127.0.0.1";
  let open = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--port" || a === "--host") {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      if (a === "--port") port = parseInt(argv[++i], 10);
      else host = argv[++i];
    } else if (a === "--open") open = true;
    else throw new Error(`unknown option ${a}`);
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("invalid port");
  startServer({ port, host }).then(
    (server) => {
      const url = `http://${host === "0.0.0.0" ? "localhost" : host}:${server.address().port}/`;
      console.log(`DarkFlow ${version} web interface: ${url}`);
      console.log("Press Ctrl+C to stop.");
      if (open) openBrowser(url);
    },
    (err) => {
      console.error(`darkflow: cannot start the server: ${err.message}`);
      process.exitCode = 1;
    },
  );
}

function cmdUpdate(argv) {
  let check = false;
  for (const a of argv) {
    if (a === "--check") check = true;
    else throw new Error(`unknown option ${a}`);
  }
  update({ check }).then((code) => {
    process.exitCode = code;
  });
}

export function main(argv) {
  const cmd = argv[0];
  try {
    if (!cmd || cmd === "-h" || cmd === "--help") {
      process.stdout.write(USAGE);
      return 0;
    }
    if (cmd === "-V" || cmd === "--version") {
      console.log(`darkflow ${version}`);
      return 0;
    }
    if (cmd === "presets") {
      for (const [name, text] of Object.entries(PRESETS)) console.log(`${name.padEnd(9)} ${text}`);
      return 0;
    }
    if (cmd === "run") {
      cmdRun(parse(argv.slice(1)));
      return 0;
    }
    if (cmd === "spectrum") {
      cmdSpectrum(parse(argv.slice(1)));
      return 0;
    }
    if (cmd === "update") {
      cmdUpdate(argv.slice(1));
      return 0;
    }
    if (cmd === "serve") {
      cmdServe(argv.slice(1));
      return 0;
    }
    throw new Error(`unknown command '${cmd}'`);
  } catch (err) {
    console.error(`darkflow: ${err.message}`);
    return 2;
  }
}
