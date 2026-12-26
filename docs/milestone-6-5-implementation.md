# Milestone 6.5 — Optimal and explainable settlements

Implementation plan after [balance explanations](milestone-6-implementation.md) and before PWA work. Follow the [architecture](architecture.md) and [repository guidance](../CONTEXT.md).

## Product contract

- Cap each group at **20 members**, counting the creator, placeholders and people with zero balances. The app has no oversized groups. No legacy group audit or migration is needed.
- Simplified must return the **globally smallest number of positive transfers** that preserve every member's balance. Optimize across the entire group, including disconnected debts. No greedy fallback. If the calculation cannot complete, return a retryable failure and leave the previous settlement and event flags untouched.
- Explain who originally owed whom, how much of each obligation changed hands and how the suggested payment settles it. Allow reassignment across unrelated events. Distinguish an exchange of payments from paying through an intermediary.
- Keep Direct matching, shares, rounding, coverage, refunds, permissions and finalisation semantics intact. Preserve existing saved results exactly.
- For equal transfer counts, prefer familiar recipients and simple explanations. Only transfer count has a global optimality guarantee. Use stable member and event IDs for deterministic decisions.

## 6.5.1 — Enforce capacity

Add one Core capacity rule and apply it in `Book.AddMember`, group validation before settlement, and the API's `GroupService.CreateGroup` and `AddMembers`. Count normalized, nonblank names after existing validation. Creation allows 19 additional names. For additions, count persisted memberships under the existing group write lock before creating placeholders. Reject an oversized batch atomically with a stable error code such as `group_member_limit`.

Show remaining places in the shared member-name input on creation and addition. Keep typed names when the server rejects a stale submission, refresh capacity and show the localized error. At capacity, disable additions while keeping invites, claims and renames available. Claiming an existing spot consumes no new place.

**Verify** creation at 20 and 21, blank entries, batch overflow without orphan users, claiming at capacity and removal of an eligible placeholder followed by an addition. Race two additions for the last place against PostgreSQL. Exactly one succeeds.

## 6.5.2 — Compute the minimum in Core

Add `OptimalSettler` behind `Explainer.SettlerFor` for Simplified. Keep `GreedySettler.Match` for Direct's event matching. Use `BalanceCalculator.Balances` as the authoritative input, including repayments where supported. Validate the group cap before allocating any tables. Exclude zero balances only from the optimizer, retaining those members for explanations.

Sort by member ID and assign dense bit positions. Use exact currency amounts throughout. Check the maximum aggregate amount before choosing a fixed-width minor-unit representation. Use exact decimal sums if a 64-bit minor-unit sum cannot be guaranteed. Reject inconsistent nonzero group totals. Empty input yields no transfers.

### Subset dynamic programming

For each mask of members, store its balance sum, the best number of zero-sum prefixes in any ordering of those members, and one predecessor for reconstruction.

```text
sum[0] = best[0] = 0
for mask from 1 through (1 << n) - 1
    bit = lowest set bit of mask
    sum[mask] = sum[mask without bit] + balance[bit]
    prev = predecessor with greatest best[mask without one set bit]
    best[mask] = best[prev] + (1 if sum[mask] == 0 else 0)
    parent[mask] = prev
```

Walk parents backward, reverse the resulting member order and cut it wherever the cumulative balance returns to zero. Each block settles independently. Within each block, match an outstanding debtor to a creditor for the smaller remaining amount. Prefer pairs with remaining Direct obligations, then greater original overlap, then stable IDs. Compare the resulting plan with Direct and the previous greedy candidate only when their counts equal the proven minimum. Rank eligible plans by total amount retained on original directed pairs, then fewer reassigned pairs, then lexicographic transfer order. Never use a candidate with more transfers. Restrict candidates to net debtors paying net creditors.

**Why this works.** Every zero-sum partition can be ordered block by block, and every zero-sum prefix boundary yields such a partition. The recurrence tries every possible last member. If the maximum number of blocks is k, any settlement graph has at most k connected components among nonzero members, since each component must balance. Connecting n members in those components requires at least n − k transfers. Matching within each block uses at most its size minus one transfers, attaining that bound. Routing through zero-balance intermediaries cannot improve it.

**Verify** against an independent exhaustive search on small integer cases. Check conservation, positive amounts, no self-payments, deterministic output under shuffled input, and count no higher than Direct. Include all-zero, exact pairs, repeated values, USD cents, whole VND, refunds and groups with 20 nonzero members.

## 6.5.3 — Explain every transferred amount

Refactor `DirectSettler` to expose its existing per-event matches as attributed obligations. Retain event ID, sender, recipient and amount. Preserve repayments as separate adjustments. Net opposite amounts in stable date and ID order, recording cancellations and residual amounts. Confirm that aggregating the residuals reproduces Direct exactly. Multiple-payer allocation follows the existing matching rule and must not be presented as a historical cash payment.

1. Give each suggested transfer a stable ID within the calculation. Add its **reversed** edge to the original residual obligations. Keep parallel amounts and their sources distinct.
2. Consume exact pair overlaps first. Then repeatedly follow positive edges in a stable order until a vertex repeats. Extract the cycle, subtract its smallest remaining amount from every edge and record the ordered legs and amount. Each iteration exhausts at least one edge. Conservation guarantees that the residual graph stays balanced.
3. Classify cycles with no reversed legs as cancellations, one as a direct payment or chain, and several as a reassignment. A single payment can contain multiple portions. Store each cycle once and reference it from every affected transfer. Group repeated event portions for display without losing their sources.
4. Verify that each original obligation is consumed exactly once across offsets and cycles, and that all portions of every suggested transfer sum to its amount. Replaying the evidence must reproduce the original net balances. Fail the calculation if evidence is incomplete.

Keep the explanation factual. The decomposition is one valid way to reconcile the amounts. Avoid claiming the optimizer followed a particular event chain or that every exchange independently saved a transfer.

## 6.5.4 — Share calculations and freeze evidence

Introduce an immutable Core result containing balances, transfers, attributed obligations and evidence. Let `Explainer` project per-member timelines and transfer references from this result. Keep CLI settlement and explanation commands working. Avoid running the optimizer for simple balance reads or Direct requests.

- In `SettlementService`, build one result per calculation. In particular, `Finalise` must reuse the preview result for every member instead of calling the optimizer inside the member loop. Test with an invocation counter. Separate HTTP reads may recompute deterministically. Keep authorization and revision checks on every request.
- Include an algorithm version in the opaque preview token so an old preview cannot silently finalise with different recipients. Keep `groupRevision` mode-independent. Preserve creator checks, group locking, stale-preview conflicts and atomic writes.
- Return structured IDs, amounts, evidence kinds and ordered legs on live preview and member reads. Send only relevant evidence on a member read, including the other legs required to explain an exchange. Keep localized prose in the client.
- Write snapshot schema v2 with the evidence stored once alongside the reviewed transfers, names, events and member explanations. Read v1 with its existing notes and figures. Never recompute an archived settlement. Keep `SnapshotMembers` working for both versions. Use the existing JSON storage and regenerate OpenAPI and TypeScript contracts.
- Test current versus saved equality, stale preview rejection, v1 fixtures, v2 round trips, membership permissions, and replacement after edits and deletions.

## 6.5.5 — Show “Why this payment?”

Share an accessible disclosure between Settle up and the member breakdown. Start collapsed. Show the original obligation, the amount redirected and the person whose payment it replaces. Use the viewer's perspective for incoming and outgoing transfers and names for other members. Provide English and Vietnamese copy and the shared money formatter.

| Case | Example of the expanded explanation |
| --- | --- |
| Direct portion | You owe Alice $6 for Dinner. |
| Chain | You owe Alice $50 for Dinner. Alice owes Charlie $50 for Taxi. Paying Charlie settles both amounts. |
| Exchange | You owe Dana $4. Ben owes Cara $4. You pay Cara that $4 and Ben pays Dana instead. |
| Mixed payment | Of the $10 you pay Cara, $6 was already owed to Cara and $4 replaces your payment to Dana. |

Show an itemized list for multiple portions and a full exchange view for longer cycles. Explain what is cancelled when there are no transfers. Link supporting events using the relevant member's context, even when the viewer took no part in that event. Preserve Back, scroll, mode and snapshot identity. Saved evidence uses frozen names and saved detail routes only. Keep the v1 fallback clear when detailed evidence is unavailable.

## 6.5.6 — Acceptance and performance

| Fixture | Required outcome |
| --- | --- |
| Balances +8, +7, +5, −12, −8 | Three transfers. Pair −8 with +8. The old greedy calculation takes four. |
| Bob owes Alice 50 and Alice owes Charlie 50 | Bob pays Charlie 50. Both original events appear in the explanation. |
| A owes C 6 and D 4. B owes C 4 and D 6. | Two payments of 10. Prefer A to C and B to D, with 6 retained and 4 exchanged per payment. |
| A owes C 6 and D 4. B owes E 6 and F owes E 4. | Three payments across disconnected networks. A pays E 10, B pays C 6, F pays D 4. Explain both portions of A's payment. |
| A owes B 5, B owes C 5, C owes A 5 | Zero transfers with cancellation evidence. Direct remains unchanged. |
| A and B each owe separate recipients 5 | Keep both original pairs when reassignment offers no saving. |

At 20 nonzero members the DP uses 1,048,576 masks and 10,485,760 single-bit predecessor checks. Use flat arrays, avoid per-mask collections and check cancellation periodically. Benchmark Release builds on repeated and distinct balances, a single indivisible block, and many event fragments. Measure cold and warm latency, allocations, peak memory, evidence size and group lock duration for preview, explanation and finalisation. Exercise concurrent requests. Bound concurrent work if necessary and honor request cancellation without returning approximate results.

Run Core and PostgreSQL API tests, EF model and OpenAPI drift checks, frontend tests, lint, type checking and production build. Run a two-session browser scenario covering a mixed exchange, finalisation, frozen details, replacement, keyboard navigation and both languages at phone and desktop widths. Record measured results and remaining limitations.

Deliver each step in focused Conventional Commits with its tests. Add one lesson per step under `lessons/` following [project guidance](../CONTEXT.md). Stop before Milestone 7.
