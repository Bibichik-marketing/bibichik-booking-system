# Reservation advertising measurement

Dataset: 2421125865297745. The superseded ID was never installed.

Scope: customer reservation routes on sc5jbn7m61.c39.airoapp.ai only, including EN/ZH/MS/JA/KO. Development, preview, demo, Staff and private status pages are excluded. No root-layout pixel is installed.

Advertising measurement defaults on without a popup. A collapsed Privacy choices control follows the reservation footer and allows visitors to disable or re-enable measurement. Previously saved opt-outs remain respected. The booking consent checkbox is independent of this preference. Disabling advertising measurement never blocks a reservation. Storage errors fail closed.

PageView runs once per customer reservation pathname per document. Lead runs only after the reservation API successfully returns a booking reference; Pending and Confirmed submissions both qualify. Failed requests, validation errors, demos and Staff phone bookings do not emit Lead. The request UUID deduplicates Lead in memory/session storage and supplies an eventID. Tracking failures cannot turn successful reservations into failures.

No advanced matching data is supplied. AutoConfig is disabled. Explicit event parameters contain only a generic content_name; customer name, phone, email, special requests, reference and status tokens are not included. Meta's own script processes page URL, browser/device signals and cookies after consent. Automatic event configuration in Meta Events Manager should remain off to avoid duplicate Leads.

Validation: node --test tests/meta-reservation-pixel.test.mjs, existing test suite, TypeScript, ESLint and production build. Tests mock Meta; they do not send live advertising events or create production reservations.

Manual rollout: update GoDaddy preview from codex/v2-production-runtime, then publish when ready. In Events Manager for this dataset, use Test Events to open the production reservation page. Verify one PageView; verify Lead with a separately authorized genuine booking request. A click on the Submit button alone must not count. Meta Ads Manager link clicks are distinct from Pixel page visits and accepted booking requests. Consent denial, blockers and attribution settings can reduce measured totals.
