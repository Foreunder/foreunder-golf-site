# ForeUnder Golf USA website

Source for foreundergolfusa.com. Netlify publishes the `main` branch automatically (publish directory: repo root, no build command).

Forms (contact, trade-in) are Netlify Forms; contact also sends via Web3Forms.

Deploy pipeline verified Nov 24, 2026 (public repo, push-to-deploy).

## Members and staff portal

| Page | Who | What |
|---|---|---|
| `/members/` | Clients | Last name + 4-digit PIN. Their ForeUnder Shot Report (every session, a tab per club and setup, flight, dispersion, summary/compare), their coach's note, and a **Download PDF** button for the selected session. |
| `/staff/` | ForeUnder employees | Dashboard (members, shots this week, coach notes owed, unassigned sessions, locked logins, recent uploads), add/edit members and PINs, fix tags (club, setup, valid), coach and session notes, file import, "view as member". Owner only: employee logins and the one-time Shot Report move. |

How it works:
- **Server-side checks only.** Netlify Functions in `netlify/functions/` (`member.mjs`, `staff.mjs`, `upload.mjs`), shared code in `netlify/lib/`. PINs and passwords are scrypt-hashed. Sessions are signed, HttpOnly, Secure, SameSite=Strict cookies scoped to `/api`. Cross-site POSTs are refused.
- **Lockout:** 5 wrong tries lock that last name (or staff username) and that network address for 15 minutes. Staff can see and clear locks on the dashboard. A new PIN signs out every phone that used the old one.
- **Data:** Netlify Blobs (site-wide stores `fu-members`, `fu-shots`, `fu-staff`, `fu-auth`, `fu-log`). Nothing goes in the repo. PDFs are built on demand and not stored.
- **Sim PC upload:** `sim-pc/foreunder_upload.py` posts the session's Shots CSV (and the latest Portal export) to `/api/upload` after End Session. See `sim-pc/README.md`.
- The report page reuses the original claude.ai ForeUnder Shot Report renderer (`assets/shot-report.js`), so members see the same report.

### Netlify environment variables (Site configuration → Environment variables)
| Name | Value |
|---|---|
| `SESSION_SECRET` | 32+ random characters. Changing it signs everyone out. |
| `OWNER_USERNAME` | Owner login for `/staff/` (e.g. `jamey`). |
| `OWNER_PASSWORD` | 10+ characters. The owner login lives only here. |
| `OWNER_NAME` | Optional display name (e.g. `Jamey Conrad`). |
| `SIM_UPLOAD_KEY` | 24+ random characters. Also goes in the sim PC's `foreunder_upload.ini`. |

Generate secrets with `python -c "import secrets;print(secrets.token_urlsafe(36))"`.

### First run
1. Set the env vars above, then redeploy.
2. `/staff/` → sign in as owner → **Members** → add Jamey Conrad with a PIN.
3. **Import shots** → **Move Shot Report sessions** → pick Jamey. This moves all 9 sessions (303 shots, Mar 2025 – Nov 29, 2026) with their notes and hand-checked valid flags. It's safe to run twice.
4. Backfill Dec 1: **Import shots** → member Jamey, setup `Titleist 718 AP2 5-PW · N.S. Pro 950GH S`, dates `2026-12-01`, file `PlayerShots_2026-12-03_08-49.csv` (the GSPro Portal export). Keep "Only add sessions that aren't on file yet" ticked.
5. Set up the sim PC uploader (`sim-pc/README.md`).

### Tests
`npm install && npm test` covers CSV parsing against the Shot Report numbers, merging, lockout, PIN rules, roles, upload auth, the Shot Report move and PDF output. `node tests/dev-server.mjs` runs the site plus the functions locally on an in-memory store.
