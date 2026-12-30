# Security & Privacy — Shifa

Shifa stores **health records**. Treat every deployment as sensitive.

## Deployment guidance

- **Self-host** on infrastructure you control; the database is a single SQLite
  file (`DATABASE_PATH`). Back it up encrypted, and restrict file permissions.
- Always serve over **HTTPS** in production. Auth tokens are HS256 JWTs kept in
  `localStorage`; set a long random `JWT_SECRET` and rotate it if leaked
  (rotation logs everyone out).
- Set `SEED_DEMO=0` in production so no demo clinic/patients are created.
- Patient national IDs are stored as **last 4 digits only**; keep it that way.
- The patient portal uses phone + file code (semi-private). It is rate-limited
  and returns identical generic errors, but do not print file codes publicly.
- Every clinical query is scoped by `clinic_id`; audit log records creates,
  updates, prescription overrides, and follow-up actions.

## Clinical safety scope

- Shifa is **not** diagnostic software and gives no medical advice.
- Allergy/interaction/lab lists are curated and **non-exhaustive**. Absence of a
  warning never means a prescription is safe.
- Reference ranges are typical values; your laboratory's ranges prevail.

## Reporting vulnerabilities

Please report security issues privately to FutureMind Technologies via GitHub
security advisories on this repository rather than public issues. Do not include
real patient data in any report.
