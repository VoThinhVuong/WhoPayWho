# Weeks 6?7 ? Milestone 2 ? Group authorisation

Alice creates a trip and adds a guest called Bob. Bob signs in with his own account. Should he see the trip?

No. Anyone could choose that name. Access depends on a membership row linking the signed-in account ID to the requested group ID.

## Follow one request

1. The cookie supplies the account ID through the NameIdentifier claim. [GroupEndpoints](../backend/src/WhoPayWho.Api/Features/Groups/GroupEndpoints.cs) requires authentication for the whole `/groups` route family. Anonymous requests receive 401.
2. [GroupService](../backend/src/WhoPayWho.Api/Features/Groups/GroupService.cs) filters the list by account ID. Creating a group saves the creator?s membership together with the group.
3. For `GET /groups/7/balances`, a shared endpoint filter checks the account and group 7 together before the balance handler runs. A 403 would explicitly deny access. We return 404 for both missing and inaccessible groups so the response does not reveal which IDs exist.
4. For writes, the outer filter also checks the signed-in session?s anti-forgery token. Missing or invalid tokens return 400. Fetch a new token after changing identity.

## What membership allows

All linked members have the same permissions, including adding guests and deleting expenses. A membership ID identifies a participant in calculations. The account ID identifies the caller across groups.

Adding a guest creates a separate user without credentials. Account invitations and linking existing guest records are future work. Older groups with only guests remain inaccessible. Global group-name uniqueness can still reveal a name collision during creation.

## Verify

With Docker running, run `dotnet test backend/WhoPayWho.slnx --filter FullyQualifiedName~AuthorizationTests`. Read [the test](../backend/tests/WhoPayWho.Api.Tests/AuthorizationTests.cs) and find where Bob gains access through a database fixture. His cookie stays the same.

**Review question** ? Why would filtering only the group list still leave the balance endpoint exposed?
