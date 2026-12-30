# Contributing to Shifa

Thanks for helping Arabic-first clinic software get better.

## Ground rules

- **Never commit real patient data** — no real names, phone numbers, national IDs,
  lab results, or screenshots of real records, in code, tests, issues, or PRs.
  Use clearly fictional data only.
- Shifa is a **record-keeping tool, not diagnostic AI**. Do not add features that
  diagnose, recommend treatment, or present curated lists as exhaustive medical
  knowledge. Safety checks must stay warning-only and overridable with a logged reason.
- Arabic-first: user-facing strings in Arabic (RTL), code and comments in English.
- Keep dependencies minimal (react, react-dom, express, qrcode).
- Every query must be scoped by `clinic_id`. Privacy regressions block merge.

## Development

```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
```

Add tests for domain-engine changes (vitals, Rx schedules, allergy/interaction
checks, lab flags, follow-ups) and for any new API route, including isolation
between clinics.

## Pull requests

Small, focused PRs with a clear description and passing typecheck/tests/build.
If you extend the drug/lab/condition catalogs, cite the source of the reference
values in the PR description.
