# Milestone 2.5 — API readiness for the group screens

**Implemented · follows [Milestone 2](milestone-2-implementation.md) · enables Milestones 3–6**

A member can ask “Who should transfer how much, to whom, and why?” The group leader can save the answer and start a fresh calculation. The app does not track whether anyone sent money.

## Agreed behaviour

The leader is the group's existing creator, including a guest creator. A claimed membership gives the account ordinary member permissions. Use the signed-in user's membership ID for calculations.

| Action | Any member | Leader |
| --- | --- | --- |
| Add an expense, including after finalisation | Yes | Yes |
| Edit or delete an unchecked expense | Yes | Yes |
| Edit or delete a checked expense | No | Untick it first |
| Tick or untick an expense | No | Yes |
| Preview transfers and inspect explanations | Yes | Yes |
| Finalise the current preview | No | Yes |
| View the latest saved result | Yes | Yes |
| Rename the group or remove an unclaimed spot without financial history | No | Yes |

- **Unchecked** expenses count toward current balances, suggestions, explanations and the dashboard. New expenses start unchecked.
- **Checked** means accounted for. A leader can exclude an expense manually. Ticking by hand never creates a snapshot or confirms a payment.
- **Preview** reads all unchecked expenses. Anyone can repeat it without changing group state.
- **Finalise** saves one snapshot on the group and checks exactly the expenses in that preview. The next finalisation replaces the snapshot. There is no snapshot history.
- **Untick** puts the expense back into the current calculation. Warn the leader that it may already have been settled outside the app. Unticking, editing or deleting a source expense leaves the saved snapshot unchanged.
- Choose VND or USD per group. The first financial entry permanently locks the currency, even if later deleted. Keep totals separate by currency and direction.

Out of scope are payment tracking, repayment confirmation or voiding, permanent group closure, expense revisions, currency conversion, ownership transfer, and full member departure or deletion workflows. This plan supersedes the earlier repayment-based proposal for the web app. Keep the CLI working.

### Example to use in acceptance tests

Alice pays 900,000₫ for herself, Bob and Chi equally. Bob pays 120,000₫ for the same three people. Both expenses are unchecked.

1. Bob previews. Alice is owed 560,000₫, Bob owes 220,000₫ and Chi owes 340,000₫. Nothing is written.
2. Alice finalises. Both expenses are checked. Active balances are zero. The latest result still shows the two suggested transfers to Alice and how each amount was calculated.
3. Chi adds a 300,000₫ taxi shared equally. Only the taxi counts. Alice and Bob each owe Chi 100,000₫.
4. Alice unticks Bob's expense. It re-enters the calculation alongside the taxi. The saved result from step 2 stays intact.
5. Alice finalises again. The saved result now covers Bob's expense and the taxi. The first snapshot is no longer available.

See the [implementation and migration notes](../lessons/02-5-api.md) for the delivered contracts and operational choices.

## Proposed implementation

The following routes, storage choices and sequencing are proposals for implementation. Keep the current authenticated group routes, membership filters, anti-forgery checks on writes and private response caching rules. Derive the leader and current membership on the server.

### 2.5.1 — Identify the current member

Extend the group list, detail and creation responses with `myMembershipId` alongside `isCreator`. Project from the caller's membership. Never match by display name or assume an account ID equals a membership ID. Verify with a claimed guest whose account and group names differ.

### 2.5.2 — Dashboard summary

Add authenticated `GET /api/dashboard`. Return only joined groups, with ID, name, currency, membership ID, creator flag, member count, unchecked expense count and signed current balance. Return totals per currency with separate positive magnitudes for owed to me and I owe. A $40 credit and $30 debt must appear as $40 and $30. Batch the queries across authorised groups and reuse Core calculations. Test query count as the number of groups grows.

### 2.5.3 — Currency and rounding

- Add group currency to creation and detail contracts. Propose VND as the default for new groups. Allow the creator to change it before the first expense through `PATCH /groups/{groupId}`.
- Carry monetary precision through Core validation, share calculation, refunds, direct and simplified settlement, and explanations. VND uses whole đồng and USD uses cents. Keep percentage precision independent of monetary precision. Preserve deterministic largest-remainder tie breaking.
- Test 100₫ split three ways as 34/33/33 and $100 as 33.34/33.33/33.33. Cover all five split methods, multiple payers, covering, refunds, fractional percentages and invalid precision. Every split must sum to the original amount and balances must sum to zero.

### 2.5.4 — Preview an expense

Add `POST /groups/{groupId}/events/preview` using the existing create request. Extract one validation and mapping path for preview, create and edit. Return member IDs, paid amounts, shares and net changes. Write nothing and leave currency unlocked. Verify a saved expense produces identical figures.

### 2.5.5 — Edit and delete expenses

Add `PUT /groups/{groupId}/events/{eventId}` for full replacement. Preserve the event ID and replace its dependent inputs in one transaction. Guard the existing DELETE as well as PUT against checked events. Reject attempts to change the accounted-for flag through ordinary expense writes. Keep checked expenses visible in the group event list.

### 2.5.6 — Leader selection

Add `PATCH /groups/{groupId}/events/{eventId}/accounting` with an explicit boolean `isAccountedFor`. Setting the same value twice must be safe. Return the flag in event responses. Check creator authority on the server. Update all current calculations through the same unchecked-only selection rule.

### 2.5.7 — Preview, finalise and retrieve the latest result

| Route under `/groups/{groupId}` | Contract |
| --- | --- |
| `GET /settlements?mode=Simplified` | Extend existing read with effective mode, currency, included event IDs, transfers, notes and a preview version. Support Direct too. |
| `POST /settlements/finalise` | Leader supplies the reviewed version and mode. Recompute on the server, save and return the snapshot. |
| `GET /settlements/latest` | Return the stored snapshot to members, or 204 before the first finalisation. |

Use a versioned JSON document on the group containing the finalisation time, currency, mode, included expense details, membership IDs and display names, per-member explanation lines, balances, transfers and notes. Store enough to display it without looking up mutable source rows. Do not accept client-computed amounts.

**Concurrency and failure handling**

1. Read the preview from one consistent database view. Bind its version to the group, calculation inputs and effective mode.
2. In one transaction serialise finalisation with expense writes, selection changes, currency edits and relevant membership changes. Use a common group-row lock order. Recheck access and version after acquiring the lock.
3. Reject an empty selection or stale preview with 409 and request a refresh. A non-empty selection with zero transfers can still be accounted for. This is a proposed edge-case rule.
4. Recalculate, replace the snapshot, check the exact included rows and advance the version together. Roll back all changes on failure. Two finalisations of the same preview must produce only one successful write.

### 2.5.8 — Balance explanations

Extend `GET /groups/{groupId}/members/{memberId}/explanation` with running balances in date then event-ID order. Show paid, share, net, personal items and transfer notes. Reuse the explanation structure for the frozen result. The final running balance must match `GET /groups/{groupId}/balances` for the same calculation inputs. Keep the active and latest views clearly separate.

### 2.5.9 — Basic group management

Reuse group PATCH for creator-only renaming. Add `DELETE /groups/{groupId}/members/{memberId}` for unclaimed placeholders with no financial history. Check payers, participants, covering, items, checked expenses, saved results and legacy repayments. Protect against concurrent claims, invalidate outstanding invitations and preserve linked members. If deleting expenses would erase evidence of participation, persist a first-use marker on the membership.

### 2.5.10 — Frontend contracts

Publish typed request, response and error schemas in OpenAPI. Generate TypeScript using openapi-typescript, provide a repeatable pnpm command and check for drift in CI. Cover both `/api` and `/groups` in the shared client. Refresh dashboard, group, expense, balance, explanation and settlement data after relevant writes. Keep UI draft state separate. Building the full React screens belongs to Milestones 3–6.

## Schema and migration plan

| Storage | Proposed change |
| --- | --- |
| `groups` | Currency, permanent currency lock timestamp, calculation version, nullable `latest_settlement` JSONB and nullable UTC `settled_at` for finalisation time |
| `events` | Non-null `is_accounted_for`, default false |
| `memberships` | First financial use marker if needed to enforce the no-history rule after deletion |
| Existing repayment rows | Preserve untouched during migration. Do not repurpose the repayment table for snapshots. |

[SettlementService](../backend/src/WhoPayWho.Api/Features/Settlements/SettlementService.cs) currently loads every event and repayment. Separate event-list reads from active financial reads. Remove repayment writes from the new workflow and retire the old repayment routes after checking existing callers. Keep historical records available for reconciliation.

**Before migrating existing data**, inventory groups with expenses, repayments, missing creators or unknown currency. Never infer currency from decimal places, silently round amounts, or assume a repayment settled a particular event. For groups with ambiguous history, require an explicit currency and opening checklist agreed with the owner before switching calculations. Preserve the previous state until reconciled. Groups without a verified creator must not grant leadership to an arbitrary member. Test the migration on both empty and populated PostgreSQL databases. Estimate excludes manual reconciliation of real data.

## Delivery order and effort

Estimates are human engineering hours for backend implementation, tests, documentation and generated contracts. They exclude the full frontend and deployment.

| Work item | Hours | Suggested owner |
| --- | ---: | --- |
| 2.5.1 Current membership | 1–2 | A |
| 2.5.2 Dashboard | 3–5 | A |
| 2.5.3 Currency | 6–9 | Lead |
| 2.5.4 Expense preview | 2–3 | B |
| 2.5.5 Edit and delete | 2–4 | B |
| 2.5.6 Selection | 2–3 | B |
| 2.5.7 Finalisation and latest snapshot | 4–7 | C |
| 2.5.8 Explanations | 2–4 | C |
| 2.5.9 Group management | 2–4 | A |
| 2.5.10 Generated contracts | 2–4 | Lead |
| Integration, migrations, regression tests and lessons | 3–5 | Lead |
| **Total** | **29–50** | |

1. **Foundation.** Lead owns shared DTOs, EF migrations, currency rules, calculation version and locking contract. Agree on the snapshot schema and legacy migration path before parallel edits. A can begin membership identity immediately.
2. **Parallel work.** A handles groups and dashboard. B handles expense writes, preview and selection. C handles active calculations, snapshots and explanations. All use the same currency-aware Core methods and active-event selection. Lead coordinates shared files and prepares contract generation.
3. **Integration.** Merge migrations in one sequence. Generate final types, check concurrency on PostgreSQL, run the acceptance example and update lessons. Re-estimate if historical data needs special treatment.

## Definition of done

- [x] The acceptance example passes through HTTP for members and a guest creator. Verify both settlement modes, repeat previews, empty selection, manual exclusion and latest-only replacement.
- [x] Anonymous callers and outsiders cannot read current or saved results. Ordinary members cannot change selection or finalise. Checked expenses cannot be changed through any write route.
- [x] Tests race finalisation against edits, selection changes and a second finalisation. A failed save leaves the previous snapshot and checklist intact.
- [x] The latest snapshot remains accurate after source edits or deletion until replaced. Currency locks survive deleting every expense. Dashboard totals reconcile with member explanations.
- [x] Run `dotnet test backend/WhoPayWho.slnx` with Docker. From `backend/`, run `dotnet ef migrations has-pending-model-changes --project src/WhoPayWho.Api`. Verify migration fixtures and the generated contract check.
- [x] From `frontend/`, run `pnpm build`, `pnpm lint` and `pnpm test`. Hand off working examples and typed contracts to the [screen milestones](architecture.md#sequence).
