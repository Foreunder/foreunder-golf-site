// One-session ForeUnder Shot Report PDF, built on demand (nothing stored).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { summarize } from "./shots.mjs";

const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const C = {
  green: hex("#0d3324"), gold: hex("#c9a227"), lgold: hex("#f0d77c"), cream: hex("#f3ead2"), navy: hex("#0f2a4a"),
  ink: hex("#1d2a22"), mute: hex("#5e665f"), line: hex("#ddd4ba"), paper: hex("#fbf7ea"),
};
const SERIES = ["#c9a227", "#2f7d5b", "#a0453f", "#2b5c8a", "#7a6a9a", "#6b6f6a"].map(hex);
const NAMES = { DR: "Driver", W3: "3-wood", W5: "5-wood", W7: "7-wood", H2: "2-hybrid", H3: "3-hybrid", H4: "4-hybrid", H5: "5-hybrid", I3: "3-iron", I4: "4-iron", I5: "5-iron", I6: "6-iron", I7: "7-iron", I8: "8-iron", I9: "9-iron", PW: "PW", GW: "GW", SW: "SW", LW: "LW" };
const TOUR = { DR: 1.49, W3: 1.47, W5: 1.47, H3: 1.46, I3: 1.45, I4: 1.43, I5: 1.41, I6: 1.38, I7: 1.33, I8: 1.32, I9: 1.28, PW: 1.23 };

// WinAnsi-safe text for the standard fonts.
const safe = (s) => String(s ?? "").replace(/[≈]/g, "~").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–]/g, "-").replace(/[^\x20-\x7E -ÿ—·°±]/g, "");
const f = (x, d = 1) => (x == null || !isFinite(x) ? "—" : Number(x).toFixed(d));
const fmtDate = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export async function sessionPdf({ memberName, session, logoBytes }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`ForeUnder Shot Report - ${memberName} - ${session.date}`);
  doc.setAuthor("ForeUnder Golf"); doc.setCreator("foreundergolfusa.com");
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let logo = null;
  if (logoBytes) { try { logo = await doc.embedPng(logoBytes); } catch { logo = null; } }

  const W = 612, H = 792, M = 40;
  let page, y, pageNo = 0;
  const text = (t, x, yy, { font = sans, size = 9, color = C.ink, align = "left", maxW } = {}) => {
    let s = safe(t);
    if (maxW) while (s.length > 1 && font.widthOfTextAtSize(s, size) > maxW) s = s.slice(0, -1);
    const w = font.widthOfTextAtSize(s, size);
    page.drawText(s, { x: align === "right" ? x - w : align === "center" ? x - w / 2 : x, y: yy, size, font, color });
  };
  const wrap = (t, font, size, maxW) => {
    const out = [];
    for (const para of safe(t).split(/\n+/)) {
      let line = "";
      for (const w of para.split(/\s+/)) {
        const test = line ? line + " " + w : w;
        if (font.widthOfTextAtSize(test, size) > maxW && line) { out.push(line); line = w; } else line = test;
      }
      if (line) out.push(line);
    }
    return out;
  };
  const footer = () => {
    page.drawLine({ start: { x: M, y: 30 }, end: { x: W - M, y: 30 }, thickness: 0.5, color: C.line });
    text("ForeUnder Golf · foreundergolfusa.com · Garmin R10 on GSPro · Smash = ball speed ÷ club speed", M, 18, { size: 7.5, color: C.mute });
    text(`Page ${pageNo}`, W - M, 18, { size: 7.5, color: C.mute, align: "right" });
  };
  const newPage = (first) => {
    if (page) footer();
    page = doc.addPage([W, H]); pageNo++;
    if (first) {
      page.drawRectangle({ x: 0, y: H - 104, width: W, height: 104, color: C.green });
      page.drawRectangle({ x: 0, y: H - 107, width: W, height: 3, color: C.gold });
      let tx = M;
      if (logo) { const s = 78 / logo.height; page.drawImage(logo, { x: M, y: H - 92, width: logo.width * s, height: 78 }); tx = M + logo.width * s + 16; }
      text("FOREUNDER SHOT REPORT", tx, H - 46, { font: serif, size: 22, color: C.lgold });
      text(`${memberName}  ·  ${fmtDate(session.date)}`, tx, H - 68, { size: 11, color: C.cream });
      const modes = [...new Set(session.shots.map((s) => s.mode))];
      text(modes.length > 1 ? "Range and course" : modes[0] === "Round" ? "On course" : "Practice range", tx, H - 84, { size: 9, color: C.cream });
      y = H - 130;
    } else {
      page.drawRectangle({ x: 0, y: H - 34, width: W, height: 34, color: C.green });
      text(`FOREUNDER SHOT REPORT  ·  ${memberName}  ·  ${session.date}`, M, H - 22, { font: serif, size: 10, color: C.lgold });
      y = H - 56;
    }
  };
  const ensure = (need) => { if (y - need < 44) newPage(false); };
  const heading = (t) => { ensure(28); text(t.toUpperCase(), M, y, { font: serif, size: 12, color: C.navy }); y -= 6; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: C.gold }); y -= 14; };
  const noteBox = (label, body, fill) => {
    const lines = wrap(body, sans, 9.5, W - 2 * M - 20);
    const h = 22 + lines.length * 12.5;
    ensure(h + 10);
    page.drawRectangle({ x: M, y: y - h + 10, width: W - 2 * M, height: h, color: fill, borderColor: C.line, borderWidth: 0.8 });
    text(label.toUpperCase(), M + 10, y - 4, { font: serif, size: 9, color: C.navy });
    let yy = y - 18;
    for (const l of lines) { text(l, M + 10, yy, { size: 9.5 }); yy -= 12.5; }
    y -= h + 8;
  };

  newPage(true);
  const shots = session.shots, valid = shots.filter((s) => s.valid);
  // KPI row
  const avg = (k) => { const a = valid.map((s) => s[k]).filter((x) => x != null); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
  const kpis = [["Shots", `${valid.length} valid of ${shots.length}`], ["Avg smash", f(avg("smash"), 2)], ["Avg carry", f(avg("carry")) + " yd"], ["Avg club speed", f(avg("club_speed")) + " mph"]];
  const kw = (W - 2 * M - 3 * 8) / 4;
  kpis.forEach(([l, v], i) => {
    const x = M + i * (kw + 8);
    page.drawRectangle({ x, y: y - 40, width: kw, height: 48, color: i === 1 ? C.green : C.paper, borderColor: i === 1 ? C.green : C.line, borderWidth: 0.8 });
    text(l, x + 10, y - 6, { size: 8, color: i === 1 ? C.cream : C.mute });
    text(v, x + 10, y - 28, { font: bold, size: 15, color: i === 1 ? C.lgold : C.ink, maxW: kw - 16 });
  });
  y -= 58;

  if (session.notes) noteBox("Session note", session.notes, C.paper);
  if (session.coach) noteBox("Coach's note", session.coach, hex("#f6e7b4"));

  // Summary table
  heading("Summary by club and setup");
  const S = summarize(shots);
  const cols = [["Club · setup", 150, "l"], ["Shots", 34], ["Smash", 36], ["Club", 34], ["Ball", 34], ["Carry", 38], ["Total", 38], ["Carry ±", 40], ["Miss", 34], ["Launch", 38], ["Spin", 38]];
  const tw = cols.reduce((a, c) => a + c[1], 0), scale = (W - 2 * M) / tw;
  const row = (vals, { head = false, shade = false } = {}) => {
    ensure(16);
    if (shade) page.drawRectangle({ x: M, y: y - 4, width: W - 2 * M, height: 14, color: C.paper });
    let x = M;
    cols.forEach(([, w, a], i) => {
      const ww = w * scale;
      text(vals[i], a === "l" ? x + 3 : x + ww - 3, y, { font: head ? bold : sans, size: head ? 7.5 : 8.5, color: head ? C.mute : i === 2 && !head ? hex("#8a6d12") : C.ink, align: a === "l" ? "left" : "right", maxW: ww - 6 });
      x += ww;
    });
    y -= 14;
  };
  row(cols.map((c) => c[0]), { head: true });
  S.forEach((g, i) => row([`${NAMES[g.club] || g.club} · ${g.setup}`, `${g.valid}/${g.shots}`, f(g.smash, 2), f(g.club_speed), f(g.ball_speed), f(g.carry), f(g.total), f(g.carry_sd), f(g.miss), f(g.launch), f(g.spin, 0)], { shade: i % 2 === 0 }));
  const tourLine = [...new Set(S.map((g) => g.club))].filter((c) => TOUR[c]).map((c) => `${NAMES[c]} ${TOUR[c].toFixed(2)}`).join(" · ");
  if (tourLine) { ensure(14); text(`Tour smash (TrackMan PGA Tour averages): ${tourLine}. Averages use valid shots only.`, M, y - 2, { size: 7.5, color: C.mute }); y -= 18; }

  // Dispersion chart
  const pts = valid.filter((s) => s.total != null && s.offline != null);
  if (pts.length) {
    heading("Dispersion · total distance vs offline");
    const ch = 190; ensure(ch + 24);
    const x0 = M + 30, x1 = W - M - 10, yTop = y, yBot = y - ch;
    const lo = Math.max(0, Math.floor((Math.min(...pts.map((p) => p.total)) - 15) / 10) * 10), hi = Math.ceil((Math.max(...pts.map((p) => p.total)) + 10) / 10) * 10;
    const mo = Math.max(15, ...pts.map((p) => Math.abs(p.offline))) * 1.2;
    const X = (v) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0), Y = (v) => yTop - ((v + mo) / (2 * mo)) * (yTop - yBot);
    page.drawRectangle({ x: x0, y: yBot, width: x1 - x0, height: yTop - yBot, color: C.paper, borderColor: C.line, borderWidth: 0.6 });
    const st = hi - lo > 100 ? 20 : 10;
    for (let v = lo; v <= hi; v += st) { page.drawLine({ start: { x: X(v), y: yBot }, end: { x: X(v), y: yTop }, thickness: 0.4, color: C.line }); text(String(v), X(v), yBot - 11, { size: 7.5, color: C.mute, align: "center" }); }
    page.drawLine({ start: { x: x0, y: Y(0) }, end: { x: x1, y: Y(0) }, thickness: 0.8, color: C.gold, dashArray: [3, 3] });
    text("L", x0 - 8, yTop - 10, { font: bold, size: 8, color: C.mute }); text("R", x0 - 8, yBot + 2, { font: bold, size: 8, color: C.mute });
    const setups = [...new Set(pts.map((p) => `${p.club}|${p.setup}`))];
    for (const p of pts) {
      const c = SERIES[setups.indexOf(`${p.club}|${p.setup}`) % SERIES.length];
      page.drawCircle({ x: X(p.total), y: Y(p.offline), size: 3.2, color: c, opacity: 0.85, borderColor: rgb(1, 1, 1), borderWidth: 0.4 });
    }
    y = yBot - 26;
    let lx = M;
    setups.forEach((k, i) => {
      const [c, s] = k.split("|"); const lab = `${NAMES[c] || c} · ${s}`; const w = sans.widthOfTextAtSize(safe(lab), 8) + 22;
      if (lx + w > W - M) { lx = M; y -= 12; }
      page.drawCircle({ x: lx + 4, y: y + 3, size: 3.2, color: SERIES[i % SERIES.length] }); text(lab, lx + 11, y, { size: 8 }); lx += w;
    });
    y -= 20;
  }

  // Shot list
  heading("Every shot");
  const sc = [["#", 22], ["Time", 40, "l"], ["Club", 32, "l"], ["Setup", 118, "l"], ["Smash", 36], ["Carry", 38], ["Total", 38], ["Ball", 36], ["Club mph", 42], ["Launch", 38], ["Spin", 38], ["Offline", 40]];
  const stw = sc.reduce((a, c) => a + c[1], 0), ss = (W - 2 * M) / stw;
  const srow = (vals, { head = false, bad = false, shade = false } = {}) => {
    ensure(14);
    if (shade) page.drawRectangle({ x: M, y: y - 3.5, width: W - 2 * M, height: 12.5, color: C.paper });
    let x = M;
    sc.forEach(([, w, a], i) => {
      const ww = w * ss;
      text(vals[i], a === "l" ? x + 3 : x + ww - 3, y, { font: head ? bold : sans, size: head ? 7.5 : 8, color: head ? C.mute : bad ? C.mute : C.ink, align: a === "l" ? "left" : "right", maxW: ww - 5 });
      x += ww;
    });
    if (bad) page.drawLine({ start: { x: M + 2, y: y + 3 }, end: { x: W - M - 2, y: y + 3 }, thickness: 0.5, color: C.mute });
    y -= 12.5;
  };
  srow(sc.map((c) => c[0]), { head: true });
  shots.forEach((s, i) => srow([String(i + 1), String(s.time).slice(11, 16), s.club || "—", s.setup, f(s.smash, 2), f(s.carry), f(s.total), f(s.ball_speed), f(s.club_speed), f(s.launch), f(s.spin, 0), f(s.offline)], { bad: !s.valid, shade: i % 2 === 1 }));
  ensure(14); text("Struck-through shots are misreads or mishits; they are kept on file but left out of every average.", M, y - 2, { size: 7.5, color: C.mute });
  footer();
  return doc.save();
}
