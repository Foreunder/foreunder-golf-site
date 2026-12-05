// /api/staff/* — employee logins, dashboard, members, fix tags, coach notes, imports.
import { json, readJson, wrap, clientIp, isDate } from "../lib/http.mjs";
import {
  HttpError, COOKIE, STAFF_TTL_S, signToken, setCookie, clearCookie, staffFromReq, safeEqual,
  hashSecret, verifySecret, lockState, recordFailure, clearFailures, activeLocks,
} from "../lib/auth.mjs";
import { getJSON, putJSON, keys, del } from "../lib/db.mjs";
import {
  listMembers, getMember, publicMember, createMember, updateMember, listSessions, getSession, listUnassigned,
  editShots, setSessionNotes, assignSession, ingest, recentUploads, reportPayload, saveShots,
} from "../lib/model.mjs";
import { fromRow } from "../lib/shots.mjs";
import { pdfResponse } from "../lib/pdf-response.mjs";
import legacy from "../lib/seed/legacy-shot-report.mjs";

const uname = (s) => String(s || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");

async function login(req, context) {
  const { username, password } = await readJson(req, 4096);
  const u = uname(username);
  if (!u || !password) throw new HttpError(400, "Enter your username and password.");
  const lockKeys = [`lock/staff/${u}`, `lock/ip/${clientIp(req, context)}`];
  const st = await lockState(lockKeys);
  if (st.locked) throw new HttpError(429, "Too many tries. Staff login is locked for 15 minutes.");
  let who = null;
  const ownerU = uname(process.env.OWNER_USERNAME), ownerP = process.env.OWNER_PASSWORD || "";
  if (ownerU && ownerP.length >= 10 && u === ownerU && safeEqual(password, ownerP)) who = { u, name: process.env.OWNER_NAME || ownerU, role: "owner" };
  else {
    const rec = await getJSON("staff", `user/${u}`);
    if (rec && rec.active !== false && (await verifySecret(password, rec.pwHash))) who = { u, name: rec.name, role: rec.role || "staff" };
  }
  if (!who) {
    const r = await recordFailure(lockKeys);
    if (r.locked) throw new HttpError(429, "Too many tries. Staff login is locked for 15 minutes.");
    throw new HttpError(401, `Username or password is wrong. ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left.`);
  }
  await clearFailures(lockKeys);
  return json({ ok: true, ...who }, 200, { "set-cookie": setCookie(COOKIE.staff, signToken({ t: "s", ...who }, STAFF_TTL_S), STAFF_TTL_S) });
}

async function requireStaff(req) {
  const p = staffFromReq(req);
  if (!p) throw new HttpError(401, "Please sign in.");
  if (p.role !== "owner") { // a disabled employee loses access immediately, not at token expiry
    const rec = await getJSON("staff", `user/${p.u}`);
    if (!rec || rec.active === false) throw new HttpError(401, "Please sign in.");
  }
  return p;
}
const requireOwner = (p) => { if (p.role !== "owner") throw new HttpError(403, "Owner only."); };
const q = (req, k) => new URL(req.url).searchParams.get(k);
const needDate = (d) => { if (!isDate(d)) throw new HttpError(400, "Date must be YYYY-MM-DD."); return d; };

async function dashboard() {
  const members = [];
  const cutoff = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  for (const m of await listMembers()) {
    const ss = await listSessions(m.id);
    members.push({
      ...publicMember(m), sessions: ss.length, lastSession: ss[0]?.date || null,
      shots: ss.reduce((a, s) => a + s.shots, 0), shotsThisWeek: ss.filter((s) => s.date >= cutoff).reduce((a, s) => a + s.shots, 0),
      needsCoach: ss.filter((s) => s.date >= cutoff && !s.coach).map((s) => s.date),
    });
  }
  return { members, unassigned: await listUnassigned(), uploads: await recentUploads(8), locks: await activeLocks() };
}

async function users() {
  const out = [];
  for (const k of await keys("staff", "user/")) { const r = await getJSON("staff", k); if (r) out.push({ username: r.username, name: r.name, role: r.role, active: r.active !== false, createdAt: r.createdAt }); }
  return out;
}

export default wrap(async (req, context) => {
  const action = (new URL(req.url).pathname.split("/api/staff/")[1] || "").replace(/\/+$/, "");
  if (req.method === "POST" && action === "login") return login(req, context);
  if (req.method === "POST" && action === "logout") return json({ ok: true }, 200, { "set-cookie": clearCookie(COOKIE.staff) });

  const me = await requireStaff(req);
  const by = me.u;
  const body = req.method === "POST" ? await readJson(req) : {};

  switch (`${req.method} ${action}`) {
    case "GET me": return json({ username: me.u, name: me.name, role: me.role });
    case "GET dashboard": return json(await dashboard());
    case "GET members": return json({ members: (await listMembers()).map(publicMember) });
    case "POST members": return json({ member: publicMember(await createMember(body, by)) });
    case "POST members/update": return json({ member: publicMember(await updateMember(body.id, body, by)) });
    case "GET member": {
      const m = await getMember(q(req, "id")); if (!m) throw new HttpError(404, "Member not found.");
      return json({ member: publicMember(m), sessions: await listSessions(m.id) });
    }
    case "GET report": { // same payload the member sees, for "view as member"
      const m = await getMember(q(req, "member")); if (!m) throw new HttpError(404, "Member not found.");
      return json(await reportPayload(m));
    }
    case "GET session": {
      const owner = q(req, "member"), date = needDate(q(req, "date"));
      const s = await getSession(owner, date); if (!s) throw new HttpError(404, "Session not found.");
      return json({ session: s });
    }
    case "POST session/shots": return json(await editShots(body.member, needDate(body.date), body.changes, by));
    case "POST session/note": return json({ session: await setSessionNotes(body.member, needDate(body.date), body, by) });
    case "POST session/assign": return json(await assignSession(String(body.playerKey), needDate(body.date), body.member, by));
    case "GET report.pdf": {
      const m = await getMember(q(req, "member")); if (!m) throw new HttpError(404, "Member not found.");
      const s = await getSession(m.id, needDate(q(req, "date"))); if (!s) throw new HttpError(404, "Session not found.");
      return pdfResponse(req, `${m.first} ${m.last}`, s);
    }
    case "POST import": // GSPro Portal export or ForeUnder Shots CSV, picked in the browser
      return json(await ingest({
        files: body.files, memberId: body.member || undefined, player: body.player || undefined, setup: body.setup || undefined,
        note: body.note || undefined, onlyNewDates: body.onlyNewDates !== false, dates: body.dates, by,
      }));
    case "POST import-legacy": { // one-time move of the claude.ai ForeUnder Shot Report into the portal
      requireOwner(me);
      const m = await getMember(body.member); if (!m) throw new HttpError(404, "Pick the member these sessions belong to.");
      const byDate = new Map();
      for (const r of legacy.rows) { const d = r[0]; if (!byDate.has(d)) byDate.set(d, []); byDate.get(d).push(fromRow(r)); }
      const out = [];
      for (const [date, shots] of byDate) {
        if (!body.replace && (await getSession(m.id, date))) { out.push({ date, skipped: "already on file" }); continue; }
        out.push(await saveShots(m.id, date, shots, { minClubSpeed: m.minClubSpeed, note: legacy.notes[date], replace: !!body.replace, by }));
      }
      return json({ source: legacy.source, sessions: out });
    }
    case "POST unlock": {
      const k = String(body.key || "");
      if (!k.startsWith("lock/")) throw new HttpError(400, "Bad lock key.");
      await del("auth", k); return json({ ok: true });
    }
    case "GET users": requireOwner(me); return json({ users: await users() });
    case "POST users": {
      requireOwner(me);
      const u = uname(body.username);
      if (!u || u.length < 3) throw new HttpError(400, "Username needs at least 3 letters or numbers.");
      if (u === uname(process.env.OWNER_USERNAME)) throw new HttpError(409, "That username is the owner login.");
      const existing = await getJSON("staff", `user/${u}`);
      if (body.password != null && String(body.password).length < 10) throw new HttpError(400, "Password must be at least 10 characters.");
      if (!existing && !body.password) throw new HttpError(400, "Set a password for the new employee.");
      const rec = {
        username: u, name: String(body.name || existing?.name || u).trim().slice(0, 60), role: "staff",
        pwHash: body.password ? await hashSecret(body.password) : existing.pwHash,
        active: body.active == null ? existing?.active !== false : !!body.active,
        createdAt: existing?.createdAt || new Date().toISOString(), updatedBy: by,
      };
      await putJSON("staff", `user/${u}`, rec);
      return json({ ok: true, users: await users() });
    }
  }
  throw new HttpError(404, "Not found.");
});

export const config = { path: "/api/staff/*" };
