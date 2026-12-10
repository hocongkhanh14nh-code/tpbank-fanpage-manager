# Source Monitor V3 — Preview candidate only

Public-source catalog, URL-bound source evidence and guarded research queue. No customer data, API secrets, analytics exports, employee records or other live business data in these files.

- Baseline: PR #22, commit 7c76264c8b4894eff67265deb154e6daa12a6a94. Previous CI evidence applies to that commit, not to this change.
- Migration `preview_source_monitor_v3_url_hash_guards` has already been applied to the isolated Preview schema; do not rerun it blindly. No production migration, cron or automatic approval.
- Temporary PostgreSQL 17 fixture passed before integration; the full disposable CI fixture additionally checks baseline rollback. The fixture uses synthetic HTML and mock HTTP; never run it against a shared database.
- A bounded live public-source check completed; source hashes are evidence of a fetched snapshot only, not approval of business terms.
- Rollback removes the new request/collect functions and restores prior function definitions while retaining the added URL column, records and holds. Stop any separately authorized scheduler first. Because it restores the old catalog, do not run the old refresh routine until its source mapping has been re-reviewed.
- This commit is source-only, with no build/deploy calls in its CI. Keep `[skip netlify]` on PR title and commit. No merge, remote app deploy, schedule, approval or production activation. Full release gates still apply.
