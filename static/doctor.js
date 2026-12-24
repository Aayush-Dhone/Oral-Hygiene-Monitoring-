/* Page 6: MobileDoctorDashboard.html — Doctor / Admin Dashboard */
document.addEventListener("DOMContentLoaded", async () => {
  try {
    const s = await window.OH.api("/api/summary");
    const nums = document.querySelectorAll("p, span, strong, div");
    nums.forEach((el) => {
      if (el.children.length > 0) return;
      const t = (el.textContent || "").trim();
      if (t === "0/58") el.textContent = `${s.counts.total}/58`;
      else if (t === "0/29" && el.previousElementSibling?.textContent?.includes("Group 1")) el.textContent = `${s.counts.group_1}/29`;
      else if (t === "0/29" && el.previousElementSibling?.textContent?.includes("Group 2")) el.textContent = `${s.counts.group_2}/29`;
    });
  } catch {}

  document.querySelectorAll("button, a").forEach((el) => {
    if ((el.textContent || "").toLowerCase().includes("export csv")) {
      el.dataset.ohWired = "1";
      el.addEventListener("click", (e) => {
        e.preventDefault();
        window.location.href = "/api/export?table=participants";
      });
    }
  });
});
