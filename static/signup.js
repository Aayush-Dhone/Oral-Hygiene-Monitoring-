/* Page 2: MobileSignUp.html — New Child Enrollment */
document.addEventListener("DOMContentLoaded", () => {
  const nameInp = document.querySelector('input[type="text"]');
  const ageInp = document.querySelector('input[type="number"]');
  const grpSel = document.querySelector("select");
  if (nameInp && localStorage.getItem("oh_parent_name")) nameInp.value = localStorage.getItem("oh_parent_name");
  if (ageInp && localStorage.getItem("oh_parent_age")) ageInp.value = localStorage.getItem("oh_parent_age");

  document.querySelectorAll("button, a").forEach((el) => {
    const t = (el.textContent || "").toLowerCase();
    if (t.includes("create") || t.includes("complete") || t.includes("start")) {
      el.dataset.ohWired = "1";
      el.addEventListener("click", async (e) => {
        e.preventDefault();
        const patient_name = (nameInp?.value || "").trim();
        const age_years = Number(ageInp?.value || 0);
        const rawGrp = grpSel?.value || "";
        const study_group = rawGrp.includes("2") ? "Group 2" : "Group 1";
        if (!patient_name || age_years < 4 || age_years > 8) {
          window.OH.showToast("Enter Patient Name and Age between 4 and 8 years.", true);
          return;
        }
        try {
          const res = await window.OH.api("/api/participants", {
            method: "POST",
            body: JSON.stringify({
              patient_name,
              study_group,
              age_years,
              age_months: 0,
              assessment_date: window.OH.TODAY(),
              respondent: "Mother",
              smartphone_access: true,
              parent_consent: true,
              no_exclusions: true,
            }),
          });
          window.OH.setPid(res.participant_id, patient_name, age_years);
          window.OH.showToast("Child enrolled! Opening Home...");
          setTimeout(() => { window.location.href = "/MobileHome.html"; }, 700);
        } catch (err) {
          window.OH.showToast(err.message, true);
        }
      });
    }
  });
});
