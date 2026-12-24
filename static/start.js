/* Page 1: MobileStart.html — Role Entry & Parent Sign-In */
document.addEventListener("DOMContentLoaded", () => {
  const nameInp = document.querySelector('input[placeholder*="Maya"], input[type="text"]');
  const ageInp = document.querySelector('input[type="number"]');
  if (nameInp && localStorage.getItem("oh_parent_name")) nameInp.value = localStorage.getItem("oh_parent_name");
  if (ageInp && localStorage.getItem("oh_parent_age")) ageInp.value = localStorage.getItem("oh_parent_age");

  document.querySelectorAll("a, button").forEach((el) => {
    const t = (el.textContent || "").toLowerCase();
    if (t.includes("start brushing")) {
      el.dataset.ohWired = "1";
      el.addEventListener("click", async (e) => {
        e.preventDefault();
        const name = (nameInp?.value || "").trim();
        const age = (ageInp?.value || "").trim();
        if (!name || !age) {
          window.OH.showToast("Please enter Patient Name and Age (4-8), or tap Sign Up.", true);
          return;
        }
        try {
          const res = await window.OH.api(`/api/participants/lookup?name=${encodeURIComponent(name)}&age=${encodeURIComponent(age)}`);
          window.OH.setPid(res.participant_id, name, age);
          window.location.href = "/MobileHome.html";
        } catch {
          window.OH.showToast("Child not enrolled yet — opening Sign Up...", false);
          localStorage.setItem("oh_parent_name", name);
          localStorage.setItem("oh_parent_age", age);
          setTimeout(() => { window.location.href = "/MobileSignUp.html"; }, 900);
        }
      });
    } else if (t.includes("sign up") || t.includes("create child") || t.includes("new here")) {
      el.dataset.ohWired = "1";
      el.addEventListener("click", (e) => {
        e.preventDefault();
        window.location.href = "/MobileSignUp.html";
      });
    } else if (t.includes("doctor") || t.includes("admin")) {
      el.dataset.ohWired = "1";
      el.addEventListener("click", (e) => {
        e.preventDefault();
        window.location.href = "/MobileDoctorDashboard.html";
      });
    }
  });
});
