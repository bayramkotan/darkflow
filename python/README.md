# DarkFlow

A small 2D toy model of dark matter structure formation, available as a Python package, a Rust crate and an npm package. All three run the same algorithm and give the same numbers for the same seed.

| Language | Install | Run |
|----------|---------|-----|
| Python | `pip install darkflowsim` | `darkflow run --preset spiral` |
| Rust | `cargo install darkflow` | `darkflow run --preset spiral` |
| JavaScript | `npx darkflow run --preset spiral` | `npm install -g darkflow` |

The Python package is published as `darkflowsim` on PyPI (the name `darkflow` is not available there). The command and the import name stay `darkflow`.

## What it simulates

- NFW-profile dark matter halos, sampled from the exact enclosed-mass function
- Barnes-Hut quadtree gravity (opening angle 0.5) with Plummer softening
- Adaptive global time step and a kick-drift-kick leapfrog
- Gaussian-kernel SPH density and a toy baryon temperature field
- Optional Hubble flow
- Radially binned power spectrum P(k)

Presets: `halo`, `spiral`, `merger`, `collapse`.

The model is 2D, uses arbitrary units with G = 1, and is meant for learning and visualisation, not for production cosmology.

## Web interface

Every package ships the same interactive interface. It runs the engine in your browser:
particle view, density map with contours, phase-space diagram, power spectrum P(k),
and live energy and virial charts. No Node.js is needed.

```
darkflow serve --open
```

It listens on `127.0.0.1:8321` by default (`--port`, `--host`). Nothing leaves your machine.

## Command line

```
darkflow presets
darkflow run --preset merger -n 400 --steps 500 --seed 7
darkflow run --preset halo --json
darkflow run --preset spiral --csv particles.csv
darkflow spectrum --preset collapse
```

## Library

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

## Updating

Every package can update itself:

```
darkflow update          # look up the newest release and install it
darkflow update --check  # only report whether a newer version exists
```

It uses `pip` (or `pipx` when installed with pipx), `npm install -g` or `cargo install`, depending on the package you run.
On Windows a running program cannot replace itself, so the command prints the line to run instead
(`python -m pip install --upgrade darkflowsim` or `cargo install darkflow`).

## Repository layout

```
python/   PyPI package
rust/     crates.io package
npm/      npm package
DarkFlow.html, DarkFlow.jsx   interactive web version
```

## License

MIT
