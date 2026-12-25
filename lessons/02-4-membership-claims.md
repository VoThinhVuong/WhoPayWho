# Milestone 2.4 — Personal invitations and membership claims

**Learning goal** — distinguish permission to issue an invitation, possession of a link and the account that receives access.

Alice paid for lunch and assigned Bob a share before he opened WhoPayWho. Bob signs in as Robert. Typing “Bob” as his display name cannot prove that the share belongs to him. Alice gives him a private invitation for that specific spot.

## Try it with two browsers

1. In browser A, sign in or continue as a guest. Open **My groups** at `/my-groups`, create a group and add a guest named Bob. If you already have the spot, open **Manage invitations**.
2. Select **Invite** for Bob. Copy the link before leaving this page. A replacement disables the previous link and QR code. **Revoke** withdraws an unused invitation.
3. In browser B, use a separate browser profile or private window. Open the link. Inspect the address bar after the app loads. The secret fragment should be gone.
4. Sign in, register or continue as a guest. Check the group, spot and signed-in account. Tap **Join as Bob** only if these are correct. Return to **My groups** and verify membership.
5. Open the same link again. It should be unavailable. Try issuing another link for Bob from A. The spot should no longer appear after refreshing.

For a real scan, open the creator screen on an HTTPS origin reachable by the phone. A QR generated on localhost points back at the scanning device. Do not send personal QR codes to a public channel. Anyone with a valid link can claim the spot and gain group access without another approval step.

Guest creators can issue invitations. A creator who loses their only guest cookie can leave the group without an issuer. Secure that account first. Older groups with no known creator cannot issue invitations until ownership is established.

## Follow one claim through the code

| Step | Request | What to inspect |
| --- | --- | --- |
| List spots | GET `/groups/{groupId}/claims` | Only the creator can list available placeholder memberships here. |
| Issue or replace | POST `/groups/{groupId}/claims/{memberId}` | A transaction locks the membership and revokes older links before saving a new digest. |
| Withdraw | DELETE `/groups/{groupId}/claims/{memberId}` | This disables unused invitations. It cannot remove a member after redemption. |
| Prepare | POST `/api/claims/pending` | The browser exchanges the fragment for a short-lived handle before sign-in. |
| Preview | GET `/api/claims/pending` | The visitor sees the group and spot names. The roster and balances stay private. |
| Confirm | POST `/api/claims/confirm` | The account must match the one shown during confirmation. The server checks the invitation again under a row lock. |

[ClaimEndpoints.cs](../backend/src/WhoPayWho.Api/Features/Groups/ClaimEndpoints.cs) uses a 32-byte random secret encoded as base64url. PostgreSQL holds its SHA-256 digest and audit fields. The link lasts 24 hours unless consumed, revoked or replaced earlier. [InvitePage.tsx](../frontend/src/features/claims/InvitePage.tsx) renders the same URL locally as an SVG. Reopening the page cannot recover the original secret.

[ClaimPage.tsx](../frontend/src/features/claims/ClaimPage.tsx) clears the fragment before preparing the preview. The HttpOnly pending cookie identifies a 15-minute server-side cache entry. Reopen the original link if the entry expires or the server restarts. The default cache is local to one process. Multi-replica deployments need a shared cache and shared ASP.NET Core data-protection keys.

Confirmation changes the membership’s user ID. Its membership ID, display name, prior expenses and repayments stay in place. If Robert already occupies another spot in this group, the request fails without merging anyone or using the invitation.

## Verify the invariant

From the repository root with Docker available, run `dotnet test backend/tests/WhoPayWho.Api.Tests --filter FullyQualifiedName~ClaimTests`. In `frontend/`, run `pnpm exec vitest run src/features/claims`.

Read [ClaimTests.cs](../backend/tests/WhoPayWho.Api.Tests/ClaimTests.cs) and [Claims.test.tsx](../frontend/src/features/claims/Claims.test.tsx). What happens if two people scan the same QR and confirm together? Find the line that serialises their attempts and the check that rejects the second one.
