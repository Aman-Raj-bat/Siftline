// Shares the running Siftline through a temporary Cloudflare link: node scripts/share.mjs
// Siftline has no login, so nothing is tunnelled directly. This guard sits in between:
// the link carries a random key, and visitors can read and ask questions but not change anything.
import { spawn } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import http from "node:http";

const PORT = Number(process.env.SHARE_PORT ?? 3100);
const KEY = randomBytes(16).toString("hex");
const QUESTIONS = [/^\/api\/research\/sessions$/, /^\/api\/research\/sessions\/\d+\/messages$/];
const MAX_BODY = 16 * 1024;
const MAX_WRITES_PER_MINUTE = 12;

const digest = (text) => createHash("sha256").update(text).digest();
const isKey = (text) => timingSafeEqual(digest(text ?? ""), digest(KEY));
let writes = [];

function refuse(res, status, code, message) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", Connection: "close" });
  res.end(JSON.stringify({ error: { code, message, details: null } }));
}

function forward(req, res, port, body) {
  const headers = { host: `127.0.0.1:${port}` };
  for (const name of ["accept", "accept-language", "content-type", "range", "if-none-match", "rsc", "next-router-state-tree", "next-router-prefetch", "next-router-segment-prefetch", "next-url"]) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  if (body) headers["content-length"] = body.length;
  const upstream = http.request({ host: "127.0.0.1", port, path: req.url, method: req.method, headers }, (reply) => {
    res.writeHead(reply.statusCode, { ...reply.headers, "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "x-frame-options": "DENY" });
    reply.pipe(res);
  });
  upstream.on("error", () => (res.headersSent ? res.destroy() : refuse(res, 502, "offline", "Siftline is not running on the owner's computer.")));
  res.on("close", () => upstream.destroy());
  upstream.end(body);
}

const server = http.createServer((req, res) => {
  const path = req.url.split("?")[0];
  const opened = path.match(/^\/open\/([\w-]+)$/);
  if (opened && isKey(opened[1])) {
    res.writeHead(302, { Location: "/", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Set-Cookie": `siftline_share=${KEY}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800` });
    return res.end();
  }
  if (!isKey(/(?:^|;\s*)siftline_share=([\w-]+)/.exec(req.headers.cookie ?? "")?.[1])) {
    return refuse(res, 403, "link_required", "Open Siftline with the full link you were given.");
  }
  const port = path.startsWith("/api/") ? 8000 : 3000;
  if (req.method === "GET" || req.method === "HEAD") return forward(req, res, port);

  if (req.method !== "POST" || !QUESTIONS.some((allowed) => allowed.test(path))) {
    return refuse(res, 403, "shared_view", "This is a shared view. You can browse and ask questions, but not change anything.");
  }
  // SameSite cookies already stop other websites. This also covers sibling tunnel addresses.
  if (req.headers.origin && URL.parse(req.headers.origin)?.host !== req.headers.host) {
    return refuse(res, 403, "forbidden_origin", "This site may not use Siftline.");
  }
  writes = writes.filter((time) => time > Date.now() - 60_000);
  if (writes.length >= MAX_WRITES_PER_MINUTE) return refuse(res, 429, "busy", "Too many questions right now. Try again in a minute.");
  writes.push(Date.now());

  const parts = [];
  let size = 0;
  req.on("data", (part) => {
    size += part.length;
    if (size > MAX_BODY) {
      if (!res.headersSent) refuse(res, 413, "too_large", "That question is too long.");
      return;
    }
    parts.push(part);
  });
  req.on("end", () => size <= MAX_BODY && forward(req, res, port, Buffer.concat(parts)));
});

const installed = "C:\\Program Files (x86)\\cloudflared\\cloudflared.exe";
server.listen(PORT, "127.0.0.1", () => {
  const tunnel = spawn(existsSync(installed) ? installed : "cloudflared", ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${PORT}`], { windowsHide: true });
  let shown = false;
  tunnel.stderr.on("data", (chunk) => {
    const address = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(chunk)?.[0];
    if (address && !shown) {
      shown = true;
      console.log(`\nShare this link:\n${address}/open/${KEY}\n\nIt works until this window closes. Press Ctrl+C to stop sharing.`);
    } else if (/ ERR /.test(chunk) && !/origin certificate/.test(chunk)) console.error(String(chunk).trim());
  });
  tunnel.on("error", () => {
    console.error("cloudflared is not installed. See https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/");
    process.exit(1);
  });
  tunnel.on("exit", (code) => process.exit(code ?? 1));
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => tunnel.kill());
  process.on("exit", () => tunnel.kill());
});
