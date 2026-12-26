# Milestone 5 — Settlements

Planning document. Start implementation only after approval. Follow the [architecture](architecture.md) and [accounting rules](milestone-2-5-implementation.md).

## Outcome

From a group, anyone can see one list of suggested transfers and inspect the events behind it. Only the creator can finalise. This saves the reviewed result and marks its events accounted for. No money moves and the app never claims a transfer happened.

## Review flow

1. Replace the group’s **Settle up** placeholder with a real link. Keep it available even at zero net balance.
2. Show **Current** and **Latest saved** as separate destinations. Label the current result as a preview. Display the group, currency, mode and number of included events. Show all transfers once in server order, with sender, direction in words and amount. Use membership IDs, show “You” alongside the viewer’s group name and keep placeholders visible.
3. A collapsible included-events list shows date, title and signed total. Only unchecked events qualify. The creator follows **Manage events** back to the group to change accounting status. Explain that checking an event immediately excludes it from everyone's live balances. No second selection state or temporary subset. Return to a fresh preview.
4. Keep results in-app. No copy, export, public links, payment buttons, bank details or payment status. Do not add a transfer-specific breakdown link until Milestone 6 is available.

### Example on mobile

```text
← Settle up                      Trip
[ Current ]       [ Latest saved ]

Preview · 2 events · VND
Mode                 Simplified

Bob (You) pays Alice     220,000 ₫
Chi pays Alice           340,000 ₫

▸ Included events (2)
Suggestions only. No money moves.
```

Use the shared Money component for actual currency formatting. On desktop place included events alongside the transfers. Keep one reading order, text labels for direction, keyboard navigation and visible focus. Provide English and Vietnamese copy for all states, including errors.

## Confirmation and recovery

- Only the group creator, including a guest creator, sees **Finalise**. Show a confirmation dialog with the reviewed mode, number of events, transfer count and a warning that the previous saved result will be replaced. Explain that the events leave current balances and that saving does not confirm payment. Cancel writes nothing.
- Freeze the reviewed version and mode while confirming. If a refresh changes either, close the dialog and prompt for review. Submit only the reviewed pair. Disable duplicate clicks and offline submission. Never retry the write automatically.
- On success show the returned saved result, with local date and time and a read-only mode. Refresh active balances, dashboard, events, event details, previews, latest result and explanations. Only one saved result exists per group. New events start a separate current calculation.
- On stale or empty 409, reload the current calculation and require a new review. Handle reconciliation separately. On 403 refresh permissions. On missing group or lost membership clear private group data and use the existing group gate. On uncertain network or server failure refresh both views and direct the creator to inspect the latest result before retrying.
- With no unchecked events, show an empty current state and disable finalisation. With unchecked events and zero suggested transfers, explicitly allow the creator to account for those events. With no saved result, show a first-use message. Failed reads offer retry and never masquerade as an empty list.

## Entry and mode decisions

- Use authenticated routes under `/g/:groupId/settle`. The bare route checks a fresh preview. If it includes any events, open `/current/:mode`. Otherwise open `/latest` if a saved result exists, falling back to the empty Current screen on 204. A failed latest read must offer retry. Resolve the bare route with history replacement. Explicit tab choices, deep links and browser Back must stay on the chosen result even if the data changes.
- Start from the group default. Anyone can switch the current preview privately between Simplified and Direct. Preserve mode in the route when inspecting details or returning from event management. Never persist a preference to the group. Only the creator's reviewed mode is stored in the saved result. Show a single list for the selected mode, never combine alternatives.
- Simplified matches the largest outstanding balances across the group. It can redirect a transfer and often reduces the number of transfers. Avoid promising a minimum. Direct matches per event and nets opposite transfers between each pair. With multiple payers, show the translated fixed-order matching note. Neither mode changes anyone's net balance.
- A zero net balance can coexist with incoming and outgoing Direct transfers. Replace ambiguous “all settled” labels on group and dashboard balance cards with neutral zero-balance wording when active events exist. Decide “no transfers” from the actual list.
- Suggested labels include **Current / Hiện tại**, **Latest saved / Lần chốt gần nhất**, **Finalise / Chốt sổ**, **Simplified / Rút gọn**, **Direct / Trực tiếp**. Use existing bilingual Playful Social controls and a mobile action bar clear of notifications.

## Implementation sequence

| Step | Work | Verification |
| --- | --- | --- |
| 5.1 | Wire authenticated routes, return paths including Google, query keys, abort signals, typed client and translations. | Reject invalid destinations. Isolate accounts, groups, modes and saved results. |
| 5.2 | Build group entry, preview, mode switch, event review and empty states in `features/settlements`. | Check default routing, rapid mode changes, placeholders and signed refunds. |
| 5.3 | Add creator confirmation, conflict recovery, cache refresh and read-only saved result. | Verify double-click, stale review, unknown outcome, replacement and member restrictions. |
| 5.4 | Run integrated browser and accessibility checks. | Verify two authenticated sessions, mobile and desktop in both languages, keyboard and long names. |

Use existing endpoints under `/groups/{id}` and the generated contracts. GET `/settlements?mode=…` returns included IDs, transfers, currency, note, mode and opaque version. POST `/settlements/finalise` accepts only mode and previewVersion. GET `/settlements/latest` returns a snapshot or 204. Normalize 204 to null in the query function because TanStack Query requires defined data. Use private account-scoped keys and pass AbortSignal through the existing client.

For a coherent review, propose adding member names and lightweight included-event summaries to the live preview response from the same repeatable-read calculation. Keep existing fields and use a separate live DTO so stored snapshots remain compatible. This avoids mixing an old title or amount from the group cache with a newer version. No new settlement algorithm, schema migration or snapshot rewrite is expected. Read saved names from snapshot explanations and saved events from the snapshot itself. Never look them up from live rows. Translate the existing Direct note by its presence and mode, without parsing English text.

## Acceptance scenarios

1. Alice pays 900,000₫, Bob pays 120,000₫ and both events split equally among Alice, Bob and Chi. Simplified suggests Bob pays Alice 220,000₫ and Chi pays Alice 340,000₫. Bob can compare modes without changing Alice's screen or group settings. Bob cannot finalise.
2. Alice opens confirmation. Bob changes an event. Alice's stale submission leaves all events and the previous result intact. Refresh, review and finalise once. Both events are checked, active balances clear and Settle up now opens Latest saved. Confirm the returned mode and amounts.
3. Chi adds a 300,000₫ taxi shared equally. Settle up opens Current. Alice and Bob each owe Chi 100,000₫. Reopen, edit or delete a prior event and check the saved result stays unchanged until the next finalisation. Verify the replacement warning and one-result retention.
4. A pays $10 solely for B. B pays $10 solely for C. Direct shows B paying A and C paying B. Simplified shows C paying A. B's net is zero in both. Test a three-person cycle where every net is zero, Direct still has transfers and Simplified has none.
5. Cover no prior result, manually checked events, a nonempty zero-transfer preview, a refund, multiple payers, USD cents, VND rounding and an unclaimed member. Verify the saved view never implies real payment.

## Delivery gate

Run .NET Core and PostgreSQL tests, OpenAPI drift and EF model checks, pnpm lint, tests, build and Playwright with two sessions. Include focused component tests for each step. Save one implementation lesson per step under `lessons/` following [project guidance](../CONTEXT.md). Use focused Conventional Commits with related tests. Stop for approval before [Milestone 6](milestone-6-implementation.md).
