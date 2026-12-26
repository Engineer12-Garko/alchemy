# Alchemy · Synapse Academic Studio

Alchemy is a learner-facing academic study application. It helps one learner organize courses and materials, assess understanding, practice with guided methods, ask an AI tutor questions, schedule study and review work, and track progress.

The product combines deterministic learning engines — FSRS-style spaced review and Bayesian Knowledge Tracing — with optional OpenAI-compatible or Gemini providers for tutoring, question generation, grading, OCR, and transcription.

## Architecture

```
alchemy/
├── api/index.py                 # Vercel FastAPI entry point
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, health, SPA fallback
│   │   ├── api.py               # Authenticated learner workflows
│   │   ├── placement.py         # Course-aware placement catalogs
│   │   ├── study_tools.py       # Search, recommendations, explainers, planner hints
│   │   ├── core/                # Settings, database, JWT helpers
│   │   ├── modules_dev1/        # Auth, assessment, planner, progress, FSRS, BKT
│   │   └── modules_dev2/        # Retired /api/v2 stubs now return 410 with replacements
│   ├── alembic/                 # Versioned schema migrations
│   ├── migrate.py               # Deployment migration runner
│   └── tests/                   # Pytest suite
├── frontend/                    # React + Vite + Tailwind workspace
├── vercel.json                  # API + frontend services
└── REQUIREMENTS.md
```

Active learner APIs live under `/api/*`. Legacy `/api/v2/*` routes are retired and point callers at the authenticated replacements.

## Local setup

### Backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements-dev.txt
cp backend/.env.example backend/.env
# Edit backend/.env as needed
cd backend
python migrate.py
uvicorn app.main:app --reload --port 8000
```

SQLite is the default local database (`sqlite:///./alchemy_local.db`). Production requires PostgreSQL.

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

The Vite app talks to `http://127.0.0.1:8000/api` on localhost and to `/api` in deployed environments.

## Environment variables

| Variable | Purpose |
|---|---|
| `APP_ENV` | `development` or `production` |
| `DATABASE_URL` | SQLite locally; PostgreSQL in production |
| `JWT_SECRET` | At least 32 bytes in production |
| `FRONTEND_ORIGINS` | Comma-separated browser origins |
| `AI_PROVIDER` | `auto` (default), `openai`, or `gemini` |
| `OPENAI_BASE_URL` | OpenAI-compatible base URL, e.g. `https://api.openai.com/v1` |
| `OPENAI_API_KEY` | OpenAI-compatible API key |
| `OPENAI_MODEL` | Chat/completions model name |
| `OPENAI_VISION_MODEL` | Vision-capable model for image OCR. Required when `OPENAI_MODEL` is text-only, e.g. Groq `openai/gpt-oss-120b` |
| `OPENAI_TRANSCRIPTION_MODEL` | Speech-to-text model, e.g. Groq `whisper-large-v3-turbo`. Required for audio transcription |
| `GEMINI_API_KEY` | Optional Gemini fallback key |
| `GEMINI_MODEL` | Gemini model, e.g. `gemini-2.0-flash` |
| `GEMINI_BASE_URL` | Gemini REST base URL |
| `MAX_UPLOAD_MB` | Upload size limit. On Vercel the effective cap is 4 MB so requests stay under the 4.5 MB function body limit |

`AI_PROVIDER=auto` prefers a complete OpenAI-compatible configuration (`OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`). If that path times out or returns a provider error and Gemini is configured, Alchemy falls back to Gemini.

## Database migrations

Schema changes are applied with Alembic. Application startup does not replace migrations on an existing production database.

```bash
cd backend
python migrate.py
```

`d7a2c9e1f314` converts legacy string `course_id` values on mastery and misconception tables to nullable integers. Empty, non-numeric, and unknown course keys become `NULL`. PostgreSQL uses an explicit `USING` cast so varchar values do not block the upgrade.

## Tests

```bash
# Backend
python -m pytest -q
python test_auth.py

# Frontend
cd frontend
npx tsc -b
npm run lint
npm test
npm run build
```

CI runs the same backend and frontend checks on every push and pull request.

## Deployment

Vercel builds the API from `api/index.py` and runs `python backend/migrate.py` during the API build. Confirm these production variables before promoting a deploy:

- `DATABASE_URL`
- `JWT_SECRET`
- `FRONTEND_ORIGINS`
- `OPENAI_BASE_URL`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`

Gemini variables are optional fallbacks.

## Contributors

Hackathon team, from repository history:

- Mahfuz Ibrahim
- AbdulDayyan Ojewole
- Moses Abraham
- Kennedy Ekeozo
- Olaitan
