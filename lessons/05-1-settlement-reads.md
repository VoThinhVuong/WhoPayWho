# Read a consistent settlement preview

Imagine the preview says Bob owes 220,000₫. If a separate request retrieves an updated event list a moment later, the prices on the screen may no longer explain those transfers. The review needs names, event summaries and suggestions from the same calculation.

## Follow the request

The group access filter in [GroupAccess.cs](../backend/src/WhoPayWho.Api/Features/Groups/GroupAccess.cs) opens a PostgreSQL repeatable-read transaction for a GET. Entity Framework Core can issue multiple SQL statements with AsSplitQuery while observing one database view. AsNoTracking reduces tracking work on the read path. The transaction provides the consistency.

The live preview response adds the members and a summary of each included event. Project both collections from the group loaded for that calculation. Keeping the live DTO separate from SettlementSnapshot protects existing saved JSON when the web preview changes. OpenAPI-generated TypeScript types describe the two results independently.

On the client, scope the preview cache by account, group and mode. Changing modes should never display an old response under the new mode label. Pass the query cancellation signal to fetch. For the latest result, HTTP 204 means the read succeeded and no snapshot exists. Represent this as null in the query. Treat HTTP errors separately so a failed read cannot be mistaken for an empty result.

## Compare implementations

In Go a sql.Tx with repeatable-read isolation lets multiple reads share a snapshot. JavaScript clients must keep their SQL statements on the same transactional connection. In Python the corresponding unit is a transaction on one database session. A client cache key solves a different problem in all three stacks. It separates results obtained for different inputs.

## Verify

1. Request a current preview and compare the included IDs with the summary rows, including signed refunds.
2. Change a member name and request a new preview. Check that the new name is visible and the old saved result retains its original names.
3. Try both allowed modes after sign-in. Check that a destination on another host is rejected. Sign out and confirm the previous account's private results disappear.
