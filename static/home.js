/* Page 3: MobileHome.html — 2-Minute Brushing Timer, AI Chat & Personalized Tips */
document.addEventListener("DOMContentLoaded", async () => {
  const pid = window.OH.getPid();
  const name = localStorage.getItem("oh_parent_name") || "Child";
  const age = localStorage.getItem("oh_parent_age") || "6";

  // Update header/inputs with active child if signed in
  const nameInp = document.querySelector('input[type="text"]');
  const ageInp = document.querySelector('input[type="number"]');
  if (nameInp && pid) nameInp.value = name;
  if (ageInp && pid) ageInp.value = age;

  // Wire Switch button
  document.querySelectorAll("button").forEach((b) => {
    if ((b.textContent || "").trim().toLowerCase() === "switch") {
      b.dataset.ohWired = "1";
      b.addEventListener("click", async (e) => {
        e.preventDefault();
        try {
          const res = await window.OH.api(`/api/participants/lookup?name=${encodeURIComponent(nameInp.value.trim())}&age=${encodeURIComponent(ageInp.value.trim())}`);
          window.OH.setPid(res.participant_id, nameInp.value.trim(), ageInp.value.trim());
          window.OH.showToast("Switched active child!");
        } catch (err) {
          window.OH.showToast(err.message, true);
        }
      });
    }
  });

  // Wire 2-Min Brushing Timer
  let sec = 120, iv = null;
  const timeEl = Array.from(document.querySelectorAll("*")).find((el) => el.children.length === 0 && /^\d{2}:\d{2}$/.test((el.textContent || "").trim()));
  const startBtn = Array.from(document.querySelectorAll("button")).find((b) => (b.textContent || "").toLowerCase().includes("start timer"));
  if (startBtn && timeEl) {
    startBtn.dataset.ohWired = "1";
    const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    startBtn.addEventListener("click", () => {
      if (iv) {
        clearInterval(iv); iv = null;
        startBtn.textContent = "Resume Timer";
        return;
      }
      if (sec === 0) sec = 120;
      startBtn.textContent = "Pause Timer";
      iv = setInterval(() => {
        if (sec > 0) { sec -= 1; timeEl.textContent = fmt(sec); }
        else { clearInterval(iv); iv = null; startBtn.textContent = "Start Timer"; window.OH.showToast("2-minute brushing complete!"); }
      }, 1000);
    });
  }

  // Load Personalized Tips if signed in
  if (pid) {
    try {
      const tips = await window.OH.api(`/api/ai/tips?participant_id=${encodeURIComponent(pid)}`);
      if (tips.tips?.length) window.OH.showToast(tips.tips[0]);
    } catch {}
  }
});
