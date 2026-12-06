# Zod 4 local compatibility upgrade — 6 December 2026

Approved scope: local development/tests, then commit/push only after all checks pass to codex/v2-production-runtime. No Supabase connection, remote SQL/migration, booking switch, Production reservation, Push activation, GoDaddy publication or Aburii change.

## Changes

Zod is pinned to 4.6.7, resolving GHSA-mrhx-c7xc-m3w5. This release also includes the previously reviewed local dependency hardening (Next/eslint-config-next 16.5.0, cross-spawn 7.1.2, typescript-eslint 8.74.0), GoDaddy main entrypoint/public registry configuration and preparation documentation. No force audit fix was used.

All application Zod usage was inspected: customer selection/reservation schemas, Staff actions/login/settings, private booking status token, push subscriptions and authenticated push actions. No imports of zod/v3, removed ZodError.errors API or Zod internals remain. Existing strict-object, passthrough, optional/default and discriminated-union APIs remain supported by Zod 4 and retain their existing behavior; unnecessary schema rewrites were avoided.

- Use z.guid() instead of the narrower Zod 4 UUID validator to preserve the existing 8-4-4-4-12 hexadecimal identifier contract, including legacy UUID-shaped values. Database UUID typing and authorization are unchanged.
- Use the supported z.email() and z.url() APIs. Push URL host/protocol/credential/port restrictions and key limits remain unchanged.
- Preserve the old Staff settings date-time pattern explicitly: valid calendar dates, optional seconds/fractions, Z and colon/basic numeric offsets. Zod 4's ISO helper narrows these formats. Original values continue to be passed unchanged to the same authorized database RPC; PostgreSQL remains responsible for interpreting/rejecting actual offsets.
- Full Name trimming/2–100 length, optional legacy firstName, phone normalization, consent, email, Malaysia date selection, guest coercion/integer limits and outlet bounds remain unchanged. The 15+ selector still requires an exact count; SS2 max35 and Sunway max40 remain authoritative and transactional database capacity logic is untouched. Large-party feature gates are unchanged.
- API responses still use existing generic error bodies/status codes, not raw Zod issue arrays. No Staff/customer values, tokens or passwords are added to logs. No translation/UI changes were necessary.

## Verification

A temporary external copy of the old installed Zod 3 was used only for 1,109 differential cases comparing success/failure and normalized customer payloads. It is not a runtime/test dependency or committed asset. Persisted regression tests cover legacy identifiers, five-script Full Names, every integral count through both outlet bounds, invalid/oversized fields, email/phone/consent, object strictness, Staff login errors, settings date-time formats, Cancel defaults, customer generic errors and private status-token responses. Existing tests cover rejection reasons, Rejected -> Confirmed, permissions, sessions/logout, WhatsApp, all five customer languages and all three Staff languages.

Zod 4 rejects unsafe integer counters outside JavaScript's safe integer range where Zod 3's int check was looser. This is intentional invalid-input hardening; actual guest counts and ordinary row versions remain compatible. Raw internal Zod issue formats differ between majors, but the application does not expose or depend on those formats.

Final verification: TypeScript PASS; ESLint PASS; automated tests 190/190 PASS; isolated native PostgreSQL concurrency/backup-restore fixture checks PASS; production build PASS; npm audit 0 vulnerabilities (including 0 high/critical). The concurrency suite covered overbooking races, rejection/reconfirmation audit preservation, large-party capacity, direct-read/RPC permissions and push lease deduplication. npm audit is a point-in-time known-advisory check, not proof of absence of all security defects. This upgrade does not verify hosted login, physical Safari/Android behavior, Production schema currency, backup recovery or real push delivery; existing PWA release gates remain in place. No database migration is required for the Zod upgrade.
