# Member identity and personal invitations

## Who can change a membership?

[MembersPage](../frontend/src/features/members/MembersPage.tsx) joins balances to memberships by membership ID. A person may use a different name in each group. The caller's membership ID identifies their own row even after a rename. Any member can add names as a single batch. The client uses server-provided permissions for editing a name and removing an unused placeholder. The server rechecks permissions when saving.

Try two browsers. Alice creates a placeholder called Bob. Robert signs in and claims it. The group still displays Bob, preserving his history and balance. Robert can rename his own membership. Alice can no longer remove or rename it. Changing the name leaves a previously saved settlement unchanged.

## Keep one-time secrets separate

Only the creator requests invitation status. That response contains the placeholder ID and whether a link is active. [Invitation](../frontend/src/features/members/Invitation.tsx) requests the secret separately on an explicit click, builds a URL with the token in its fragment and renders the QR locally. Keep the secret out of the query and mutation caches. Hide code clears the displayed secret while leaving the link valid. Replace link issues a new secret and invalidates the old one. Revoke disables the invitation.

The QR is a bearer credential. Share it privately. The first eligible recipient who confirms the invitation receives the membership.

## How the server protects concurrent changes

The ASP.NET Core group endpoint filter opens a transaction and locks the group row before a write. Claim redemption takes the same lock before the membership lock. A concurrent rename, removal or claim then reads the latest state before deciding whether the operation is still permitted. Database row locks work across API processes.

Go services can use a context-aware query on a sql.Tx. JavaScript services can await a locking query on the transaction connection. Python services can select a row with SQLAlchemy's with_for_update inside a session transaction. In every case the reads and writes must use the same transaction and lock order.

## Verify

Run `pnpm exec vitest run src/features/members` from frontend. The tests cover personal QR generation, revocation, ordinary-member additions and duplicate prevention. In two browser contexts also check that a revoked link fails, a claimed spot loses invitation actions on refresh and the ordinary member can only edit their own linked name.
