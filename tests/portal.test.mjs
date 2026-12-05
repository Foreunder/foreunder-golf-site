import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { setStoreFactory, memoryFactory } from "../netlify/lib/db.mjs";
import { parseUpload, mergeShots, shortSetup, num } from "../netlify/lib/shots.mjs";
import legacy from "../netlify/lib/seed/legacy-shot-report.mjs";

process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-123";
process.env.OWNER_USERNAME = "jamey";
process.env.OWNER_PASSWORD = "owner-password-123";
process.env.SIM_UPLOAD_KEY = "sim-upload-key-abcdefghijklmnop";

const member = (await import("../netlify/functions/member.mjs")).default;
const staff = (await import("../netlify/functions/staff.mjs")).default;
const upload = (await import("../netlify/functions/upload.mjs")).default;

before(() => setStoreFactory(memoryFactory()));

const BASE = "https://foreundergolfusa.com";
let ipN = 0;
function call(fn, path, { method = "GET", body, cookie, headers = {}, ip } = {}) {
  const h = new Headers({ "content-type": "application/json", ...headers });
  if (cookie) h.set("cookie", cookie);
  const req = new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return fn(req, { ip: ip || `10.0.0.${++ipN}` });
}
const cookieOf = (res) => res.headers.get("set-cookie").split(";")[0];

const portalCsv = fs.readFileSync(new URL("./fixtures-PlayerShots_2026-11-27.csv", import.meta.url), "utf8");

test("Portal CSV parses with the same numbers as the Shot Report", () => {
  const { kind, shots } = parseUpload("PlayerShots_2026-11-27.csv", portalCsv);
  assert.equal(kind, "portal");
  assert.equal(shots.length, 15);
  const s = shots.find((x) => x.time === "2026-11-27 15:29:40");
  const legacyRow = legacy.rows.find((r) => r[1] === "2026-11-27 15:29:40");
  // K: session,time,setup,mode,club,club_speed,ball_speed,smash,carry,total,offline,launch,spin,descent,apex,aoa,face_to_path,valid
  assert.deepEqual([s.club_speed, s.ball_speed, s.smash, s.carry, s.total, s.offline, s.launch, s.spin, s.descent, s.apex, s.aoa, s.face_to_path],
    legacyRow.slice(5, 17));
  const left = shots.find((x) => x.time === "2026-11-27 15:29:13");
  assert.equal(left.offline, -17.5); assert.equal(left.face_to_path, -6.6); assert.equal(left.aoa, -3.5);
});

test("units and setup names", () => {
  assert.equal(num("5.1° D", ["D"]), -5.1);
  assert.equal(num("8.7° O-I", ["O-I"]), -8.7);
  assert.equal(num("3.0° I-O", ["O-I"]), 3);
  assert.equal(shortSetup("Ping i210 4-PW · Modus3 Tour 105 S"), "i210 · Modus 105 S");
  assert.equal(shortSetup("Titleist 718 AP2 5-PW · N.S. Pro 950GH S"), "AP2 · 950GH S");
  assert.equal(shortSetup("Titleist 718 AP2 5-PW · AMT Tour White S200"), "AP2 · AMT S200");
  assert.equal(shortSetup("Free play"), "Untagged");
});

test("local capture + Portal merge by timestamp: setup from capture, club data from Portal", () => {
  const local = [
    "shot_id,local_time,utc_time,player,setup,ball_speed_mph,launch_deg,start_direction_deg,side_spin_rpm,total_spin_rpm,back_spin_rpm,spin_axis_deg,misread,source_log",
    "1,2026-11-27 15:29:40.580,2026-11-27 21:29:40.580,Jamey,Titleist 718 AP2 5-PW · N.S. Pro 950GH S,99.1,18.9,-2.8,602,4866,4828,7.1,0,ConnectDebug.txt",
    "2,2026-11-27 15:31:00.000,2026-11-27 21:31:00.000,Kayla,Kayla · Driver,80.2,12.0,1.0,100,3000,2990,2.0,0,ConnectDebug.txt",
  ].join("\n");
  const L = parseUpload("2026-11-27 Shots.csv", local);
  assert.equal(L.kind, "capture");
  assert.equal(L.shots[0].setup, "AP2 · 950GH S");
  assert.equal(L.shots[1].club, "DR");
  const P = parseUpload("p.csv", portalCsv).shots;
  const a = mergeShots([], L.shots.filter((s) => s.player === "Jamey"));
  const b = mergeShots(a.shots, P.filter((s) => s.time === "2026-11-27 15:29:40"));
  assert.equal(b.shots.length, 1);
  assert.equal(b.updated, 1);
  const s = b.shots[0];
  assert.equal(s.setup, "AP2 · 950GH S"); assert.equal(s.club, "I7"); assert.equal(s.smash, 1.34); assert.equal(s.carry, 135.9); assert.equal(s.valid, true);
  // re-uploading the same files changes nothing
  const c = mergeShots(b.shots, P.filter((x) => x.time === "2026-11-27 15:29:40"));
  assert.equal(c.added, 0); assert.equal(c.updated, 0);
});

let ownerCookie, jameyId;

test("staff login: owner from env, wrong password counts down then locks", async () => {
  let r = await call(staff, "/api/staff/me"); assert.equal(r.status, 401);
  const ip = "192.168.1.50";
  for (let i = 4; i >= 1; i--) {
    r = await call(staff, "/api/staff/login", { method: "POST", body: { username: "nobody", password: "x" }, ip });
    assert.equal(r.status, 401); assert.match((await r.json()).error, new RegExp(`${i} tr`));
  }
  r = await call(staff, "/api/staff/login", { method: "POST", body: { username: "nobody", password: "x" }, ip });
  assert.equal(r.status, 429);
  r = await call(staff, "/api/staff/login", { method: "POST", body: { username: "jamey", password: "owner-password-123" } });
  assert.equal(r.status, 200);
  ownerCookie = cookieOf(r);
  assert.match(r.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Strict/);
});

test("cross-site POST is refused", async () => {
  const r = await call(staff, "/api/staff/members", { method: "POST", cookie: ownerCookie, headers: { origin: "https://evil.example" }, body: { first: "A", last: "B", pin: "1234" } });
  assert.equal(r.status, 403);
});

test("add members; PIN must be unique within a last name", async () => {
  let r = await call(staff, "/api/staff/members", { method: "POST", cookie: ownerCookie, body: { first: "Jamey", last: "Conrad", pin: "2468" } });
  assert.equal(r.status, 200); jameyId = (await r.json()).member.id;
  r = await call(staff, "/api/staff/members", { method: "POST", cookie: ownerCookie, body: { first: "Kayla", last: "Conrad", pin: "2468", minClubSpeed: 45 } });
  assert.equal(r.status, 409);
  r = await call(staff, "/api/staff/members", { method: "POST", cookie: ownerCookie, body: { first: "Kayla", last: "Conrad", pin: "1357", minClubSpeed: 45 } });
  assert.equal(r.status, 200);
  r = await call(staff, "/api/staff/members", { method: "POST", cookie: ownerCookie, body: { first: "X", last: "Y", pin: "12a4" } });
  assert.equal(r.status, 400);
});

test("move the Shot Report sessions over (all 303 shots, 9 sessions, notes kept)", async () => {
  let r = await call(staff, "/api/staff/import-legacy", { method: "POST", cookie: ownerCookie, body: { member: jameyId } });
  assert.equal(r.status, 200);
  const out = await r.json();
  assert.equal(out.sessions.length, 9);
  assert.equal(out.sessions.reduce((a, s) => a + s.total, 0), 303);
  r = await call(staff, `/api/staff/report?member=${jameyId}`, { cookie: ownerCookie });
  const rep = await r.json();
  assert.equal(rep.rows.length, 303);
  // every legacy row survives exactly, valid flags included
  const key = (x) => JSON.stringify(x);
  const want = new Set(legacy.rows.map(key));
  assert.equal(rep.rows.filter((x) => want.has(key(x))).length, 303);
  assert.match(rep.notes["2026-11-29"], /Gullane/);
  // running it again is a no-op
  r = await call(staff, "/api/staff/import-legacy", { method: "POST", cookie: ownerCookie, body: { member: jameyId } });
  assert.ok((await r.json()).sessions.every((s) => s.skipped));
});

test("member login: last name + PIN, 5-try lockout, then report + PDF", async () => {
  const ip = "172.16.0.9";
  let r;
  for (let i = 0; i < 4; i++) {
    r = await call(member, "/api/member/login", { method: "POST", body: { last: "Conrad", pin: "0000" }, ip });
    assert.equal(r.status, 401);
  }
  r = await call(member, "/api/member/login", { method: "POST", body: { last: "Conrad", pin: "0000" }, ip });
  assert.equal(r.status, 429);
  // the right PIN is still refused while locked
  r = await call(member, "/api/member/login", { method: "POST", body: { last: "conrad", pin: "2468" }, ip: "172.16.0.10" });
  assert.equal(r.status, 429);
  // staff can see and clear the lock
  r = await call(staff, "/api/staff/dashboard", { cookie: ownerCookie });
  const dash = await r.json();
  const lock = dash.locks.find((l) => l.key === "lock/member/conrad");
  assert.ok(lock);
  for (const l of dash.locks) await call(staff, "/api/staff/unlock", { method: "POST", cookie: ownerCookie, body: { key: l.key } });
  r = await call(member, "/api/member/login", { method: "POST", body: { last: " CONRAD ", pin: "2468" } });
  assert.equal(r.status, 200);
  const mc = cookieOf(r);
  r = await call(member, "/api/member/report", { cookie: mc });
  const rep = await r.json();
  assert.equal(rep.player, "Jamey Conrad"); assert.equal(rep.rows.length, 303);
  // Kayla's PIN opens Kayla, not Jamey
  r = await call(member, "/api/member/login", { method: "POST", body: { last: "Conrad", pin: "1357" } });
  r = await call(member, "/api/member/report", { cookie: cookieOf(r) });
  assert.equal((await r.json()).rows.length, 0);
  // PDF
  r = await call(member, "/api/member/report.pdf?date=2026-11-29", { cookie: mc });
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "application/pdf");
  const bytes = new Uint8Array(await r.arrayBuffer());
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  fs.mkdirSync(new URL("../.test-output/", import.meta.url), { recursive: true });
  fs.writeFileSync(new URL("../.test-output/sample-2026-11-29.pdf", import.meta.url), bytes);
  // a new PIN signs out phones that used the old one
  const kayla = (await (await call(staff, "/api/staff/members", { cookie: ownerCookie })).json()).members.find((x) => x.first === "Kayla");
  r = await call(member, "/api/member/login", { method: "POST", body: { last: "Conrad", pin: "1357" } });
  const kc = cookieOf(r);
  await call(staff, "/api/staff/members/update", { method: "POST", cookie: ownerCookie, body: { id: kayla.id, pin: "9753" } });
  r = await call(member, "/api/member/report", { cookie: kc }); assert.equal(r.status, 401);
  r = await call(member, "/api/member/report", { cookie: mc }); assert.equal(r.status, 200);
  // tampered cookie
  r = await call(member, "/api/member/report", { cookie: mc.slice(0, -2) + "xx" });
  assert.equal(r.status, 401);
});

test("staff fixes tags and writes a coach note; edits survive a later upload", async () => {
  let r = await call(staff, `/api/staff/session?member=${jameyId}&date=2026-11-27`, { cookie: ownerCookie });
  const s = (await r.json()).session;
  const target = s.shots.find((x) => x.time === "2026-11-27 15:29:40");
  r = await call(staff, "/api/staff/session/shots", { method: "POST", cookie: ownerCookie, body: { member: jameyId, date: "2026-11-27", changes: [{ id: target.id, setup: "AP2 · 950GH S", valid: false }] } });
  assert.equal((await r.json()).changed, 2);
  r = await call(staff, "/api/staff/session/note", { method: "POST", cookie: ownerCookie, body: { member: jameyId, date: "2026-11-27", coach: "Ball half a ball forward next time." } });
  assert.equal(r.status, 200);
  // sim PC uploads the Portal export for that date
  r = await call(upload, "/api/upload", { method: "POST", headers: { authorization: "Bearer sim-upload-key-abcdefghijklmnop" }, body: { player: "Jamey", dates: ["2026-11-27"], files: [{ name: "PlayerShots_2026-11-27.csv", text: portalCsv }] } });
  const up = await r.json();
  assert.equal(r.status, 200, JSON.stringify(up));
  assert.equal(up.sessions[0].added, 0); // all 15 matched existing shots
  r = await call(staff, `/api/staff/session?member=${jameyId}&date=2026-11-27`, { cookie: ownerCookie });
  const after = (await r.json()).session;
  const t2 = after.shots.find((x) => x.id === target.id);
  assert.equal(t2.setup, "AP2 · 950GH S"); assert.equal(t2.valid, false);
  assert.equal(after.coach, "Ball half a ball forward next time.");
  assert.equal(after.shots.length, 15);
  // every hand-checked call from the Shot Report survives the merge (only the one staff fix differs)
  const want = legacy.rows.filter((x) => x[0] === "2026-11-27");
  for (const w of want) {
    const got = after.shots.find((x) => x.time === w[1]);
    assert.equal(got.club, w[4]);
    if (got.id !== target.id) assert.equal(got.valid, w[17], w[1]);
  }
  assert.equal(after.shots.filter((x) => x.valid).length, want.filter((x) => x[17]).length - 1);
});

test("upload: bad key refused; unknown player lands in Unassigned and can be assigned", async () => {
  let r = await call(upload, "/api/upload", { method: "POST", headers: { authorization: "Bearer nope" }, body: { files: [] } });
  assert.equal(r.status, 401);
  const local = "shot_id,local_time,player,setup,ball_speed_mph,launch_deg,misread\n1,2026-12-05 10:00:00.000,Guest Bob,Guest Bob · 7 iron,95,18,0\n2,2026-12-05 10:00:40.000,Guest Bob,Guest Bob · 7 iron,10,1,1\n";
  r = await call(upload, "/api/upload", { method: "POST", headers: { authorization: "Bearer sim-upload-key-abcdefghijklmnop" }, body: { dates: ["2026-12-05"], files: [{ name: "2026-12-05 Shots.csv", text: local }] } });
  const up = await r.json();
  assert.equal(up.unassigned.length, 1);
  r = await call(staff, "/api/staff/members", { method: "POST", cookie: ownerCookie, body: { first: "Bob", last: "Smith", pin: "1111", aliases: "Guest Bob" } });
  const bob = (await r.json()).member;
  r = await call(staff, "/api/staff/dashboard", { cookie: ownerCookie });
  const un = (await r.json()).unassigned[0];
  r = await call(staff, "/api/staff/session/assign", { method: "POST", cookie: ownerCookie, body: { playerKey: un.playerKey, date: un.date, member: bob.id } });
  assert.equal((await r.json()).total, 2);
  r = await call(staff, `/api/staff/session?member=${bob.id}&date=2026-12-05`, { cookie: ownerCookie });
  const ss = (await r.json()).session.shots;
  assert.deepEqual(ss.map((x) => x.valid), [true, false]);
});

test("staff import backfills a new date only (Dec 1 style) and leaves existing dates alone", async () => {
  // Simulate a Portal export that holds Nov 27 (already on file) plus a new date.
  const dec1 = portalCsv.replace(/Friday, Nov 27, 2026/g, "Tuesday, Dec 01, 2026");
  const both = portalCsv + "\n" + dec1.split(/\r?\n/).slice(1).join("\n");
  let r = await call(staff, "/api/staff/import", { method: "POST", cookie: ownerCookie, body: { member: jameyId, setup: "Titleist 718 AP2 5-PW · N.S. Pro 950GH S", note: "R10 position test.", files: [{ name: "PlayerShots_2026-12-03_08-49.csv", text: both }] } });
  const out = await r.json();
  assert.equal(r.status, 200, JSON.stringify(out));
  const d1 = out.sessions.find((s) => s.date === "2026-12-01"), n27 = out.sessions.find((s) => s.date === "2026-11-27");
  assert.equal(d1.added, 15); assert.equal(n27.skipped, "already on file");
  r = await call(staff, `/api/staff/session?member=${jameyId}&date=2026-12-01`, { cookie: ownerCookie });
  const s = (await r.json()).session;
  assert.equal(s.notes, "R10 position test."); assert.ok(s.shots.every((x) => x.setup === "AP2 · 950GH S"));
});

test("owner manages employees; employee can't manage users; disabled employee is locked out", async () => {
  let r = await call(staff, "/api/staff/users", { method: "POST", cookie: ownerCookie, body: { username: "Tyler", name: "Tyler", password: "short" } });
  assert.equal(r.status, 400);
  r = await call(staff, "/api/staff/users", { method: "POST", cookie: ownerCookie, body: { username: "Tyler", name: "Tyler", password: "long-enough-pw" } });
  assert.equal(r.status, 200);
  r = await call(staff, "/api/staff/login", { method: "POST", body: { username: "tyler", password: "long-enough-pw" } });
  assert.equal(r.status, 200);
  const tc = cookieOf(r);
  r = await call(staff, "/api/staff/users", { cookie: tc }); assert.equal(r.status, 403);
  r = await call(staff, "/api/staff/import-legacy", { method: "POST", cookie: tc, body: { member: jameyId } }); assert.equal(r.status, 403);
  r = await call(staff, "/api/staff/dashboard", { cookie: tc }); assert.equal(r.status, 200);
  await call(staff, "/api/staff/users", { method: "POST", cookie: ownerCookie, body: { username: "tyler", active: false } });
  r = await call(staff, "/api/staff/dashboard", { cookie: tc }); assert.equal(r.status, 401);
});
