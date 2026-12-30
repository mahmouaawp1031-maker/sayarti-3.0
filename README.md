# Sayarti 3.0

Standalone Egyptian automotive database, spare parts compatibility catalog, multi-supplier EGP price comparison, interactive service centers map, maintenance workflow, and real server-side AI diagnosis integration.

> **Standalone Project:** Lives completely inside `sayarti-3.0/`. Does not modify any Sayarti 2.3 files.
> **Zero Paid Resources Activated:** Runs locally on Node.js + Express + SQLite (WAL) + React + Vite + Leaflet/OpenStreetMap. No paid APIs, subscriptions, or cloud services were enabled.

## Quick Start

```bash
cd sayarti-3.0
npm run install:all
cp .env.example .env
npm run migrate
npm run seed
npm run build
npm start
```

Open `http://localhost:4000`.

For development with hot reload:
```bash
npm run dev
```

## Default Bootstrap Admin Account

Created idempotently by `npm run seed` (change immediately in `.env` for any non-local deployment):
- Email: `ADMIN_BOOTSTRAP_EMAIL` (default `admin@sayarti.eg`)
- Password: `ADMIN_BOOTSTRAP_PASSWORD` (default `Admin@Sayarti3!`)

No fabricated customer, supplier, or service center accounts are seeded.

## Enabling Google Gemini Free-Tier Car Diagnosis (Server-Side Only)

Sayarti 3.0 **never simulates AI responses** and **never switches silently to a paid model or enables billing**.

1. Create a free API key in Google AI Studio (`https://aistudio.google.com/apikey`) without enabling billing.
2. Add it **only** on the server side in `.env` (gitignored — never inside `client/` or `VITE_*` variables):

```env
GEMINI_API_KEY=your_server_side_google_ai_studio_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

Allowed free-tier models: `gemini-3.5-flash-lite` (default), `gemini-3.6-flash`, `gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-helium`. Any non-allowlisted or paid-only model is blocked automatically.

Restart the server. While `GEMINI_API_KEY` is unset or if the free quota is temporarily exhausted, the app displays a clear bilingual status/temporary-unavailability message and keeps verified SQLite maintenance references accessible. Note that Google's free tier may use prompts to improve Google products — avoid entering personal identifying details (emails, phones, or license plates).

## Automated Tests

```bash
npm test
```

Runs `server/tests/integration.test.js` using an isolated temporary SQLite database (leaving `data/sayarti.db` untouched), including a full **persistence across server restart** check.

See [docs/DATA_COVERAGE.md](./docs/DATA_COVERAGE.md) for verified dataset counts and expansion instructions.
