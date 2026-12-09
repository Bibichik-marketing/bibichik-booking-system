# Staff notifications — push only

This replaces the former foreground chime and 15-second repeating audio system. The audio hook, sound library, local alert queue and obsolete audio tests are removed. No browser audio unlock, Enable Sound button or repeating foreground banner remains. Customer pages, reservation rules, capacity, permissions and WhatsApp workflows are unchanged.

After separately approved SQL/secrets/deployment/scheduler setup, new Pending Online/Phone reservations generate Web Push for Admin plus the appropriate outlet Staff. One latest authorized subscription per account is chosen; unique event/user/kind rows, leases and stable notification tags suppress routine duplicates. Initial and two-minute Admin escalation notifications use separate tags. Delivery is at-least-once after network/process failures, so an absolute exactly-once guarantee is not claimed.

Tapping opens only /staff?reservation=<opaque UUID>. Login and the server-authorized reservation list still decide access; a different-outlet/archived/missing booking cannot be opened through a crafted identifier. No name, phone, reference, date or token is sent in the notification payload. The service worker caches nothing and never acknowledges or changes status.

In Pending reservation details, Acknowledge saves shared acknowledgement through the authorized RPC and stops future escalation without confirming/rejecting. Processing or expiry also suppresses subsequent delivery. Setup and acknowledgement state polling are not audio or notification loops. Device permissions, Home Screen installation requirements and OS notification sound/Focus settings remain authoritative.

Keep STAFF_PUSH_ENABLED disabled. Before approval there are no push alerts or sound fallback; Staff continue monitoring the ordinary five-second-refresh reservation list. The revised push migration, secrets, background delivery and physical-device acceptance remain separately gated. No Production SQL or live delivery was performed.
