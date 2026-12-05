// Storage layer. Everything lives in Netlify Blobs (site-wide stores, strong consistency).
// Tests swap in an in-memory store with setStoreFactory().
import { getStore } from "@netlify/blobs";

export const STORES = {
  members: "fu-members", // member/<id>, last/<lastKey>
  shots: "fu-shots",     // s/<memberId>/<YYYY-MM-DD>, u/<playerKey>/<YYYY-MM-DD>
  staff: "fu-staff",     // user/<username>
  auth: "fu-auth",       // lock/<scope>/<key>
  log: "fu-log",         // upload/<iso>-<rand>
};

let factory = (name) => getStore({ name, consistency: "strong" });
export function setStoreFactory(fn) { factory = fn; }
export const store = (key) => factory(STORES[key]);

export async function getJSON(st, key) {
  const v = await store(st).get(key, { type: "json" });
  return v ?? null;
}
export async function putJSON(st, key, value) {
  await store(st).setJSON(key, value);
}
export async function del(st, key) {
  await store(st).delete(key);
}
export async function keys(st, prefix) {
  const { blobs } = await store(st).list({ prefix });
  return blobs.map((b) => b.key);
}

// In-memory store with the same surface, for tests and local experiments.
export function memoryFactory() {
  const all = new Map();
  return (name) => {
    if (!all.has(name)) all.set(name, new Map());
    const m = all.get(name);
    return {
      async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return o?.type === "json" ? JSON.parse(v) : v; },
      async set(k, v) { m.set(k, String(v)); },
      async setJSON(k, v) { m.set(k, JSON.stringify(v)); },
      async delete(k) { m.delete(k); },
      async list({ prefix = "" } = {}) { return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key, etag: "" })), directories: [] }; },
    };
  };
}
