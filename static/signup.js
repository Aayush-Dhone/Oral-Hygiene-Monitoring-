/* Page 2: signup.html / MobileSignUp.html — New Child Enrollment */
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("signup-form");
  const nameInp = document.querySelector('input[name="patient_name"], input[type="text"]');
  const ageInp = document.querySelector('input[name="age_years"], input[type="number"]');
  const grpSel = document.getElementById("su-group") || document.querySelector("select");
  const secB = document.getElementById("su-sec-b");

  if (nameInp && localStorage.getItem("oh_parent_name")) nameInp.value = localStorage.getItem("oh_parent_name");
  if (ageInp && localStorage.getItem("oh_parent_age")) ageInp.value = localStorage.getItem("oh_parent_age");

  const toggleSecB = () => {
    if (!secB || !grpSel) return;
    secB.classList.toggle("hidden", !grpSel.value.includes("2"));
  };
  if (grpSel) {
    grpSel.addEventListener("change", toggleSecB);
    toggleSecB();
  }

  const submitEnrollment = async () => {
    const patient_name = (nameInp?.value || "").trim();
    const age_years = Number(ageInp?.value || 0);
    const rawGrp = grpSel?.value || "";
    const study_group = rawGrp.includes("2") ? "Group 2" : "Group 1";
    if (!patient_name || age_years < 4 || age_years > 8) {
      window.OH.showToast("Enter Patient Name and Age between 4 and 8 years.", true);
      return;
    }
    const payload = {
      patient_name,
      study_group,
      age_years,
      age_months: 0,
      assessment_date: window.OH.TODAY(),
      respondent: document.querySelector('select[name="respondent"]')?.value || "Mother",
      anemia_type: study_group === "Group 2" ? (document.querySelector('select[name="anemia_type"]')?.value || "") : "",
      hospital_visit_freq: study_group === "Group 2" ? (document.querySelector('select[name="hospital_visit_freq"]')?.value || "") : "",
      smartphone_access: true,
      parent_consent: true,
      no_exclusions: true,
    };
    try {
      const res = await window.OH.api("/api/participants", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      window.OH.setPid(res.participant_id, patient_name, age_years);
      window.OH.showToast("Child enrolled! Opening Home...");
      setTimeout(() => { window.location.href = "/MobileHome.html"; }, 700);
    } catch (err) {
      window.OH.showToast(err.message, true);
    }
  };

  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submitEnrollment();
    });
    return;
  }

  document.querySelectorAll("button, a").forEach((el) => {
    const t = (el.textContent || "").toLowerCase();
    if (t.includes("create") || t.includes("complete") || t.includes("start")) {
      el.dataset.ohWired = "1";
      el.addEventListener("click", (e) => {
        e.preventDefault();
        submitEnrollment();
      });
    }
  });
});
