"""Chatbot, recommendations and report drafting. Standard library only."""
import json, os, re, statistics, urllib.request
from datetime import date, timedelta

MODEL = os.getenv("AI_MODEL", "claude-haiku-5-5")

# DRAFT: based on published guidance, NOT yet approved by the study dentist. Checked Dec 2026.
NHS = "https://www.nhs.uk/live-well/healthy-teeth-and-gums/taking-care-of-childrens-teeth/"
NHS2 = "https://www.nhs.uk/best-start-in-life/how-to-take-care-of-your-baby-or-toddlers-teeth/"
AAPD = "https://www.aapd.org/media/Policies_Guidelines/BP_FluorideTherapy.pdf"
GSTT = "https://www.guysandstthomas.nhs.uk/health-information/sickle-cell-disease-and-dental-care-children"
UKTS = "https://ukts.org/wp-content/uploads/2021/02/dentalpullout.pdf"
KB = [
 ("how often when brush times day", "Brush twice a day with fluoride toothpaste: last thing at night and one other time.", AAPD),
 ("long minutes duration", "Brush for about 2 minutes and cover every tooth.", "https://www.westmorlandandfurness.gov.uk/sites/default/files/2026-03/The-Childrens-Toothbrushing-Guide-Print.pdf"),
 ("toothpaste fluoride amount how much", "For ages 3-6, use no more than a pea-sized amount of fluoride toothpaste.", AAPD),
 ("rinse spit water after swallow", "Spit out the toothpaste. Do not swallow it, and do not rinse with water afterwards.", NHS),
 ("technique how properly circles", "Use a small, soft brush. Make small circles on every surface and gently brush along the gums.", "https://www.westmorlandandfurness.gov.uk/sites/default/files/2026-03/The-Childrens-Toothbrushing-Guide-Print.pdf"),
 ("help supervise alone age", "Help or supervise your child's brushing until at least age 7.", NHS2),
 ("sweets sugar food snacks drinks caries cavity", "Keep sugary food and drinks to mealtimes. Do not stop any food, drink or medicine your doctor advised.", NHS2),
 ("change replace toothbrush", "Replace the toothbrush every 3 months, or sooner if the bristles are damaged.", NHS2),
 ("sickle cell anemia anaemia", "Children with sickle cell disease can be more likely to get tooth decay. Untreated decay can trigger a painful crisis, so see a dentist early.", GSTT),
 ("thalassemia thalassaemia anemia anaemia visit", "With thalassaemia, preventing dental disease is very important. Visit a dentist regularly and tell them about the condition.", UKTS),
]
URGENT = re.compile(r"pain|swell|bleed|fever|pus|injur|broken|दर्द|सूजन|खून|बुखार|दुख|सूज|रक्त|ताप", re.I)
REFER = "If your child has fever, severe pain or facial swelling, go to a doctor or hospital now. Please contact your child's dentist or doctor soon. This app cannot assess symptoms. / कृपया डॉक्टरांशी संपर्क करा."

def llm(system, text):
    gemini_key = os.getenv("GEMINI_API_KEY")
    if gemini_key:
        g_model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{g_model}:generateContent?key={gemini_key}"
        payload = {
            "system_instruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": text}]}],
            "generationConfig": {"maxOutputTokens": 1500},
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode(),
            headers={"content-type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
                parts = data["candidates"][0]["content"]["parts"]
                return "".join(p.get("text", "") for p in parts) or None
        except Exception as e:
            print("Gemini AI request failed:", e)
            return None

    key = os.getenv("ANTHROPIC_API_KEY")
    if not key:
        return None
    req = urllib.request.Request("https://api.anthropic.com/v1/messages",
        data=json.dumps({"model": MODEL, "max_tokens": 1500, "system": system,
                         "messages": [{"role": "user", "content": text}]}).encode(),
        headers={"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return "".join(b.get("text", "") for b in json.load(r)["content"]) or None
    except Exception as e:
        print("AI request failed:", e)
        return None

def chat(question):
    q = str(question).strip()[:500]
    if URGENT.search(q):
        return {"answer": REFER, "source": "safety"}
    facts = "\n".join(a for _, a, _ in KB)
    answer = llm("You help parents of children aged 4-8 with oral hygiene. Answer ONLY from the facts below, "
                 "in simple words, in the parent's language. If the facts do not cover it, say to ask the dentist. "
                 "Never diagnose or recommend treatment or medicine.\nFACTS:\n" + facts, q)
    if answer:
        return {"answer": answer, "source": "ai"}
    words = set(re.findall(r"[a-z]+", q.lower()))
    score, best = max((len(words & set(k.split())), a) for k, a, _ in KB)
    return {"answer": best if score else "Please ask your dentist.", "source": "knowledge_base"}

def recommend(checkins, today=None):
    """checkins: [{"date": "YYYY-MM-DD", "morning": bool, "night": bool}]. Looks at the last 7 full days."""
    today = today or date.today()
    days = {str(today - timedelta(n)) for n in range(1, 8)}
    recent = {c["date"]: c for c in checkins if c["date"] in days}
    if not recent:
        return ["Please fill in the daily check-in so we can help."]
    tips = []
    for slot in ("morning", "night"):
        missed = sum(not c.get(slot) for c in recent.values())
        if missed >= 2:
            tips.append(f"{slot.title()} brushing was missed {missed} times. Set a {slot} reminder and brush together.")
    if len(recent) < 5:
        tips.append("Try to check in every day.")
    return tips or ["Great job! Keep brushing morning and night."]

def summarise(rows):
    """rows: [{"group": str, "pi_0", "pi_8", "ohis_0", "ohis_8": number or None}]"""
    out = {}
    for g in sorted({r["group"] for r in rows}):
        members = [r for r in rows if r["group"] == g]
        out[g] = {"enrolled": len(members)}
        for m in ("pi", "ohis"):
            pairs = [(r[m+"_0"], r[m+"_8"]) for r in members
                     if r.get(m+"_0") is not None and r.get(m+"_8") is not None]
            if pairs:
                cols = {"baseline": [a for a, _ in pairs], "week8": [b for _, b in pairs],
                        "change": [b - a for a, b in pairs]}
                out[g][m] = {"n": len(pairs), **{k: {"mean": round(statistics.mean(v), 2),
                    "sd": round(statistics.stdev(v), 2) if len(v) > 1 else None} for k, v in cols.items()}}
    return out

def report(rows):
    stats = summarise(rows)
    text = llm("Draft a short results section from these aggregate statistics only. Do not invent numbers, "
               "p-values, significance or causes. Note incomplete follow-up. Lower PI and OHI-S are better.",
               json.dumps(stats))
    return {"statistics": stats, "draft": text or "AI draft unavailable. Use the statistics above.",
            "note": "Draft only. Verify every number before use."}
