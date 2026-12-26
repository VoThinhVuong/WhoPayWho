# Inspecting, editing and deleting events

Open an event from [the group list](../frontend/src/features/group/GroupPage.tsx). [EventDetailPage](../frontend/src/features/events/EventDetailPage.tsx) combines the saved inputs and calculated rows with member names from the same group. The detail view and creation preview both use [EventPreview](../frontend/src/features/events/components/EventPreview.tsx). A checked event still has a per-event breakdown even though the group excludes it from active balances.

## Three distinct writes

Editing loads the saved payment rows, selected memberships, split values, coverage and personal items. Saving uses `PUT` with the existing event ID. The API's [EventService](../backend/src/WhoPayWho.Api/Features/Events/EventService.cs) checks whether the event remains editable before replacing its dependent rows. EF Core's `ExecuteDeleteAsync` issues SQL immediately. The enclosing group transaction makes those deletes and the subsequent `SaveChangesAsync` atomic. A failed replacement rolls back the old rows' deletion.

Two permitted edits run under the group lock. The second successful write replaces the first. If the creator checked the event first, the next edit conflicts. If someone deleted it first, a subsequent update cannot recreate it. A Go application can group the same statements in `sql.Tx`. In JavaScript a database transaction callback must await each operation on the transaction's client. A Python database context manager can commit on normal exit and roll back on an exception. Each implementation still needs to serialize competing writes for the group.

Duplicating reuses the form fields and sets today's date. Saving uses `POST`, leaving the source ID and accounting status behind. Cancelling the form sends no write. This works for a source that is already checked.

Deleting requires a dialog naming the event, amount and group. The client issues one `DELETE` after confirmation and refreshes group queries. A lost response warrants checking the group before retrying. Deletion removes the current event while preserving first-use markers, the group's currency lock and saved settlement snapshots.

## Accounting and verification

[useAccounting](../frontend/src/features/events/useAccounting.tsx) shares the creator's confirmation flow between list and detail. Reopening requires explicit confirmation because someone may already have paid outside the app. The server checks creator authority on the accounting endpoint.

Run `pnpm test src/features/events/EventDetailPage.test.tsx src/features/group/GroupPage.test.tsx` from `frontend`. In two browser sessions, check an event as creator while another member is editing it. Confirm that an edit cannot change the checked event, a duplicate starts unchecked, and cancelling the deletion dialog leaves balances unchanged. Delete the duplicate and verify the original remains checked.
