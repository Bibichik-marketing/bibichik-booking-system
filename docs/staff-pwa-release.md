# BiBiChik Staff PWA — review-gated release

This change is Staff-only. No remote SQL, Supabase settings, real push subscription, VAPID key generation, scheduler activation, GoDaddy deployment or customer booking change is authorized by this document. Existing sessions/roles and booking/capacity/WhatsApp logic remain authoritative. The code is safe with the new server flag absent: no new database RPC is called for push while disabled.

## Installable Staff shell and privacy

Only /staff links the manifest and Apple Home Screen icon. Manifest id/scope/start URL stay under /staff; /staff/sw.js uses Service-Worker-Allowed: /staff. The worker has no fetch handler, Cache API, offline page snapshot or credential storage. Staff pages and API responses are no-store; the app requires a network connection to authenticate and load records. Customer pages are outside worker scope and have no manifest change.

Icons are derived from existing BiBiChik branding. Chrome/Android supports the browser install prompt; iPhone/iPad users use Share → Add to Home Screen, then open the app. Apple requires a Home Screen web app for Web Push on iOS/iPadOS 16.4+, and permission must be requested through a user gesture: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ . PWA installation alone does not activate notifications.

All lock-screen messages are generic English/Chinese/Malay text. Payloads exclude guest names, phone numbers, booking references, dates, party sizes, audit identities and tokens. Notification clicks open only /staff (optionally with a validated opaque reservation UUID) and never acknowledge or change a booking. The authenticated reservation list must contain the target before details open; another outlet, archived or unavailable target returns a generic message. The URL identifier is consumed after authenticated loading, and an unauthenticated user must log in first. This UUID is not an authorization token. Accepted messages may still appear after logout/revocation or processing because the OS/push provider cannot recall an already accepted push; TTL is 60 seconds. Only generic messages are ever sent.

## Separate SQL review

Migration: supabase/migrations/202612060001_staff_push.sql. Additive objects:

- staff_push_private.config: singleton enabled=false, enabled_since=NULL. Neither service_role nor clients can activate it through an RPC.
- subscriptions: private endpoint/encryption keys, authenticated user and actual Supabase Auth session binding; maximum five subscriptions per account. Session deletion cascades subscription cleanup. Delivery chooses one most recently enrolled authorized device per account, not a broadcast to all devices.
- events: new Online/Phone Pending insert events only, captured by a new gated AFTER INSERT trigger. No historical backfill, booking fields or status changes. Events from before the approved activation epoch never deliver.
- deliveries: unique event/user/kind, row leases, SKIP LOCKED and up to three attempts. Dead endpoint removal preserves deduplication rows and permits bounded failover. These queue records are retained seven days; existing booking Audit Logs are never deleted by queue cleanup.
- Authenticated RPCs: staff_push_state_v1, staff_push_subscribe_v1, staff_push_unsubscribe_v1, staff_push_logout_v1, staff_push_ack_v1 and staff_push_test_v1. Subscription/ack/state/test require active linked Staff and a valid auth.sessions row matching JWT session_id/user_id. No user/role/outlet arguments can grant broader access. Unsubscribe/logout only remove owned entries. Test notification is current-device only and rate-limited under a per-user transaction lock.
- Worker-only service_role RPCs: staff_push_claim_v1, staff_push_prepare_v1 and staff_push_finish_v1. Public/anon/authenticated cannot execute these. Every lease is revalidated immediately before send against active membership, outlet, Admin-only escalation, session validity, current Pending/unexpired/nonarchived status, global acknowledgement and rollout config.

All new functions are postgres-owned with SECURITY DEFINER and empty search_path. New private tables have RLS enabled with no client policies and explicit revocation of all direct privileges, including TRUNCATE, for PUBLIC/anon/authenticated/service_role. No existing RLS, grants, default ACLs, Auth accounts, outlet switches, schedules, capacities or RPC bodies are changed. The migration adds Auth foreign-key dependencies and a gated reservation trigger; owner preflight must compare current auth.sessions(id,user_id,not_after), schema dependencies/default ACLs and trigger coexistence before approval.

Acknowledgement is global for the incoming event, scoped by current outlet authorization. It writes ack actor/time plus a Notification acknowledged booking audit event, never reservation status/row_version/capacity. Any authorized outlet Staff/Admin can stop escalation. Pending reservation details provide an explicit Acknowledge action only when push is enabled. Shared acknowledgement is read from the database; it is never a local-only action. If sync fails, the control remains actionable and warns that Admin escalation may continue. Still-active Pending acknowledgements remain visible beyond 24 hours while their event is retained. Notification clicks never acknowledge automatically.

## Delivery and escalation

New Pending customer and phone reservations generate Web Push notifications after separate activation approval. Repeating foreground sound, Web Audio activation, sound controls, local alert queues and their browser-storage/Web Locks coordination have been removed. Existing five-second reservation refresh remains unchanged; it is not a notification delivery mechanism. Before push is approved/enabled, Staff must monitor that normal reservation list; this release has no foreground sound fallback.

Background delivery does not depend on an open dashboard. The Node route POST /api/internal/staff-push is gated by STAFF_PUSH_ENABLED and a separate >=32-character bearer secret, compared in constant time. An external, continuously available scheduler must invoke it every minute. scripts/deliver-staff-push-once.mjs validates exact HTTPS origin/path, refuses redirects and never logs secrets. No scheduler or cloud extension is provisioned by this release. GoDaddy runtime/time limits and the scheduler provider still require verification. Do not use an in-process setInterval on a sleeping server as a delivery guarantee.

Unacknowledged, still-valid Pending events become eligible for Admin escalation at 120 seconds. A one-minute scheduler means actual escalation arrives after eligibility plus up to a scheduling interval and provider latency; not an exact 120-second SLA. Five jobs per invocation, four-second network timeout each and indexed seven-day queues keep load bounded for Free Plan use. No new paid Supabase project or Edge Function is required.

Delivery is at-least-once under process/network failures, not exactly-once. Unique event/user/kind rows, leases and stable per-event/per-kind notification tags limit repeats; initial and Admin escalation pushes are distinct intentional notifications, not retries; acknowledgement/processing stops subsequent claims. Provider acceptance is not proof that a human heard/read a notification. Any push notification sound is chosen by the OS. There is no foreground or background repeating audio loop; mute, Focus/Do Not Disturb and device restrictions are respected.

## Secrets — prepare after separate approval

Keep all values server-side except the VAPID public key, returned only to authenticated Staff setup. Never use NEXT_PUBLIC for private values. Required:

- STAFF_PUSH_ENABLED=false (default; keep off)
- STAFF_PUSH_VAPID_PUBLIC_KEY / STAFF_PUSH_VAPID_PRIVATE_KEY: matching P-256 pair
- STAFF_PUSH_VAPID_SUBJECT: real administrator mailto address or approved HTTPS contact
- STAFF_PUSH_WORKER_SECRET: separate random 32-byte secret
- SITE_URL and external STAFF_PUSH_DELIVERY_URL=https://the-approved-app-origin/api/internal/staff-push

The unexecuted helper `node scripts/prepare-staff-push-secrets.mjs /absolute/protected/path/staff-push.env` creates a new 0600 file outside Git and prints no key values; it refuses overwrite/repository destinations. Its parent directory must already be private. Configure Preview and Publish separately through approved hosting settings; never paste values into chat or commit them. Keep the key pair stable across deployment; rotation requires reviewed re-enrolment. No actual keys were generated during this task.

## Guarded activation sequence — approval still required

1. Address dependency audit blockers below; review exact migration/checksum and current owner-visible schema. Obtain a fresh protected Production backup and isolated application/Auth recovery plus migration rehearsal. Do not reuse old backup evidence as a guarantee of full-platform recovery.
2. Approve and execute ONLY this new migration once. Confirm config remains false/NULL; existing records, roles/grants and outlet settings unchanged.
3. Deploy matching code to an independently approved Preview with server flag off. Verify manifest MIME, icons, service-worker scope/header, staff login/session refresh/logout, outlet permissions and customer worker exclusion.
4. Prepare secrets privately, approve a one-minute scheduler and verify Node delivery request limits. Do not start the scheduler against Production yet.
5. After explicit activation approval, as postgres set only staff_push_private.config enabled=true and enabled_since=clock_timestamp(); set STAFF_PUSH_ENABLED=true in the intended environment and start the reviewed scheduler. Do NOT change booking switches. The activation epoch deliberately skips old Pending records.
6. On authorized test accounts/devices, install, click Enable Notifications, then Test Notification. Test queues a generic message for the current device and requires the worker to deliver. A test never creates a reservation.
7. In an approved synthetic non-Production test window, verify initial outlet delivery, one-device-per-user choice/failover, global acknowledgement without status change, Admin escalation, processing/revocation suppression, notification retry deduplication and device permissions. No real bookings were created by this task.

## Disable / rollback

Disable the server push flag and external scheduler; then, with separate approval, set only staff_push_private.config.enabled=false. Leave booking switches, accounts, bookings and existing audit intact. Normal reservation-list polling continues without any foreground sound; shared push acknowledgement is inactive. Never restore an old database over newer bookings. Keep private history for review; dropping the new schema/trigger requires an independent rollback plan and inventory. Logout removes subscriptions for that Auth session, plus the existing Auth logout/revocation workflow; previously accepted generic OS notifications cannot be withdrawn reliably.

## Release blockers / testing limits

No live APNs/FCM sends, physical Home Screen installation, notification permissions, real device sound or hosted GoDaddy scheduler tests have been performed. These require separate approval. Existing automated tests and isolated SQL tests cover authorization and queue transitions; they do not certify Production backup recovery or full Supabase-platform disaster recovery.

The 6 December 2026 local security review upgraded Next and eslint-config-next to 16.5.0, cross-spawn to 7.1.2 and typescript-eslint to 8.74.0 within compatible major ranges. After explicit approval, Zod was upgraded to 4.6.7 with UUID/date-time compatibility fixes and regression coverage. The final npm audit reports zero known vulnerabilities. No automatic audit fix or force upgrade was performed. See zod4-upgrade.md and staff-pwa-production-review.md for evidence and remaining gates; live push activation is still NO-GO pending infrastructure, database and device acceptance.

## Local validation results

TypeScript, ESLint, 180 automated tests and production build passed. Isolated native PostgreSQL concurrency checks passed, including concurrent delivery leasing and acknowledgement without reservation mutation. Eighteen Staff setup layout checks across English, Chinese and Malay at 320–1440px passed. Local HTTP checks verified manifest/icon MIME and the service-worker scope/no-store headers. Customer pages have no Staff manifest or setup surface. Actual service-worker control, physical installation and hosted delivery still require acceptance testing. Notification POST requests use a separate rate-limit bucket from customer booking submissions.

## Push-only revision — separate SQL review still required

The unexecuted 202612060001_staff_push.sql draft now includes only an opaque reservationId in worker preparation metadata for authenticated detail routing, and retains acknowledgement visibility for still-active Pending events rather than dropping it at 24 hours. Its current SHA-256 is 85d84b5e01b1fe94d7b42b93cc8f4395294f00f4a67853f34c24c2f9db4ac7bf. This changes no booking/capacity logic, new table or RPC signature. Review the revised draft before any installation; older checksums are superseded. The independent Admin audit hardening migration remains unchanged and unapplied. No Production migration, live push, scheduler or deployment was performed for this revision.
