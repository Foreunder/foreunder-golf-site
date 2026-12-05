// Members, sessions and uploads on top of the Blobs stores.
import crypto from "node:crypto";
import { getJSON, putJSON, keys, del } from "./db.mjs";
import { HttpError, hashSecret, verifySecret, lastKey } from "./auth.mjs";
import { mergeShots, parseUpload, isValid, toRow } from "./shots.mjs";

export const playerKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "") || "untagged";
const now = () => new Date().toISOString();

// ---------------- members ----------------
export async function listMembers() {
  const out = [];
  for (const k of await keys("members", "member/")) { const m = await getJSON("members", k); if (m) out.push(m); }
  return out.sort((a, b) => `${a.last} ${a.first}`.localeCompare(`${b.last} ${b.first}`));
}
export const getMember = (id) => getJSON("members", `member/${id}`);
export const publicMember = (m) => m && ({ id: m.id, first: m.first, last: m.last, name: `${m.first} ${m.last}`.trim(), aliases: m.aliases || [], minClubSpeed: m.minClubSpeed ?? 60, active: m.active !== false, createdAt: m.createdAt, coachNote: m.coachNote || "" });

function checkPin(pin) { if (!/^\d{4}$/.test(String(pin || ""))) throw new HttpError(400, "PIN must be exactly 4 digits."); }

async function pinTaken(lk, pin, exceptId) {
  for (const id of (await getJSON("members", `last/${lk}`)) || []) {
    if (id === exceptId) continue;
    const m = await getMember(id);
    if (m && (await verifySecret(pin, m.pinHash))) return true;
  }
  return false;
}

export async function createMember({ first, last, pin, aliases = [], minClubSpeed = 60 }, by) {
  first = String(first || "").trim(); last = String(last || "").trim();
  if (!first || !last) throw new HttpError(400, "First and last name are required.");
  checkPin(pin);
  const lk = lastKey(last);
  if (!lk) throw new HttpError(400, "Last name needs letters.");
  if (await pinTaken(lk, pin)) throw new HttpError(409, `Another ${last} already uses that PIN. Pick a different PIN.`);
  const id = crypto.randomUUID().slice(0, 8);
  const m = {
    id, first, last, lastKey: lk, pinHash: await hashSecret(pin),
    aliases: cleanAliases([first, `${first} ${last}`, ...aliases]),
    minClubSpeed: Number(minClubSpeed) || 60, active: true, createdAt: now(), createdBy: by,
  };
  await putJSON("members", `member/${id}`, m);
  const ids = (await getJSON("members", `last/${lk}`)) || [];
  await putJSON("members", `last/${lk}`, [...new Set([...ids, id])]);
  return m;
}

export async function updateMember(id, patch, by) {
  const m = await getMember(id);
  if (!m) throw new HttpError(404, "Member not found.");
  const newPin = patch.pin != null && patch.pin !== "" ? String(patch.pin) : null;
  if (newPin) checkPin(newPin);
  const targetLk = patch.last != null && lastKey(patch.last) ? lastKey(patch.last) : m.lastKey;
  const moving = targetLk !== m.lastKey;
  // Validate everything before writing anything.
  if (moving && !newPin && ((await getJSON("members", `last/${targetLk}`)) || []).some((x) => x !== id))
    throw new HttpError(409, `Another member already uses the last name ${patch.last}. Set a new PIN at the same time so the two PINs can be checked.`);
  if (newPin && (await pinTaken(targetLk, newPin, id)))
    throw new HttpError(409, `Another ${patch.last || m.last} already uses that PIN. Pick a different PIN.`);

  if (patch.first != null && String(patch.first).trim()) m.first = String(patch.first).trim();
  if (patch.last != null && String(patch.last).trim()) m.last = String(patch.last).trim();
  if (moving) {
    await putJSON("members", `last/${m.lastKey}`, ((await getJSON("members", `last/${m.lastKey}`)) || []).filter((x) => x !== id));
    const ids = (await getJSON("members", `last/${targetLk}`)) || [];
    await putJSON("members", `last/${targetLk}`, [...new Set([...ids, id])]);
    m.lastKey = targetLk;
  }
  if (newPin) m.pinHash = await hashSecret(newPin);
  if (patch.aliases != null) m.aliases = cleanAliases([m.first, `${m.first} ${m.last}`, ...[].concat(patch.aliases)]);
  if (patch.minClubSpeed != null) m.minClubSpeed = Number(patch.minClubSpeed) || 60;
  if (patch.active != null) m.active = !!patch.active;
  if (patch.coachNote != null) m.coachNote = String(patch.coachNote).slice(0, 4000);
  m.updatedAt = now(); m.updatedBy = by;
  await putJSON("members", `member/${id}`, m);
  return m;
}

function cleanAliases(list) {
  const seen = new Set(), out = [];
  for (const a of list.flatMap((x) => String(x || "").split(","))) {
    const t = a.trim(); if (!t) continue;
    const k = playerKey(t); if (seen.has(k)) continue; seen.add(k); out.push(t);
  }
  return out;
}

export async function memberByPin(last, pin) {
  const lk = lastKey(last);
  if (!lk || !/^\d{4}$/.test(String(pin || ""))) return null;
  for (const id of (await getJSON("members", `last/${lk}`)) || []) {
    const m = await getMember(id);
    if (m && m.active !== false && (await verifySecret(pin, m.pinHash))) return m;
  }
  return null;
}

export async function memberByAlias(name) {
  const k = playerKey(name);
  for (const m of await listMembers()) if ((m.aliases || []).some((a) => playerKey(a) === k)) return m;
  return null;
}

// ---------------- sessions ----------------
// key: s/<memberId>/<date>   or   u/<playerKey>/<date> (player not yet linked to a member)
export const sessKey = (owner, date) => (owner.startsWith("u:") ? `u/${owner.slice(2)}/${date}` : `s/${owner}/${date}`);
export const getSession = (owner, date) => getJSON("shots", sessKey(owner, date));

export async function listSessions(memberId) {
  const out = [];
  for (const k of await keys("shots", `s/${memberId}/`)) {
    const s = await getJSON("shots", k);
    if (s) out.push({ date: s.date, shots: s.shots.length, valid: s.shots.filter((x) => x.valid).length, notes: s.notes || "", coach: s.coach || "", updatedAt: s.updatedAt });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
export async function allSessions(memberId) {
  const out = [];
  for (const k of await keys("shots", `s/${memberId}/`)) { const s = await getJSON("shots", k); if (s) out.push(s); }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export async function listUnassigned() {
  const out = [];
  for (const k of await keys("shots", "u/")) {
    const s = await getJSON("shots", k);
    if (s) out.push({ key: k, player: s.player, playerKey: k.split("/")[1], date: s.date, shots: s.shots.length });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveShots(owner, date, incoming, { minClubSpeed = 60, player, note, replace = false, by } = {}) {
  const key = sessKey(owner, date);
  const cur = (await getJSON("shots", key)) || { date, shots: [], notes: "", coach: "", createdAt: now() };
  if (player) cur.player = player;
  const base = replace ? [] : cur.shots;
  const { shots, added, updated } = mergeShots(base, incoming, { minClubSpeed });
  cur.shots = shots;
  if (note && !cur.notes) cur.notes = note;
  cur.updatedAt = now(); cur.updatedBy = by;
  await putJSON("shots", key, cur);
  return { date, added, updated, total: shots.length };
}

// Fix tags: setup / club / valid per shot. Edited fields are protected from later merges.
export async function editShots(memberId, date, changes, by) {
  const key = sessKey(memberId, date);
  const s = await getJSON("shots", key);
  if (!s) throw new HttpError(404, "Session not found.");
  const byId = new Map(s.shots.map((x) => [x.id, x]));
  let n = 0;
  for (const c of [].concat(changes || [])) {
    const shot = byId.get(c.id); if (!shot) continue;
    const ed = new Set(shot.edited || []);
    if (c.setup != null && String(c.setup).trim() && c.setup !== shot.setup) { shot.setup = String(c.setup).trim().slice(0, 80); ed.add("setup"); n++; }
    if (c.club != null && c.club !== shot.club) { shot.club = String(c.club).toUpperCase(); delete shot.club_guessed; ed.add("club"); n++; }
    if (c.mode != null && ["Range", "Round"].includes(c.mode) && c.mode !== shot.mode) { shot.mode = c.mode; ed.add("mode"); n++; }
    if (c.valid != null && !!c.valid !== !!shot.valid) { shot.valid = !!c.valid; ed.add("valid"); n++; }
    shot.edited = [...ed];
  }
  s.updatedAt = now(); s.updatedBy = by;
  await putJSON("shots", key, s);
  return { changed: n };
}

export async function setSessionNotes(memberId, date, { notes, coach }, by) {
  const key = sessKey(memberId, date);
  const s = await getJSON("shots", key);
  if (!s) throw new HttpError(404, "Session not found.");
  if (notes != null) s.notes = String(notes).slice(0, 4000);
  if (coach != null) { s.coach = String(coach).slice(0, 4000); s.coachBy = by; s.coachAt = now(); }
  s.updatedAt = now(); s.updatedBy = by;
  await putJSON("shots", key, s);
  return s;
}

// Move an unassigned player's session onto a member (merges if the member already has that date).
export async function assignSession(pKey, date, memberId, by) {
  const src = await getJSON("shots", `u/${pKey}/${date}`);
  if (!src) throw new HttpError(404, "Unassigned session not found.");
  const m = await getMember(memberId);
  if (!m) throw new HttpError(404, "Member not found.");
  const res = await saveShots(memberId, date, src.shots, { minClubSpeed: m.minClubSpeed, note: src.notes, by });
  await del("shots", `u/${pKey}/${date}`);
  return res;
}

// ---------------- ingest (sim PC upload + staff import) ----------------
// files: [{name, text}]. Portal exports carry no player column, so `player`/`memberId` says whose they are.
export async function ingest({ files, player, memberId, setup, note, replace = false, onlyNewDates = false, dates, by }) {
  if (!Array.isArray(files) || !files.length) throw new HttpError(400, "No files in upload.");
  const report = { files: [], sessions: [], unassigned: [], errors: [] };
  const portalOwner = memberId ? await getMember(memberId) : player ? await memberByAlias(player) : null;
  if (memberId && !portalOwner) throw new HttpError(404, "Member not found.");
  const buckets = new Map(); // owner -> date -> shots
  const add = (owner, date, shot) => {
    if (!buckets.has(owner)) buckets.set(owner, new Map());
    const b = buckets.get(owner); if (!b.has(date)) b.set(date, []); b.get(date).push(shot);
  };
  const names = new Map();
  for (const f of files) {
    let parsed;
    try { parsed = parseUpload(String(f.name || "file.csv"), String(f.text || ""), { defaultSetup: setup || "Untagged" }); }
    catch (e) { report.errors.push(e.message); continue; }
    report.files.push({ name: f.name, kind: parsed.kind, shots: parsed.shots.length });
    for (const s of parsed.shots) {
      if (dates && dates.length && !dates.includes(s.session)) continue;
      let owner;
      if (parsed.kind === "portal") {
        if (portalOwner) owner = portalOwner.id;
        else { owner = `u:${playerKey(player || "untagged")}`; names.set(owner, player || "Untagged"); }
      } else {
        const m = memberId ? portalOwner : await memberByAlias(s.player);
        if (m) owner = m.id; else { owner = `u:${playerKey(s.player)}`; names.set(owner, s.player); }
      }
      const date = s.session; delete s.session; delete s.player;
      add(owner, date, s);
    }
  }
  for (const [owner, byDate] of buckets) {
    const m = owner.startsWith("u:") ? null : await getMember(owner);
    for (const [date, shots] of byDate) {
      if (onlyNewDates && (await getSession(owner, date))) { report.sessions.push({ owner, date, skipped: "already on file" }); continue; }
      const r = await saveShots(owner, date, shots, { minClubSpeed: m?.minClubSpeed ?? 60, player: names.get(owner), note, replace, by });
      (m ? report.sessions : report.unassigned).push({ ...r, member: m ? `${m.first} ${m.last}` : names.get(owner) });
    }
  }
  await putJSON("log", `upload/${now()}-${crypto.randomUUID().slice(0, 4)}`, {
    at: now(), by, files: report.files, sessions: report.sessions.length, unassigned: report.unassigned.length, errors: report.errors,
  });
  return report;
}

export async function recentUploads(n = 10) {
  const ks = (await keys("log", "upload/")).sort().reverse().slice(0, n);
  const out = [];
  for (const k of ks) { const v = await getJSON("log", k); if (v) out.push(v); }
  return out;
}

// Payload the Shot Report page renders (all sessions for one member).
export async function reportPayload(m) {
  const sessions = await allSessions(m.id);
  const rows = [], notes = {}, coach = {};
  for (const s of sessions) {
    for (const x of s.shots) rows.push(toRow(s.date, x));
    if (s.notes) notes[s.date] = s.notes;
    if (s.coach) coach[s.date] = s.coach;
  }
  return { player: `${m.first} ${m.last}`, rows, notes, coach, memberNote: m.coachNote || "" };
}

export { isValid };
