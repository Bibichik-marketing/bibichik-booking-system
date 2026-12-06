# PR #1 — P1 fixes and release gate

Scope: codex/v2-production-runtime only. No Production connection/SQL, existing booking/settings change, Aburii change, push activation, merge or GoDaddy publication was performed.

## Fixed reservation-edit snapshot

StaffV2Tools captures the booking values and row_version together when the edit surface opens. Five-second polling updates the latest details but never replaces that captured snapshot. A different ID, version, status, arrival date/time or guest count blocks submission and shows the English/Chinese/Malay conflict warning. Date/time/guest and Admin contact edits send the captured ID/version, not the latest polled version. Missing/invalid versions fail closed outside demo.

Staff must click Review latest details before saving again. That explicitly captures the latest snapshot, remounts native/uncontrolled fields, discards stale drafts, clears recovery attestation/link state and removes the warning. Another update after review blocks saving again. A synchronous in-flight guard prevents duplicate submission. If another update arrives before polling detects it, the original expected version still reaches the unchanged database optimistic check and the stale write is rejected. No automatic retry using a newer version exists. Existing outlet locks, capacity checks and started-booking restrictions are unchanged.

## Independent Admin-only audit migration — NOT executed remotely

File: supabase/migrations/202612060002_admin_audit_access.sql

SHA-256: 4ed5ab0873dc14eb070bb7f4e5d676bb6705e29b72420265acbdaab5243829a8

The transaction checks postgres ownership/execution, the exact prior public.staff_audit_v2(uuid) source fingerprint, JSONB return type, SECURITY DEFINER and empty search_path. It replaces ONLY that RPC: booking_private.staff(NULL, TRUE) must succeed before any audit read. It returns the existing ordered JSONB audit representation unchanged for active Admins. Ordinary Staff are denied even when calling Supabase RPC directly for their own outlet. Existing dedicated outlet-authorized rejection history remains available.

It reasserts postgres ownership, SECURITY DEFINER/empty search_path and the original API-role EXECUTE matrix: authenticated may call and must pass the Admin check; PUBLIC, anon and service_role cannot execute. No table, RLS policy, data, staff/Auth account, token, capacity, schedule, booking switch or other function changes. The original V2 and all prior migrations remain untouched. Reapplying this migration fails the prior-definition guard and must not be retried automatically.

This migration has no dependency on the unapproved Staff push schema/migration. Tests deliberately apply it without push. When separately approved, execute ONLY this exact file, not a broad db push that might apply other pending migrations or rerun historical V2 SQL.

## Local verification

Final verification: TypeScript PASS; ESLint PASS; automated tests 196/196 PASS; real isolated PostgreSQL concurrency suite PASS; production build PASS. New tests cover two independently open UI editors, polling conflicts, explicit review/reset, double submission, post-review conflicts and identity changes. Real isolated PostgreSQL connections exercise simultaneous authorized Admin/outlet Staff edits: exactly one update and one audit, the other editor stale-denied, no winner overwrite. Direct RPC tests cover both outlet Staff/each outlet, authenticated without identity, inactive Admin, anonymous/service-role denial and active Admin reads across both outlets.

Database inventories compare existing Auth/staff associations, reservations, four disabled legacy slots, audit rows, outlet settings, RLS/ACLs and other RPC definitions before/after hardening. Local fixture booking switches are preserved as seeded. These are synthetic isolated tests, not evidence of current Production schema or actual hosted Supabase login behavior. No Production data was imported or changed.

## PR re-review and remaining gate

Both P1 defects are addressed in code and isolated migration tests. The P1 lost-update protection needs no database change. The Admin-only database restriction is NOT yet active in Production; the existing live RPC remains unchanged until separately approved SQL execution.

Before a Production release: authorize a read-only owner preflight, verify the exact live audit RPC/dependency fingerprint and grants, obtain a fresh protected backup with the previously approved isolated recovery scope, then separately approve this migration/checksum. Apply transactionally once, verify Admin/Staff RPC permissions and unchanged records/settings, then approve the matching release. Full Supabase-platform disaster recovery remains uncertified. Do not merge/publish automatically.

Do not rerun the original V2 migration or the Full Name SQL proposal. Keep STAFF_PUSH_ENABLED disabled and do not schedule notifications. Existing rejection-reason and larger-party Publish flags must retain their reviewed values matching the installed database. The earlier PWA hosted/device/scheduler acceptance gates remain in place before push activation; optional disabled push does not require installing its migration for this fix.

## Rollback / failure

Stop on guard, ownership, ACL or SQL errors; ON_ERROR_STOP and the file's single BEGIN/COMMIT transaction must prevent a partial replacement. Do not nest another transaction owner or retry automatically. Do not restore an older database over live reservations, delete audit rows or change booking switches. If a committed function requires correction, prefer a narrowly reviewed forward fix; do not automatically restore the old outlet-Staff audit access and reopen this P1. Application rollback must preserve the fixed snapshot/version behavior or keep editing unavailable until a forward fix is approved.
