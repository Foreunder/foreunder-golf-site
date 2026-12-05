// Shot data: CSV parsing (GSPro Portal export + ForeUnder local capture), validity rule,
// setup naming, merging, and the row format the Shot Report renders.

// Report row order (matches the original ForeUnder Shot Report `K`).
export const K = ["session", "time", "setup", "mode", "club", "club_speed", "ball_speed", "smash", "carry", "total", "offline", "launch", "spin", "descent", "apex", "aoa", "face_to_path", "valid"];
export const CLUBS = ["DR", "W3", "W5", "W7", "H2", "H3", "H4", "H5", "I3", "I4", "I5", "I6", "I7", "I8", "I9", "PW", "GW", "SW", "LW"];
const WEDGES = new Set(["PW", "GW", "SW", "LW"]);
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

// ---------- CSV ----------
export function parseCsv(text) {
  text = String(text).replace(/^\uFEFF/, "");
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell); if (row.some((x) => x !== "")) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}
const norm = (h) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

// "17.5 L" -> -17.5, "5.1° D" -> -5.1, "6.7° O" -> 6.7, "8.7° O-I" -> -8.7
export function num(v, neg = []) {
  if (v == null) return null;
  const s = String(v).trim();
  if (s === "" || s === "-" || /^n\/?a$/i.test(s)) return null;
  const m = s.match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  let n = parseFloat(m[0]);
  const suffix = s.slice(m.index + m[0].length).replace(/[°\s]/g, "").toUpperCase();
  if (suffix && neg.includes(suffix)) n = -Math.abs(n);
  return n;
}
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

// ---------- setup names (SOP step 4) ----------
const SETUP_MAP = [
  [/i210.*modus\s*3?\s*tour\s*105\s*s/i, "i210 · Modus 105 S"],
  [/718\s*ap2.*950\s*gh\s*s/i, "AP2 · 950GH S"],
  [/718\s*ap2.*amt.*s200/i, "AP2 · AMT S200"],
];
const BRANDS = /\b(ping|titleist|callaway|taylormade|mizuno|srixon|cleveland|cobra|pxg|wilson|tour edge)\b/gi;
export function shortSetup(raw) {
  const s = String(raw || "").trim();
  if (!s || /^(free\s*play|untagged|none)$/i.test(s)) return "Untagged";
  for (const [re, out] of SETUP_MAP) if (re.test(s)) return out;
  return s.replace(BRANDS, "").replace(/\b\d-(?:pw|gw|sw|aw)\b/gi, "").replace(/\s{2,}/g, " ").replace(/^\s*·\s*|\s*·\s*$/g, "").trim() || s;
}

// Club guess from a NOW HITTING setup when no Portal club is known.
export function guessClub(setup) {
  const s = String(setup || "").toLowerCase();
  if (/driver|\bdr\b/.test(s)) return "DR";
  const w = s.match(/\b([3579])\s*(?:-|\s)?(?:w\b|wood)/); if (w) return "W" + w[1];
  const h = s.match(/\b([2-5])\s*(?:-|\s)?(?:h\b|hybrid)/); if (h) return "H" + h[1];
  const i = s.match(/\b([3-9])\s*(?:-|\s)?(?:i\b|iron)/); if (i && !/\d-pw/.test(s)) return "I" + i[1];
  for (const wdg of ["pw", "gw", "sw", "lw"]) if (new RegExp(`\\b${wdg}\\b`).test(s) && !/\d-pw/.test(s)) return wdg.toUpperCase();
  return "I7"; // iron sets: Jamey only hits the 7-iron right now (sim-portal.md, Auto club)
}

// ---------- validity (SOP step 5) ----------
export function isValid(shot, minClubSpeed = 60) {
  if (shot.misread) return false;
  if (shot.club_speed != null) {
    const floor = WEDGES.has(shot.club) ? Math.min(45, minClubSpeed) : minClubSpeed;
    if (shot.club_speed < floor) return false;
  }
  if (shot.smash != null && shot.smash < 1.1) return false;
  if (shot.launch != null && shot.launch < 2.5) return false;
  return true;
}

// ---------- time helpers ----------
const pad = (n) => String(n).padStart(2, "0");
export function timeMs(t) { // "YYYY-MM-DD HH:MM:SS(.mmm)" -> ms since epoch (treated as UTC; only used for matching)
  const m = String(t).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?/);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +(m[7] || "0").padEnd(3, "0"));
}

// ---------- GSPro Portal export (PlayerShots_*.csv) ----------
export function isPortalCsv(rows) { return rows.length > 0 && "Shot Key" in rows[0] && "Club Speed (mph)" in rows[0]; }

function portalDate(roundDate) { // "Friday, Nov 27, 2026 (15:11)"
  const m = String(roundDate).match(/([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`;
}

export function fromPortal(rows, { defaultSetup = "Untagged" } = {}) {
  const out = [];
  for (const r of rows) {
    const date = portalDate(r["Round Date"]);
    const tm = String(r["Shot Time"] || "").match(/(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
    if (!date || !tm) continue;
    const ms = (tm[4] || "0").slice(0, 3).padEnd(3, "0");
    const course = (r["Course Name"] || "").trim();
    const shot = {
      id: `${date}T${pad(tm[1])}:${tm[2]}:${tm[3]}.${ms}`,
      session: date,
      time: `${date} ${pad(tm[1])}:${tm[2]}:${tm[3]}`,
      setup: course ? `Round · ${course}` : shortSetup(defaultSetup),
      mode: course ? "Round" : "Range",
      club: (r["Club Name"] || "").toUpperCase() || null,
      club_speed: r1(num(r["Club Speed (mph)"])),
      ball_speed: r1(num(r["Ball Speed (mph)"])),
      smash: r2(num(r["Smash Factor"])),
      carry: r1(num(r["Carry Dist (yd)"])),
      total: r1(num(r["Total Dist (yd)"])),
      offline: r1(num(r["Offline (yd)"], ["L"])),
      launch: r1(num(r["VLA"])),
      spin: num(r["Back Spin"]),
      descent: r1(num(r["Desc Angle"])),
      apex: r1(num(r["Peak Height (yd)"])),
      aoa: r1(num(r["Club AoA"], ["D"])),
      face_to_path: r1(num(r["Face to Path"], ["C"])),
      start_dir: r1(num(r["HLA"], ["L"])),
      spin_axis: r1(num(r["Spin Axis"], ["L"])),
      side_spin: num(r["Side Spin"]),
      total_spin: num(r["Total Spin"]),
      club_path: r1(num(r["Club Path"], ["O-I", "OI"])),
      source: "portal",
    };
    if (shot.club && !CLUBS.includes(shot.club)) shot.club = shot.club.replace(/^([0-9])I$/, "I$1");
    out.push(shot);
  }
  return out;
}

// ---------- ForeUnder local capture (C:\ForeUnder Remote\Shots\YYYY-MM-DD Shots.csv) ----------
// Header names are matched loosely so small renames in the capture script don't break uploads.
const LOCAL_COLS = {
  shot_id: ["shotid", "id"],
  local: ["localtime", "timelocal", "local", "time"],
  player: ["player"],
  setup: ["setup", "nowhitting"],
  ball_speed: ["ballspeedmph", "ballspeed", "ball"],
  launch: ["launchdeg", "launchangle", "launch", "vla"],
  start_dir: ["startdirectiondeg", "startdirection", "start", "hla"],
  side_spin: ["sidespinrpm", "sidespin"],
  total_spin: ["totalspinrpm", "totalspin"],
  spin: ["backspinrpm", "backspin"],
  spin_axis: ["spinaxisdeg", "spinaxis", "axis"],
  misread: ["misread", "misreadflag"],
  club: ["club"],
};
export function isLocalCsv(rows) {
  if (!rows.length) return false;
  const h = Object.keys(rows[0]).map(norm);
  return h.some((x) => x.includes("player")) && h.some((x) => x.includes("ballspeed") || x === "ball") && !("Shot Key" in rows[0]);
}
function pick(row, names) {
  const map = Object.fromEntries(Object.keys(row).map((k) => [norm(k), k]));
  for (const n of names) if (map[n] != null) return row[map[n]];
  for (const n of names) { const hit = Object.keys(map).find((k) => k.startsWith(n)); if (hit) return row[map[hit]]; }
  return undefined;
}
export function fromLocal(rows) {
  const out = [];
  for (const r of rows) {
    const t = String(pick(r, LOCAL_COLS.local) || "").match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
    if (!t) continue;
    const date = `${t[1]}-${t[2]}-${t[3]}`;
    const setupRaw = pick(r, LOCAL_COLS.setup);
    const clubRaw = String(pick(r, LOCAL_COLS.club) || "").toUpperCase();
    const mis = String(pick(r, LOCAL_COLS.misread) || "").trim().toLowerCase();
    const setup = shortSetup(setupRaw);
    const shot = {
      id: `${date}T${t[4]}:${t[5]}:${t[6]}.${(t[7] || "0").slice(0, 3).padEnd(3, "0")}`,
      session: date,
      time: `${date} ${t[4]}:${t[5]}:${t[6]}`,
      player: String(pick(r, LOCAL_COLS.player) || "").trim() || "Untagged",
      setup,
      mode: "Range",
      club: CLUBS.includes(clubRaw) ? clubRaw : guessClub(setupRaw),
      club_guessed: !CLUBS.includes(clubRaw),
      club_speed: null, smash: null, carry: null, total: null, offline: null, descent: null, apex: null, aoa: null, face_to_path: null,
      ball_speed: r1(num(pick(r, LOCAL_COLS.ball_speed))),
      launch: r1(num(pick(r, LOCAL_COLS.launch))),
      spin: num(pick(r, LOCAL_COLS.spin)),
      start_dir: r1(num(pick(r, LOCAL_COLS.start_dir), ["L"])),
      side_spin: num(pick(r, LOCAL_COLS.side_spin)),
      total_spin: num(pick(r, LOCAL_COLS.total_spin)),
      spin_axis: r1(num(pick(r, LOCAL_COLS.spin_axis), ["L"])),
      misread: ["1", "true", "yes", "y", "misread"].includes(mis),
      source: "capture",
    };
    out.push(shot);
  }
  return out;
}

// Parse one uploaded file into shots. Returns { kind, shots } or throws a readable error.
export function parseUpload(name, text, opts = {}) {
  const rows = parseCsv(text);
  if (isPortalCsv(rows)) return { kind: "portal", shots: fromPortal(rows, opts) };
  if (isLocalCsv(rows)) return { kind: "capture", shots: fromLocal(rows) };
  throw new Error(`${name}: not a GSPro Portal export or a ForeUnder Shots CSV (headers: ${rows[0] ? Object.keys(rows[0]).slice(0, 6).join(", ") : "none"}).`);
}

// ---------- merge ----------
const FILL = ["club_speed", "ball_speed", "smash", "carry", "total", "offline", "launch", "spin", "descent", "apex", "aoa", "face_to_path", "start_dir", "spin_axis", "side_spin", "total_spin", "club_path"];
const MATCH_MS = 1500;

// Merge incoming shots into an existing session's shots. Staff edits (shot.edited) always win.
export function mergeShots(existing, incoming, { minClubSpeed = 60 } = {}) {
  const list = existing.map((s) => ({ ...s }));
  const idx = list.map((s) => ({ s, t: timeMs(s.id?.replace("T", " ") || s.time) }));
  let added = 0; const touched = new Set();
  for (const inc of incoming) {
    const t = timeMs(inc.id.replace("T", " "));
    let best = null, bd = Infinity;
    for (const e of idx) { const d = Math.abs(e.t - t); if (d < bd) { bd = d; best = e; } }
    if (best && bd <= MATCH_MS) {
      const s = best.s, ed = new Set(s.edited || []);
      let changed = false;
      let filled = false;
      for (const k of FILL) if (s[k] == null && inc[k] != null) { s[k] = inc[k]; changed = filled = true; }
      // Portal is the authority for club number, local capture for the NOW HITTING setup.
      if (inc.source === "portal" && inc.club && !ed.has("club") && (s.club_guessed || !s.club) && s.club !== inc.club) { s.club = inc.club; changed = true; }
      if (inc.source === "portal") { if (s.club_guessed) changed = true; delete s.club_guessed; }
      if (inc.source === "capture" && inc.setup !== "Untagged" && !ed.has("setup") && s.setup === "Untagged" && s.mode !== "Round") { s.setup = inc.setup; changed = true; }
      if (inc.source === "capture" && inc.misread && !s.misread) { s.misread = true; changed = filled = true; }
      s.sources = [...new Set([...(s.sources || [s.source]), inc.source])].filter(Boolean);
      // Re-score only when this merge brought in new numbers; an unchanged shot keeps its call.
      if (!ed.has("valid") && (filled || s.valid == null)) { const v = isValid(s, minClubSpeed); if (v !== s.valid) { s.valid = v; changed = true; } }
      if (changed) touched.add(s);
    } else {
      const s = { ...inc, sources: [inc.source] };
      if (s.valid == null) s.valid = isValid(s, minClubSpeed);
      list.push(s); idx.push({ s, t }); added++;
    }
  }
  list.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return { shots: list, added, updated: touched.size };
}

// ---------- report rows ----------
export function toRow(date, s) {
  const o = { ...s, session: date };
  return K.map((k) => (k === "valid" ? !!o.valid : o[k] ?? null));
}
export function fromRow(arr) {
  const o = Object.fromEntries(K.map((k, i) => [k, arr[i]]));
  o.id = o.time.replace(" ", "T") + ".000";
  o.source = "legacy";
  o.sources = ["legacy"];
  // These rows were hand-checked in the Shot Report (misreads struck out, mislabeled clubs fixed),
  // so later uploads may fill in missing numbers but never re-decide them.
  o.edited = ["valid", "club", "setup", "mode"];
  delete o.session;
  return o;
}

// ---------- summary (PDF + staff) ----------
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sd = (a) => { if (a.length < 2) return null; const m = avg(a); return Math.sqrt(avg(a.map((x) => (x - m) ** 2))); };
export function summarize(shots) {
  const groups = new Map();
  for (const s of shots) {
    const key = `${s.club || "?"}|${s.setup}`;
    if (!groups.has(key)) groups.set(key, { club: s.club || "?", setup: s.setup, all: [], v: [] });
    const g = groups.get(key); g.all.push(s); if (s.valid) g.v.push(s);
  }
  const get = (v, k) => v.map((s) => s[k]).filter((x) => x != null && !isNaN(x));
  return [...groups.values()]
    .sort((a, b) => CLUBS.indexOf(a.club) - CLUBS.indexOf(b.club) || a.setup.localeCompare(b.setup))
    .map((g) => ({
      club: g.club, setup: g.setup, shots: g.all.length, valid: g.v.length,
      smash: avg(get(g.v, "smash")), club_speed: avg(get(g.v, "club_speed")), ball_speed: avg(get(g.v, "ball_speed")),
      carry: avg(get(g.v, "carry")), total: avg(get(g.v, "total")), carry_sd: sd(get(g.v, "carry")),
      miss: avg(get(g.v, "offline").map(Math.abs)), launch: avg(get(g.v, "launch")), spin: avg(get(g.v, "spin")),
      apex: avg(get(g.v, "apex")), descent: avg(get(g.v, "descent")),
      best_carry: Math.max(...get(g.v, "carry"), -Infinity), best_smash: Math.max(...get(g.v, "smash"), -Infinity),
    }));
}
