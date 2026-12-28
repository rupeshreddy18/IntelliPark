# Verified overstay and compensation

The booking price remains $5/hour. An administrator records physical arrival and departure. The server records actual departure, not the scheduled end. Expired reservations without verified arrival may be closed as no-shows (no overstay penalty).

- If no later reservation is affected, allow five minutes of grace; charge $7.50/hour (1.5x rate), prorated by elapsed time beyond grace.
- If a later reservation is affected, waive grace and charge the full late interval. Credit the affected reservation for its actual blocked time, proportional to its original price. Credit is capped at its original price, and the penalty is at least the total of all credits.
- A checked-in reservation cannot be cancelled. A subsequent driver cannot check in until the previous vehicle is checked out. The slot reads as occupied while a real vehicle is still checked in. New bookings are blocked while that vehicle is overdue.
- Check-out settles once and stores the penalty and compensation allocations in a single booking document. Repeated checkout returns the original settlement. Incoming credit totals are derived from the settled records.
- Parking is open 24 hours. End times at or before the start clock time fall on the next day; equal clock times represent a full-day booking. Overnight reservations, occupancy, and penalties use both calendar dates. Times follow the existing server-side scheduling convention. No historic bookings are assumed to have checked in.
- The overstay penalty becomes payable in My Bookings. A real customer pays cash at the parking desk; a real admin confirms cash received once. Demo users may simulate paying or the demo admin may simulate receiving cash. The booking price and credit are unchanged; this tracks only payment of the penalty. No payment gateway, real online payment, physical sensor, or automatic vehicle detection is connected.

## Example

A 16:00-17:00 booking is verified to leave at 17:20. A subsequent 17:00-18:00 reservation on the same slot loses 20 minutes. The first booking receives a $2.50 penalty and totals $7.50. The second receives a $1.67 credit and totals $3.33. Both can see their own assessment in My Bookings.

## Demo

Book two consecutive one-hour intervals on the same parking slot under the same demo session. Switch Demo Mode to Admin, check in the first booking, then select **Record overstay**, enter a whole number of minutes (1 to 14,400), and confirm. The first booking shows the penalty; the second displays the credit. Switch back to the demo user view to see the booking ledger. Demo simulations do not change real customer balances or physical attendance. The existing ten-day demo expiry remains unchanged.
