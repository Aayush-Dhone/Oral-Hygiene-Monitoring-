/* Page 4: MobileQuest.html — Oral Care Quest & Reminders */
document.addEventListener("DOMContentLoaded", async () => {
  const pid = window.OH.getPid();
  if (pid) {
    try {
      const detail = await window.OH.api(`/api/participants/${encodeURIComponent(pid)}`);
      const logs = detail.daily_logs || [];
      const stars = logs.reduce((a, l) => a + (l.morning_brushed === "Yes" ? 1 : 0) + (l.night_brushed === "Yes" ? 1 : 0) + (l.activity_completed === "Yes" ? 1 : 0), 0);
      const starEl = Array.from(document.querySelectorAll("*")).find((el) => el.children.length === 0 && /stars/i.test(el.textContent || ""));
      if (starEl) starEl.textContent = `${stars} Stars`;
    } catch {}
  }

  document.querySelectorAll("button").forEach((b) => {
    const t = (b.textContent || "").toLowerCase();
    if (!b.dataset.ohWired && (t.includes("morning") || t.includes("gum") || t.includes("bedtime") || t.includes("rinse"))) {
      b.addEventListener("click", () => {
        b.style.opacity = "0.7";
        window.OH.showToast("Quest step completed! Great job!");
      });
    }
  });
});
