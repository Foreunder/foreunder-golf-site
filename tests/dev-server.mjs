// Local preview: static site + the three functions on an in-memory store.
//   SESSION_SECRET=... OWNER_USERNAME=... OWNER_PASSWORD=... SIM_UPLOAD_KEY=... node tests/dev-server.mjs [port]
// Not deployed (tests/ is blocked in netlify.toml). Secure cookies need https or localhost.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { setStoreFactory, memoryFactory } from "../netlify/lib/db.mjs";

setStoreFactory(memoryFactory());
const fns = [
  ["/api/member/", (await import("../netlify/functions/member.mjs")).default],
  ["/api/staff/", (await import("../netlify/functions/staff.mjs")).default],
  ["/api/upload", (await import("../netlify/functions/upload.mjs")).default],
];
const root = path.resolve(new URL("..", import.meta.url).pathname);
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json" };
const port = Number(process.argv[2] || 8888);

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const fn = fns.find(([p]) => url.pathname.startsWith(p));
  if (fn) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) headers.set(k, Array.isArray(v) ? v.join(",") : v);
    const r = await fn[1](new Request(url, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) }), { ip: req.socket.remoteAddress });
    const out = {}; r.headers.forEach((v, k) => (out[k] = v));
    res.writeHead(r.status, out); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let p = path.join(root, decodeURIComponent(url.pathname));
  if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end("not found"); }
  res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}`));
