# PocketTrack Modern Product Upgrade Plan

## Goal

Evolve PocketTrack from a capable personal expense tracker into a polished, trustworthy personal-finance workspace. Preserve the existing Node.js + Express + SQLite + vanilla-JavaScript architecture while improving product quality incrementally. Do not introduce microservices or a frontend rewrite without measured need.

## Baseline

This plan starts from the `upgrade/pockettrack-production-readiness` branch, which already contains account-scoped transactions, revocable sessions, category budgets, recurring rules, CSV import/export, audit history, backups, and automated tests. These capabilities must be retained.

## Product references

Use these projects as product-pattern references, not as code to copy:

- [Actual Budget](https://github.com/actualbudget/actual): envelope budgeting, budget-vs-actual clarity, and import workflows.
- [Firefly III](https://github.com/firefly-iii/firefly-iii): transaction categorization, recurring activity, reporting, and user-controlled finance records.
- [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/): security requirements and verification discipline.
- [OWASP Observability and Telemetry Security](https://cheatsheetseries.owasp.org/cheatsheets/Observability_and_Telemetry_Pipeline_Security_Cheat_Sheet.html): avoid leaking credentials or financial/personal data into logs and telemetry.

## Upgrade workstreams

### P0 — Trust, correctness, and accessibility

- Add browser-level end-to-end tests for registration, login, session revocation, transaction CRUD, budget updates, recurring-rule idempotency, CSV import preview, and privacy export/deletion.
- Add explicit database constraints and migration tests for money amounts, dates, ownership, and recurring occurrence uniqueness.
- Verify CSRF/origin behavior behind Railway's reverse proxy; test missing, malformed, cross-origin, and same-origin requests.
- Add accessible keyboard flows, visible focus, semantic labels, reduced-motion support, and screen-reader announcements for asynchronous actions.
- Ensure all monetary calculations use integer minor units or a rigorously defined decimal representation; add rounding and boundary tests.
- Add safe structured operational logs with request IDs, but never log passwords, session tokens, raw CSV rows, or transaction descriptions/amounts.

### P1 — Modern personal-finance experience

- Build a cohesive dashboard: month selector, income, spending, net cash flow, savings rate, budget utilization, and recent activity.
- Add goals/sinking funds with progress and contribution history; keep them distinct from actual bank balances.
- Add custom category management and category-level budget editing.
- Improve transaction search/filtering with date range, category, type, amount range, and pagination.
- Add recurring transaction calendar/preview and explicit confirmation before generating due entries.
- Add CSV import mapping, duplicate explanation, downloadable error report, and reversible import batch metadata.
- Add exportable monthly reports and a privacy/settings screen for session management, data export, and account deletion.

### P2 — Explainable intelligence

- Add deterministic, explainable spending insights (unusual category increase, approaching budget, recurring-cost changes).
- Show the evidence and comparison period for every insight; never claim predictions are certain.
- Keep all advice descriptive and educational. Do not execute payments, move money, or make investment recommendations.
- Add optional natural-language querying only over the signed-in user's already-authorized ledger; validate query intent and use parameterized SQL, never arbitrary model-generated SQL.

### P3 — Scale only when justified

- Add a PostgreSQL adapter and migration path only when deployment needs concurrent writers or multiple instances.
- Add OpenTelemetry-compatible tracing/metrics with sensitive-field allowlists and redaction.
- Add encrypted off-site backup verification and documented restore drills.
- Add deployment health/readiness checks and rollback instructions.

## Acceptance criteria

- Existing API behavior and all current features remain covered by tests.
- Every finance query is scoped to the authenticated user.
- All write operations are validated, auditable where appropriate, and safe to retry.
- No sensitive financial content or authentication secrets appear in logs.
- Critical user journeys pass browser E2E tests on desktop and mobile viewports.
- Accessibility checks cover keyboard-only navigation and semantic form errors.
- The app remains understandable as a modular monolith and runs with the existing local setup.

## Non-goals

No bank-account credential collection, automatic payments, silent financial actions, investment execution, mandatory paid AI APIs, premature microservices, or claims of regulatory certification.
