# Meta compliance pages — release checklist (draft)
This folder contains three bilingual draft pages and a shared stylesheet. Do not use the drafts as effective policies or submit them to Meta.

## Isolated deployment
- Obtain bank authorization for the operator, legal documents, hosting and public contact channel.
- Publish only privacy.html, terms.html, data-deletion.html and legal.css to the approved public static host. Do not publish the app root, backend, configuration, logs or customer data. Keep the PWA access control unchanged.
- GitHub Pages may be an option subject to organizational approval and GitHub's applicable usage limits; do not enable automatic publishing of this repository's application branch. A bank-approved domain is preferred.
- Do not deploy from this branch to production or enable publishing without approval.

## Required approval inputs
- Legal identity and official contact, data controller and processors, approved purposes and legal basis, categories and recipients, hosting regions and cross-border transfers, retention periods, rights handling and deletion workflow.
- Confirm actual data flows including Meta Login, Page publishing, comments and messages, AI providers, logs and backups. Review with authorized security and legal teams.

## Acceptance tests after approval
1. Remove draft notices only after written approval and record the approved version/effective date.
2. In a clean browser with no session, each URL returns 200 over HTTPS and serves the correct text; no login redirect, cookies, third-party requests or customer information. Test desktop and mobile and each internal link.
3. Verify the deletion request workflow in a sandbox: valid signed request, invalid signature rejection, repeated requests, durable confirmation/status lookup, scoped deletion, actual deletion/retention evidence and no unrelated account impact. Use synthetic records only. Never claim completed deletion without verified evidence.
4. Enter the approved privacy URL and deletion option in Meta. Complete legitimate business verification and only the permissions actually used; submit app review if required.
5. After Meta app release, verify all existing posts with a non-role Facebook account and verify one approved scheduled post without creating duplicate posts. Distinguish API publication from public visibility.
6. Stop on failure. Do not relax PWA security, use unapproved bank identity, submit draft documents, or alter existing posts without explicit authorization.

## Static checks
All three current draft HTML files were checked for document structure, mobile viewport, bilingual content, draft warning, local link targets, absence of scripts/forms/iframes and external resources, and restrictive meta CSP. These are source checks, not a deployed browser test.
