# Group settings and permanent deletion

[GroupSettings](../frontend/src/features/settings/GroupSettings.tsx) gives the creator a small edit form and a separate destructive action. A guest creator has the same authority as a registered creator. Other members cannot open settings. The API remains responsible for every permission check.

## Editing

React Hook Form tracks the draft. Zod trims the group name, rejects a blank value and restricts currency to VND or USD. The server exposes a permanent currency lock. Deleting the last event does not unlock it. For a locked group the user can still rename it, and the PATCH body omits currency. A legacy group awaiting reconciliation keeps the review and deletion controls without editable financial fields.

## Deletion protocol

1. Opening the dialog fetches the server's current impact preview for this route ID. The dialog shows the name and ID, memberships, events, invitations, saved settlement and any legacy repayments.
2. Type the exact current name. Case and accents matter. A name can belong to multiple groups, so identity always comes from the route ID.
3. The browser sends the name and reviewed version together. The ASP.NET Core endpoint rechecks the signed-in creator and preview inside the group write transaction. A conflict makes the old confirmation unusable. Review again fetches fresh details and clears the typed field.
4. After success the client removes group queries, replaces the route with the dashboard and refreshes its data. Account records survive deletion. Cancelling the dialog performs no deletion.

The impact preview uses an explicitly triggered TanStack Query mutation for the GET request. This keeps a background refetch from replacing the version while the user is typing. A version is a concurrency check and conveys no permission.

## Language comparisons

An ASP.NET Core handler binds a JSON request to a typed record. EF Core transactions can commit a set of dependent changes together and roll back on failure. Go can decode into a struct and wrap the writes in sql.Tx. JavaScript can use a transaction callback in the database driver. Python can use a context manager around a transaction. In every implementation, reading an unlocked version and deleting in a separate transaction leaves a race.

## Verification

Run `pnpm exec vitest run src/features/settings` in frontend. Verify a locked currency field, impact counts, exact-name entry, rejection of a stale review and reset of the confirmation. With Docker available run `dotnet test backend/WhoPayWho.slnx` from the repository root to exercise the database and authorization checks. Use only a disposable group when trying irreversible deletion manually.
