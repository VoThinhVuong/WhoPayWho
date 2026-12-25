# From a dashboard response to a new group

## Read financial data once

[Dashboard](../frontend/src/features/dashboard/Dashboard.tsx) reads the authenticated dashboard through TanStack Query. The API groups credits and debts separately by currency. A USD 40 credit and a USD 30 debt belong in separate cards. The caller has two obligations to different groups, and a single USD 10 figure would hide them.

Only fetch the group list when a pending currency review requires extra metadata. The pending row explains the missing amounts. Sort by descending numeric group ID and use IDs in React keys and URLs. Two groups called Lunch can have different memberships and balances, so show the ID beside repeated names.

## Submit one complete request

The creation sheet uses React Hook Form and Zod for the group name and currency. VND is the default. [MemberNames](../frontend/src/features/members/MemberNames.tsx) keeps the text currently being typed separate from committed chips. Submitting also collects the final name even if Enter was never pressed.

For an example, sign in as Alice, then paste `An, Alice, Binh, an`. The creator already has a spot and the fourth name repeats the first. Both conflicts are editable. Correct both to send one POST to `/groups` containing name, currency and memberNames. PostgreSQL checks duplicates again. If the server returns input indices, focus the first conflict and keep all of the user's input.

## Comparing transaction boundaries

ASP.NET Core binds the body to a request record. EF Core can insert a group and its related memberships together through one SaveChangesAsync call. The database transaction protects the entire operation. A browser issuing several POST requests would lose that guarantee.

| Ecosystem | Equivalent approach |
| --- | --- |
| Go | Use the same sql.Tx for every insert, defer rollback and commit after validation. |
| JavaScript | Await all inserts in the same ORM transaction callback. |
| Python | Use a SQLAlchemy session.begin context manager to commit or roll back the unit of work. |

## Verify

From frontend run `pnpm exec vitest run src/features/dashboard`. Check both currencies, duplicate labels, chip correction and navigation. With the application running, create two groups of the same name, switch languages and confirm both links open the intended groups. Refresh the browser to confirm persistence.
