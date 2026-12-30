import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulation, PRESETS, version } from "../src/index.js";
import { main } from "../src/cli.js";

test("presets", () => {
  assert.deepEqual(Object.keys(PRESETS).sort(), ["collapse", "halo", "merger", "spiral"]);
});

test("unknown preset throws", () => {
  assert.throws(() => new Simulation("nope"), /unknown preset/);
});

test("deterministic for a seed", () => {
  const a = new Simulation("spiral", 60, 5);
  const b = new Simulation("spiral", 60, 5);
  a.run(15);
  b.run(15);
  assert.deepEqual(a.stats(), b.stats());
});

test("total momentum is zero", () => {
  const s = new Simulation("merger", 80, 3);
  const mean = (v) => v.reduce((x, y) => x + y, 0) / v.length;
  assert.ok(Math.abs(mean(s.vx)) < 1e-9);
  assert.ok(Math.abs(mean(s.vy)) < 1e-9);
});

test("baryon fraction", () => {
  assert.ok(Math.abs(new Simulation("spiral", 100, 1).stats().dark_fraction - 0.83) < 1e-9);
  assert.equal(new Simulation("halo", 50, 1).stats().dark_fraction, 1);
});

test("energy roughly conserved", () => {
  const s = new Simulation("halo", 100, 1);
  const e0 = s.stats().total_energy;
  s.run(80);
  const e1 = s.stats().total_energy;
  assert.ok(Math.abs((e1 - e0) / e0) < 0.05);
});

test("hubble grows the scale factor", () => {
  const s = new Simulation("halo", 50, 1, 0.01);
  s.run(20);
  assert.ok(s.stats().scale_factor > 1);
});

test("spectrum shape", () => {
  const spec = new Simulation("spiral", 100, 1).spectrum();
  assert.equal(spec.length, 15);
  assert.ok(spec.every(([, p]) => Number.isFinite(p) && p >= 0));
});

test("csv", () => {
  const lines = new Simulation("halo", 10, 1).toCsv().trim().split("\n");
  assert.equal(lines.length, 11);
  assert.ok(lines[0].startsWith("x,y,vx,vy"));
});

test("cli json", () => {
  const chunks = [];
  const orig = console.log;
  console.log = (s) => chunks.push(s);
  try {
    assert.equal(main(["run", "--preset", "halo", "-n", "40", "--steps", "5", "--json"]), 0);
  } finally {
    console.log = orig;
  }
  const data = JSON.parse(chunks.join("\n"));
  assert.equal(data.version, version);
  assert.equal(data.final.step, 5);
});
