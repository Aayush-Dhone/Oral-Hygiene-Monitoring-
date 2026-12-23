#!/usr/bin/env python3
"""Local web server & SQLite backend for the AI-Based Oral Hygiene App Study.

Implements the exact parameters, study groups, disease status fields, and
Sections A-F from the user's two study documents (children aged 4-8 years,
Group 1: Normal children vs Group 2: Hemolytic Anemia).
"""

import base64
import csv
import io
import json
import math
import mimetypes
import os
import sqlite3
import time
import uuid
from collections import defaultdict
from contextlib import contextmanager
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import ai_features

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")
STITCH_DIR = os.path.join(BASE_DIR, "stitch_screens")
DB_PATH = os.path.join(BASE_DIR, "study_data.db")
ADMIN_PIN = os.environ.get("ADMIN_PIN", "1234")
CHAT_RATE_LIMIT = 20
CHAT_RATE_WINDOW_SEC = 3600
_CHAT_RATE_LOG: dict[str, list[float]] = defaultdict(list)
os.makedirs(UPLOADS_DIR, exist_ok=True)


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS participants (
                participant_id TEXT PRIMARY KEY,
                patient_name TEXT NOT NULL DEFAULT '',
                study_group TEXT NOT NULL CHECK (study_group IN ('Group 1', 'Group 2')),
                age_years INTEGER NOT NULL CHECK (age_years BETWEEN 4 AND 8),
                age_months INTEGER NOT NULL DEFAULT 0 CHECK (age_months BETWEEN 0 AND 11),
                assessment_date TEXT NOT NULL,
                respondent TEXT NOT NULL,
                relationship_other TEXT DEFAULT '',
                -- Section B (Group 2: Hemolytic Anemia only)
                anemia_type TEXT DEFAULT '',
                anemia_type_other TEXT DEFAULT '',
                diagnosis_duration TEXT DEFAULT '',
                hospital_visit_freq TEXT DEFAULT '',
                hospital_visit_other TEXT DEFAULT '',
                care_disrupts_brushing TEXT DEFAULT '',
                oral_discomfort TEXT DEFAULT '',
                oral_discomfort_details TEXT DEFAULT '',
                smartphone_access INTEGER NOT NULL DEFAULT 1,
                parent_consent INTEGER NOT NULL DEFAULT 1,
                no_exclusions INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS practice_kap_assessments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                participant_id TEXT NOT NULL REFERENCES participants(participant_id) ON DELETE CASCADE,
                time_point TEXT NOT NULL CHECK (time_point IN ('Baseline', '8-week follow-up')),
                assessed_date TEXT NOT NULL,
                -- Section A: Q1-Q10
                a1_brush_freq TEXT,
                a2_brush_duration TEXT,
                a3_who_brushes TEXT,
                a4_adult_supervision TEXT,
                a5_fluoride_toothpaste TEXT,
                a6_sugary_snacks TEXT,
                a7_brush_before_bed TEXT,
                a8_resist_brushing TEXT,
                a9_last_dental_visit TEXT,
                a10_main_difficulty TEXT,
                a10_main_difficulty_other TEXT DEFAULT '',
                -- Section C: Q1-Q6
                c1_twice_daily TEXT,
                c2_fluoride_prevents TEXT,
                c3_adult_supervise TEXT,
                c4_sugar_risk TEXT,
                c5_regular_checkups TEXT,
                c6_parent_confident TEXT,
                updated_at TEXT NOT NULL,
                UNIQUE(participant_id, time_point)
            );

            CREATE TABLE IF NOT EXISTS daily_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                participant_id TEXT NOT NULL REFERENCES participants(participant_id) ON DELETE CASCADE,
                log_date TEXT NOT NULL,
                morning_brushed TEXT NOT NULL CHECK (morning_brushed IN ('Yes', 'No')),
                night_brushed TEXT NOT NULL CHECK (night_brushed IN ('Yes', 'No')),
                duration TEXT NOT NULL,
                adult_supervised TEXT NOT NULL CHECK (adult_supervised IN ('Yes', 'No')),
                activity_completed TEXT NOT NULL,
                difficulty_today TEXT NOT NULL,
                difficulty_other TEXT DEFAULT '',
                caregiver_note TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                UNIQUE(participant_id, log_date)
            );

            CREATE TABLE IF NOT EXISTS post_feedback (
                participant_id TEXT PRIMARY KEY REFERENCES participants(participant_id) ON DELETE CASCADE,
                submitted_date TEXT NOT NULL,
                e1_easy_to_use INTEGER CHECK (e1_easy_to_use BETWEEN 1 AND 5),
                e2_reminders_helped INTEGER CHECK (e2_reminders_helped BETWEEN 1 AND 5),
                e3_improved_awareness INTEGER CHECK (e3_improved_awareness BETWEEN 1 AND 5),
                e4_tutorials_useful INTEGER CHECK (e4_tutorials_useful BETWEEN 1 AND 5),
                e5_encouraged_child INTEGER CHECK (e5_encouraged_child BETWEEN 1 AND 5),
                e6_ai_relevant INTEGER CHECK (e6_ai_relevant BETWEEN 1 AND 5),
                e7_helped_monitor INTEGER CHECK (e7_helped_monitor BETWEEN 1 AND 5),
                e8_child_interest INTEGER CHECK (e8_child_interest BETWEEN 1 AND 5),
                e9_would_recommend INTEGER CHECK (e9_would_recommend BETWEEN 1 AND 5),
                e10_continue_using INTEGER CHECK (e10_continue_using BETWEEN 1 AND 5),
                open_difficulties TEXT DEFAULT '',
                open_improvements TEXT DEFAULT '',
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS clinical_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                participant_id TEXT NOT NULL REFERENCES participants(participant_id) ON DELETE CASCADE,
                time_point TEXT NOT NULL CHECK (time_point IN ('Baseline', '8-week follow-up')),
                exam_date TEXT NOT NULL,
                ohis_score REAL,
                pi_score REAL,
                caries_findings TEXT DEFAULT '',
                examiner_id TEXT NOT NULL,
                clinical_notes TEXT DEFAULT '',
                updated_at TEXT NOT NULL,
                UNIQUE(participant_id, time_point)
            );

            CREATE TABLE IF NOT EXISTS parent_uploads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                participant_id TEXT NOT NULL REFERENCES participants(participant_id) ON DELETE CASCADE,
                upload_date TEXT NOT NULL,
                category TEXT NOT NULL,
                caption TEXT DEFAULT '',
                filename TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        existing_cols = {r[1] for r in conn.execute("PRAGMA table_info(participants)").fetchall()}
        if "patient_name" not in existing_cols:
            conn.execute("ALTER TABLE participants ADD COLUMN patient_name TEXT NOT NULL DEFAULT ''")
        for col in ("smartphone_access", "parent_consent", "no_exclusions"):
            if col not in existing_cols:
                conn.execute(f"ALTER TABLE participants ADD COLUMN {col} INTEGER NOT NULL DEFAULT 1")


def _t_cdf_approx(t_abs: float, df: float) -> float:
    """Two-sided p-value via numerical Simpson integration of Student-t PDF."""
    if df <= 0 or not math.isfinite(t_abs):
        return 1.0
    if t_abs == 0:
        return 1.0
    coef = math.gamma((df + 1.0) / 2.0) / (math.sqrt(df * math.pi) * math.gamma(df / 2.0))
    def pdf(x: float) -> float:
        return coef * ((1.0 + (x * x) / df) ** (-(df + 1.0) / 2.0))
    # Integrate from 0 to t_abs using Simpson's rule (n=200)
    n = 200
    h = t_abs / n
    s = pdf(0.0) + pdf(t_abs)
    for i in range(1, n):
        s += (4.0 if i % 2 == 1 else 2.0) * pdf(i * h)
    half_p = max(0.0, 0.5 - (h / 3.0) * s)
    return min(1.0, 2.0 * half_p)


def _paired_change_stats(records_by_pid: dict, metric: str) -> dict:
    deltas = []
    for tps in records_by_pid.values():
        v0 = tps.get("Baseline", {}).get(metric)
        v1 = tps.get("8-week follow-up", {}).get(metric)
        if v0 is not None and v1 is not None:
            deltas.append(v1 - v0)
    n = len(deltas)
    if n == 0:
        return {"n_paired": 0, "mean_change": None, "sd_change": None, "p_value": None}
    mean_d = sum(deltas) / n
    if n < 2:
        return {"n_paired": 1, "mean_change": round(mean_d, 2), "sd_change": None, "p_value": None}
    var_d = sum((d - mean_d) ** 2 for d in deltas) / (n - 1)
    sd_d = math.sqrt(var_d)
    if sd_d == 0:
        p_val = 1.0 if mean_d == 0 else 0.0
    else:
        t_stat = abs(mean_d) / (sd_d / math.sqrt(n))
        p_val = _t_cdf_approx(t_stat, n - 1)
    return {
        "n_paired": n,
        "mean_change": round(mean_d, 2),
        "sd_change": round(sd_d, 2),
        "p_value": round(p_val, 4),
    }


def compute_dashboard_summary(conn: sqlite3.Connection) -> dict:
    participants = [dict(r) for r in conn.execute("SELECT * FROM participants ORDER BY created_at DESC").fetchall()]
    clinical = [dict(r) for r in conn.execute("SELECT * FROM clinical_records").fetchall()]
    logs = [dict(r) for r in conn.execute("SELECT * FROM daily_logs").fetchall()]
    feedback = [dict(r) for r in conn.execute("SELECT p.study_group, f.* FROM post_feedback f JOIN participants p ON p.participant_id = f.participant_id").fetchall()]

    g1_count = sum(1 for p in participants if p["study_group"] == "Group 1")
    g2_count = sum(1 for p in participants if p["study_group"] == "Group 2")

    disease_counts = {}
    for p in participants:
        if p["study_group"] == "Group 2":
            key = p["anemia_type"] or "Unspecified"
            disease_counts[key] = disease_counts.get(key, 0) + 1

    # Clinical averages + paired within-group change by group
    group_map = {p["participant_id"]: p["study_group"] for p in participants}
    clinical_stats = {}
    paired_stats = {}
    for grp in ("Group 1", "Group 2"):
        clinical_stats[grp] = {}
        by_pid = {}
        for c in clinical:
            if group_map.get(c["participant_id"]) == grp:
                by_pid.setdefault(c["participant_id"], {})[c["time_point"]] = c
        for tp in ("Baseline", "8-week follow-up"):
            rows = [c for c in clinical if group_map.get(c["participant_id"]) == grp and c["time_point"] == tp]
            ohis_vals = [c["ohis_score"] for c in rows if c["ohis_score"] is not None]
            pi_vals = [c["pi_score"] for c in rows if c["pi_score"] is not None]
            clinical_stats[grp][tp] = {
                "n": len(rows),
                "ohis_mean": round(sum(ohis_vals) / len(ohis_vals), 2) if ohis_vals else None,
                "pi_mean": round(sum(pi_vals) / len(pi_vals), 2) if pi_vals else None,
            }
        paired_stats[grp] = {
            "pi": _paired_change_stats(by_pid, "pi_score"),
            "ohis": _paired_change_stats(by_pid, "ohis_score"),
        }

    # Adherence stats
    adherence = {}
    for grp in ("Group 1", "Group 2"):
        grp_pids = [p["participant_id"] for p in participants if p["study_group"] == grp]
        grp_logs = [l for l in logs if l["participant_id"] in grp_pids]
        total_logs = len(grp_logs)
        both_brushed = sum(1 for l in grp_logs if l["morning_brushed"] == "Yes" and l["night_brushed"] == "Yes")
        supervised = sum(1 for l in grp_logs if l["adult_supervised"] == "Yes")
        adherence[grp] = {
            "logged_days": total_logs,
            "twice_daily_pct": round((both_brushed / total_logs) * 100, 1) if total_logs else None,
            "supervised_pct": round((supervised / total_logs) * 100, 1) if total_logs else None,
        }

    # Feedback averages
    fb_stats = {}
    for grp in ("Group 1", "Group 2"):
        rows = [f for f in feedback if f["study_group"] == grp]
        if rows:
            item_keys = [
                "e1_easy_to_use", "e2_reminders_helped", "e3_improved_awareness",
                "e4_tutorials_useful", "e5_encouraged_child", "e6_ai_relevant",
                "e7_helped_monitor", "e8_child_interest", "e9_would_recommend",
                "e10_continue_using",
            ]
            all_vals = [r[k] for r in rows for k in item_keys if r[k] is not None]
            fb_stats[grp] = {
                "n": len(rows),
                "overall_mean_likert": round(sum(all_vals) / len(all_vals), 2) if all_vals else None,
            }
        else:
            fb_stats[grp] = {"n": 0, "overall_mean_likert": None}

    return {
        "target_per_group": 29,
        "target_total": 58,
        "study_weeks": 8,
        "counts": {
            "total": len(participants),
            "group_1": g1_count,
            "group_2": g2_count,
            "disease_breakdown": disease_counts,
        },
        "clinical_stats": clinical_stats,
        "paired_stats": paired_stats,
        "adherence": adherence,
        "feedback_stats": fb_stats,
    }


def export_csv(conn: sqlite3.Connection, table_name: str) -> str:
    allowed = {
        "participants": "SELECT * FROM participants ORDER BY created_at",
        "practice_kap": "SELECT * FROM practice_kap_assessments ORDER BY participant_id, time_point",
        "daily_logs": "SELECT * FROM daily_logs ORDER BY participant_id, log_date",
        "post_feedback": "SELECT * FROM post_feedback ORDER BY participant_id",
        "clinical_records": "SELECT * FROM clinical_records ORDER BY participant_id, time_point",
    }
    if table_name not in allowed:
        raise ValueError("Invalid table export requested")
    rows = conn.execute(allowed[table_name]).fetchall()
    output = io.StringIO()
    if rows:
        writer = csv.DictWriter(output, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        for r in rows:
            writer.writerow(dict(r))
    return output.getvalue()


class StudyHandler(BaseHTTPRequestHandler):
    def _send_json(self, payload: object, status: int = 200) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def log_message(self, format: str, *args: object) -> None:
        pass

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/admin/ai/report":
            pin = self.headers.get("X-Admin-Pin", "").strip()
            if pin != ADMIN_PIN:
                return self._send_json({"error": "Invalid or missing Admin PIN"}, 401)
            with get_conn() as conn:
                parts = conn.execute("SELECT participant_id, study_group FROM participants").fetchall()
                clin = conn.execute(
                    "SELECT participant_id, time_point, pi_score, ohis_score FROM clinical_records"
                ).fetchall()
            clin_map: dict[str, dict[str, dict]] = {}
            for c in clin:
                clin_map.setdefault(c["participant_id"], {})[c["time_point"]] = {
                    "pi": c["pi_score"],
                    "ohis": c["ohis_score"],
                }
            rows = []
            for p in parts:
                rec = clin_map.get(p["participant_id"], {})
                b = rec.get("Baseline", {})
                f = rec.get("8-week follow-up", {})
                rows.append({
                    "group": p["study_group"],
                    "pi_0": b.get("pi"),
                    "pi_8": f.get("pi"),
                    "ohis_0": b.get("ohis"),
                    "ohis_8": f.get("ohis"),
                })
            return self._send_json(ai_features.report(rows))

        if path == "/api/summary":
            with get_conn() as conn:
                return self._send_json(compute_dashboard_summary(conn))

        if path == "/api/participants":
            with get_conn() as conn:
                rows = [dict(r) for r in conn.execute("SELECT * FROM participants ORDER BY created_at DESC").fetchall()]
            return self._send_json({"participants": rows})

        if path == "/api/ai/tips":
            qs = parse_qs(parsed.query)
            pid = (qs.get("participant_id") or [""])[0].strip()
            if not pid:
                return self._send_json({"error": "Parent sign-in required"}, 401)
            with get_conn() as conn:
                exists = conn.execute("SELECT 1 FROM participants WHERE participant_id = ?", (pid,)).fetchone()
                if not exists:
                    return self._send_json({"error": "Signed-in participant not found"}, 401)
                rows = conn.execute(
                    "SELECT log_date, morning_brushed, night_brushed FROM daily_logs WHERE participant_id = ?",
                    (pid,),
                ).fetchall()
            checkins = [
                {
                    "date": r["log_date"],
                    "morning": r["morning_brushed"] == "Yes",
                    "night": r["night_brushed"] == "Yes",
                }
                for r in rows
            ]
            return self._send_json({"tips": ai_features.recommend(checkins)})

        if path == "/api/participants/lookup":
            qs = parse_qs(parsed.query)
            name = (qs.get("name") or [""])[0].strip()
            age_raw = (qs.get("age") or [""])[0].strip()
            if not name:
                return self._send_json({"error": "Patient Name is required"}, 400)
            with get_conn() as conn:
                if age_raw.isdigit():
                    p = conn.execute(
                        "SELECT participant_id FROM participants WHERE LOWER(TRIM(patient_name)) = LOWER(?) AND age_years = ? LIMIT 1",
                        (name, int(age_raw)),
                    ).fetchone()
                else:
                    p = conn.execute(
                        "SELECT participant_id FROM participants WHERE LOWER(TRIM(patient_name)) = LOWER(?) LIMIT 1",
                        (name,),
                    ).fetchone()
            if not p:
                return self._send_json({"error": "No enrolled child found with that Patient Name and Age. Please ask your doctor to enroll first."}, 404)
            return self._send_json({"participant_id": p["participant_id"]})

        if path.startswith("/api/participants/"):
            pid = path.split("/api/participants/", 1)[1].strip("/")
            with get_conn() as conn:
                p = conn.execute("SELECT * FROM participants WHERE participant_id = ?", (pid,)).fetchone()
                if not p:
                    return self._send_json({"error": "Participant not found"}, 404)
                pk = [dict(r) for r in conn.execute("SELECT * FROM practice_kap_assessments WHERE participant_id = ?", (pid,)).fetchall()]
                logs = [dict(r) for r in conn.execute("SELECT * FROM daily_logs WHERE participant_id = ? ORDER BY log_date DESC", (pid,)).fetchall()]
                fb = conn.execute("SELECT * FROM post_feedback WHERE participant_id = ?", (pid,)).fetchone()
                clin = [dict(r) for r in conn.execute("SELECT * FROM clinical_records WHERE participant_id = ?", (pid,)).fetchall()]
                ups = [dict(r) for r in conn.execute("SELECT * FROM parent_uploads WHERE participant_id = ? ORDER BY created_at DESC", (pid,)).fetchall()]
            return self._send_json({
                "participant": dict(p),
                "practice_kap": pk,
                "daily_logs": logs,
                "post_feedback": dict(fb) if fb else None,
                "clinical_records": clin,
                "uploads": ups,
            })

        if path == "/api/export":
            qs = parse_qs(parsed.query)
            table = (qs.get("table") or ["participants"])[0]
            try:
                with get_conn() as conn:
                    csv_data = export_csv(conn, table)
            except ValueError as exc:
                return self._send_json({"error": str(exc)}, 400)
            encoded = csv_data.encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/csv; charset=utf-8")
            self.send_header("Content-Disposition", f'attachment; filename="{table}.csv"')
            self.send_header("Content-Length", str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)
            return

        if path.startswith("/stitch/"):
            fname = os.path.basename(path.split("/stitch/", 1)[1]) or "MobileStart.html"
            safe_st = os.path.normpath(os.path.join(STITCH_DIR, fname))
            if not safe_st.startswith(STITCH_DIR) or not os.path.isfile(safe_st):
                self.send_error(HTTPStatus.NOT_FOUND, "Not Found")
                return
            with open(safe_st, "r", encoding="utf-8", errors="replace") as fh:
                html_text = fh.read()
            theme_head = """
<script>
window.tailwind = window.tailwind || {};
window.tailwind.config = {
  theme: {
    extend: {
      colors: {
        "light-background": "#F1E9F5",
        "light-on-background": "#060608",
        "light-surface": "#F1E9F5",
        "light-surface-container-lowest": "#FFFFFF",
        "light-surface-container-low": "#F6EEFD",
        "light-surface-container": "#E9DDFF",
        "light-surface-container-high": "#E5E1EC",
        "light-on-surface": "#060608",
        "light-on-surface-variant": "#54525B",
        "light-primary": "#6850A2",
        "light-on-primary": "#FFFFFF",
        "light-primary-container": "#E9DDFF",
        "light-on-primary-container": "#23005C",
        "light-secondary": "#A13760",
        "light-on-secondary": "#FFFFFF",
        "light-secondary-container": "#FFDADB",
        "light-on-secondary-container": "#380B12",
        "light-tertiary": "#060608",
        "light-on-tertiary": "#FFFFFF",
        "light-outline": "#7A7582",
        "light-outline-variant": "#E5E1EC",
        "light-success": "#006E2D",
        "light-success-container": "#C5FFC8",
        "light-error": "#BA1A1A"
      },
      fontFamily: {
        sans: ["Instrument Sans", "system-ui", "sans-serif"],
        display: ["Alatsi", "Instrument Sans", "sans-serif"]
      }
    }
  }
};
</script>
<style>
  body { background: radial-gradient(circle at top, #1E1B2E 0%, #0B0B12 65%, #060608 100%) !important; color: #F8FAFC !important; }
  .bg-light-background { background: transparent !important; }
  .bg-light-surface-container-lowest { background: rgba(24, 24, 36, 0.85) !important; backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border-color: rgba(255, 255, 255, 0.12) !important; box-shadow: 0 14px 34px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.12); }
  .bg-light-surface-container-low { background: rgba(34, 33, 50, 0.85) !important; border-color: rgba(255, 255, 255, 0.1) !important; }
  .bg-light-surface-container { background: rgba(46, 44, 68, 0.85) !important; }
  .bg-light-surface-container-high { background: #2B293D !important; }
  .bg-light-primary { background: linear-gradient(135deg, #8B6FD6 0%, #5B4394 100%) !important; box-shadow: 0 6px 20px rgba(139, 111, 214, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.25); }
  .bg-light-primary-container { background: rgba(104, 80, 162, 0.35) !important; }
  .bg-light-secondary { background: linear-gradient(135deg, #D95B8A 0%, #9E2E58 100%) !important; }
  .bg-light-secondary-container { background: rgba(199, 85, 126, 0.25) !important; }
  .bg-light-tertiary { background: linear-gradient(145deg, #2B2B3B 0%, #111118 100%) !important; border: 1px solid rgba(255, 255, 255, 0.15) !important; box-shadow: 0 16px 36px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.2); }
  .bg-light-success-container { background: rgba(0, 110, 45, 0.35) !important; }
  .text-light-on-primary, .text-light-on-secondary, .text-light-on-tertiary { color: #FFFFFF !important; }
  .text-light-on-primary-container { color: #E9DDFF !important; }
  .text-light-on-secondary-container { color: #FFDADB !important; }
  .text-light-on-surface, .text-light-on-background { color: #F8FAFC !important; }
  .text-light-on-surface-variant { color: #B8B5C4 !important; }
  .text-light-primary { color: #C9B6FF !important; }
  .text-light-secondary { color: #FF9EBA !important; }
  .border-light-outline-variant { border-color: rgba(255, 255, 255, 0.14) !important; }
  input, select, textarea { background: rgba(15, 15, 24, 0.85) !important; color: #F8FAFC !important; border-color: rgba(255, 255, 255, 0.18) !important; }
</style>
"""
            if "<head>" in html_text:
                html_text = html_text.replace("<head>", "<head>" + theme_head, 1)
            nav_script = """
<script>
document.addEventListener("DOMContentLoaded", () => {
  const go = (page) => { window.location.href = "/stitch/" + page; };
  document.querySelectorAll("a, button").forEach((el) => {
    const t = (el.textContent || "").toLowerCase();
    if (el.getAttribute("href") === "#") el.removeAttribute("href");
    el.addEventListener("click", (e) => {
      if (t.includes("start brushing") || t.includes("sign up") || t.includes("new child") || t.includes("register")) { e.preventDefault(); go("MobileSignUp.html"); }
      else if (t.includes("doctor") || t.includes("admin")) { e.preventDefault(); go("MobileDoctorDashboard.html"); }
      else if (t.includes("quest") || t.includes("reminder")) { e.preventDefault(); go("MobileQuest.html"); }
      else if (t.includes("check-in") || t.includes("checkin") || t.includes("scan") || t.includes("upload")) { e.preventDefault(); go("MobileCheckIn.html"); }
      else if (t.includes("complete") || t.includes("create") || t.includes("home") || t.includes("timer")) { e.preventDefault(); go("MobileHome.html"); }
      else if (t.includes("switch role") || t.includes("back")) { e.preventDefault(); go("MobileStart.html"); }
    });
  });
});
</script>
"""
            if "</body>" in html_text:
                html_text = html_text.replace("</body>", nav_script + "</body>", 1)
            else:
                html_text += nav_script
            content = html_text.encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            self.wfile.write(content)
            return

        if path.startswith("/uploads/"):
            fname = os.path.basename(path.split("/uploads/", 1)[1])
            safe_up = os.path.normpath(os.path.join(UPLOADS_DIR, fname))
            if not safe_up.startswith(UPLOADS_DIR) or not os.path.isfile(safe_up):
                self.send_error(HTTPStatus.NOT_FOUND, "Not Found")
                return
            mime, _ = mimetypes.guess_type(safe_up)
            with open(safe_up, "rb") as fh:
                content = fh.read()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", mime or "application/octet-stream")
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            self.wfile.write(content)
            return

        if path == "/":
            self.send_response(HTTPStatus.FOUND)
            self.send_header("Location", "/stitch/MobileStart.html")
            self.end_headers()
            return

        # Serve static files
        rel_path = "index.html" if path == "/parent" else ("admin.html" if path == "/admin" else path.lstrip("/"))
        safe_path = os.path.normpath(os.path.join(STATIC_DIR, rel_path))
        if not safe_path.startswith(STATIC_DIR) or not os.path.isfile(safe_path):
            self.send_error(HTTPStatus.NOT_FOUND, "Not Found")
            return
        mime, _ = mimetypes.guess_type(safe_path)
        with open(safe_path, "rb") as fh:
            content = fh.read()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{mime or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self) -> None:
        try:
            data = self._read_json()
        except Exception:
            return self._send_json({"error": "Invalid JSON"}, 400)

        now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")

        if self.path == "/api/participants":
            patient_name = str(data.get("patient_name", "")).strip()
            pid = str(data.get("participant_id", "")).strip()
            grp = data.get("study_group")
            try:
                age_y = int(data.get("age_years"))
                age_m = int(data.get("age_months", 0))
            except (TypeError, ValueError):
                return self._send_json({"error": "Age must be numeric (4-8 years)."}, 400)
            if not pid and patient_name:
                slug = "".join(ch for ch in patient_name.upper() if ch.isalnum())[:6] or "PT"
                prefix = "G1" if grp == "Group 1" else "G2"
                pid = f"{prefix}-{slug}-{uuid.uuid4().hex[:4].upper()}"
            if not patient_name:
                patient_name = pid
            if not pid or grp not in ("Group 1", "Group 2"):
                return self._send_json({"error": "Patient Name and Study Group (Group 1 or Group 2) are required."}, 400)
            if not (4 <= age_y <= 8):
                return self._send_json({"error": "Inclusion criteria require child age between 4 and 8 years."}, 400)
            smartphone_ok = 1 if data.get("smartphone_access") in (True, "true", "1", 1, "on") else 0
            consent_ok = 1 if data.get("parent_consent") in (True, "true", "1", 1, "on") else 0
            no_excl_ok = 1 if data.get("no_exclusions") in (True, "true", "1", 1, "on") else 0
            if not (smartphone_ok and consent_ok and no_excl_ok):
                return self._send_json(
                    {"error": "Participant must meet inclusion criteria (smartphone access, parent/guardian consent, and no exclusion criteria)."},
                    400,
                )

            with get_conn() as conn:
                conn.execute(
                    """
                    INSERT INTO participants (
                        participant_id, patient_name, study_group, age_years, age_months, assessment_date,
                        respondent, relationship_other, anemia_type, anemia_type_other,
                        diagnosis_duration, hospital_visit_freq, hospital_visit_other,
                        care_disrupts_brushing, oral_discomfort, oral_discomfort_details,
                        smartphone_access, parent_consent, no_exclusions, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(participant_id) DO UPDATE SET
                        patient_name=excluded.patient_name,
                        study_group=excluded.study_group,
                        age_years=excluded.age_years,
                        age_months=excluded.age_months,
                        assessment_date=excluded.assessment_date,
                        respondent=excluded.respondent,
                        relationship_other=excluded.relationship_other,
                        anemia_type=excluded.anemia_type,
                        anemia_type_other=excluded.anemia_type_other,
                        diagnosis_duration=excluded.diagnosis_duration,
                        hospital_visit_freq=excluded.hospital_visit_freq,
                        hospital_visit_other=excluded.hospital_visit_other,
                        care_disrupts_brushing=excluded.care_disrupts_brushing,
                        oral_discomfort=excluded.oral_discomfort,
                        oral_discomfort_details=excluded.oral_discomfort_details,
                        smartphone_access=excluded.smartphone_access,
                        parent_consent=excluded.parent_consent,
                        no_exclusions=excluded.no_exclusions
                    """,
                    (
                        pid, patient_name, grp, age_y, age_m, data.get("assessment_date", now[:10]),
                        data.get("respondent", ""), data.get("relationship_other", ""),
                        data.get("anemia_type", ""), data.get("anemia_type_other", ""),
                        data.get("diagnosis_duration", ""), data.get("hospital_visit_freq", ""),
                        data.get("hospital_visit_other", ""), data.get("care_disrupts_brushing", ""),
                        data.get("oral_discomfort", ""), data.get("oral_discomfort_details", ""),
                        smartphone_ok, consent_ok, no_excl_ok, now,
                    ),
                )
            return self._send_json({"ok": True, "participant_id": pid}, 201)

        if self.path == "/api/practice-kap":
            pid = str(data.get("participant_id", "")).strip()
            tp = data.get("time_point")
            if not pid or tp not in ("Baseline", "8-week follow-up"):
                return self._send_json({"error": "participant_id and valid time_point required"}, 400)
            with get_conn() as conn:
                conn.execute(
                    """
                    INSERT INTO practice_kap_assessments (
                        participant_id, time_point, assessed_date,
                        a1_brush_freq, a2_brush_duration, a3_who_brushes, a4_adult_supervision,
                        a5_fluoride_toothpaste, a6_sugary_snacks, a7_brush_before_bed,
                        a8_resist_brushing, a9_last_dental_visit, a10_main_difficulty, a10_main_difficulty_other,
                        c1_twice_daily, c2_fluoride_prevents, c3_adult_supervise,
                        c4_sugar_risk, c5_regular_checkups, c6_parent_confident, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(participant_id, time_point) DO UPDATE SET
                        assessed_date=excluded.assessed_date,
                        a1_brush_freq=excluded.a1_brush_freq,
                        a2_brush_duration=excluded.a2_brush_duration,
                        a3_who_brushes=excluded.a3_who_brushes,
                        a4_adult_supervision=excluded.a4_adult_supervision,
                        a5_fluoride_toothpaste=excluded.a5_fluoride_toothpaste,
                        a6_sugary_snacks=excluded.a6_sugary_snacks,
                        a7_brush_before_bed=excluded.a7_brush_before_bed,
                        a8_resist_brushing=excluded.a8_resist_brushing,
                        a9_last_dental_visit=excluded.a9_last_dental_visit,
                        a10_main_difficulty=excluded.a10_main_difficulty,
                        a10_main_difficulty_other=excluded.a10_main_difficulty_other,
                        c1_twice_daily=excluded.c1_twice_daily,
                        c2_fluoride_prevents=excluded.c2_fluoride_prevents,
                        c3_adult_supervise=excluded.c3_adult_supervise,
                        c4_sugar_risk=excluded.c4_sugar_risk,
                        c5_regular_checkups=excluded.c5_regular_checkups,
                        c6_parent_confident=excluded.c6_parent_confident,
                        updated_at=excluded.updated_at
                    """,
                    (
                        pid, tp, data.get("assessed_date", now[:10]),
                        data.get("a1_brush_freq"), data.get("a2_brush_duration"),
                        data.get("a3_who_brushes"), data.get("a4_adult_supervision"),
                        data.get("a5_fluoride_toothpaste"), data.get("a6_sugary_snacks"),
                        data.get("a7_brush_before_bed"), data.get("a8_resist_brushing"),
                        data.get("a9_last_dental_visit"), data.get("a10_main_difficulty"),
                        data.get("a10_main_difficulty_other", ""),
                        data.get("c1_twice_daily"), data.get("c2_fluoride_prevents"),
                        data.get("c3_adult_supervise"), data.get("c4_sugar_risk"),
                        data.get("c5_regular_checkups"), data.get("c6_parent_confident"),
                        now,
                    ),
                )
            return self._send_json({"ok": True}, 201)

        if self.path == "/api/daily-log":
            pid = str(data.get("participant_id", "")).strip()
            log_date = data.get("log_date", now[:10])
            if not pid:
                return self._send_json({"error": "participant_id required"}, 400)
            with get_conn() as conn:
                conn.execute(
                    """
                    INSERT INTO daily_logs (
                        participant_id, log_date, morning_brushed, night_brushed,
                        duration, adult_supervised, activity_completed,
                        difficulty_today, difficulty_other, caregiver_note, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(participant_id, log_date) DO UPDATE SET
                        morning_brushed=excluded.morning_brushed,
                        night_brushed=excluded.night_brushed,
                        duration=excluded.duration,
                        adult_supervised=excluded.adult_supervised,
                        activity_completed=excluded.activity_completed,
                        difficulty_today=excluded.difficulty_today,
                        difficulty_other=excluded.difficulty_other,
                        caregiver_note=excluded.caregiver_note
                    """,
                    (
                        pid, log_date, data.get("morning_brushed"), data.get("night_brushed"),
                        data.get("duration"), data.get("adult_supervised"),
                        data.get("activity_completed"), data.get("difficulty_today"),
                        data.get("difficulty_other", ""), data.get("caregiver_note", ""), now,
                    ),
                )
            return self._send_json({"ok": True}, 201)

        if self.path == "/api/post-feedback":
            pid = str(data.get("participant_id", "")).strip()
            if not pid:
                return self._send_json({"error": "participant_id required"}, 400)
            with get_conn() as conn:
                conn.execute(
                    """
                    INSERT INTO post_feedback (
                        participant_id, submitted_date,
                        e1_easy_to_use, e2_reminders_helped, e3_improved_awareness,
                        e4_tutorials_useful, e5_encouraged_child, e6_ai_relevant,
                        e7_helped_monitor, e8_child_interest, e9_would_recommend,
                        e10_continue_using, open_difficulties, open_improvements, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(participant_id) DO UPDATE SET
                        submitted_date=excluded.submitted_date,
                        e1_easy_to_use=excluded.e1_easy_to_use,
                        e2_reminders_helped=excluded.e2_reminders_helped,
                        e3_improved_awareness=excluded.e3_improved_awareness,
                        e4_tutorials_useful=excluded.e4_tutorials_useful,
                        e5_encouraged_child=excluded.e5_encouraged_child,
                        e6_ai_relevant=excluded.e6_ai_relevant,
                        e7_helped_monitor=excluded.e7_helped_monitor,
                        e8_child_interest=excluded.e8_child_interest,
                        e9_would_recommend=excluded.e9_would_recommend,
                        e10_continue_using=excluded.e10_continue_using,
                        open_difficulties=excluded.open_difficulties,
                        open_improvements=excluded.open_improvements,
                        updated_at=excluded.updated_at
                    """,
                    (
                        pid, data.get("submitted_date", now[:10]),
                        data.get("e1_easy_to_use"), data.get("e2_reminders_helped"),
                        data.get("e3_improved_awareness"), data.get("e4_tutorials_useful"),
                        data.get("e5_encouraged_child"), data.get("e6_ai_relevant"),
                        data.get("e7_helped_monitor"), data.get("e8_child_interest"),
                        data.get("e9_would_recommend"), data.get("e10_continue_using"),
                        data.get("open_difficulties", ""), data.get("open_improvements", ""), now,
                    ),
                )
            return self._send_json({"ok": True}, 201)

        if self.path == "/api/clinical":
            pid = str(data.get("participant_id", "")).strip()
            tp = data.get("time_point")
            if not pid or tp not in ("Baseline", "8-week follow-up"):
                return self._send_json({"error": "participant_id and valid time_point required"}, 400)
            ohis = data.get("ohis_score")
            pi = data.get("pi_score")
            with get_conn() as conn:
                conn.execute(
                    """
                    INSERT INTO clinical_records (
                        participant_id, time_point, exam_date, ohis_score, pi_score,
                        caries_findings, examiner_id, clinical_notes, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(participant_id, time_point) DO UPDATE SET
                        exam_date=excluded.exam_date,
                        ohis_score=excluded.ohis_score,
                        pi_score=excluded.pi_score,
                        caries_findings=excluded.caries_findings,
                        examiner_id=excluded.examiner_id,
                        clinical_notes=excluded.clinical_notes,
                        updated_at=excluded.updated_at
                    """,
                    (
                        pid, tp, data.get("exam_date", now[:10]),
                        float(ohis) if ohis not in (None, "") else None,
                        float(pi) if pi not in (None, "") else None,
                        data.get("caries_findings", ""), data.get("examiner_id", ""),
                        data.get("clinical_notes", ""), now,
                    ),
                )
            return self._send_json({"ok": True}, 201)

        if self.path == "/api/admin/login":
            pin = str(data.get("pin", "")).strip()
            if pin == ADMIN_PIN:
                return self._send_json({"ok": True})
            return self._send_json({"error": "Invalid Doctor/Admin PIN"}, 401)

        if self.path == "/api/uploads":
            pid = str(data.get("participant_id", "")).strip()
            b64 = data.get("data_base64", "")
            orig_name = str(data.get("filename", "upload.bin"))
            mime = str(data.get("mime_type", "application/octet-stream"))
            category = str(data.get("category", "Brushing / Oral Care"))
            caption = str(data.get("caption", ""))
            if not pid or not b64:
                return self._send_json({"error": "participant_id and file data are required"}, 400)
            if "," in b64:
                b64 = b64.split(",", 1)[1]
            try:
                raw_bytes = base64.b64decode(b64)
            except Exception:
                return self._send_json({"error": "Invalid base64 file data"}, 400)
            if len(raw_bytes) > 5 * 1024 * 1024:
                return self._send_json({"error": "File too large (max 5 MB)"}, 400)
            ext = os.path.splitext(orig_name)[1].lower() or ".bin"
            safe_name = f"{pid}_{uuid.uuid4().hex[:10]}{ext}"
            with open(os.path.join(UPLOADS_DIR, safe_name), "wb") as fh:
                fh.write(raw_bytes)
            with get_conn() as conn:
                conn.execute(
                    """
                    INSERT INTO parent_uploads (participant_id, upload_date, category, caption, filename, mime_type, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (pid, data.get("upload_date", now[:10]), category, caption, safe_name, mime, now),
                )
            return self._send_json({"ok": True, "filename": safe_name}, 201)

        if self.path == "/api/ai/chat":
            pid = str(data.get("participant_id", "")).strip()
            question = str(data.get("question", "")).strip()
            if not pid:
                return self._send_json({"error": "Parent sign-in required"}, 401)
            if not question:
                return self._send_json({"error": "Please enter a question"}, 400)
            with get_conn() as conn:
                exists = conn.execute("SELECT 1 FROM participants WHERE participant_id = ?", (pid,)).fetchone()
            if not exists:
                return self._send_json({"error": "Signed-in participant not found"}, 401)
            now_ts = time.time()
            recent = [t for t in _CHAT_RATE_LOG[pid] if now_ts - t < CHAT_RATE_WINDOW_SEC]
            if len(recent) >= CHAT_RATE_LIMIT:
                _CHAT_RATE_LOG[pid] = recent
                return self._send_json({"error": "Hourly chat limit reached. Please try again later."}, 429)
            recent.append(now_ts)
            _CHAT_RATE_LOG[pid] = recent
            # Send only the question text (no names or IDs)
            return self._send_json(ai_features.chat(question))

        return self._send_json({"error": "Unknown endpoint"}, 404)


def run_server(port: int = 8765) -> None:
    init_db()
    host = os.environ.get("HOST", "0.0.0.0")
    server = ThreadingHTTPServer((host, port), StudyHandler)
    print(f"Oral Hygiene Monitor Web App running at http://{host}:{port} (Parent: /, Doctor/Admin: /admin)")
    server.serve_forever()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765"))
    run_server(port)
