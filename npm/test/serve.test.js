import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../src/serve.js";
import { version } from "../src/index.js";

async function withServer(fn) {
  const server = await startServer({ port: 0 });
  try {
    await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("serves the web interface", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/html/);
    const body = await res.text();
    assert.match(body, /DarkFlow/);
    assert.match(body, /from "\/engine\.js"/);
  });
});

test("serves the engine as a module", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/engine.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /javascript/);
    assert.match(await res.text(), /export class Simulation/);
  });
});

test("reports the version", async () => {
  await withServer(async (base) => {
    assert.deepEqual(await (await fetch(`${base}/api/version`)).json(), { version });
  });
});

test("serves nothing else", async () => {
  await withServer(async (base) => {
    for (const p of ["/package.json", "/%2e%2e/package.json", "/src/cli.js", "/nope"]) {
      assert.equal((await fetch(`${base}${p}`)).status, 404, p);
    }
    assert.equal((await fetch(`${base}/`, { method: "POST" })).status, 405);
  });
});

test("rejects an invalid port", async () => {
  const { main } = await import("../src/cli.js");
  assert.equal(main(["serve", "--port", "abc"]), 2);
});
