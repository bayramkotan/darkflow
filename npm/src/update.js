import { spawnSync } from "node:child_process";
import { version } from "./index.js";

const URL = "https://registry.npmjs.org/darkflow/latest";

/** Numeric part of a version: "0.0.3" -> [0, 0, 3]. */
export function parseVersion(text) {
  const m = /^\d+(?:\.\d+)*/.exec(String(text).trim());
  if (!m) throw new Error(`not a version number: ${text}`);
  return m[0].split(".").map(Number);
}

export function isNewer(latest, current) {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

export async function latestVersion() {
  const res = await fetch(URL, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`registry answered ${res.status}`);
  return (await res.json()).version;
}

function npmInstall() {
  const r = spawnSync("npm", ["install", "-g", "darkflow@latest"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return r.status ?? 1;
}

/** `darkflow update`: returns the exit code. The three hooks exist so tests need no network. */
export async function update({ check = false, fetchLatest = latestVersion, install = npmInstall, log = console } = {}) {
  log.log(`darkflow ${version}`);
  let latest;
  try {
    latest = await fetchLatest();
  } catch (err) {
    log.error(`darkflow: cannot reach the npm registry: ${err.message}`);
    return 2;
  }
  if (!isNewer(latest, version)) {
    log.log("You already have the newest version.");
    return 0;
  }
  log.log(`New version available: ${latest}`);
  if (check) {
    log.log("Run `darkflow update` to install it (npm install -g darkflow@latest).");
    return 0;
  }
  log.log("Running: npm install -g darkflow@latest");
  const code = install();
  if (code !== 0) {
    log.error("The install failed. Try: npm install -g darkflow@latest (add sudo if npm reports a permission error).");
    return code;
  }
  log.log("Updated. Run `darkflow --version` to confirm.");
  return 0;
}
