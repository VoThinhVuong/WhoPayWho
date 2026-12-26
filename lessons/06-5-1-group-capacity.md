# Enforcing group capacity

A creator who enters 19 names fills all 20 places. A placeholder reserves a place immediately. Claiming it changes who owns that membership and leaves the count unchanged. A member whose balance is zero also occupies a place.

The browser can count names as the creator types. Two people can still see the same last place. The API handles additions under the group write lock in [GroupAccess](../backend/src/WhoPayWho.Api/Features/Groups/GroupAccess.cs). Count persisted memberships inside that transaction, check the entire batch against the Core rule and only then create placeholder users. Group creation can check the normalized list and creator together before the initial save.

EF Core's tracked navigation collection can be incomplete when the query did not include memberships. A database count avoids depending on what the context happens to track. In Go use the same sql.Tx for the lock, count and insert. In JavaScript keep all three on one transaction connection. In Python use one transaction and a row lock on the group. A local mutex in any language would miss writers in another server process.

## Verify

Create a group with 18 additional names. Submit two independent additions concurrently. Check that one succeeds, the other reports capacity and the membership count is 20. Claim a placeholder, rename it and check that the group is still full. An oversized batch must leave no partial additions.
