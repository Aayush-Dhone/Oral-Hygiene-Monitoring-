/* Page 5: MobileCheckIn.html — Section D Daily Check-In & Photo Scan */
document.addEventListener("DOMContentLoaded", () => {
  const pid = window.OH.getPid();
  const selects = document.querySelectorAll("select");

  // Save Daily Check-In
  document.querySelectorAll("button").forEach((b) => {
    if ((b.textContent || "").toLowerCase().includes("save daily check-in")) {
      b.dataset.ohWired = "1";
      b.addEventListener("click", async (e) => {
        e.preventDefault();
        if (!pid) { window.OH.showToast("Please sign in first on Start page.", true); return; }
        const sess = selects[0]?.value || "Both";
        const sup = selects[2]?.value || "Parent";
        const morning_brushed = sess.includes("Morning") || sess.includes("Both") ? "Yes" : "No";
        const night_brushed = sess.includes("Evening") || sess.includes("Both") ? "Yes" : "No";
        try {
          await window.OH.api("/api/daily-log", {
            method: "POST",
            body: JSON.stringify({
              participant_id: pid,
              log_date: window.OH.TODAY(),
              morning_brushed,
              night_brushed,
              duration: "1–2 min",
              adult_supervised: sup.toLowerCase().includes("parent") ? "Yes" : "No",
              activity_completed: "Yes",
              difficulty_today: "No",
            }),
          });
          window.OH.showToast("Daily Check-In saved!");
        } catch (err) {
          window.OH.showToast(err.message, true);
        }
      });
    }
  });

  // Photo Scan / File Upload with checkPhoto()
  const fileInp = document.createElement("input");
  fileInp.type = "file";
  fileInp.accept = "image/*,.pdf";
  fileInp.className = "hidden";
  document.body.appendChild(fileInp);

  const uploadZone = Array.from(document.querySelectorAll("button, div")).find((el) => (el.textContent || "").toLowerCase().includes("tap to upload"));
  if (uploadZone) {
    uploadZone.style.cursor = "pointer";
    uploadZone.addEventListener("click", () => fileInp.click());
  }

  fileInp.addEventListener("change", async () => {
    const file = fileInp.files[0];
    if (!file) return;
    if (!pid) { window.OH.showToast("Please sign in first on Start page.", true); return; }
    if (file.type && file.type.startsWith("image/") && typeof checkPhoto === "function") {
      try {
        const chk = await checkPhoto(file);
        if (!chk.ok) { window.OH.showToast(chk.message, true); return; }
      } catch {
        window.OH.showToast("Could not check photo quality.", true);
        return;
      }
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await window.OH.api("/api/uploads", {
          method: "POST",
          body: JSON.stringify({
            participant_id: pid,
            upload_date: window.OH.TODAY(),
            category: "Brushing / Oral Care",
            caption: "Mobile Photo Scan",
            filename: file.name,
            mime_type: file.type || "application/octet-stream",
            data_base64: reader.result,
          }),
        });
        window.OH.showToast("Photo uploaded & verified!");
      } catch (err) {
        window.OH.showToast(err.message, true);
      }
    };
    reader.readAsDataURL(file);
  });
});
