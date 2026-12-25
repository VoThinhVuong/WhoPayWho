# Previewing and saving a settlement

A person can preview transfers for a group without marking anything as paid. The creator can finalise that preview. The resulting snapshot stays readable while the group adds or reopens events.

## How it works

[SettlementService](../backend/src/WhoPayWho.Api/Features/Settlements/SettlementService.cs) reads unchecked events, their inputs and the group's memberships. Core calculates transfers in the requested mode, defaulting to the group mode. The member explanation orders events by date and ID and adds each net amount to a running balance. Positive values mean others owe that member money.

Use the authenticated routes below with the usual cookie and CSRF header on writes.

1. Call `GET /groups/12/settlements?mode=Direct`. Keep the returned `mode` and opaque `previewVersion` together.
2. Review `GET /groups/12/members/7/explanation?mode=Direct`. The last running balance should match that member's balance from `GET /groups/12/balances`.
3. Send only `mode` and `previewVersion` to `POST /groups/12/settlements/finalise`. A stale version or an empty selection returns 409. Refresh and review before trying again. A nonempty selection can have zero transfers.
4. Read `GET /groups/12/settlements/latest`. Before the first finalisation it returns 204. Afterward it serves the stored versioned document with the original events, names, transfers, explanations and balances. A later finalisation replaces the document.

The web API no longer accepts repayments. Historical repayment rows stay in PostgreSQL for reconciliation. The CLI keeps its existing calculation model.

## Transactions and .NET

EF Core's `AsSplitQuery` loads several child collections in separate SQL statements. The group filter uses repeatable read on GET so those statements see a consistent view. For writes, the filter locks the group row first and rechecks membership. The service verifies creator access and recomputes the result from the database. EF tracks the group and included events, so changing their properties and calling `SaveChangesAsync` persists the snapshot and checklist inside the filter's transaction. The version update must succeed before commit.

The equivalent transaction boundary in Go would use a shared `sql.Tx`, in JavaScript a transaction-scoped database client, and in Python a transaction context manager. Each needs to hold the same lock through the version check and all writes. In C#, `await using` disposes the transaction even when an exception interrupts the request.

## Verification

Run Docker and execute from `backend/`:

```powershell
dotnet test tests/WhoPayWho.Api.Tests --filter "FullyQualifiedName~SettlementTests|FullyQualifiedName~OutingTests"
```

The PostgreSQL tests cover both settlement modes, guest leadership, ordinary members, chronological explanations, saved data after source deletion, races with edits and selection, duplicate submissions and rollback after a simulated version failure.
