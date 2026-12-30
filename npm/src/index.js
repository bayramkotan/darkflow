import { readFileSync } from "node:fs";

export { Simulation, PRESETS, Rng } from "./engine.js";

export const version = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;
