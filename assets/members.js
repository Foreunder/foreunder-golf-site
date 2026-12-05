(() => {
  const $ = (id) => document.getElementById(id);
  const staffMember = new URLSearchParams(location.search).get("member"); // staff "view as member"
  const api = staffMember
    ? { report: `/api/staff/report?member=${encodeURIComponent(staffMember)}`, pdf: (d) => `/api/staff/report.pdf?member=${encodeURIComponent(staffMember)}&date=${d}` }
    : { report: "/api/member/report", pdf: (d) => `/api/member/report.pdf?date=${d}` };

  async function load() {
    const r = await fetch(api.report, { credentials: "same-origin" });
    if (r.status === 401) { if (staffMember) location.href = "/staff/"; else showLogin(); return; }
    if (!r.ok) { showLogin((await r.json().catch(() => ({}))).error || "Couldn't load your report."); return; }
    show(await r.json());
  }

  function showLogin(err) {
    $("app").classList.add("hidden"); $("login").classList.remove("hidden");
    if (err) { $("lmsg").textContent = err; $("lmsg").classList.remove("hidden"); }
    $("last").focus();
  }

  function show(data) {
    $("login").classList.add("hidden"); $("app").classList.remove("hidden");
    document.title = `${data.player} · ForeUnder Shot Report`;
    if (staffMember) { $("staffview").classList.remove("hidden"); $("logout").classList.add("hidden"); }
    if (!data.rows.length) {
      $("report").classList.add("hidden"); $("nodata").classList.remove("hidden"); $("tabs").classList.add("hidden");
      $("pdf").classList.add("hidden"); $("sess").parentElement.classList.add("hidden");
      $("who").textContent = data.player;
      setCoach(data.memberNote);
      return;
    }
    FUShotReport(data, {
      onRender(date) {
        $("pdf").href = api.pdf(date);
        $("pdf").setAttribute("download", `ForeUnder Shot Report ${date}.pdf`);
        setCoach([data.coach?.[date], data.memberNote].filter(Boolean).join("\n\n"));
      },
    });
  }
  function setCoach(t) { $("coach").classList.toggle("hidden", !t); $("coachtext").textContent = t || ""; }

  $("pin").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4); });
  $("lf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const last = $("last").value.trim(), pin = $("pin").value.trim();
    $("lmsg").classList.add("hidden");
    if (!last || !/^\d{4}$/.test(pin)) { $("lmsg").textContent = "Enter your last name and your 4-digit PIN."; $("lmsg").classList.remove("hidden"); return; }
    $("lbtn").disabled = true;
    try {
      const r = await fetch("/api/member/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ last, pin }), credentials: "same-origin" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { $("lmsg").textContent = j.error || "Sign-in failed."; $("lmsg").classList.remove("hidden"); $("pin").value = ""; $("pin").focus(); return; }
      await load();
    } finally { $("lbtn").disabled = false; }
  });
  $("logout").addEventListener("click", async () => {
    await fetch("/api/member/logout", { method: "POST", credentials: "same-origin" });
    location.reload();
  });
  load();
})();
