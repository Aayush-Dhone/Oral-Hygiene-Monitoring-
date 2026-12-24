/* Shared API, Toast, and Page-Wise Navigation for Oral Hygiene Monitor */
window.OH = {
  TODAY: () => new Date().toISOString().slice(0, 10),
  getPid: () => localStorage.getItem("oh_parent_pid") || "",
  setPid: (pid, name, age) => {
    localStorage.setItem("oh_parent_pid", pid || "");
    if (name !== undefined) localStorage.setItem("oh_parent_name", name || "");
    if (age !== undefined) localStorage.setItem("oh_parent_age", String(age || ""));
  },
  showToast: (msg, isErr = false) => {
    let el = document.getElementById("oh-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "oh-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.className = isErr ? "show err" : "show";
    clearTimeout(window.OH._t);
    window.OH._t = setTimeout(() => { el.className = ""; }, 3200);
  },
  api: async (url, opts = {}) => {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  },
  wireNav: () => {
    const go = (page) => { window.location.href = "/" + page; };
    document.querySelectorAll("a, button").forEach((el) => {
      if (el.dataset.ohWired) return;
      const t = (el.textContent || "").trim().toLowerCase();
      if (el.getAttribute("href") === "#") el.removeAttribute("href");
      if (t === "home" || t === "timer" || t === "parent") {
        el.addEventListener("click", (e) => { e.preventDefault(); go("MobileHome.html"); });
      } else if (t === "quest" || t === "quests") {
        el.addEventListener("click", (e) => { e.preventDefault(); go("MobileQuest.html"); });
      } else if (t === "check-in" || t === "checkin") {
        el.addEventListener("click", (e) => { e.preventDefault(); go("MobileCheckIn.html"); });
      } else if (t === "doctor" || t === "admin") {
        el.addEventListener("click", (e) => { e.preventDefault(); go("MobileDoctorDashboard.html"); });
      } else if (t.includes("switch role") || t === "back") {
        el.addEventListener("click", (e) => { e.preventDefault(); go("MobileStart.html"); });
      }
    });
  },
};

document.addEventListener("DOMContentLoaded", () => {
  window.OH.wireNav();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
});
