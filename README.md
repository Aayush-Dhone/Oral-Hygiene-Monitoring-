# AI-Based Oral Hygiene Monitor (Pediatric Hemolytic Anemia Study)

A lightweight, installable **Progressive Web App (PWA)** and clinical monitoring dashboard built for the 8-week interventional study evaluating oral hygiene practices among **children aged 4–8 years** with **Hemolytic Anemia** compared to **normal (healthy) children**.

---

## 1. Study Overview

- **Target Population:** Children aged **4–8 years**
  - **Group 1:** Normal / Healthy children (Dental Hospital) — target `n = 29`
  - **Group 2:** Children with Hemolytic Anemia (Thalassemia, Sickle Cell Disease, Other; Medical Hospital) — target `n = 29`
  - **Total Minimum Target:** `58` participants
- **Intervention Duration:** **8 weeks** (`56` days)
- **Clinical Indices (Section F):** Simplified Oral Hygiene Index (**OHI-S**), Plaque Index (**PI**), and Dental Caries Assessment
- **Safety & Scope:** Educational support only. The app does **not** diagnose disease, recommend treatment, or replace dental/medical review.

---

## 2. Two-Portal Architecture

| Portal | URL | Audience | Key Features |
|---|---|---|---|
| **Parent & Child Portal** | `/` | Parents / Caregivers | Sign in with **Patient Name + Age (4–8 yrs)**, 2-minute guided brushing timer, gamified 4-step oral care quest (stars & streak), local brushing reminders, **Daily Check-In (Section D)**, **Photo/File Upload** (max 5 MB), **Practices & KAP (Sections A & C)**, and **8-Week Feedback (Section E)**. Installable on Android & iOS. |
| **Doctor / Admin Portal** | `/admin` | Dentist / Researcher | Protected by **Admin PIN** (default `1234`, set via `ADMIN_PIN`). Includes **Objectives 1–4 Dashboard** (enrollment progress, PI & OHI-S Baseline vs. 8-week charts, paired $\Delta$ and *p*-values), **Enrollment & Section B** (with Inclusion/Exclusion & Consent gate), **Section F Clinical Exam**, **Parent Uploads viewer**, and **CSV Exports**. |

---

## 3. Project Structure

```text
oral-hygiene-monitor-web/
├── server.py                  # Python HTTP server + SQLite database + REST API + CSV export
├── requirements.txt           # Zero external dependencies (Python standard library only)
├── render.yaml                # Render.com deployment config
├── Dockerfile                 # Container config for Railway / Fly.io / Docker
└── static/
    ├── index.html             # Parent & Child Portal (/)
    ├── parent.js              # Parent Portal logic, timer, quests, uploads
    ├── admin.html             # Doctor / Admin Portal (/admin)
    ├── app.js                 # Admin Portal logic, charts, clinical forms
    ├── styles.css             # Clinical-tech responsive UI styling
    ├── manifest.webmanifest   # PWA manifest for mobile installation
    ├── sw.js                  # Service worker for offline shell caching
    └── icon.svg               # App icon
```

---

## 4. Running Locally

```powershell
# Optional: set a custom Doctor/Admin PIN
$env:ADMIN_PIN="your-secret-pin"

# Start the server (binds to 0.0.0.0:8765 by default)
python server.py
```

- **Parent Portal:** `http://127.0.0.1:8765/`
- **Doctor / Admin Portal:** `http://127.0.0.1:8765/admin`

---

## 5. Deploying Online (Render)

1. Push this repository to GitHub.
2. Create a **New Web Service** on **Render.com** connected to your repo.
3. Set `ADMIN_PIN` in **Environment Variables**.
4. *(Recommended for 8-week data)* Attach a **Persistent Disk** mounted at `/app` so `study_data.db` and `uploads/` persist across restarts.
