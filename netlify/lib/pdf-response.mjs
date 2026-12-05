import { sessionPdf } from "./pdf.mjs";

let logoCache = null;
async function logo(req) {
  if (logoCache) return logoCache;
  try {
    const r = await fetch(new URL("/logo.png", req.url));
    if (r.ok) logoCache = new Uint8Array(await r.arrayBuffer());
  } catch { /* PDF still builds without the crest image */ }
  return logoCache;
}

export async function pdfResponse(req, memberName, session) {
  const bytes = await sessionPdf({ memberName, session, logoBytes: await logo(req) });
  const file = `ForeUnder Shot Report ${memberName.replace(/[^A-Za-z0-9 ]/g, "")} ${session.date}.pdf`;
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${file}"`,
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
}
