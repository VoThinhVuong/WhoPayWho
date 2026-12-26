# Reading a balance across requests

Open a breakdown and imagine another member edits dinner while the event page loads. Both requests can succeed and still disagree. The current preview, explanation and event carry a groupRevision. Compare it for equality before combining results. A different revision calls for a refresh. Changing transfer mode alone should leave it unchanged.

In ASP.NET Core, separate live response records let the API add this field without changing the JSON stored in a settlement snapshot. EF Core must read the calculation version and its inputs consistently. A revision read after the transaction could label old numbers with a new version. Keep previewVersion for finalisation because it also depends on the selected mode.

Go can pass a single sql.Tx through the reads. In JavaScript, include account and group in TanStack Query keys and forward the abort signal during navigation. Cancellation saves work but cannot guarantee that two successful requests saw the same data. In Python, use a database transaction with a consistent snapshot and separate response dataclasses.

## Verify

Compare both modes for one group. Edit an event and verify that a fresh explanation and detail agree on a new revision. Try another account without membership and verify that the previous account's rows never appear. Regenerate OpenAPI and check that saved explanations still deserialize without a revision.
