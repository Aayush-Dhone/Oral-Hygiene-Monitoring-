/* Oral Hygiene App — Parent & Child Portal */
const pState = { pid: "", timerSec: 120, timerInterval: null };

const P_LIKERT = [
  ["e1_easy_to_use", "1. The application was easy to use."],
  ["e2_reminders_helped", "2. The brushing reminders helped maintain my child's brushing routine."],
  ["e3_improved_awareness", "3. The application improved my awareness of my child's oral hygiene needs."],
  ["e4_tutorials_useful", "4. The educational tutorials were understandable and useful."],
  ["e5_encouraged_child", "5. The application encouraged my child to brush regularly."],
  ["e6_ai_relevant", "6. The AI-based recommendations were understandable and relevant."],
  ["e7_helped_monitor", "7. The application helped me monitor my child's brushing habits."],
  ["e8_child_interest", "8. My child showed greater interest in maintaining oral hygiene."],
  ["e9_would_recommend", "9. I would recommend this application to other parents/caregivers."],
  ["e10_continue_using", "10. I would continue using this application in the future."],
];

const P_TIMER_STEPS = [
  { min: 90, msg: "Step 1/4 (Upper Outer): Brush the outside surfaces of the upper teeth gently!" },
  { min: 60, msg: "Step 2/4 (Lower Outer): Brush the outside surfaces of the lower teeth in little circles!" },
  { min: 30, msg: "Step 3/4 (Inner Surfaces): Brush the inside surfaces of upper and lower teeth!" },
  { min: 1, msg: "Step 4/4 (Chewing Surfaces): Brush the chewing surfaces and gently clean the tongue!" },
  { min: 0, msg: "Great job! 2 minutes complete — spit out toothpaste and ask an adult to check!" },
];

const TODAY = () => new Date().toISOString().slice(0, 10);
function esc(v) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function showToast(msg, isErr = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.toggle("error", isErr);
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 3200);
}
async function api(url, opts = {}) {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
function formToObj(form) {
  const obj = {};
  for (const [k, v] of new FormData(form).entries()) obj[k] = v;
  return obj;
}

async function loadParentProfile(pid) {
  if (!pid) return;
  try {
    const detail = await api(`/api/participants/${encodeURIComponent(pid)}`);
    pState.pid = pid;
    localStorage.setItem("oh_parent_pid", pid);
    const p = detail.participant;
    document.getElementById("parent-profile-badge").textContent = `${p.patient_name || p.participant_id} · ${p.age_years}y ${p.age_months}m · ${p.study_group}`;

    const logs = detail.daily_logs || [];
    const stars = logs.reduce((a, l) => a + (l.morning_brushed === "Yes" ? 1 : 0) + (l.night_brushed === "Yes" ? 1 : 0) + (l.activity_completed === "Yes" ? 1 : 0), 0);
    let streak = 0;
    for (const l of logs) {
      if (l.morning_brushed === "Yes" && l.night_brushed === "Yes") streak += 1;
      else break;
    }
    document.getElementById("p-gamify-stars").textContent = `${stars} Stars · ${streak}d Streak`;

    const ups = detail.uploads || [];
    document.getElementById("p-uploads-tbody").innerHTML = ups.length
      ? ups.map((u) => `<tr><td>${esc(u.upload_date)}</td><td>${esc(u.category)}</td><td>${esc(u.caption || "—")}</td><td><a href="/uploads/${encodeURIComponent(u.filename)}" target="_blank" rel="noopener">View</a></td></tr>`).join("")
      : `<tr><td colspan="4" style="color:var(--muted);">No files uploaded yet.</td></tr>`;

    // Load personalized brushing tips for this child only
    const tipsRes = await api(`/api/ai/tips?participant_id=${encodeURIComponent(pid)}`);
    const tipsEl = document.getElementById("p-ai-tips");
    tipsEl.innerHTML = "";
    (tipsRes.tips || []).forEach((t) => {
      const li = document.createElement("li");
      li.textContent = t;
      tipsEl.appendChild(li);
    });
  } catch (err) {
    showToast(err.message, true);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll('input[type="date"]').forEach((i) => { if (!i.value) i.value = TODAY(); });
  document.getElementById("p-likert-container").innerHTML = P_LIKERT.map(([n, l]) => `
    <div class="likert-row"><span>${esc(l)}</span><div class="likert-scale">
      ${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="${n}" value="${v}" ${v === 3 ? "checked" : ""}/> ${v}</label>`).join("")}
    </div></div>`).join("");

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${btn.dataset.tab}`));
    });
  });

  // Timer
  const updTimer = () => {
    const m = String(Math.floor(pState.timerSec / 60)).padStart(2, "0");
    const s = String(pState.timerSec % 60).padStart(2, "0");
    document.getElementById("p-timer-display").textContent = `${m}:${s}`;
    document.getElementById("p-timer-progress").style.width = `${((120 - pState.timerSec) / 120) * 100}%`;
    document.getElementById("p-timer-step").textContent = (P_TIMER_STEPS.find((x) => pState.timerSec >= x.min) || P_TIMER_STEPS[4]).msg;
  };
  document.getElementById("p-timer-start").addEventListener("click", () => {
    if (pState.timerInterval) return;
    if (pState.timerSec === 0) pState.timerSec = 120;
    pState.timerInterval = setInterval(() => {
      if (pState.timerSec > 0) { pState.timerSec -= 1; updTimer(); }
      else { clearInterval(pState.timerInterval); pState.timerInterval = null; showToast("2-minute brushing complete!"); }
    }, 1000);
  });
  document.getElementById("p-timer-pause").addEventListener("click", () => { clearInterval(pState.timerInterval); pState.timerInterval = null; });
  document.getElementById("p-timer-reset").addEventListener("click", () => { clearInterval(pState.timerInterval); pState.timerInterval = null; pState.timerSec = 120; updTimer(); });
  updTimer();

  // Quests & Reminders
  const qDone = new Set();
  document.querySelectorAll(".quest-card").forEach((b) => b.addEventListener("click", () => {
    b.classList.add("done"); qDone.add(b.dataset.quest);
    document.getElementById("p-quest-detail").textContent = `Completed ${qDone.size}/4 tutorial steps today!`;
  }));
  document.getElementById("p-rem-save").addEventListener("click", async () => {
    const cfg = { enabled: true, morning: document.getElementById("p-rem-morning").value, night: document.getElementById("p-rem-night").value };
    localStorage.setItem("oh_reminders", JSON.stringify(cfg));
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission().catch(() => { });
    document.getElementById("p-rem-status").textContent = `Active: ${cfg.morning} & ${cfg.night}`;
    showToast("Reminders saved on this device.");
  });

  // Toggle Sign In vs New Child Sign Up
  const signinForm = document.getElementById("parent-signin-form");
  const signupForm = document.getElementById("parent-signup-form");
  const btnIn = document.getElementById("btn-mode-signin");
  const btnUp = document.getElementById("btn-mode-signup");
  btnIn.addEventListener("click", () => {
    signinForm.classList.remove("hidden");
    signupForm.classList.add("hidden");
    btnIn.className = "btn btn-primary btn-sm";
    btnUp.className = "btn btn-outline btn-sm";
  });
  btnUp.addEventListener("click", () => {
    signupForm.classList.remove("hidden");
    signinForm.classList.add("hidden");
    btnUp.className = "btn btn-primary btn-sm";
    btnIn.className = "btn btn-outline btn-sm";
  });

  // Sign in by Patient Name + Age
  signinForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("parent-name-input").value.trim();
    const age = document.getElementById("parent-age-input").value.trim();
    try {
      const res = await api(`/api/participants/lookup?name=${encodeURIComponent(name)}&age=${encodeURIComponent(age)}`);
      localStorage.setItem("oh_parent_name", name);
      localStorage.setItem("oh_parent_age", age);
      await loadParentProfile(res.participant_id);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // New Child Sign Up (self-enrollment)
  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = formToObj(e.target);
    e.target.querySelectorAll('input[type="checkbox"][name]').forEach((cb) => {
      payload[cb.name] = cb.checked;
    });
    payload.assessment_date = TODAY();
    payload.age_months = 0;
    try {
      const res = await api("/api/participants", { method: "POST", body: JSON.stringify(payload) });
      localStorage.setItem("oh_parent_name", payload.patient_name);
      localStorage.setItem("oh_parent_age", String(payload.age_years));
      await loadParentProfile(res.participant_id);
      showToast("Child enrolled and signed in!");
      btnIn.click();
    } catch (err) {
      showToast(err.message, true);
    }
  });
  const savedPid = localStorage.getItem("oh_parent_pid");
  if (savedPid) {
    document.getElementById("parent-name-input").value = localStorage.getItem("oh_parent_name") || "";
    document.getElementById("parent-age-input").value = localStorage.getItem("oh_parent_age") || "";
    loadParentProfile(savedPid);
  }

  const needPid = () => { if (!pState.pid) { showToast("Please enter Patient Name and Age first.", true); return false; } return true; };

  document.getElementById("p-chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!needPid()) return;
    const inp = document.getElementById("p-chat-input");
    const ansEl = document.getElementById("p-chat-answer");
    const question = inp.value.trim();
    if (!question) return;
    try {
      const res = await api("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ participant_id: pState.pid, question }),
      });
      ansEl.textContent = res.answer || "Please ask your dentist.";
      ansEl.classList.remove("hidden");
      inp.value = "";
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("p-form-daily").addEventListener("submit", async (e) => {
    e.preventDefault(); if (!needPid()) return;
    try { await api("/api/daily-log", { method: "POST", body: JSON.stringify({ ...formToObj(e.target), participant_id: pState.pid }) }); showToast("Daily log saved!"); loadParentProfile(pState.pid); }
    catch (err) { showToast(err.message, true); }
  });

  document.getElementById("p-form-kap").addEventListener("submit", async (e) => {
    e.preventDefault(); if (!needPid()) return;
    try { await api("/api/practice-kap", { method: "POST", body: JSON.stringify({ ...formToObj(e.target), participant_id: pState.pid }) }); showToast("Sections A & C saved!"); }
    catch (err) { showToast(err.message, true); }
  });

  document.getElementById("p-form-feedback").addEventListener("submit", async (e) => {
    e.preventDefault(); if (!needPid()) return;
    const raw = formToObj(e.target);
    P_LIKERT.forEach(([k]) => { raw[k] = raw[k] ? Number(raw[k]) : null; });
    try { await api("/api/post-feedback", { method: "POST", body: JSON.stringify({ ...raw, participant_id: pState.pid }) }); showToast("Feedback submitted!"); }
    catch (err) { showToast(err.message, true); }
  });

  document.getElementById("p-form-upload").addEventListener("submit", async (e) => {
    e.preventDefault(); if (!needPid()) return;
    const file = document.getElementById("p-upload-file").files[0];
    if (!file) return;
    if (file.type && file.type.startsWith("image/") && typeof checkPhoto === "function") {
      try {
        const check = await checkPhoto(file);
        if (!check.ok) {
          showToast(check.message, true);
          return;
        }
      } catch (err) {
        showToast("Could not check photo quality; please try another image.", true);
        return;
      }
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api("/api/uploads", {
          method: "POST",
          body: JSON.stringify({ ...formToObj(e.target), participant_id: pState.pid, filename: file.name, mime_type: file.type || "application/octet-stream", data_base64: reader.result }),
        });
        showToast("File uploaded!");
        document.getElementById("p-upload-file").value = "";
        loadParentProfile(pState.pid);
      } catch (err) { showToast(err.message, true); }
    };
    reader.readAsDataURL(file);
  });
});
