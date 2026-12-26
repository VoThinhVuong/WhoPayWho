# Finalise the result that the creator reviewed

A preview can go stale while a confirmation dialog is open. Alice reviews dinner, then Bob adds a taxi. Saving whatever the server sees now would include an event Alice never reviewed.

## The write boundary

1. Capture the mode and opaque preview version shown when the creator opens confirmation. Discard the confirmation if the displayed result changes.
2. Send those two values with the authenticated, anti-forgery-protected POST. Server authorization remains necessary even if the button is hidden from members.
3. [GroupAccess](../backend/src/WhoPayWho.Api/Features/Groups/GroupAccess.cs) locks the group row before the endpoint writes. [SettlementService](../backend/src/WhoPayWho.Api/Features/Settlements/SettlementService.cs) checks the creator, rebuilds the preview and rejects a mismatched version or empty selection with HTTP 409.
4. The service serializes a SettlementSnapshot using System.Text.Json, checks the included events and saves the group. EF Core change tracking collects the writes. The outer transaction includes advancing the calculation version. A second submission using the previous version cannot finalise the same events twice.

A stale preview requires another review. A connection failure can also happen after commit. Refresh Current and Latest saved before deciding what happened. An automatic retry cannot resolve that uncertainty.

## Saved identity

The saved result contains its own events, names and transfer instructions. A later rename changes the live member list while the saved explanation keeps the name from finalisation. The UI can derive the saved name map from the snapshot's explanations. A later finalisation replaces the one saved result. Neither finalisation nor manually checking an event proves money moved.

## Compare implementations

Go can execute the lock and all dependent writes on the same sql.Tx. A JavaScript service using a PostgreSQL pool must keep the transaction on one checked-out connection. Python can use an async transaction context with a row lock. In every case, compare the reviewed version after acquiring the lock and release the lock on commit or rollback.

## Verify

Use the settlement API tests to exercise competing writes, rollback and snapshot replacement. In the UI, cancel confirmation and verify that the event list is unchanged. Submit a stale preview from one browser after another member changes an event. Require a fresh review before finalising. Reopen an event and compare live and saved results.
