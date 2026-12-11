# Website Trust, Privacy & Accessibility Checklist

This checklist records product-quality and user-trust requirements for PocketTrack. It is **not a statement that the app is compliant or that every item is implemented**. Review each item against the code, deployment configuration and applicable law.

## Policies and transparency
- [ ] Publish a plain-language privacy policy: financial data collected, purpose, storage, retention, sharing, security measures, user rights and contact route.
- [ ] Publish terms of service describing the portfolio/demo status, acceptable use, limitations and account responsibilities.
- [ ] If payments or paid plans are added, publish clear refund, cancellation and billing terms before checkout; do not imply a refund policy is needed for a free demo.
- [ ] Publish cookie/storage disclosure covering session cookies, local storage and any analytics or third-party tracking.
- [ ] If non-essential cookies or tracking are added, implement an appropriate consent banner/preferences flow; no preselected optional consent.
- [ ] Explain account deletion and provide a reliable data deletion path, including associated transactions, categories, sessions and backups under a documented retention policy.
- [ ] Add a clear unsubscribe route for any marketing email; do not send marketing mail without a lawful basis/consent.

## Data minimization and security
- [ ] Collect only data needed for account and expense-tracking functionality; avoid unnecessary personal or banking identifiers.
- [ ] Validate and protect all form inputs; make consent/acknowledgement fields explicit when genuinely required.
- [ ] Review third-party libraries, analytics, hosting integrations and SDKs for data access, security, licensing and privacy impact.
- [ ] Document account isolation, session handling, backup retention, incident response and data export/deletion behavior.
- [ ] Avoid exposing secrets, personal financial records or sensitive values in logs, error messages, URLs or demo screenshots.

## Honest product presentation
- [ ] Never publish fake reviews, ratings, user counts or testimonials.
- [ ] Do not make unsupported claims such as “bank-grade,” “fully secure,” “certified,” or guaranteed financial accuracy.
- [ ] Clearly label the app as a portfolio/demo project and warn users not to enter real sensitive financial data unless the deployment is appropriately reviewed and protected.
- [ ] Disclose actual fees, limits and material conditions; do not introduce hidden charges.
- [ ] Use licensed stock images, icons, fonts and illustrations; track licenses/attribution.

## Accessibility and UX
- [ ] Add meaningful alt text to informative images and empty alt text to decorative images.
- [ ] Verify WCAG-aligned text/UI color contrast; do not rely on color alone for errors or status.
- [ ] Support keyboard-only navigation, visible focus, logical tab order and accessible labels for form controls.
- [ ] Avoid dark patterns: make consent, sign-up, cancellation and deletion choices clear and balanced.
- [ ] Test responsive layouts, error messages and form consent behavior with keyboard and screen-reader basics.

## Age and jurisdiction
- [ ] Determine whether the product is intended for children; if so, implement legally appropriate age screening and parent/guardian consent before collecting children’s data.
- [ ] Review applicable privacy, consumer and email laws for the actual users and deployment jurisdictions before making compliance claims.

## Release gate
- [ ] Assign owners and evidence/tests to applicable items.
- [ ] Re-check on every release that changes data collection, third-party services, billing, accounts or public claims.
- [ ] Keep a dated review record and obtain legal advice where needed.

**Status:** Backlog/checklist only. No compliance certification is implied.
