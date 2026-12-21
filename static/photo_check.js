// Usage: const r = await checkPhoto(file); if (!r.ok) alert(r.message);
// Checks light and blur only. It cannot tell whether teeth are visible.
// Thresholds are starting values: tune them on real photos.
async function checkPhoto(file) {
  const img = await createImageBitmap(file);
  const w = 480, h = Math.max(3, Math.round(img.height * w / img.width));
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  let light = 0;
  for (let i = 0; i < g.length; i++) {
    g[i] = 0.299 * d[4*i] + 0.587 * d[4*i+1] + 0.114 * d[4*i+2];
    light += g[i];
  }
  light /= g.length;
  let sum = 0, sq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, l = g[i-1] + g[i+1] + g[i-w] + g[i+w] - 4 * g[i];
    sum += l; sq += l * l; n++;
  }
  const sharp = sq / n - (sum / n) ** 2;
  const message = light < 60 ? "Photo is too dark. Move to better light."
    : light > 210 ? "Photo is too bright. Avoid direct glare."
    : sharp < 60 ? "Photo is blurry. Hold the phone steady and retake." : "";
  return { ok: !message, message, light, sharp };
}
