<p align="center">
  <img src="https://raw.githubusercontent.com/bayramkotan/darkflow/main/assets/banner.svg" alt="DarkFlow: 2D dark matter N-body simulation" width="100%">
</p>

<p align="center">
  <a href="https://pypi.org/project/darkflowsim/"><img alt="PyPI" src="https://img.shields.io/pypi/v/darkflowsim?label=PyPI&color=5ec8e5&labelColor=0b1422"></a>
  <a href="https://crates.io/crates/darkflow"><img alt="crates.io" src="https://img.shields.io/crates/v/darkflow?label=crates.io&color=f5b14a&labelColor=0b1422"></a>
  <a href="https://www.npmjs.com/package/darkflow"><img alt="npm" src="https://img.shields.io/npm/v/darkflow?label=npm&color=5ec8e5&labelColor=0b1422"></a>
  <a href="https://github.com/bayramkotan/darkflow/blob/main/LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-f5b14a?labelColor=0b1422"></a>
  <img alt="zero dependencies" src="https://img.shields.io/badge/dependencies-0-5ec8e5?labelColor=0b1422">
</p>

<p align="center">
  <b>Watch dark matter pull itself into halos, filaments and mergers, from one command.</b><br>
  A small 2D toy model of structure formation. The Python package, the Rust crate and the npm package
  run the <i>same</i> algorithm and give the <i>same</i> numbers for the same seed.
</p>

---

## Try it in 10 seconds

```bash
pip install darkflowsim      # or: cargo install darkflow   |   npm install -g darkflow
darkflow serve --open        # opens the interface in your browser
```

No account, no server, no data leaves your machine. The simulation runs in your browser tab.

<p align="center">
  <img src="https://raw.githubusercontent.com/bayramkotan/darkflow/main/assets/interface.png" alt="DarkFlow web interface during a halo merger" width="100%">
</p>

## What you get

| | |
|---|---|
| **Particle view** | Dark matter and baryons, coloured by density or temperature, with trails, pan and zoom |
| **Density map** | A 64x64 projected density with contour lines |
| **Phase space** | Radial velocity against distance from the centre of mass |
| **Power spectrum** | P(k) on log-log axes, the starting spectrum dashed for comparison |
| **Health checks** | Live energy drift and virial ratio, so you can see when a run stops being trustworthy |
| **Shareable state** | Preset, particle count, seed and Hubble rate live in the URL hash |

Keyboard: `Space` play or pause, `S` step, `R` reset, `T` trails, `F` fit.

<p align="center">
  <img src="https://raw.githubusercontent.com/bayramkotan/darkflow/main/assets/spiral.png" alt="Spiral preset" width="49%">
  <img src="https://raw.githubusercontent.com/bayramkotan/darkflow/main/assets/halo.png" alt="Halo preset" width="49%">
</p>

## Install

| Language | Install | Run |
|----------|---------|-----|
| Python | `pip install darkflowsim` | `darkflow run --preset spiral` |
| Rust | `cargo install darkflow` | `darkflow run --preset spiral` |
| JavaScript | `npm install -g darkflow` | `darkflow run --preset spiral` |

The Python package is published as `darkflowsim` on PyPI because the name `darkflow` is not available there.
The command and the import name stay `darkflow`. If you install more than one package, the first `darkflow`
on your `PATH` runs; they all behave the same.

## Command line

```bash
darkflow presets                                     # list the four starting setups
darkflow run --preset merger -n 400 --steps 500 --seed 7
darkflow run --preset halo --json                    # machine readable
darkflow run --preset spiral --csv particles.csv     # final particle table
darkflow spectrum --preset collapse                  # P(k) only
darkflow serve --port 9000 --open                    # web interface
darkflow update --check                              # is there a newer release?
```

| Preset | What it is |
|--------|------------|
| `halo` | An isolated NFW dark matter halo, no baryons |
| `spiral` | An NFW halo with a rotating baryon disc and two spiral arms |
| `merger` | Two halos falling into each other, bullet-cluster style |
| `collapse` | A cold uniform disc collapsing under its own gravity |

## Use it as a library

```python
from darkflow import Simulation

sim = Simulation("spiral", n=300, seed=1)
sim.run(200)
print(sim.stats())
```

```rust
let mut sim = darkflow::Simulation::new("spiral", 300, 1, 0.0).unwrap();
sim.run(200);
println!("{:?}", sim.stats());
```

```js
import { Simulation } from "darkflow";
const sim = new Simulation("spiral", 300, 1);
sim.run(200);
console.log(sim.stats());
```

## How it works

- NFW-profile halos, sampled from the exact enclosed-mass function
- Barnes-Hut quadtree gravity (opening angle 0.5) with Plummer softening
- Adaptive global time step and a kick-drift-kick leapfrog
- Gaussian-kernel SPH density and a toy baryon temperature field
- Optional Hubble flow
- Radially binned power spectrum P(k)

The three implementations are cross-checked against each other: with the same seed they agree to about
1e-14 relative error. The model is 2D, uses arbitrary units with G = 1, and is meant for learning and
visualisation, not for production cosmology.

## Updating

```bash
darkflow update          # look up the newest release and install it
darkflow update --check  # only report whether a newer version exists
```

It uses `pip` (or `pipx`), `npm install -g` or `cargo install`, depending on the package you run.
On Windows a running program cannot replace itself, so the command prints the line to run instead
(`python -m pip install --upgrade darkflowsim` or `cargo install darkflow`).

## Repository layout

```
python/   PyPI package  (darkflowsim)
rust/     crates.io package  (darkflow)
npm/      npm package  (darkflow)
assets/   banner and screenshots used by this page
DarkFlow.html, DarkFlow.jsx   the original single-file web version
```

## License

MIT. Made by [Bayram Kotan](https://bayramkotan.com).
