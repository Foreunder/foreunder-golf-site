// /api/member/* — member login (last name + 4-digit PIN), report data, PDF.
import { json, readJson, wrap, clientIp, isDate } from "../lib/http.mjs";
import { HttpError, COOKIE, MEMBER_TTL_S, signToken, setCookie, clearCookie, memberFromReq, lockState, recordFailure, clearFailures, lastKey } from "../lib/auth.mjs";
import { memberByPin, getMember, reportPayload, getSession } from "../lib/model.mjs";
import { pdfResponse } from "../lib/pdf-response.mjs";

async function login(req, context) {
  const { last, pin } = await readJson(req, 4096);
  const lk = lastKey(last);
  if (!lk || !/^\d{4}$/.test(String(pin || ""))) throw new HttpError(400, "Enter your last name and your 4-digit PIN.");
  const lockKeys = [`lock/member/${lk}`, `lock/ip/${clientIp(req, context)}`];
  const st = await lockState(lockKeys);
  if (st.locked) throw new HttpError(429, lockedMsg(st.lockedUntil), { lockedUntil: new Date(st.lockedUntil).toISOString() });
  const m = await memberByPin(last, pin);
  if (!m) {
    const r = await recordFailure(lockKeys);
    if (r.locked) throw new HttpError(429, lockedMsg(r.lockedUntil), { lockedUntil: new Date(r.lockedUntil).toISOString() });
    throw new HttpError(401, `Last name and PIN don't match. ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left.`, { triesLeft: r.triesLeft });
  }
  await clearFailures(lockKeys);
  const token = signToken({ t: "m", id: m.id, pv: pinVersion(m) }, MEMBER_TTL_S);
  return json({ ok: true, name: `${m.first} ${m.last}` }, 200, { "set-cookie": setCookie(COOKIE.member, token, MEMBER_TTL_S) });
}
const pinVersion = (m) => String(m.pinHash || "").split("$")[1]?.slice(0, 10) || "";
const lockedMsg = (until) => {
  const mins = Math.max(1, Math.ceil((until - Date.now()) / 60000));
  return `Too many tries. The portal is locked for ${mins} minute${mins === 1 ? "" : "s"}. Call or text (402) 350-1239 if you need help.`;
};

async function current(req) {
  const p = memberFromReq(req);
  if (!p) throw new HttpError(401, "Please sign in.");
  const m = await getMember(p.id);
  // A new PIN or a deactivated member signs out every phone that was signed in.
  if (!m || m.active === false || p.pv !== pinVersion(m)) throw new HttpError(401, "Please sign in.");
  return m;
}

export default wrap(async (req, context) => {
  const path = new URL(req.url).pathname.replace(/\/+$/, "");
  const action = path.split("/api/member/")[1] || "";
  if (req.method === "POST" && action === "login") return login(req, context);
  if (req.method === "POST" && action === "logout") return json({ ok: true }, 200, { "set-cookie": clearCookie(COOKIE.member) });
  if (req.method === "GET" && action === "report") {
    const m = await current(req);
    return json(await reportPayload(m));
  }
  if (req.method === "GET" && action === "report.pdf") {
    const m = await current(req);
    const date = new URL(req.url).searchParams.get("date");
    if (!isDate(date)) throw new HttpError(400, "Pick a session date.");
    const s = await getSession(m.id, date);
    if (!s) throw new HttpError(404, "No session on that date.");
    return pdfResponse(req, `${m.first} ${m.last}`, s);
  }
  throw new HttpError(404, "Not found.");
});

export const config = { path: "/api/member/*" };
