# IntelliPark interactive demo (shared database)

The one-click demo shares the existing MongoDB database, real parking slots and bookings with normal users. No separate Atlas database or additional MongoDB URI is needed. The existing `MONGO_URI` remains the connection for both modes.

A demo visitor receives an opaque HttpOnly cookie, a temporary user in the existing `users` collection, and a session in `demo_sessions`. Demo users always have the actual database role `user` and cannot sign in through the ordinary password/JWT routes. User/Admin View switching changes only the server-verified demo perspective. Demo booking rows are stored in the existing `bookings` collection and explicitly marked `isDemo: true` with `demoExpiresAt`.

- Both modes see the same live parking facility, exact date/time conflicts, and aggregated counts. Future reservations block their booked times; a slot becomes occupied when an active reservation covers the current time.
- Demo reservations appear in the real admin bookings list labelled Demo booking. The demo admin sees shared reservations anonymized and may manage only their own demo bookings. Real customer names, emails and actual booking identifiers are never exposed to demo admins. Shared slot editing and other users' bookings are read-only in demo.
- Demo sessions expire after 10 days; expired demo users/bookings are removed by partial TTL indexes and cleanup. Normal accounts and reservations do not expire. Reset Demo deletes only the current demo account's reservations, resets its profile and starts a fresh 10-day period. Exit Demo preserves that demo until expiry. No live slot is deleted by demo expiry.
- To limit interference with availability, a demo visitor can hold two confirmed reservations, each up to 4 hours, inside its 10-day period. The backend serializes overlapping writes across real and demo requests with database-backed locks.
- Older isolated demo sessions do not migrate to the shared database: affected visitors receive fresh demos. The old demo database need not be deleted; its existing session TTL will clean expired records. Existing real users/bookings remain intact.

## Test and deploy

From `backend`, run `node --test tests/demoSession.test.js`. Start the existing local backend and frontend; use a real user to book a future time, then launch Demo and verify the time is unavailable. Create a separate demo booking, switch to Demo Admin, verify both rows are visible (real row anonymized/read-only), and confirm the demo booking also appears under a real administrator's account. Reset Demo and verify the real reservation is still present. The local in-memory DB is temporary across backend restarts; Atlas provides production persistence.

Deploy the backend and frontend together. The existing MongoDB database user must be able to create indexes/collections in its current database. Before sharing a production demo, rotate or disable any legacy hardcoded real admin credentials; this change does not modify existing users' passwords.
