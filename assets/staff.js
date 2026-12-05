(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const f = (x, d = 1) => (x == null || isNaN(x) ? "—" : Number(x).toFixed(d));
  const fmtDate = (s) => (s ? new Date(s + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "—");
  const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : fmtDate(iso.slice(0, 10)); };
  const CLUBS = ["DR", "W3", "W5", "W7", "H2", "H3", "H4", "H5", "I3", "I4", "I5", "I6", "I7", "I8", "I9", "PW", "GW", "SW", "LW"];
  let ME = null, MEMBERS = [];

  async function api(path, body) {
    const r = await fetch("/api/staff/" + path, body === undefined ? { credentials: "same-origin" } : { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && path !== "login") { showLogin(); throw new Error("signed out"); }
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  }
  function toast(text, ok = true) {
    const t = $("toast"); t.textContent = text; t.className = "msg " + (ok ? "ok" : "err"); clearTimeout(toast.h);
    toast.h = setTimeout(() => t.classList.add("hidden"), ok ? 4000 : 9000); scrollTo({ top: 0, behavior: "smooth" });
  }
  const run = (fn) => async (...a) => { try { await fn(...a); } catch (e) { if (e.message !== "signed out") toast(e.message, false); } };

  function showLogin() { $("app").classList.add("hidden"); $("login").classList.remove("hidden"); $("user").focus(); }
  async function boot() {
    const r = await fetch("/api/staff/me", { credentials: "same-origin" });
    if (!r.ok) return showLogin();
    ME = await r.json();
    $("login").classList.add("hidden"); $("app").classList.remove("hidden");
    $("who").textContent = `${ME.name} · ${ME.role === "owner" ? "Owner" : "Staff"}`;
    document.querySelectorAll(".owner-only").forEach((el) => el.classList.toggle("hidden", ME.role !== "owner"));
    route();
  }
  $("lf").addEventListener("submit", run(async (e) => {
    e.preventDefault(); $("lmsg").classList.add("hidden"); $("lbtn").disabled = true;
    try {
      await api("login", { username: $("user").value, password: $("pass").value });
      $("pass").value = ""; await boot();
    } catch (err) { $("lmsg").textContent = err.message; $("lmsg").classList.remove("hidden"); }
    finally { $("lbtn").disabled = false; }
  }));
  $("logout").addEventListener("click", async () => { await fetch("/api/staff/logout", { method: "POST" }); location.hash = ""; location.reload(); });
  $("nav").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) location.hash = b.dataset.v; });
  addEventListener("hashchange", () => ME && route());

  function route() {
    const [v, a, b] = location.hash.slice(1).split("/");
    document.querySelectorAll("#nav button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === (v || "dash") || (v === "member" && x.dataset.v === "members")));
    const go = { dash, members, member: () => memberView(a, b), import: importView, team }[v || "dash"] || dash;
    run(go)();
  }
  async function loadMembers() { MEMBERS = (await api("members")).members; return MEMBERS; }
  const memberOptions = (sel = "") => `<option value="">Pick a member…</option>` + MEMBERS.filter((m) => m.active).map((m) => `<option value="${esc(m.id)}" ${m.id === sel ? "selected" : ""}>${esc(m.name)}</option>`).join("");

  // ---------- Dashboard ----------
  async function dash() {
    const [d] = await Promise.all([api("dashboard"), loadMembers()]);
    const active = d.members.filter((m) => m.active);
    $("view").innerHTML = `
      <div class="kpis">
        <div class="k hero"><small>Members</small><b>${active.length}</b><small>${d.members.length - active.length} inactive</small></div>
        <div class="k"><small>Shots this week</small><b>${active.reduce((a, m) => a + m.shotsThisWeek, 0)}</b><small>last 7 days</small></div>
        <div class="k"><small>Coach notes owed</small><b>${active.reduce((a, m) => a + m.needsCoach.length, 0)}</b><small>sessions this week without one</small></div>
        <div class="k"><small>Unassigned sessions</small><b>${d.unassigned.length}</b><small>player not linked to a member</small></div>
      </div>
      <h2 class="section">Members</h2>
      <div class="cards">${active.map((m) => `
        <div class="card"><h3><a href="#member/${esc(m.id)}" style="color:inherit">${esc(m.name)}</a></h3>
          <div class="meta">${m.sessions} session${m.sessions === 1 ? "" : "s"} · ${m.shots} shots · last ${fmtDate(m.lastSession)}</div>
          ${m.needsCoach.map((dt) => `<a class="flag gold" href="#member/${esc(m.id)}/${dt}">Coach note: ${fmtDate(dt)}</a>`).join("")}
        </div>`).join("") || `<p class="cap">No members yet. Add one under Members.</p>`}</div>
      ${d.unassigned.length ? `<h2 class="section">Unassigned sessions</h2>
        <p class="cap">The sim PC uploaded shots for a player name that isn't linked to a member. Pick the member, or add the name as an "also known as" on a member first.</p>
        <div class="panel scroll"><table><thead><tr><th>Player</th><th>Date</th><th>Shots</th><th>Assign to</th><th></th></tr></thead><tbody>
        ${d.unassigned.map((u, i) => `<tr><td>${esc(u.player || u.playerKey)}</td><td>${fmtDate(u.date)}</td><td>${u.shots}</td>
          <td style="text-align:left"><select id="as${i}">${memberOptions()}</select></td>
          <td><button class="btn small" data-assign="${i}">Assign</button></td></tr>`).join("")}</tbody></table></div>` : ""}
      ${d.locks.length ? `<h2 class="section">Locked logins</h2><div class="panel scroll"><table><thead><tr><th>Who</th><th>Locked until</th><th></th></tr></thead><tbody>
        ${d.locks.map((l) => `<tr><td>${esc(l.key.replace(/^lock\//, "").replace("/", ": "))}</td><td>${new Date(l.until).toLocaleTimeString()}</td><td><button class="btn small plain" data-unlock="${esc(l.key)}">Unlock</button></td></tr>`).join("")}
        </tbody></table></div><p class="cap">Five wrong PINs lock a last name (and the device's network) for 15 minutes. Unlock only after you've confirmed it's the member.</p>` : ""}
      <h2 class="section">Recent uploads</h2>
      <div class="panel scroll"><table><thead><tr><th>When</th><th>By</th><th>Files</th><th>Sessions</th><th>Problems</th></tr></thead><tbody>
        ${d.uploads.map((u) => `<tr><td>${esc(ago(u.at))}</td><td>${esc(u.by)}</td><td style="text-align:left;white-space:normal">${u.files.map((x) => `${esc(x.name)} (${x.shots})`).join(", ") || "—"}</td><td>${u.sessions}${u.unassigned ? ` + ${u.unassigned} unassigned` : ""}</td><td style="text-align:left;white-space:normal">${esc(u.errors.join(" ")) || "—"}</td></tr>`).join("") || `<tr><td colspan="5">No uploads yet.</td></tr>`}
      </tbody></table></div>`;
    $("view").querySelectorAll("[data-assign]").forEach((b) => b.addEventListener("click", run(async () => {
      const u = d.unassigned[+b.dataset.assign], m = $("as" + b.dataset.assign).value;
      if (!m) throw new Error("Pick a member first.");
      const r = await api("session/assign", { playerKey: u.playerKey, date: u.date, member: m });
      toast(`Moved ${r.total} shots to ${MEMBERS.find((x) => x.id === m).name}.`); dash();
    })));
    $("view").querySelectorAll("[data-unlock]").forEach((b) => b.addEventListener("click", run(async () => { await api("unlock", { key: b.dataset.unlock }); toast("Unlocked."); dash(); })));
  }

  // ---------- Members ----------
  async function members() {
    await loadMembers();
    $("view").innerHTML = `
      <section class="panel"><h2>Add a member</h2>
        <form class="form" id="addf" autocomplete="off">
          <label>First name<input name="first" required></label>
          <label>Last name<input name="last" required></label>
          <label>4-digit PIN<input name="pin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required></label>
          <label>Speed group<select name="minClubSpeed"><option value="60">Standard (shots under 60 mph club speed are misreads)</option><option value="45">Slower swing (under 45 mph)</option></select></label>
          <label class="wide">Also known as (names used on the sim, comma separated)<input name="aliases" placeholder="e.g. Kayla, Guest Bob"></label>
          <div class="actions wide"><button class="btn" type="submit">Add member</button><span class="kv">Give the member their PIN in person or by text. Two members with the same last name need different PINs.</span></div>
        </form></section>
      <h2 class="section">All members</h2>
      <div class="panel scroll"><table><thead><tr><th>Name</th><th>Also known as</th><th>Speed group</th><th>Status</th><th></th></tr></thead><tbody>
      ${MEMBERS.map((m) => `<tr><td><a href="#member/${esc(m.id)}">${esc(m.name)}</a></td><td style="text-align:left;white-space:normal">${esc(m.aliases.join(", "))}</td><td>${m.minClubSpeed} mph</td><td>${m.active ? "Active" : "Inactive"}</td><td><a class="btn small plain" href="#member/${esc(m.id)}">Open</a></td></tr>`).join("") || `<tr><td colspan="5">No members yet.</td></tr>`}
      </tbody></table></div>`;
    $("addf").addEventListener("submit", run(async (e) => {
      e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target));
      const r = await api("members", fd); toast(`Added ${r.member.name}. Their login: last name "${r.member.last}" + PIN ${fd.pin}.`); location.hash = "member/" + r.member.id;
    }));
  }

  // ---------- One member + session editor ----------
  async function memberView(id, date) {
    await loadMembers();
    const { member: m, sessions } = await api("member?id=" + encodeURIComponent(id));
    date = date || sessions[0]?.date;
    $("view").innerHTML = `
      <div class="actions"><h2 style="margin:0 12px 0 0;font-size:22px">${esc(m.name)}</h2>
        <a class="btn small" href="/members/?member=${esc(m.id)}" target="_blank" rel="noopener">View as member</a>
        <a class="btn small plain" href="#members">All members</a></div>
      <details class="panel section"><summary style="cursor:pointer;font-weight:600">Member details, PIN and standing note</summary>
        <form class="form" id="edf" autocomplete="off" style="margin-top:12px">
          <label>First name<input name="first" value="${esc(m.first)}"></label>
          <label>Last name<input name="last" value="${esc(m.last)}"></label>
          <label>New PIN (leave blank to keep)<input name="pin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}"></label>
          <label>Speed group<select name="minClubSpeed"><option value="60" ${m.minClubSpeed >= 60 ? "selected" : ""}>Standard (60 mph)</option><option value="45" ${m.minClubSpeed < 60 ? "selected" : ""}>Slower swing (45 mph)</option></select></label>
          <label class="wide">Also known as<input name="aliases" value="${esc(m.aliases.join(", "))}"></label>
          <label class="wide">Standing coach note (shows on every session)<textarea name="coachNote">${esc(m.coachNote)}</textarea></label>
          <label><span><input type="checkbox" name="active" ${m.active ? "checked" : ""} style="width:auto;min-height:0"> Active (unchecked = can't sign in)</span></label>
          <div class="actions wide"><button class="btn" type="submit">Save member</button></div>
        </form></details>
      <h2 class="section">Sessions</h2>
      ${sessions.length ? `<div class="actions"><label class="kv" for="sp">Session</label><select id="sp" class="btn plain" style="text-transform:none;font-family:Inter">${sessions.map((s) => `<option value="${s.date}" ${s.date === date ? "selected" : ""}>${fmtDate(s.date)} · ${s.valid}/${s.shots} valid${s.coach ? "" : " · no coach note"}</option>`).join("")}</select>
        <a class="btn small plain" id="spdf" href="/api/staff/report.pdf?member=${esc(m.id)}&date=${date}">Download PDF</a></div>
        <div id="sess"></div>` : `<p class="cap">No sessions yet. They appear after the sim PC uploads, or use Import shots.</p>`}`;
    $("edf").addEventListener("submit", run(async (e) => {
      e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); fd.active = !!fd.active; fd.id = m.id;
      await api("members/update", fd); toast("Member saved."); memberView(m.id, date);
    }));
    if (!sessions.length) return;
    $("sp").addEventListener("change", (e) => { location.hash = `member/${m.id}/${e.target.value}`; });
    await sessionEditor(m, date);
  }

  async function sessionEditor(m, date) {
    const { session: s } = await api(`session?member=${encodeURIComponent(m.id)}&date=${date}`);
    const setups = [...new Set(s.shots.map((x) => x.setup))];
    $("sess").innerHTML = `
      <form class="form section" id="notef">
        <label class="wide">Coach's note for ${fmtDate(date)} (the member sees this)<textarea name="coach" placeholder="What went well, the one thing to work on, the next drill.">${esc(s.coach || "")}</textarea></label>
        <label class="wide">Session note (facts: what was hit, setups, exclusions)<textarea name="notes" style="min-height:70px">${esc(s.notes || "")}</textarea></label>
        <div class="actions wide"><button class="btn" type="submit">Save notes</button>${s.coachAt ? `<span class="kv">Coach note by ${esc(s.coachBy)} · ${esc(ago(s.coachAt))}</span>` : ""}</div>
      </form>
      <h2 class="section">Fix tags</h2>
      <p class="cap">Change the club or setup when NOW HITTING was wrong, or untick Valid for a mishit. Your fixes are kept even if the sim PC uploads this session again.</p>
      <div class="actions" style="margin:8px 0"><label class="kv">Set setup on ticked shots:</label>
        <input id="bulkset" list="setups" placeholder="e.g. AP2 · 950GH S" style="min-height:40px;border-radius:8px;border:1.5px solid var(--line);padding:0 10px;font:500 15px Inter">
        <datalist id="setups">${setups.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
        <button class="btn small plain" id="bulkbtn" type="button">Apply</button></div>
      <div class="panel scroll"><table class="tagtbl"><thead><tr><th><input type="checkbox" id="all" aria-label="Tick all"></th><th>#</th><th>Time</th><th>Club</th><th style="text-align:left">Setup</th><th>Valid</th><th class="sm-col">Smash</th><th>Club</th><th>Ball</th><th>Carry</th><th>Launch</th><th>Offline</th></tr></thead><tbody>
      ${s.shots.map((x, i) => `<tr data-id="${esc(x.id)}" class="${x.valid ? "" : "bad"}">
        <td><input type="checkbox" class="tick" aria-label="Tick shot ${i + 1}"></td><td>${i + 1}</td><td>${esc(String(x.time).slice(11, 19))}</td>
        <td><select class="club">${CLUBS.map((c) => `<option ${c === x.club ? "selected" : ""}>${c}</option>`).join("")}</select>${x.club_guessed ? ' <span title="Guessed from NOW HITTING; Portal club not merged yet">?</span>' : ""}</td>
        <td style="text-align:left"><input class="setup" list="setups" value="${esc(x.setup)}" style="min-width:190px"></td>
        <td><input type="checkbox" class="valid" ${x.valid ? "checked" : ""} aria-label="Valid"></td>
        <td class="sm-col">${f(x.smash, 2)}</td><td>${f(x.club_speed)}</td><td>${f(x.ball_speed)}</td><td>${f(x.carry)}</td><td>${f(x.launch)}</td><td>${f(x.offline)}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="sticky-save actions"><button class="btn" id="savetags" type="button">Save tag fixes</button><span class="kv" id="dirty">No changes.</span></div>`;
    const orig = new Map(s.shots.map((x) => [x.id, x]));
    const rows = [...$("sess").querySelectorAll("tbody tr")];
    const changes = () => rows.map((tr) => {
      const o = orig.get(tr.dataset.id), c = { id: o.id };
      const club = tr.querySelector(".club").value, setup = tr.querySelector(".setup").value.trim(), valid = tr.querySelector(".valid").checked;
      if (club !== o.club) c.club = club; if (setup && setup !== o.setup) c.setup = setup; if (valid !== !!o.valid) c.valid = valid;
      tr.classList.toggle("changed", Object.keys(c).length > 1); return c;
    }).filter((c) => Object.keys(c).length > 1);
    const mark = () => { const n = changes().length; $("dirty").textContent = n ? `${n} shot${n === 1 ? "" : "s"} changed, not saved yet.` : "No changes."; };
    $("sess").querySelector("tbody").addEventListener("input", mark);
    $("sess").querySelector("tbody").addEventListener("change", mark);
    $("all").addEventListener("change", (e) => rows.forEach((tr) => (tr.querySelector(".tick").checked = e.target.checked)));
    $("bulkbtn").addEventListener("click", () => { const v = $("bulkset").value.trim(); if (!v) return; rows.filter((tr) => tr.querySelector(".tick").checked).forEach((tr) => (tr.querySelector(".setup").value = v)); mark(); });
    $("savetags").addEventListener("click", run(async () => {
      const c = changes(); if (!c.length) return toast("Nothing to save.");
      const r = await api("session/shots", { member: m.id, date, changes: c }); toast(`Saved ${r.changed} fix${r.changed === 1 ? "" : "es"}.`); sessionEditor(m, date);
    }));
    $("notef").addEventListener("submit", run(async (e) => {
      e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target));
      await api("session/note", { member: m.id, date, ...fd }); toast("Notes saved. The member sees the coach note now.");
    }));
  }

  // ---------- Import ----------
  async function importView() {
    await loadMembers();
    $("view").innerHTML = `
      <section class="panel"><h2>Import shot files</h2>
        <p class="cap">Use this for a GSPro Portal export (PlayerShots_….csv) or a ForeUnder Shots CSV from the sim PC. Day to day the sim PC uploads on its own after End Session; this is for backfills and fixes.</p>
        <form class="form" id="impf" style="margin-top:12px">
          <label>Member<select name="member" required>${memberOptions()}</select></label>
          <label>Setup for range shots (Portal files only)<input name="setup" placeholder="e.g. Titleist 718 AP2 5-PW · N.S. Pro 950GH S"></label>
          <label class="wide">Session note (added only if the session has none)<input name="note" placeholder="Facts only: what was hit, setups, exclusions"></label>
          <label class="wide">Only these dates (optional, comma separated YYYY-MM-DD)<input name="dates" placeholder="2026-12-01"></label>
          <label class="wide">Files<input type="file" name="files" accept=".csv,text/csv" multiple required></label>
          <label class="wide"><span><input type="checkbox" name="onlyNew" checked style="width:auto;min-height:0"> Only add sessions that aren't on file yet (keeps the tagged versions of past sessions)</span></label>
          <div class="actions wide"><button class="btn" type="submit">Import</button></div>
        </form><div id="impout"></div></section>
      ${ME.role === "owner" ? `<section class="panel section"><h2>Move Shot Report sessions</h2>
        <p class="cap">One time: copies every session from the claude.ai ForeUnder Shot Report (9 sessions, 303 shots, Mar 2025 – Nov 29, 2026, with notes and valid flags) into this portal. Safe to run twice: sessions already here are skipped.</p>
        <div class="actions" style="margin-top:10px"><select id="legm" class="btn plain" style="text-transform:none;font-family:Inter">${memberOptions(MEMBERS.find((x) => /conrad/i.test(x.last) && /^jamey$/i.test(x.first))?.id)}</select>
        <button class="btn" id="legbtn" type="button">Move sessions</button></div><div id="legout"></div></section>` : ""}`;
    $("impf").addEventListener("submit", run(async (e) => {
      e.preventDefault(); const form = e.target, fd = new FormData(form);
      if (!fd.get("member")) throw new Error("Pick a member.");
      const files = await Promise.all([...form.files.files].map(async (file) => ({ name: file.name, text: await file.text() })));
      const dates = String(fd.get("dates") || "").split(/[\s,]+/).filter(Boolean);
      const r = await api("import", { member: fd.get("member"), setup: fd.get("setup"), note: fd.get("note"), dates: dates.length ? dates : undefined, onlyNewDates: !!fd.get("onlyNew"), files });
      $("impout").innerHTML = importResult(r); toast(r.errors.length ? "Imported with problems; see below." : "Import done.", !r.errors.length);
    }));
    if ($("legbtn")) $("legbtn").addEventListener("click", run(async () => {
      const m = $("legm").value; if (!m) throw new Error("Pick the member these sessions belong to.");
      const r = await api("import-legacy", { member: m });
      $("legout").innerHTML = `<div class="scroll" style="margin-top:10px"><table><thead><tr><th>Session</th><th>Result</th></tr></thead><tbody>${r.sessions.map((s) => `<tr><td>${fmtDate(s.date)}</td><td>${s.skipped ? esc(s.skipped) : `${s.total} shots`}</td></tr>`).join("")}</tbody></table></div>`;
      toast("Shot Report sessions moved.");
    }));
  }
  const importResult = (r) => `<div class="scroll" style="margin-top:12px"><table><thead><tr><th>Member</th><th>Session</th><th>Added</th><th>Updated</th><th>Total</th></tr></thead><tbody>
    ${[...r.sessions, ...r.unassigned].map((s) => `<tr><td>${esc(s.member || "—")}</td><td>${fmtDate(s.date)}</td><td>${s.skipped ? esc(s.skipped) : s.added}</td><td>${s.updated ?? "—"}</td><td>${s.total ?? "—"}</td></tr>`).join("") || `<tr><td colspan="5">No sessions matched.</td></tr>`}
    </tbody></table>${r.errors.map((x) => `<p class="msg err" style="margin-top:8px">${esc(x)}</p>`).join("")}</div>`;

  // ---------- Team (owner) ----------
  async function team() {
    if (ME.role !== "owner") { location.hash = ""; return; }
    const { users } = await api("users");
    $("view").innerHTML = `
      <section class="panel"><h2>Add or reset an employee login</h2>
        <form class="form" id="uf" autocomplete="off">
          <label>Username<input name="username" autocapitalize="none" required></label>
          <label>Name<input name="name"></label>
          <label>Password (10+ characters)<input name="password" type="password" autocomplete="new-password"></label>
          <div class="actions"><button class="btn" type="submit">Save login</button></div>
        </form><p class="cap">Employees can see members, add members, fix tags, write coach notes and import files. Only the owner manages logins and the one-time Shot Report move.</p></section>
      <div class="panel scroll section"><table><thead><tr><th>Username</th><th>Name</th><th>Status</th><th></th></tr></thead><tbody>
      ${users.map((u) => `<tr><td>${esc(u.username)}</td><td>${esc(u.name)}</td><td>${u.active ? "Active" : "Disabled"}</td><td><button class="btn small plain" data-u="${esc(u.username)}" data-a="${u.active ? 0 : 1}">${u.active ? "Disable" : "Enable"}</button></td></tr>`).join("") || `<tr><td colspan="4">No employee logins yet.</td></tr>`}
      </tbody></table></div>`;
    $("uf").addEventListener("submit", run(async (e) => { e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); if (!fd.password) delete fd.password; await api("users", fd); toast("Login saved."); team(); }));
    $("view").querySelectorAll("[data-u]").forEach((b) => b.addEventListener("click", run(async () => { await api("users", { username: b.dataset.u, active: b.dataset.a === "1" }); toast("Updated."); team(); })));
  }

  boot();
})();
