/* Wire MobileHome.html to /api/participants/lookup, 2-min timer, and /api/ai/tips */
document.addEventListener("DOMContentLoaded", async () => {
  const pid = localStorage.getItem("oh_parent_pid") || "";
  const name = localStorage.getItem("oh_parent_name") || "";
  const age = localStorage.getItem("oh_parent_age") || "";

  const nameInp = document.querySelector('input[type="text"]');
  const ageInp = document.querySelector('input[type="number"]');
  if (nameInp && name) nameInp.value = name;
  if (ageInp && age) ageInp.value = age;

  document.querySelectorAll("button").forEach((b) => {
    if ((b.textContent || "").trim().toLowerCase() === "switch") {
      b.addEventListener("click", async (e) => {
        e.preventDefault();
        try {
          const r = await fetch(`/api/participants/lookup?name=${encodeURIComponent(nameInp.value.trim())}&age=${encodeURIComponent(ageInp.value.trim())}`);
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || "Not found");
          localStorage.setItem("oh_parent_pid", d.participant_id);
          localStorage.setItem("oh_parent_name", nameInp.value.trim());
          localStorage.setItem("oh_parent_age", ageInp.value.trim());
          window.location.reload();
        } catch (err) {
          alert(err.message);
        }
      });
    }
  });

  let sec = 120, iv = null;
  const timeEl = Array.from(document.querySelectorAll("*")).find((el) => el.children.length === 0 && /^\d{2}:\d{2}$/.test((el.textContent || "").trim()));
  const startBtn = Array.from(document.querySelectorAll("button")).find((b) => (b.textContent || "").toLowerCase().includes("start timer"));
  if (startBtn && timeEl) {
    const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    startBtn.addEventListener("click", () => {
      if (iv) { clearInterval(iv); iv = null; startBtn.textContent = "Resume Timer"; return; }
      if (sec === 0) sec = 120;
      startBtn.textContent = "Pause Timer";
      iv = setInterval(() => {
        if (sec > 0) { sec--; timeEl.textContent = fmt(sec); }
        else { clearInterval(iv); iv = null; startBtn.textContent = "Start Timer"; }
      }, 1000);
    });
  }

  if (pid) {
    try {
      await fetch(`/api/ai/tips?participant_id=${encodeURIComponent(pid)}`);
    } catch {}
  }
});
