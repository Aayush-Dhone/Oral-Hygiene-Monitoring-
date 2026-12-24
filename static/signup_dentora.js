/* Wire MobileSignUpDentoraTheme.html to POST /api/participants */
document.addEventListener("DOMContentLoaded", () => {
  const showMsg = (msg, isErr = false) => {
    let el = document.getElementById("dentora-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "dentora-toast";
      el.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);padding:10px 18px;border-radius:9999px;font-size:13px;font-weight:600;color:#fff;z-index:9999;box-shadow:0 8px 24px rgba(0,0,0,0.2);";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.background = isErr ? "#BA1A1A" : "#0f766e";
    el.style.display = "block";
    clearTimeout(showMsg._t);
    showMsg._t = setTimeout(() => { el.style.display = "none"; }, 3500);
  };

  const nameInp = document.querySelector('input:not([type="number"]):not([type="checkbox"]):not([type="radio"])');
  const ageInp = document.querySelector('input[type="number"]');
  const grpSel = document.querySelector("select");

  document.querySelectorAll("button, a").forEach((el) => {
    const t = (el.textContent || "").toLowerCase();
    if (t.includes("create") || t.includes("complete") || t.includes("start")) {
      el.addEventListener("click", async (e) => {
        e.preventDefault();
        const patient_name = (nameInp ? (nameInp.value || nameInp.placeholder) : "Maya Lin").trim();
        const age_years = ageInp ? Number(ageInp.value || selectedAge) : selectedAge;
        const rawGrp = grpSel?.value || "";
        const study_group = rawGrp.includes("2") ? "Group 2" : "Group 1";
        if (!patient_name || age_years < 4 || age_years > 8) {
          showMsg("Enter Patient Name and Age between 4 and 8 years.", true);
          return;
        }
        try {
          const res = await fetch("/api/participants", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              patient_name,
              study_group,
              age_years,
              age_months: 0,
              assessment_date: new Date().toISOString().slice(0, 10),
              respondent: "Mother",
              smartphone_access: true,
              parent_consent: true,
              no_exclusions: true,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || "Enrollment failed");
          localStorage.setItem("oh_parent_pid", data.participant_id);
          localStorage.setItem("oh_parent_name", patient_name);
          localStorage.setItem("oh_parent_age", String(age_years));
          showMsg(`Enrolled ${patient_name}! Opening Home...`);
          setTimeout(() => { window.location.href = "/MobileHome.html"; }, 700);
        } catch (err) {
          showMsg(err.message, true);
        }
      });
    }
  });
});
