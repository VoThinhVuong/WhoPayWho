# Milestone 6 — Balance explanations

Balance explanations extend [settlements](milestone-5-implementation.md). The implementation lessons cover [consistent reads](../lessons/06-1-consistent-reads.md), [the timeline](../lessons/06-2-reading-balances.md), [saved event details](../lessons/06-3-frozen-details.md) and [browser verification](../lessons/06-4-breakdown-verification.md).

## Outcome and navigation

Anyone in a group can answer “How did my balance change?” and “Why am I paying this person?” for the current calculation or the latest saved result. Keep the main breakdown compact. Open a separate page for event details. Keep the experience in the app.

- **See breakdown** on the group balance opens the viewer's current balance, even if it is zero. Identify the viewer by myMembershipId. A member picker includes placeholders and allows inspecting any member. Show a clear member name above the figures.
- On Settle up, make each sender and recipient accessible by name with a link to their breakdown. Include **My breakdown** for those with no transfers. Preserve the current mode or saved context. Back returns to the originating screen and scroll position. **See transfers** returns to the corresponding group-wide list.
- Current and Latest saved remain explicit. Label the saved view with its finalisation time and mode. Never imply that a member added later had a zero balance in a result they did not belong to. Show that they were absent and offer the saved member list.
- Keep the group-wide list on Settle up. On a member’s breakdown show only their relevant transfer suggestions, clearly distinguishing incoming and outgoing amounts. Include a short explanation if Simplified introduces a different counterparty. Avoid assigning a particular simplified transfer to an individual event.

## Compact breakdown

```text
← Balance breakdown            Trip
Current · Simplified       Bob (You) ▾

You owe                  220,000 ₫

9 Dec   Tickets             +80,000 ₫  ›
        Balance             +80,000 ₫
10 Dec  Dinner             −300,000 ₫  ›
        Balance            −220,000 ₫

Suggested transfer
Bob pays Alice              220,000 ₫
[ See transfers ]
```

Each row shows the date, title, signed change and running balance. Preserve server date and event-ID order, oldest first. A short explanation describes paid minus share. Give positive and negative values text equivalents for screen readers. Treat date-only values as calendar dates and finalisation timestamps as local instants. Use the shared currency formatter, including USD cents and whole VND. On desktop keep the compact timeline alongside the member summary. Keep item lists and split rules on separate pages.

### Detail pages

- Current rows link to the existing event page. Show the selected member's paid amount, effective share after coverage, net and resulting balance in context. Reuse the existing event details for payers, split rules, items and coverage. If a concurrent edit, deletion or accounting change makes the row stale, prompt for refresh rather than silently pairing mismatched numbers.
- Saved rows open a dedicated read-only detail page built from the saved event, member names and explanation lines. Include the same personal calculation, original inputs, payment contributions, item owners, coverage and shared remainder participants. Reuse presentation components without live mutation controls. No requests to a current event endpoint, even if the source still exists.
- Explain refunds with signed arithmetic and a “Received” label. For example, receiving $30 with a personal refund share of $10 gives a change of −$20. Show which member covers another and which share they ultimately bear. A person with a covered share may have a zero-change row. Preserve it when returned by Core.
- Distinguish no relevant events, zero after offsetting events, a member absent from the latest result, a missing result, and a failed request. A member can have a zero net and two opposite-direction transfers in Direct mode.

## Routes and data

Routes below are relative to `/g/:groupId`. Extend both frontend return-path checks and the Google destination allowlist for valid routes only. Validate group, member and event IDs within their context.

| Route | Source |
| --- | --- |
| `/breakdown/current/:mode/:memberId` | GET `/groups/{groupId}/members/{memberId}/explanation?mode=…` |
| `/events/:eventId` | Existing current detail, preserving selected member and return location in navigation state |
| `/breakdown/latest/:memberId` | Latest snapshot, matched by saved membership ID |
| `/breakdown/latest/:memberId/events/:eventId` | Same snapshot, matched by saved event ID |

Use TanStack Query keys scoped to account, group, source, mode and member as applicable. Pass cancellation signals. Keep the server authoritative for amounts, rounding, running balances and matching. Use the snapshot’s stored member explanations to project saved per-member event rows by event ID. Index them once. Do not run the current settlement algorithm against archived inputs.

For live consistency, expose a mode-independent opaque group revision derived from the existing CalculationVersion on the current preview, explanation and event detail responses. Read it in the same transaction as the calculation. Refresh when revisions differ. Keep previewVersion opaque and reserved for finalisation. Keep additions on live responses only. No migration or new snapshot format expected.

For saved navigation, retain the reviewed snapshot identity (preview version and settledAt) in navigation state. If another finalisation replaces it mid-navigation, show a replacement notice and return to the latest overview. A direct deep link resolves against the latest result only. Never substitute a live event when the saved ID is missing.

Use existing note presence plus mode and sender/recipient IDs to choose translated messages. For a selected member other than the viewer, use names instead of “you”. Never display the raw English note in Vietnamese. Explain that Simplified can change who pays whom without changing net amounts. Avoid claiming that the algorithm always finds the fewest transfers.

## Implementation sequence

| Step | Work | Verification |
| --- | --- | --- |
| 6.1 | Introduce current and saved read models, identity checks, query hooks and protected routes in `features/breakdown`. | Contract, stale response, account switching and invalid-route tests. |
| 6.2 | Wire group and settlement links, member picker, timeline and transfer explanations. | Check signed values, ordering, zero states and both modes. |
| 6.3 | Extract reusable event detail presentation and add read-only saved details. | Compare current and saved results after rename, reopening, editing, deletion and replacement. |
| 6.4 | Verify bilingual flows across devices and sessions. | Test keyboard navigation, screen-reader names, long titles, narrow layouts and browser Back. |

## Acceptance scenarios

1. Use the settlement fixture with Bob's 120,000₫ tickets dated 9 December and Alice's 900,000₫ dinner dated 10 December. Bob paid 120,000₫ and bears 40,000₫ on tickets, then bears 300,000₫ on dinner. Verify +80,000₫ followed by −220,000₫. The final running value equals Bob's current balance and incoming transfers minus outgoing transfers.
2. Finalise. Bob's current list is empty. His saved breakdown still ends at −220,000₫. Add a taxi, rename a member, reopen and delete an original event. Verify the saved page retains its original names, inputs, dates and figures. Replace the result from another session and verify the replacement notice.
3. Test the Direct chain and Simplified alternative from Milestone 5. Show the redirected payer and recipient explanations with the correct perspective. Changing modes leaves every event line and net unchanged.
4. Verify all five split methods, personal items entered for multiple people, full item allocation with no remainder sharers, service charges, discounts, multiple payers, an excluded payer, outside coverage and refunds. Verify 100₫ and $100 divided three ways, including the extra minor unit. Test same-day ordering by ID.
5. Verify permission denial for outsiders, no stale data after logout, and no creator-only actions on saved details. Both English and Vietnamese must work on mobile and desktop.

## Delivery gate

Run the same backend, OpenAPI, EF, frontend, build and browser checks as Milestone 5. Add regression tests with each focused Conventional Commit and one implementation lesson per step following [project guidance](../CONTEXT.md). Stop before PWA work. Payment tracking, export, historical snapshot browsing and event revision history remain outside both plans.
