# Preview, replace and select events

## Follow one event

In a VND group, Alice pays 100₫ for herself, Bob and Chi. Alice has the lowest membership ID. The equal split gives her the extra đồng, so she paid 100₫, owes a 34₫ share and has a net credit of 66₫. Bob and Chi each owe 33₫.

Send this body to `POST /groups/1/events/preview` with the authenticated cookie and the current anti-forgery header. Substitute the group's actual membership IDs.

```json
{
  "title": "Lunch",
  "date": "2026-12-24",
  "total": 100,
  "split": "Equal",
  "payments": [{ "memberId": 1, "amount": 100 }],
  "participants": [{ "memberId": 1 }, { "memberId": 2 }, { "memberId": 3 }]
}
```

1. Inspect `members` in the response. Each entry includes `memberId`, `paid`, `share` and `net`. Preview leaves the group currency editable.
2. Send the same body to `POST /groups/1/events`. Creation locks the currency and marks the first financial use of every payer, participant, covering member and item owner.
3. As the creator, send `{"isAccountedFor":true}` to `PATCH /groups/1/events/{id}/accounting`. Lunch stays visible. Its contribution to active balances disappears. This manual change creates no settlement snapshot. Repeating the request keeps the same state.
4. Try `PUT` or `DELETE` on that event. Both return 409 while checked. Before restoring an event, warn the creator that members may have already settled it outside the app. The creator can then send `{"isAccountedFor":false}` to the same accounting route.
5. Any member can replace the unchecked event using `PUT /groups/1/events/{id}` with the full input body. The ID survives. Deleting the event leaves its currency lock and membership history intact.

## How the .NET code works

[EventService](../backend/src/WhoPayWho.Api/Features/Events/EventService.cs) maps preview, creation and replacement through the same validation method. It checks the request shape and PostgreSQL numeric range, then delegates the split rules to Core. Preview calls `ShareCalculator.Shares`. Only the write paths apply the validated inputs to tracked EF entities.

[EventDtos](../backend/src/WhoPayWho.Api/Features/Events/EventDtos.cs) uses `JsonUnmappedMemberHandling.Disallow` so a caller cannot smuggle the accounting flag into an event write. On the dedicated patch request, `JsonRequired` distinguishes an omitted property from an explicit `false`.

The group filter opens a transaction and locks the group before checking membership for a write. Replacement validates first. It deletes the previous child rows with `ExecuteDeleteAsync`, which sends SQL immediately. The event itself stays tracked. Assigning new collections and calling `SaveChangesAsync` inserts the replacement children. A later failure rolls back the whole transaction, including the earlier deletes. Loading only the parent for editing avoids tracking old and new children with identical composite keys.

| Language | How to express the same safeguards |
| --- | --- |
| Go | Use a decoder with `DisallowUnknownFields`, a required non-nil `*bool`, and one `sql.Tx` for replacement. |
| JavaScript | Use a strict Zod object with a required boolean. Pass the same transaction client to every database call. |
| Python | Use a Pydantic model with `extra="forbid"` and a required strict boolean. Wrap dependent writes in one SQLAlchemy session transaction. |

## Verify

With Docker running, from `backend/` run

```powershell
dotnet test tests/WhoPayWho.Api.Tests --filter "FullyQualifiedName~EventAccountingTests|FullyQualifiedName~EventTests"
```

The PostgreSQL tests check preview parity, invalid precision, read-only preview, creator permissions, event visibility, checked write protection, input replacement, currency locking and financial history.
