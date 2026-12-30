# Shifa · شفاء

**The Arabic-first clinic record system. Patient files, prescriptions and follow-ups, calmly organized.**

[![CI](https://github.com/futuremind-ps/shifa/actions/workflows/ci.yml/badge.svg)](https://github.com/futuremind-ps/shifa/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)
![Tests](https://img.shields.io/badge/tests-40%20passing-brightgreen)
![License](https://img.shields.io/badge/license-MIT-green)
![RTL](https://img.shields.io/badge/Arabic--first-RTL-teal)

Small clinics across the Arab world still run on paper patient files: allergies buried in
handwriting, prescriptions nobody can read back, lab results in envelopes, and chronic
patients who simply stop showing up. **Shifa** gives a clinic one calm system: a complete
patient file with a loud allergy banner, SOAP visits, vitals with instant flags, printable
Arabic prescriptions checked against allergies and common interactions, lab results with
reference-range flags and trends, and follow-ups that never quietly expire.

> ⚠️ **Shifa is a record-keeping tool — not diagnostic AI and not medical advice.**
> Allergy/interaction/lab checks come from small curated lists and are deliberately
> **non-exhaustive**. Every high-severity warning can be overridden by the clinician with
> a logged reason. Clinical responsibility always stays with the treating clinician.

## Features

- 🗂 **Patient files** — Arabic-aware search, masked national ID (last 4 only), blood type,
  allergy banner, chronic conditions & standing meds, QR patient card, full timeline.
- 🩺 **SOAP visits** — complaint, subjective/objective/assessment/plan, diagnosis from a
  curated Arabic/English ICD-10-ish catalog (~37 conditions) or free text, visit fee.
- 📈 **Vitals flags** — BP categories (incl. crisis), BMI class, fever, SpO₂, pulse and
  respiratory ranges adjusted for children, fasting/random glucose bands.
- 💊 **Arabic prescriptions** — frequency codes (QD/BID/TID/Q8H…), generated Arabic dosage
  instructions, total quantity, refill-due date, printable Rx sheet with QR.
- ⚠ **Safety checks** — ~27 curated drug classes (Arabic + English names), allergy and
  cross-allergy warnings (penicillin ↔ cephalosporin), ~25 interaction pairs
  (warfarin+NSAID, opioid+benzo, ACE+ARB…), duplicate-therapy detection. High-severity
  warnings block saving until the clinician records an override reason (audited).
- 🧪 **Labs** — 19 common tests with sex/age-aware reference ranges, low/high/critical
  flags, per-test history chart and trend, critical results raise a notification.
- 🔔 **Follow-ups** — automatic intervals for chronic conditions (diabetes/HTN 90d,
  thyroid 180d…), overdue/due-soon lists, reschedule/complete, reminder generation.
- 👤 **Patient portal** — `/portal/:slug` + phone + file code shows the patient only their
  own visits, prescriptions, labs and upcoming follow-ups. Generic errors, rate-limited.
- 📊 **Dashboard & anonymized stats** — today's visits, overdue follow-ups, abnormal labs,
  chronic-disease counts, collections; CSV export contains aggregates only (no names/phones).
- 🔐 **Privacy by design** — self-hosted, strict per-clinic isolation on every query,
  scrypt password hashing, HS256 tokens, audit log, notifications log (WhatsApp/SMS
  pluggable, honestly not wired in v0.1), PWA, Arabic RTL throughout.

## Quick start

```bash
npm install
npm run dev        # API :4000, web http://localhost:5173
```

Demo clinic (fictional data, seeded on empty DB): `demo@shifa.app` / `demo1234`
Patient portal demo: `#/portal/shifa` with phone `0599100001`, code `SH-DEMO01`.
Disable seeding with `SEED_DEMO=0`.

Production:

```bash
npm run build
JWT_SECRET="a-long-random-secret" npm start
# or
docker compose up --build
```

## How the safety engine works

| Check | Source | Behaviour |
|---|---|---|
| Vitals | ACC/AHA-style BP bands, standard BMI classes, age-adjusted pulse/resp | flag only, shown on the visit |
| Allergy | patient allergy list × curated drug-class keywords (AR+EN) | high = blocks Rx save without override reason |
| Cross-allergy | penicillin ↔ cephalosporin | moderate warning |
| Interactions | ~25 curated class pairs + duplicate therapy | warning with Arabic explanation |
| Labs | reference ranges by sex, child ranges where relevant | low/high/critical flag + trend |

All lists live in `server/src/domain.ts` as pure, unit-tested functions — easy to audit
and extend. They are a safety net, never a guarantee.

## API (summary)

| Route | Purpose |
|---|---|
| `POST /api/auth/register` · `/login` | clinic account |
| `GET/POST /api/patients`, `GET/PUT/DELETE /api/patients/:id` | patient files + timeline |
| `POST /api/patients/:id/visits` | SOAP visit + vitals flags + auto follow-up |
| `POST /api/rx/check` | allergy/interaction preview |
| `GET/POST /api/prescriptions`, `GET/PATCH /api/prescriptions/:id` | prescriptions (422 on unoverridden high warning) |
| `GET/POST /api/labs`, `DELETE /api/labs/:id` | lab results with flags/trends |
| `GET/POST /api/followups`, `PATCH /api/followups/:id`, `POST /api/followups/remind` | follow-ups |
| `GET /api/dashboard`, `GET /api/reports/stats.csv` | dashboard, anonymized CSV (UTF-8 BOM) |
| `POST /api/public/patient/:slug` | patient portal (phone + file code) |

## Tech

React 19 + Vite + TypeScript (strict) RTL frontend · Express 4 · SQLite via
`node:sqlite` (WAL, foreign keys, versioned migrations) · minimal deps
(react, react-dom, express, qrcode) · 40 tests (`node:test`).

## Roadmap

- Staff roles (doctor / nurse / reception) and per-doctor schedules
- WhatsApp/SMS reminder channel wiring
- File attachments (scanned labs, imaging reports)
- Vaccination schedule for children, growth charts
- e-Prescription pharmacy sharing, insurance claim summaries

## Limitations (honest)

- One clinic per account; no staff roles yet.
- Safety lists are curated and **non-exhaustive** — absence of a warning ≠ safe.
- Lab reference ranges are typical values; your laboratory's ranges prevail.
- Notifications are logged, not sent (WhatsApp/SMS pluggable, not wired).
- Patient portal relies on phone + file code (semi-private); token in `localStorage`
  (serve over HTTPS in production).
- Demo data is fictional and labeled as such. **Never commit real patient data.**

## License

MIT © FutureMind Technologies — open source from Palestine 🇵🇸
