// /api/upload — the sim PC posts its shot files here after End Session.
// Auth: "Authorization: Bearer <SIM_UPLOAD_KEY>". Only the sim PC holds the key.
import { json, readJson, wrap } from "../lib/http.mjs";
import { HttpError, safeEqual } from "../lib/auth.mjs";
import { ingest } from "../lib/model.mjs";

export default wrap(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "POST only.");
  const key = process.env.SIM_UPLOAD_KEY || "";
  if (key.length < 24) throw new HttpError(500, "Portal not configured: SIM_UPLOAD_KEY (24+ characters) is missing.");
  const got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!got || !safeEqual(got, key)) throw new HttpError(401, "Bad upload key.");
  const body = await readJson(req);
  // { player: "Jamey" (whose Portal exports these are), dates: ["YYYY-MM-DD"], files: [{ name, text }], note? }
  // Only the listed session dates are touched (default: today in Omaha). A Portal export holds every
  // session ever played, so this keeps hand-corrected past sessions from being re-merged.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const dates = (Array.isArray(body.dates) && body.dates.length ? body.dates : [today]).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const report = await ingest({ files: body.files, player: body.player, note: body.note, dates, by: `sim-pc${body.pc ? ":" + String(body.pc).slice(0, 40) : ""}` });
  return json({ ok: report.errors.length === 0, ...report });
});

export const config = { path: "/api/upload" };
