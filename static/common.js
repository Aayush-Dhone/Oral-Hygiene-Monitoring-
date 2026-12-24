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
      el.style.cssText = "position:fixed;left:50%;bottom:84px;transform:translateX(-50%);padding:10px 18px;border-radius:9999px;font-size:13px;font-weight:600;color:#fff;z-index:9999;box-shadow:0 8px 24px rgba(0,0,0,0.2);";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.background = isErr ? "#BA1A1A" : "#0F766E";
    el.style.display = "block";
    clearTimeout(window.OH._t);
    window.OH._t = setTimeout(() => { el.style.display = "none"; }, 3500);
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
      } else if (t.includes("sign up") || t.includes("create child") || t.includes("new here")) {
        el.addEventListener("click", (e) => { e.preventDefault(); go("MobileSignUpDentoraTheme.html"); });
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
