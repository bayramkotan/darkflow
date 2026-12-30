import { test } from "node:test";
import assert from "node:assert/strict";
import { isNewer, parseVersion, update } from "../src/update.js";
import { version } from "../src/index.js";

const quiet = () => {
  const lines = [];
  return { lines, log: { log: (m) => lines.push(m), error: (m) => lines.push(m) } };
};

test("version compare", () => {
  assert.deepEqual(parseVersion("0.0.3"), [0, 0, 3]);
  assert.ok(isNewer("0.0.4", "0.0.3"));
  assert.ok(isNewer("0.1.0", "0.0.9"));
  assert.ok(isNewer("1.0", "0.9.9"));
  assert.ok(!isNewer("0.0.3", "0.0.3"));
  assert.ok(!isNewer("0.0.2", "0.0.3"));
  assert.ok(!isNewer("0.0.3.0", "0.0.3"));
  assert.throws(() => parseVersion("x"), /not a version/);
});

test("already up to date", async () => {
  const { log, lines } = quiet();
  assert.equal(await update({ fetchLatest: async () => version, install: () => assert.fail("no install"), log }), 0);
  assert.match(lines.join("\n"), /newest version/);
});

test("check does not install", async () => {
  const { log, lines } = quiet();
  assert.equal(await update({ check: true, fetchLatest: async () => "99.0.0", install: () => assert.fail("no install"), log }), 0);
  assert.match(lines.join("\n"), /99\.0\.0/);
});

test("installs when newer", async () => {
  const { log } = quiet();
  let ran = 0;
  assert.equal(await update({ fetchLatest: async () => "99.0.0", install: () => (ran++, 0), log }), 0);
  assert.equal(ran, 1);
});

test("install failure is reported", async () => {
  const { log } = quiet();
  assert.equal(await update({ fetchLatest: async () => "99.0.0", install: () => 7, log }), 7);
});

test("offline gives exit code 2", async () => {
  const { log } = quiet();
  assert.equal(await update({ fetchLatest: async () => { throw new Error("offline"); }, log }), 2);
});
