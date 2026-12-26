# 4.1 Reading an event and validating its inputs

## Trace one calculation

Suppose three people split 100 VND equally. An pays 100 and has the lowest membership ID. Core gives An the spare đồng after rounding. In the preview, An's row has paid 100, share 34 and net 66. The other two rows each have paid 0, share 33 and net −33. The net column sums to zero.

Both `POST /groups/{groupId}/events/preview` and `GET /groups/{groupId}/events/{id}` use `Breakdown` in [EventService](../backend/src/WhoPayWho.Api/Features/Events/EventService.cs). The first validates the submitted bill. The second reconstructs an event from its stored payment, participant and item rows. The projection calls Core's `ShareCalculator.Shares`, which handles rounding and coverage. It indexes payments by membership ID and uses zero for missing entries. A member can pay without participating. A member outside the split can also cover someone else's share.

The detail response adds the calculated rows to the saved inputs. List responses omit them. Checking an event excludes it from active group balances. Its detail still shows how that bill divided the money. A frozen settlement keeps its original inputs even if members later reopen and edit the event.

## Follow a rejected amount

A personal item in the second row costs 5.5 VND. [EventValidator](../backend/src/WhoPayWho.Core/EventValidator.cs) emits a record containing `code` equal to `currency_precision`, `field` equal to `itemization.items[1].amount`, the owner's membership ID and `itemIndex` equal to 1. The API returns the issues in an HTTP 400 problem document. The UI can select a translated message and identify the correct row. The CLI still uses the text from the same rules. Malformed JSON can fail during framework binding before the validator runs, so clients also need a generic error.

In C#, a positional `record` gives each issue named properties and value equality. An `int?` can hold either an index or null, so the first item (index zero) stays distinguishable from a bill-wide error. LINQ's `Index()` pairs a zero-based position with each value. The API checks the database's numeric range before calling Core. That prevents an oversized input from overflowing a sum.

| Task | Go | JavaScript | Python |
| --- | --- | --- | --- |
| Model an issue | Struct with JSON tags and optional *int | Object with named properties | Frozen dataclass with optional integer fields |
| Preserve the original item index | range over a slice | Array.entries() | enumerate(items) |
| Look up a payment or zero | Read a map with numeric values | Map.get(id) ?? 0 | payments.get(id, 0) |

## Why concurrent edits stay consistent

The group endpoint filter uses PostgreSQL repeatable read for GET requests. EF Core can load related collections in separate queries while reading a single snapshot. Writers take the group row lock before checking whether an event is editable. A successful replacement deletes old dependent rows and inserts their replacements in the same transaction. A later writer can replace the whole bill. A writer that finds a checked event receives HTTP 409, and a writer that finds a deleted event receives HTTP 404.

## Verify

1. Start Docker Desktop and run `dotnet test` from `backend`. The Core validation tests check item indices and covering IDs. The PostgreSQL accounting tests compare preview rows to saved detail, race replacement requests and verify creator permissions.
2. In `backend`, run `dotnet ef migrations has-pending-model-changes --project src/WhoPayWho.Api`. The response types require no database changes.
3. In `frontend`, run `pnpm contracts:check`. After an intentional API change, run `pnpm contracts` and inspect the diff. Confirm that the detail operation returns `EventDetailResponse` and the collection still returns an array of `EventResponse`.
