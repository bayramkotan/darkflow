"""Command line interface: ``darkflow presets | run | spectrum | serve | update``."""

from __future__ import annotations

import argparse
import json
import sys

from . import __version__
from .engine import PRESETS, Simulation


def _add_sim_args(p: argparse.ArgumentParser) -> None:
    p.add_argument("--preset", default="spiral", choices=list(PRESETS))
    p.add_argument("-n", "--particles", type=int, default=200)
    p.add_argument("--steps", type=int, default=300)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--hubble", type=float, default=0.0,
                   help="Hubble rate H (0 = off)")


def _drift(e0: float, e: float) -> float:
    return (e - e0) / abs(e0) * 100.0 if e0 else 0.0


def cmd_update(args) -> int:
    from .update import run_update

    return run_update(check=args.check)


def cmd_serve(args) -> int:
    from .serve import run_serve

    if not 0 <= args.port <= 65535:
        raise ValueError("invalid port")
    return run_serve(args.host, args.port, args.open)


def cmd_presets(_args) -> int:
    for name, text in PRESETS.items():
        print(f"{name:<9} {text}")
    return 0


def cmd_run(args) -> int:
    sim = Simulation(args.preset, args.particles, args.seed, args.hubble)
    s0 = sim.stats()
    every = args.every if args.every > 0 else max(1, args.steps // 5)
    if not args.json:
        print(f"DarkFlow {__version__}  preset={args.preset} n={args.particles} "
              f"steps={args.steps} seed={args.seed} hubble={args.hubble:g}")
        print(f"{'step':>6} {'t':>9} {'E_drift%':>9} {'virial':>8} {'max_rho':>8} {'max_T':>7}")
        print(f"{0:>6} {s0['t']:>9.2f} {0.0:>9.4f} {s0['virial']:>8.4f} "
              f"{s0['max_density']:>8.3f} {s0['max_temp']:>7.3f}")
    for i in range(1, args.steps + 1):
        sim.step()
        if not args.json and (i % every == 0 or i == args.steps):
            s = sim.stats()
            print(f"{i:>6} {s['t']:>9.2f} {_drift(s0['total_energy'], s['total_energy']):>9.4f} "
                  f"{s['virial']:>8.4f} {s['max_density']:>8.3f} {s['max_temp']:>7.3f}")
    s = sim.stats()
    if args.csv:
        with open(args.csv, "w", encoding="utf-8", newline="") as fh:
            fh.write(sim.to_csv())
    if args.json:
        out = {
            "version": __version__,
            "preset": args.preset,
            "n": args.particles,
            "steps": args.steps,
            "seed": args.seed,
            "hubble": args.hubble,
            "initial": s0,
            "final": s,
            "energy_drift_percent": _drift(s0["total_energy"], s["total_energy"]),
        }
        print(json.dumps(out, indent=2))
    elif args.csv:
        print(f"particles written to {args.csv}")
    return 0


def cmd_spectrum(args) -> int:
    sim = Simulation(args.preset, args.particles, args.seed, args.hubble)
    sim.run(args.steps)
    spec = sim.spectrum()
    top = max(p for _, p in spec) or 1.0
    print(f"DarkFlow {__version__}  P(k)  preset={args.preset} n={args.particles} "
          f"steps={args.steps} seed={args.seed}")
    print(f"{'k':>7} {'P(k)':>12}")
    for k, p in spec:
        bar = "#" * int(round(p / top * 40))
        print(f"{k:>7.3f} {p:>12.4f} {bar}")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        prog="darkflow",
        description="2D toy dark matter N-body simulator (Barnes-Hut, adaptive leapfrog, SPH density).",
    )
    parser.add_argument("-V", "--version", action="version", version=f"darkflow {__version__}")
    sub = parser.add_subparsers(dest="command")

    sub.add_parser("presets", help="list the built-in presets").set_defaults(func=cmd_presets)

    run = sub.add_parser("run", help="run a simulation and print its statistics")
    _add_sim_args(run)
    run.add_argument("--every", type=int, default=0, help="print every N steps")
    run.add_argument("--json", action="store_true", help="print the result as JSON")
    run.add_argument("--csv", metavar="PATH", help="write the final particles to a CSV file")
    run.set_defaults(func=cmd_run)

    spec = sub.add_parser("spectrum", help="run a simulation and print its power spectrum P(k)")
    _add_sim_args(spec)
    spec.set_defaults(func=cmd_spectrum)

    srv = sub.add_parser("serve", help="open the interactive web interface")
    srv.add_argument("--port", type=int, default=8321)
    srv.add_argument("--host", default="127.0.0.1")
    srv.add_argument("--open", action="store_true", help="open the page in your browser")
    srv.set_defaults(func=cmd_serve)

    upd = sub.add_parser("update", help="install the newest release from PyPI")
    upd.add_argument("--check", action="store_true", help="only report whether a newer version exists")
    upd.set_defaults(func=cmd_update)

    args = parser.parse_args(argv)
    if not getattr(args, "func", None):
        parser.print_help()
        return 0
    try:
        return args.func(args)
    except ValueError as exc:
        print(f"darkflow: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
