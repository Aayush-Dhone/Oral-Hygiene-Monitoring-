# Adding the AI features

1. Copy `ai_features.py` next to `server.py`, and `photo_check.js` into `static/`.
2. Set `ANTHROPIC_API_KEY` in the environment (never in frontend code). Without it, chat gives basic English keyword answers and reports show statistics only.
3. Add three routes in `server.py`, using your existing login checks:
   - `POST /api/ai/chat` -> `ai_features.chat(body["question"])` (signed-in parent; limit requests per user)
   - `GET /api/ai/tips` -> `ai_features.recommend(checkins)` (that child's check-ins only)
   - `GET /api/admin/ai/report` -> `ai_features.report(rows)` (admin PIN only)
4. Load `photo_check.js` in `index.html` and call `checkPhoto(file)` before uploading images (skip PDFs).
5. Show chat answers with `textContent`, not `innerHTML`.

Before use with participants: dentist approval of the chatbot facts, ethics approval, and parental consent for sending chat text to an external AI service.
