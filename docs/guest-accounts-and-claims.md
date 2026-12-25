# Guest accounts, Google sign-in and membership claims

**Milestones 2.1–2.4** after [group authorisation](../lessons/02-authorization.md). See the [implementation plan](milestone-2-implementation.md) for agreed scope and parallel work. The linked lessons describe the implemented flows.

## Which link should Alice share?

Alice has already recorded lunch for Bob and Chi. She sends Bob his own claim link and shows Chi a different QR code. Each person confirms their own spot. A fourth friend with no history can use a separate group invite.

| Purpose | Scope | Result |
| --- | --- | --- |
| Claim a named guest | One unclaimed membership, one successful redemption | Attach the signed-in user to the existing spot |
| Join as someone new | One group, with an expiry and use limit | Create a fresh membership |
| Return to a claimed group | Ordinary group URL | Check the current session and membership |

Only issue personal links on demand for unclaimed spots. A shared table QR can open the join flow. Never let a shared code grant a choice of existing identities. Only personal claims ship in 2.4. Shared invites are deferred.

## Why this fits the current model

[AppDbContext](../backend/src/WhoPayWho.Api/Data/AppDbContext.cs) ties payments, shares, items and repayments to membership IDs. Change the claimed membership’s UserId while keeping its ID, group and display name. No financial records move. The unique (GroupId, UserId) index prevents one account holding two spots. If Bob already joined separately, stop and explain the conflict. Keep both histories intact and defer merging.

## 2.1 — Continue as guest

- Keep [password login](../backend/src/WhoPayWho.Api/Features/Auth/AuthService.cs). Distinguish a passive placeholder created by AddMember from an active guest with a session and a registered account. Add an explicit account kind. Review legacy rows before backfilling. A missing password alone cannot identify a placeholder once Google sign-in exists.
- Create an active user and a revocable guest session together. Store a random session secret in a persistent Secure, HttpOnly, SameSite=Lax cookie. Store only its digest, user ID, creation, expiry and revocation timestamps in PostgreSQL. Validate on each request and establish the same user ID claim as password login. Use one active identity per browser and keep existing CSRF checks.
- Propose a 90-day absolute lifetime. Warn before logout that losing the cookie or reaching expiry can strand the account. Offer an upgrade first. Never recover access by display name.
- Verify browser restart, logout, expiry, revocation and isolation between two guests.

## 2.2 — Sign in with Google

Use ASP.NET Core OpenID Connect with the authorization code flow and PKCE. Configure exact HTTPS callbacks per environment and keep secrets server-side. Let middleware validate state, nonce, issuer, audience, signature and expiry. Request only identity scopes. No Gmail access is needed.

Add ExternalLogins with UserId and a unique (Issuer, Subject) pair. Use Google’s verified sub claim as Subject. Email is optional profile data. Resolve or create a local account and issue the normal app cookie. Test repeat sign-in, changed email, cancellation and invalid callbacks.

## 2.3 — Upgrade an active guest

Start linking explicitly from the current guest session. Bind the flow to that session and recheck it at completion. In one transaction attach the verified Google identity or new password credentials to the same user ID, change the account kind and revoke guest sessions. Issue a fresh signed-in cookie and refresh the CSRF token. If Google is already linked elsewhere, stop without changing either account. Test that group IDs, balances and history survive and old cookies lose access.

## 2.4 — Personal claims and QR codes

### Issue and display

1. Only the group creator may issue, replace or revoke claims. Guest creators are allowed. Warn them to secure their account. Review existing groups with unknown creators before enabling issuance.
2. On an authorised, CSRF-protected POST, verify that the target belongs to this group and is still a placeholder. Generate 32 random bytes with a cryptographic RNG and encode as base64url. Replace any previous live claim for this spot atomically.
3. Return the URL once over HTTPS with Cache-Control set to no-store. Example shape is https://app.example/claim#t=TOKEN. Render that exact string locally as an SVG or canvas QR in React. Provide Copy link alongside it. Avoid external QR services.
4. Keep the URL in memory only. Closing the screen loses the original secret. To show a QR again later, issue a replacement and warn that old copies stop working. A screenshot is as sensitive as the link.

### Proposed PostgreSQL storage

| MembershipClaims column | Purpose |
| --- | --- |
| Id, MembershipId | Internal key and target membership foreign key |
| ExpectedUserId | Original placeholder ID to check during redemption |
| TokenHash | Unique SHA-256 digest of the random secret |
| IssuedByUserId, CreatedAt, ExpiresAt | Audit and lifetime, initially 24 hours |
| RevokedAt, ConsumedAt, ConsumedByUserId | Invalidation and successful redemption |

Store neither the raw URL nor a QR image. A digest can verify a presented token but cannot regenerate the QR. For shared invites use a separate group-scoped record with a digest, expiry, revocation and atomic use counter. Never store session credentials in either QR.

### Redeem

1. Scanning opens a landing page. GET never consumes a claim, so previews cannot take it. Read the fragment, remove it from browser history immediately and keep secrets out of logs, analytics and caches. Use a short-lived server-side pending claim bound to the browser for Google redirects. Revalidate at confirmation.
2. Offer guest, password or Google authentication. Show the intended spot and current account before explicit confirmation. Withhold expenses and the roster until membership is granted.
3. On CSRF-protected POST, use one database transaction. Lock the target, recheck the digest, expiry, revocation, unused status, original placeholder and account eligibility. Derive the claimant from the session. Update the membership and mark the claim consumed together. Roll back on conflict. Concurrent scans must have one winner.
4. A forwarded link can be used by whoever receives it first. It proves possession only. Share privately. The recipient confirms without creator approval. Do not display personal QR codes publicly. Revoking a link after redemption does not remove a member.

### Acceptance checks

- Scan with a second phone over reachable HTTPS. A phone’s localhost points to the phone. Test both QR and copied link, including a Google redirect.
- Confirm that opening, cancelling and link previews leave the claim unused. Reject expired, revoked, replaced and replayed links. Race two accounts and check only one succeeds.
- Verify Bob’s membership ID, past expenses, repayments and balance stay unchanged. Chi’s spot remains unclaimed. Test duplicate membership and cross-group issuance rejection.
- Shared invites are deferred. Verify a fresh login can reopen the group without the claim link.

## References

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) covers identity verification. [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [single-use token guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) inform session and claim handling. [DENSO WAVE capacity tables](https://www.qrcode.com/en/about/version.html) cover QR payload sizing.
