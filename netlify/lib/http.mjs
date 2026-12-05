import { HttpError } from "./auth.mjs";

const BASE_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "x-content-type-options": "nosniff",
};

export function json(data, status = 200, extra = {}) {
  const headers = new Headers(BASE_HEADERS);
  for (const [k, v] of Object.entries(extra)) {
    if (Array.isArray(v)) v.forEach((x) => headers.append(k, x)); else headers.set(k, v);
  }
  return new Response(JSON.stringify(data), { status, headers });
}

export async function readJson(req, maxBytes = 6 * 1024 * 1024) {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > maxBytes) throw new HttpError(413, "Upload too large.");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Upload too large.");
  try { return text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, "Body must be JSON."); }
}

// Browser POSTs must come from our own origin (SameSite=Strict cookies already block most CSRF;
// this is the belt to go with the braces).
export function checkOrigin(req) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients (the sim PC uploader) don't send Origin
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host;
  if (new URL(origin).host !== host) throw new HttpError(403, "Cross-site request refused.");
}

export const clientIp = (req, context) =>
  context?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";

export function wrap(handler) {
  return async (req, context) => {
    try {
      checkOrigin(req);
      return await handler(req, context);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
      console.error(e);
      return json({ error: "Something went wrong on our side. Try again, or call (402) 350-1239." }, 500);
    }
  };
}

export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
