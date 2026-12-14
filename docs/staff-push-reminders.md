# Staff default notifications and arrival reminders

App notification preferences are on by default: already-authorized devices automatically subscribe on login; there is no in-app Disable Notifications button. New devices still require the OS/browser permission gesture and iOS home-screen installation. System-level blocking is respected. Logout still removes the session subscription. Global delivery/DB rollout gates remain unchanged.

New alert:
- English: You have a new reservation.
- Chinese: 您有一笔新预约。
- Malay: Anda mempunyai tempahan baharu.

Arrival reminder:
- English: [Customer name]’s reservation is in 30 minutes.
- Chinese: [Customer name] 的预约将在30分钟后开始。
- Malay: Tempahan [Customer name] dalam 30 minit.

Names appear only in the reminder body (including device lock-screen previews when enabled); no phone, email, note or customer data is placed in navigation URLs. The fixed Staff route receives only the existing opaque booking ID. Notification titles are BiBiChik.

## Rollout order

1. Save and verify a backup of existing push function definitions and affected schema/config. Confirm the target project is BiBiChik, not Aburii.
2. Apply only supabase/migrations/202612140001_staff_push_reminders.sql as postgres. It creates an independent reminder queue and replaces claim_v1 with a compatible bounded aggregator. Reminder config starts false; no live delivery is activated by installation. Existing new/escalation/test delivery remains available.
3. Manually update/publish the latest GoDaddy application. Do not activate reminders with the previous worker: it cannot dispatch reminder-channel leases.
4. After verifying the deployed worker includes staff_push_reminder_prepare_v1, explicitly activate:
   UPDATE staff_push_private.reminder_config SET enabled=true WHERE id=true;
   Do not change enabled_since, VAPID secrets or the existing Cloudflare scheduler.
5. Check the existing delivery worker's scheduled run, verify reminder queue state, and perform a separately authorized real-device check. No synthetic production reservations are required for migration.

The existing minute worker scans Confirmed bookings in their final 30 minutes before Malaysia arrival. Late confirmations within that window are included. Each authorized active Admin and matching outlet Staff user gets at most one successful delivery per reservation/arrival instant, using the existing one-chosen-device-per-user behavior. Retries have stable notification tags. Modified arrival times create a distinct reminder identity; the old time is invalidated before sending. New-booking acknowledgements do not suppress reminders.

No reminders are generated/sent after arrival or for Pending, Cancelled, Rejected, Expired, No-show, Seated, Completed or archived reservations. Membership/session/booking/time are revalidated immediately before each send. Global disabled delivery remains disabled. At most five combined new/reminder jobs are leased per worker call; urgent reminders have priority. Existing lease retries and endpoint validation remain bounded. Delivery time can vary with scheduler, network and device settings.

Pause only arrival reminders:
UPDATE staff_push_private.reminder_config SET enabled=false WHERE id=true;

Reservation records, booking/capacity rules, permissions and WhatsApp actions are unchanged. The reminder queue stores no copy of customer names; the current name is read only when preparing a permitted reminder.
