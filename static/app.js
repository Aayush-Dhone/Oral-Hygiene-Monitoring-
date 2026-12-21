/* Oral Hygiene Monitor — Frontend Logic
 * Implements the exact parameters, study groups, disease status fields, and
 * Sections A-F from the user's two study documents (children aged 4-8 years).
 */

const state = {
  participants: [],
  activeId: "",
  activeDetail: null,
  summary: null,
  timerSec: 120,
  timerInterval: null,
};

const LIKERT_ITEMS = [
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

const TIMER_STEPS = [
  { min: 90, msg: "Step 1/4 (Upper Outer): Brush the outside surfaces of the upper teeth gently!" },
  { min: 60, msg: "Step 2/4 (Lower Outer): Brush the outside surfaces of the lower teeth in little circles!" },
  { min: 30, msg: "Step 3/4 (Inner Surfaces): Brush the inside surfaces of upper and lower teeth!" },
  { min: 1, msg: "Step 4/4 (Chewing Surfaces): Brush the biting/chewing surfaces and gently clean the tongue!" },
  { min: 0, msg: "Great job! 2 minutes complete — spit out toothpaste and ask an adult to check!" },
];

const TODAY = () => new Date().toISOString().slice(0, 10);

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(msg, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.toggle("error", isError);
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 3200);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function setDefaultDates() {
  document.querySelectorAll('input[type="date"]').forEach((inp) => {
    if (!inp.value) inp.value = TODAY();
  });
}

function buildLikertUI() {
  const container = document.getElementById("likert-container");
  container.innerHTML = LIKERT_ITEMS.map(
    ([name, label]) => `
      <div class="likert-row">
        <span>${esc(label)}</span>
        <div class="likert-scale">
          ${[1, 2, 3, 4, 5]
            .map(
              (n) => `<label><input type="radio" name="${name}" value="${n}" ${n === 3 ? "checked" : ""} /> ${n}</label>`
            )
            .join("")}
        </div>
      </div>
    `
  ).join("");
}

function setupTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
    });
  });
}

function toggleSectionB() {
  const grp = document.getElementById("p-group").value;
  document.getElementById("section-b-block").classList.toggle("hidden", grp !== "Group 2");
}

function formToObject(form) {
  const fd = new FormData(form);
  const obj = {};
  for (const [k, v] of fd.entries()) obj[k] = v;
  form.querySelectorAll('input[type="checkbox"][name]').forEach((cb) => {
    obj[cb.name] = cb.checked;
  });
  return obj;
}

function populateForm(form, data) {
  if (!form || !data) return;
  Object.entries(data).forEach(([k, v]) => {
    if (v === null || v === undefined) return;
    const cb = form.querySelector(`input[type="checkbox"][name="${CSS.escape(k)}"]`);
    if (cb) {
      cb.checked = Boolean(Number(v)) && v !== "false" && v !== "0";
      return;
    }
    const radio = form.querySelector(`input[type="radio"][name="${k}"][value="${CSS.escape(String(v))}"]`);
    if (radio) {
      radio.checked = true;
      return;
    }
    const el = form.elements.namedItem(k);
    if (el && "value" in el) el.value = v;
  });
}

function renderBarChart(containerId, clinicalStats, key, maxScale) {
  const el = document.getElementById(containerId);
  const groups = [
    ["Group 1", "Group 1: Normal Children", ""],
    ["Group 2", "Group 2: Hemolytic Anemia", "g2"],
  ];
  el.innerHTML = groups
    .map(([gKey, title, cls]) => {
      const t0 = clinicalStats?.[gKey]?.["Baseline"]?.[key];
      const t1 = clinicalStats?.[gKey]?.["8-week follow-up"]?.[key];
      const n0 = clinicalStats?.[gKey]?.["Baseline"]?.n ?? 0;
      const n1 = clinicalStats?.[gKey]?.["8-week follow-up"]?.n ?? 0;
      const w0 = t0 !== null && t0 !== undefined ? Math.min(100, (t0 / maxScale) * 100) : 0;
      const w1 = t1 !== null && t1 !== undefined ? Math.min(100, (t1 / maxScale) * 100) : 0;
      return `
        <div>
          <div class="bar-group-title">${esc(title)}</div>
          <div class="bar-row">
            <span>Baseline (n=${n0})</span>
            <div class="bar-track"><div class="bar-fill ${cls}" style="width:${w0}%"></div></div>
            <strong>${t0 !== null && t0 !== undefined ? t0.toFixed(2) : "—"}</strong>
          </div>
          <div class="bar-row">
            <span>8-Week (n=${n1})</span>
            <div class="bar-track"><div class="bar-fill ${cls} t1" style="width:${w1}%"></div></div>
            <strong>${t1 !== null && t1 !== undefined ? t1.toFixed(2) : "—"}</strong>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderDashboard(summary) {
  state.summary = summary;
  const { total, group_1, group_2, disease_breakdown } = summary.counts;
  const target = summary.target_total;
  const perGrp = summary.target_per_group;

  document.getElementById("kpi-total").textContent = `${total} / ${target}`;
  document.getElementById("prog-total").style.width = `${Math.min(100, (total / target) * 100)}%`;

  document.getElementById("kpi-g1").textContent = `${group_1} / ${perGrp}`;
  document.getElementById("prog-g1").style.width = `${Math.min(100, (group_1 / perGrp) * 100)}%`;

  document.getElementById("kpi-g2").textContent = `${group_2} / ${perGrp}`;
  document.getElementById("prog-g2").style.width = `${Math.min(100, (group_2 / perGrp) * 100)}%`;

  const dEntries = Object.entries(disease_breakdown || {});
  document.getElementById("kpi-disease").textContent = dEntries.length
    ? dEntries.map(([k, v]) => `${k}: ${v}`).join(" · ")
    : "Medical Hospital · No entries yet";

  const g1Logs = summary.adherence["Group 1"].logged_days;
  const g2Logs = summary.adherence["Group 2"].logged_days;
  const totalLogs = g1Logs + g2Logs;
  if (totalLogs > 0) {
    const weighted =
      ((summary.adherence["Group 1"].twice_daily_pct || 0) * g1Logs +
        (summary.adherence["Group 2"].twice_daily_pct || 0) * g2Logs) /
      totalLogs;
    document.getElementById("kpi-adherence").textContent = `${weighted.toFixed(1)}%`;
    document.getElementById("kpi-adherence-note").textContent = `${totalLogs} total daily logs recorded (target: 56/child)`;
  } else {
    document.getElementById("kpi-adherence").textContent = "—";
    document.getElementById("kpi-adherence-note").textContent = "Twice-daily brushing across logged days";
  }

  renderBarChart("chart-pi", summary.clinical_stats, "pi_mean", 3.0);
  renderBarChart("chart-ohis", summary.clinical_stats, "ohis_mean", 6.0);

  const tbody = document.getElementById("summary-tbody");
  tbody.innerHTML = ["Group 1", "Group 2"]
    .map((grp) => {
      const label = grp === "Group 1" ? "Group 1: Normal children" : "Group 2: Hemolytic anemia";
      const enrolled = grp === "Group 1" ? group_1 : group_2;
      const b = summary.clinical_stats[grp]["Baseline"];
      const f = summary.clinical_stats[grp]["8-week follow-up"];
      const pStats = summary.paired_stats?.[grp] || {};
      const adh = summary.adherence[grp];
      const fb = summary.feedback_stats[grp];
      const fmtPair = (v0, v1, ps) => {
        const base = `${v0 !== null && v0 !== undefined ? v0.toFixed(2) : "—"} &rarr; ${v1 !== null && v1 !== undefined ? v1.toFixed(2) : "—"}`;
        if (!ps || ps.n_paired === 0 || ps.mean_change === null) return base;
        const sign = ps.mean_change > 0 ? "+" : "";
        const pTxt = ps.p_value !== null ? `, p=${ps.p_value.toFixed(3)}` : "";
        return `${base}<br><small style="color:var(--muted);">&Delta;=${sign}${ps.mean_change.toFixed(2)} (n=${ps.n_paired}${pTxt})</small>`;
      };
      return `
        <tr>
          <td><strong>${esc(label)}</strong></td>
          <td>${enrolled} / ${perGrp}</td>
          <td>${b.n}</td>
          <td>${f.n}</td>
          <td>${fmtPair(b.pi_mean, f.pi_mean, pStats.pi)}</td>
          <td>${fmtPair(b.ohis_mean, f.ohis_mean, pStats.ohis)}</td>
          <td>${adh.twice_daily_pct !== null ? `${adh.twice_daily_pct}% (${adh.logged_days}d)` : "—"}</td>
          <td>${adh.supervised_pct !== null ? `${adh.supervised_pct}%` : "—"}</td>
          <td>${fb.overall_mean_likert !== null ? `${fb.overall_mean_likert} (n=${fb.n})` : "—"}</td>
        </tr>
      `;
    })
    .join("");
}

function renderParticipants() {
  const select = document.getElementById("global-participant");
  const prev = state.activeId;
  select.innerHTML =
    `<option value="">-- Select or enroll a patient --</option>` +
    state.participants
      .map(
        (p) =>
          `<option value="${esc(p.participant_id)}">${esc(p.patient_name || p.participant_id)} (${p.age_years}y ${p.age_months}m) — ${esc(p.study_group)}</option>`
      )
      .join("");
  if (prev && state.participants.some((p) => p.participant_id === prev)) {
    select.value = prev;
  }

  const tbody = document.getElementById("participants-tbody");
  if (!state.participants.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="color:var(--muted);">No participants enrolled yet. Use the form on the left to add Group 1 or Group 2 children.</td></tr>`;
    return;
  }
  tbody.innerHTML = state.participants
    .map((p) => {
      const disease =
        p.study_group === "Group 2"
          ? `${p.anemia_type || "Unspecified"}${p.anemia_type === "Other" && p.anemia_type_other ? ` (${p.anemia_type_other})` : ""}`
          : "Normal child";
      return `
        <tr>
          <td><strong>${esc(p.patient_name || p.participant_id)}</strong></td>
          <td>${esc(p.study_group)}</td>
          <td>${p.age_years}y ${p.age_months}m</td>
          <td>${esc(disease)}</td>
          <td><button type="button" class="btn btn-outline btn-sm" data-select-id="${esc(p.participant_id)}">Open</button></td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("[data-select-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.selectId;
      select.value = id;
      selectParticipant(id, true);
    });
  });
}

function updatePersonalizedTip(detail) {
  const tipEl = document.getElementById("personalized-tip");
  if (!detail) {
    tipEl.textContent = "Select a participant to view tailored educational reminders.";
    return;
  }
  const p = detail.participant;
  const tips = [];
  if (p.study_group === "Group 2") {
    tips.push(
      `Hemolytic anemia (${p.anemia_type || "unspecified"}): keep brushing gentle and regular even around hospital/transfusion days.`
    );
    if (p.care_disrupts_brushing === "Yes" || p.care_disrupts_brushing === "Sometimes") {
      tips.push("Tip: Pack a soft toothbrush for routine hospital visits so night brushing is not missed.");
    }
    if (p.oral_discomfort === "Yes") {
      tips.push("Caregiver reported oral discomfort — remind the family to inform their dentist/physician (this app does not diagnose).");
    }
  } else {
    tips.push("Normal child group: aim for twice-daily supervised brushing for 2 minutes every morning and night.");
  }
  const logs = detail.daily_logs || [];
  const lastLog = logs[0];
  if (lastLog && lastLog.night_brushed === "No") {
    tips.push("Reminder: Night brushing was missed on the most recent log — try setting a bedtime reminder tonight!");
  }
  tipEl.textContent = tips.join(" ");
}

function renderActiveDetail(detail) {
  state.activeDetail = detail;
  const meta = document.getElementById("global-participant-meta");
  if (!detail) {
    meta.textContent = "None selected";
    document.getElementById("daily-logs-tbody").innerHTML = "";
    document.getElementById("clinical-tbody").innerHTML = "";
    document.getElementById("gamify-stars").textContent = "0 Stars · 0d Streak";
    document.getElementById("daily-streak").textContent = "Select a participant to view their 8-week adherence history.";
    updatePersonalizedTip(null);
    return;
  }

  const p = detail.participant;
  const secBInfo = p.study_group === "Group 2" && p.anemia_type ? ` · ${p.anemia_type}` : "";
  meta.textContent = `${p.patient_name || p.participant_id} · ${p.age_years}y ${p.age_months}m · ${p.study_group}${secBInfo}`;

  // Sync registry form
  const regForm = document.getElementById("form-participant");
  populateForm(regForm, p);
  toggleSectionB();

  // Sync daily logs
  const logs = detail.daily_logs || [];
  const bothCount = logs.filter((l) => l.morning_brushed === "Yes" && l.night_brushed === "Yes").length;
  const supCount = logs.filter((l) => l.adult_supervised === "Yes").length;
  const tutCount = logs.filter((l) => l.activity_completed === "Yes").length;
  const stars = logs.reduce(
    (acc, l) => acc + (l.morning_brushed === "Yes" ? 1 : 0) + (l.night_brushed === "Yes" ? 1 : 0) + (l.activity_completed === "Yes" ? 1 : 0),
    0
  );
  let streak = 0;
  for (const l of logs) {
    if (l.morning_brushed === "Yes" && l.night_brushed === "Yes") streak += 1;
    else break;
  }
  document.getElementById("gamify-stars").textContent = `${stars} Stars · ${streak}d Streak · ${tutCount} Tutorials`;
  document.getElementById("daily-streak").textContent = logs.length
    ? `${logs.length} / 56 study days logged · Twice-daily: ${bothCount} days (${Math.round((bothCount / logs.length) * 100)}%) · Adult supervised: ${supCount} days (${Math.round((supCount / logs.length) * 100)}%)`
    : "No daily logs recorded yet for this participant (target: 56 days / 8 weeks).";

  document.getElementById("daily-logs-tbody").innerHTML = logs.length
    ? logs
        .map(
          (l) => `
        <tr>
          <td>${esc(l.log_date)}</td>
          <td>${esc(l.morning_brushed)}</td>
          <td>${esc(l.night_brushed)}</td>
          <td>${esc(l.duration)}</td>
          <td>${esc(l.adult_supervised)}</td>
          <td>${esc(l.activity_completed)}</td>
          <td>${esc(l.difficulty_today)}${l.difficulty_other ? ` (${esc(l.difficulty_other)})` : ""}</td>
          <td>${esc(l.caregiver_note)}</td>
        </tr>
      `
        )
        .join("")
    : `<tr><td colspan="8" style="color:var(--muted);">No logs saved yet.</td></tr>`;

  // Sync KAP form for selected time point
  syncKapForm();

  // Sync Feedback form
  if (detail.post_feedback) {
    populateForm(document.getElementById("form-feedback"), detail.post_feedback);
  } else {
    document.getElementById("form-feedback").reset();
    buildLikertUI();
    setDefaultDates();
  }

  // Sync Clinical table & form
  const clin = detail.clinical_records || [];
  document.getElementById("clinical-tbody").innerHTML = clin.length
    ? clin
        .map(
          (c) => `
        <tr>
          <td>${esc(c.time_point)}</td>
          <td>${esc(c.exam_date)}</td>
          <td>${c.ohis_score !== null && c.ohis_score !== undefined ? Number(c.ohis_score).toFixed(2) : "—"}</td>
          <td>${c.pi_score !== null && c.pi_score !== undefined ? Number(c.pi_score).toFixed(2) : "—"}</td>
          <td>${esc(c.caries_findings || "—")}</td>
          <td>${esc(c.examiner_id)}</td>
        </tr>
      `
        )
        .join("")
    : `<tr><td colspan="6" style="color:var(--muted);">No clinical examinations recorded yet.</td></tr>`;
  syncClinicalForm();

  const upsEl = document.getElementById("admin-uploads-tbody");
  if (upsEl) {
    const ups = detail.uploads || [];
    upsEl.innerHTML = ups.length
      ? ups
          .map(
            (u) => `
          <tr>
            <td>${esc(u.upload_date)}</td>
            <td>${esc(u.category)}</td>
            <td>${esc(u.caption || "—")}</td>
            <td><a href="/uploads/${encodeURIComponent(u.filename)}" target="_blank" rel="noopener">View</a></td>
          </tr>
        `
          )
          .join("")
      : `<tr><td colspan="4" style="color:var(--muted);">No files uploaded by parent yet.</td></tr>`;
  }

  updatePersonalizedTip(detail);
}

function syncKapForm() {
  const tp = document.getElementById("kap-time-point").value;
  const form = document.getElementById("form-kap");
  const rec = (state.activeDetail?.practice_kap || []).find((r) => r.time_point === tp);
  if (rec) {
    populateForm(form, rec);
  } else {
    form.reset();
    document.getElementById("kap-time-point").value = tp;
    setDefaultDates();
  }
}

function syncClinicalForm() {
  const tp = document.getElementById("clin-time-point").value;
  const form = document.getElementById("form-clinical");
  const rec = (state.activeDetail?.clinical_records || []).find((r) => r.time_point === tp);
  if (rec) {
    populateForm(form, rec);
  } else {
    form.reset();
    document.getElementById("clin-time-point").value = tp;
    setDefaultDates();
  }
}

async function selectParticipant(id, announce = false) {
  state.activeId = id;
  if (!id) {
    renderActiveDetail(null);
    return;
  }
  try {
    const detail = await api(`/api/participants/${encodeURIComponent(id)}`);
    renderActiveDetail(detail);
    if (announce) showToast(`Active participant set to ${id}`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function refreshAll() {
  try {
    const [summary, list] = await Promise.all([api("/api/summary"), api("/api/participants")]);
    state.participants = list.participants || [];
    renderDashboard(summary);
    renderParticipants();
    if (state.activeId) {
      const detail = await api(`/api/participants/${encodeURIComponent(state.activeId)}`);
      renderActiveDetail(detail);
    }
  } catch (err) {
    showToast(`Failed to load study data: ${err.message}`, true);
  }
}

function requireActiveId() {
  if (!state.activeId) {
    showToast("Please select or enroll a Participant ID first.", true);
    return null;
  }
  return state.activeId;
}

function updateTimerDisplay() {
  const m = String(Math.floor(state.timerSec / 60)).padStart(2, "0");
  const s = String(state.timerSec % 60).padStart(2, "0");
  document.getElementById("timer-display").textContent = `${m}:${s}`;
  document.getElementById("timer-progress").style.width = `${((120 - state.timerSec) / 120) * 100}%`;
  const step = TIMER_STEPS.find((st) => state.timerSec >= st.min) || TIMER_STEPS[TIMER_STEPS.length - 1];
  document.getElementById("timer-step").textContent = step.msg;
}

function setupTimer() {
  document.getElementById("timer-start").addEventListener("click", () => {
    if (state.timerInterval) return;
    if (state.timerSec === 0) state.timerSec = 120;
    state.timerInterval = setInterval(() => {
      if (state.timerSec > 0) {
        state.timerSec -= 1;
        updateTimerDisplay();
      } else {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
        showToast("2-minute brushing session complete!");
      }
    }, 1000);
  });
  document.getElementById("timer-pause").addEventListener("click", () => {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  });
  document.getElementById("timer-reset").addEventListener("click", () => {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
    state.timerSec = 120;
    updateTimerDisplay();
  });
  updateTimerDisplay();
}

function setupForms() {
  document.getElementById("btn-ai-report")?.addEventListener("click", async () => {
    const box = document.getElementById("ai-report-box");
    const pin = sessionStorage.getItem("oh_admin_pin") || "";
    try {
      const res = await api("/api/admin/ai/report", {
        headers: { "Content-Type": "application/json", "X-Admin-Pin": pin },
      });
      box.textContent = `${res.draft}\n\nAggregate Statistics:\n${JSON.stringify(res.statistics, null, 2)}\n\n(${res.note})`;
      box.classList.remove("hidden");
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("btn-go-enroll")?.addEventListener("click", () => {
    document.querySelector('.tab-btn[data-tab="registry"]')?.click();
    document.querySelector('#form-participant input[name="patient_name"]')?.focus();
  });
  document.getElementById("p-group").addEventListener("change", toggleSectionB);
  document.getElementById("global-participant").addEventListener("change", (e) => selectParticipant(e.target.value));
  document.getElementById("kap-time-point").addEventListener("change", syncKapForm);
  document.getElementById("clin-time-point").addEventListener("change", syncClinicalForm);

  document.getElementById("form-participant").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = formToObject(e.target);
    try {
      const res = await api("/api/participants", { method: "POST", body: JSON.stringify(payload) });
      state.activeId = res.participant_id;
      showToast(`Participant ${res.participant_id} saved.`);
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("form-daily").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pid = requireActiveId();
    if (!pid) return;
    const payload = { ...formToObject(e.target), participant_id: pid };
    try {
      await api("/api/daily-log", { method: "POST", body: JSON.stringify(payload) });
      showToast(`Daily log saved for ${pid} (${payload.log_date}).`);
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("form-kap").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pid = requireActiveId();
    if (!pid) return;
    const payload = { ...formToObject(e.target), participant_id: pid };
    try {
      await api("/api/practice-kap", { method: "POST", body: JSON.stringify(payload) });
      showToast(`Sections A & C saved (${payload.time_point}).`);
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("form-feedback").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pid = requireActiveId();
    if (!pid) return;
    const raw = formToObject(e.target);
    LIKERT_ITEMS.forEach(([k]) => {
      raw[k] = raw[k] ? Number(raw[k]) : null;
    });
    try {
      await api("/api/post-feedback", { method: "POST", body: JSON.stringify({ ...raw, participant_id: pid }) });
      showToast(`Section E feedback saved for ${pid}.`);
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("form-clinical").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pid = requireActiveId();
    if (!pid) return;
    const payload = { ...formToObject(e.target), participant_id: pid };
    try {
      await api("/api/clinical", { method: "POST", body: JSON.stringify(payload) });
      showToast(`Section F clinical exam saved (${payload.time_point}).`);
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

const QUEST_MESSAGES = {
  twice: "Brush twice a day: once in the morning and once right before sleeping, with an adult supervising!",
  fluoride: "Use fluoride toothpaste in a child-appropriate amount — fluoride protects teeth against dental caries.",
  sugar: "Save sweet snacks and sugary drinks for mealtimes rather than snacking between meals.",
  checkup: "Visit the dentist for regular check-ups even when there is no toothache!",
};

function setupGamifiedTutorialAndReminders() {
  const doneSet = new Set();
  const detailEl = document.getElementById("quest-detail");
  document.querySelectorAll(".quest-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.quest;
      btn.classList.add("done");
      doneSet.add(key);
      detailEl.textContent = `${QUEST_MESSAGES[key]} (${doneSet.size}/4 steps viewed)`;
    });
  });

  document.getElementById("complete-tutorial-btn").addEventListener("click", () => {
    const sel = document.querySelector('#form-daily select[name="activity_completed"]');
    if (sel) sel.value = "Yes";
    showToast("Today's tutorial marked Yes in Section D — click Save Daily Entry to record.");
  });

  const mInp = document.getElementById("rem-morning");
  const nInp = document.getElementById("rem-night");
  const statusEl = document.getElementById("rem-status");
  const saved = JSON.parse(localStorage.getItem("oh_reminders") || "null");
  if (saved && saved.enabled) {
    mInp.value = saved.morning;
    nInp.value = saved.night;
    statusEl.textContent = `Active: ${saved.morning} & ${saved.night} (while tab is open)`;
  }

  document.getElementById("rem-save").addEventListener("click", async () => {
    const cfg = { enabled: true, morning: mInp.value || "07:30", night: nInp.value || "21:00" };
    localStorage.setItem("oh_reminders", JSON.stringify(cfg));
    if ("Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission().catch(() => {});
    }
    statusEl.textContent = `Active: ${cfg.morning} & ${cfg.night} (while tab is open)`;
    showToast("Brushing reminders saved on this device.");
  });

  let lastNotified = "";
  setInterval(() => {
    const cfg = JSON.parse(localStorage.getItem("oh_reminders") || "null");
    if (!cfg || !cfg.enabled) return;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const stamp = `${TODAY()}_${hhmm}`;
    if ((hhmm === cfg.morning || hhmm === cfg.night) && lastNotified !== stamp) {
      lastNotified = stamp;
      const msg = hhmm === cfg.morning ? "Morning Brushing Reminder: Time for 2 minutes of supervised brushing!" : "Bedtime Brushing Reminder: Time to brush before sleep!";
      showToast(msg);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Oral Hygiene Monitor", { body: msg });
      }
    }
  }, 30000);
}

function setupAdminLock() {
  const lock = document.getElementById("admin-lock");
  if (!lock) return;
  if (sessionStorage.getItem("oh_admin_ok") === "1") {
    lock.classList.add("hidden");
    return;
  }
  document.getElementById("admin-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pin = document.getElementById("admin-pin-input").value;
    try {
      await api("/api/admin/login", { method: "POST", body: JSON.stringify({ pin }) });
      sessionStorage.setItem("oh_admin_ok", "1");
      sessionStorage.setItem("oh_admin_pin", pin);
      lock.classList.add("hidden");
      showToast("Doctor/Admin portal unlocked.");
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  setupAdminLock();
  buildLikertUI();
  setDefaultDates();
  setupTabs();
  toggleSectionB();
  setupTimer();
  setupGamifiedTutorialAndReminders();
  setupForms();
  refreshAll();
});
