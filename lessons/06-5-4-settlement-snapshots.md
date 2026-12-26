# Sharing one calculation across a snapshot

Finalising a group of 20 people needs one optimized settlement. A loop that calls a complete member calculation 20 times would repeat the most expensive step. Instead, project the group preview and individual explanations from the same result and save the supporting evidence with the snapshot.

The calculation belongs to a particular set of group inputs and a mode. A group revision lets the browser compare live reads. A preview token also identifies the reviewed algorithm and mode. If that token becomes stale, the creator needs a fresh preview before finalising. A saved result keeps the names, amounts and explanation data that were actually reviewed.

ASP.NET Core request cancellation can interrupt CPU work only when the computation observes the cancellation token. The group transaction must leave the previous snapshot and event flags intact if finalisation fails. System.Text.Json readers also need to accept older snapshots with no evidence. Go readers can use optional pointers, JavaScript clients can check the schema version, and Python models can provide defaults for absent fields.

## Verify

Load a version 1 snapshot and verify that its transfers stay unchanged. Save a new result, reopen an event, rename a member and compare the saved details with the reviewed figures. Test a stale token and a noncreator request. Both must leave the group unchanged.
