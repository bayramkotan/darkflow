import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { version } from "./index.js";

const HTML = ["../web/index.html", "text/html; charset=utf-8"];
// Only these paths are ever served; nothing else on disk is reachable.
const FILES = {
  "/": HTML,
  "/index.html": HTML,
  "/engine.js": ["./engine.js", "text/javascript; charset=utf-8"],
  "/favicon.svg": ["../web/favicon.svg", "image/svg+xml"],
};

const HEADERS = {
  "cache-control": "no-cache",
  "x-content-type-options": "nosniff",
  "content-security-policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
};

/** Start the local DarkFlow web interface. Resolves with the listening server. */
export function startServer({ port = 8321, host = "127.0.0.1" } = {}) {
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { allow: "GET, HEAD" }).end();
        return;
      }
      const path = new URL(req.url, "http://localhost").pathname;
      if (path === "/api/version") {
        res.writeHead(200, { ...HEADERS, "content-type": "application/json" });
        res.end(JSON.stringify({ version }));
        return;
      }
      const entry = Object.hasOwn(FILES, path) ? FILES[path] : null;
      if (!entry) {
        res.writeHead(404, { ...HEADERS, "content-type": "text/plain; charset=utf-8" });
        res.end("not found");
        return;
      }
      const body = await readFile(new URL(entry[0], import.meta.url));
      res.writeHead(200, { ...HEADERS, "content-type": entry[1], "content-length": body.length });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch (err) {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end("server error");
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}

/** Open a URL in the default browser (best effort). */
export function openBrowser(url) {
  const [cmd, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    /* the URL is printed anyway */
  }
}
