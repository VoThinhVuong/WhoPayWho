# Group names, membership changes and permanent deletion

## What changed

Two independent outings can share a name, even for the same creator. The `AllowDuplicateGroupNames` migration drops the unique group-name index. Every API operation still addresses a group by ID. The CLI keeps its original unique-name lookup. Downgrading recreates the index and fails atomically if duplicate names exist. Resolve naming conflicts with the owners before retrying a downgrade.

Group responses now include `currencyLocked`. A locked group stays locked after deleting every event. Members see a stable membership ID, a display name and four booleans in the roster. The server computes `isCreator`, `isPlaceholder`, `canRename` and `canRemove` for the caller. A guest creator has the same group permissions as a registered creator.

### One submission, one outcome

Sign in first and obtain an anti-forgery token from `GET /api/auth/csrf`. Send the token in `X-CSRF-TOKEN` on all writes, including DELETE. The [HTTP file](../backend/src/WhoPayWho.Api/WhoPayWho.Api.http) shows the requests.

| Request | Body | Result |
| --- | --- | --- |
| POST /groups | `{"name":"Trip","memberNames":["Lan","Duy"]}` | Group, creator and two spots committed together |
| POST /groups/{id}/members/batch | `{"names":["An","Ân"]}` | Two member responses in input order |
| PATCH /groups/{id}/members/{memberId} | `{"name":"Anh"}` | Updated group display name for this person |

The batch endpoint accepts additions from any member. It trims names and ignores blank entries. An empty batch fails validation. The optional initial list may be empty. The creator is always added automatically.

Suppose Lan is already present and a member submits `["Minh"," lan ","MINH"]`. PostgreSQL returns duplicate positions 1 and 2 using zero-based indices. The API returns HTTP 409 with `code` set to `duplicate_member` and `indices` set to `[1,2]`. No rows are inserted. The frontend can highlight the exact entries and translate the code. Do not depend on the English detail text.

In [GroupService](../backend/src/WhoPayWho.Api/Features/Groups/GroupService.cs), EF Core parameterises the array in `Database.SqlQuery<int>`. PostgreSQL expands it with `unnest` and preserves positions with `WITH ORDINALITY`. A window function identifies repetitions using the same ICU collation as the unique member index. That keeps case and Vietnamese accents consistent across new and existing names. A single `SaveChangesAsync` inserts the entire new object graph. Existing group writes run in the group filter's transaction, which locks the group before checking names.

### Claims, names and access

Members can rename themselves in one group. Only the creator can rename an unclaimed spot. The operation updates the membership row so account names, event references and frozen snapshots stay intact. A creator cannot rename another linked member. Only unused placeholders may be removed. The API checks the permanent first-use marker, event inputs, legacy repayments and the current frozen result.

A pending claim preview now returns a review version based on the claim ID and the two names displayed. Send that version along with `claimId` and `accountId` to confirmation. If a name changed, display the new preview and ask again. A stale review returns HTTP 409 with `claim_changed`. Confirmation, rename and removal take the group lock first. Whichever commits first determines whether the other action remains valid.

### Permanent deletion

1. The creator reads `GET /groups/{id}/deletion-preview`. It reports the group ID, name, member count, event count, invitation record count, snapshot presence, legacy repayment count and review version.
2. Present the consequences for everyone. Require the creator to type the current name exactly. Send `confirmationName` and `reviewVersion` as JSON in `DELETE /groups/{id}`. ASP.NET Core needs an explicit `[FromBody]` binding for that DELETE body.
3. After taking the group lock, check creator identity, the version bound to the route ID and the exact name. A stale review requires a refresh. An incorrect name fails with HTTP 400. Never delete by matching the name.
4. PostgreSQL cascades from the selected group to memberships, invitations, events, associated inputs and repayments. The snapshot lives on the group row. Accounts and unrelated groups survive. EF detaches the deleted entity, so the filter skips its usual version increment. Failure before commit restores all rows.

Pending legacy groups still block financial operations. Members may see group metadata with an unverified currency represented by null. A verified creator can preview and confirm deletion without assigning a currency. Missing creator information grants nobody that permission.

## Comparing the transaction patterns

| Environment | Similar implementation |
| --- | --- |
| .NET | `await using` disposes the transaction, rolling back an uncommitted operation. EF tracks related inserts and detached deletions. |
| Go | Use `BeginTx`, a deferred rollback, parameterised queries and an explicit commit. Pass the same transaction to each helper. |
| JavaScript | Use the same database client for the whole transaction, or an ORM transaction callback. Throw to roll back on conflict. |
| Python | Put the writes in one transaction context manager. Let the validation exception leave the block before mapping it to an HTTP response. |

All four designs rely on the database lock and unique membership index across application instances.

## Verification

With Docker running, run these commands from `backend/`.

```powershell
dotnet tool restore
dotnet test tests/WhoPayWho.Api.Tests -c Release
dotnet ef migrations has-pending-model-changes --project src/WhoPayWho.Api
```

The tests use disposable PostgreSQL instances. They exercise duplicate handling, simultaneous overlapping batches, claims racing placeholder changes, Google callback destinations, guest and registered creators, an injected failure after deletion, populated migrations and refusal to downgrade across duplicate names. Regenerate frontend contracts with `pnpm contracts` from `frontend/` whenever DTOs change.
