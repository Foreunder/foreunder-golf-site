// Auth: password/PIN hashing, signed session cookies, 5-try lockout.
import crypto from "node:crypto";
import { promisify } from "node:util";
import { getJSON, putJSON, del, keys } from "./db.mjs";

const scrypt = promisify(crypto.scrypt);

export const MAX_TRIES = 5;
export const LOCK_MINUTES = 15;
export const MEMBER_TTL_S = 60 * 60 * 24 * 30; // 30 days on the member's own phone
export const STAFF_TTL_S = 60 * 60 * 12;       // 12 hours

export class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new HttpError(500, "Portal not configured: SESSION_SECRET (32+ characters) is missing.");
  return s;
}

// ---- hashing ----
export async function hashSecret(plain) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(plain), salt, 32);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}
export async function verifySecret(plain, stored) {
  if (!stored || !stored.startsWith("scrypt$")) return false;
  const [, s, k] = stored.split("$");
  const want = Buffer.from(k, "base64");
  const got = await scrypt(String(plain), Buffer.from(s, "base64"), want.length);
  return crypto.timingSafeEqual(got, want);
}
export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---- tokens ----
const b64u = (buf) => Buffer.from(buf).toString("base64url");
export function signToken(payload, ttlS) {
  const body = b64u(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlS }));
  const mac = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  return `${body}.${mac}`;
}
export function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [body, mac] = token.split(".");
  const want = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  if (!safeEqual(mac, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch { return null; }
}

export const COOKIE = { member: "fu_m", staff: "fu_s" };
export function setCookie(name, value, maxAge) {
  return `${name}=${value}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
export function clearCookie(name) { return `${name}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`; }
export function readCookie(req, name) {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}

export function memberFromReq(req) {
  const p = verifyToken(readCookie(req, COOKIE.member));
  return p && p.t === "m" ? p : null;
}
export function staffFromReq(req) {
  const p = verifyToken(readCookie(req, COOKIE.staff));
  return p && p.t === "s" ? p : null;
}

// ---- lockout ----
// A key is locked after MAX_TRIES failures in a row; the lock lasts LOCK_MINUTES.
// Login checks two keys at once: the name (last name / username) and the caller's IP.
export async function lockState(lockKeys) {
  const now = Date.now();
  let lockedUntil = 0, fails = 0;
  for (const k of lockKeys) {
    const rec = await getJSON("auth", k);
    if (!rec) continue;
    if (rec.until && rec.until > now) lockedUntil = Math.max(lockedUntil, rec.until);
    fails = Math.max(fails, rec.until && rec.until <= now ? 0 : rec.fails || 0);
  }
  return { locked: lockedUntil > now, lockedUntil, triesLeft: Math.max(0, MAX_TRIES - fails) };
}
export async function recordFailure(lockKeys) {
  const now = Date.now();
  let lockedUntil = 0, worst = 0;
  for (const k of lockKeys) {
    let rec = (await getJSON("auth", k)) || { fails: 0 };
    if (rec.until && rec.until <= now) rec = { fails: 0 };
    rec.fails = (rec.fails || 0) + 1;
    rec.last = new Date(now).toISOString();
    if (rec.fails >= MAX_TRIES) { rec.until = now + LOCK_MINUTES * 60 * 1000; lockedUntil = Math.max(lockedUntil, rec.until); }
    worst = Math.max(worst, rec.fails);
    await putJSON("auth", k, rec);
  }
  return { locked: lockedUntil > now, lockedUntil, triesLeft: Math.max(0, MAX_TRIES - worst) };
}
export async function clearFailures(lockKeys) {
  for (const k of lockKeys) await del("auth", k);
}
export async function activeLocks() {
  const now = Date.now(), out = [];
  for (const k of await keys("auth", "lock/")) {
    const rec = await getJSON("auth", k);
    if (rec?.until > now) out.push({ key: k, until: new Date(rec.until).toISOString() });
  }
  return out;
}

export const lastKey = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");
