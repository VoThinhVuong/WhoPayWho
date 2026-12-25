# Milestone 2 implementation plan

Milestone 2 authorisation is the starting point. This plan covers 2.1–2.4. See the [design and storage model](guest-accounts-and-claims.md) for supporting detail.

## Verification status

Implementation is in place. The [guest session](../lessons/02-1-guest-sessions.md), [Google](../lessons/02-2-google-sign-in.md), [upgrade](../lessons/02-3-guest-upgrades.md) and [claim](../lessons/02-4-membership-claims.md) lessons cover the running code.

PostgreSQL tests cover old and new schemas, session revocation, provider simulation and concurrent claims. The browser test uses two isolated contexts, a creator password upgrade, a copied private link and a replay attempt. Run it from frontend with WPW_TEST_ORIGIN set to the isolated app origin and pnpm exec playwright test membership.spec.ts. The test creates data. Use a disposable database.

Live Google credentials, a physical phone scan and production deployment checks remain outstanding. The checklist below is the original release target.

## First release

- Only the group creator may issue, replace or revoke a personal link. Check this on the server for every action.
- A signed-in user or active guest holding a valid private link can confirm the claim immediately. No approval queue. Explain that forwarding a link can give someone else the spot and access to the whole group.
- One personal QR encodes one claim URL. Defer shared QR codes, group-wide join links, account merges and ownership transfer.
- Active guests may create groups and issue links. Warn at creation and before logout that losing the cookie can leave the group without an invite issuer. Offer an upgrade without blocking creation.

## What can run in parallel?

| Stage | Guest and account work | Google work | Membership work |
| --- | --- | --- | --- |
| 0 | Agree on the shared contracts and land the baseline migration together | Prepare OAuth client and test callback settings | Prepare multi-user fixtures |
| 1 | 2.1 guest sessions and UI | 2.2 Google sign-in and UI | 2.4 creator checks, issuance, QR and password-based redemption |
| 2 | 2.3 password upgrade after 2.1 | 2.3 Google linking after 2.1 and 2.2 | 2.4 resume a claim after guest or Google authentication |
| 3 | Run the combined acceptance scenarios across all three tracks | Verify the real provider | Verify QR on a second device |

2.4 can finish independently of 2.3 once both sign-in methods work. The release test that upgrades a guest after a claim needs both. With one developer, follow 0 → 2.1 → 2.2 → 2.3 → 2.4. With two, start guests and Google together, then split upgrades and claims.

## Stage 0 — Shared contracts

1. Define placeholder, active guest and registered account states. Only active guests and registered accounts can authenticate. Keep the existing user ID claim. Add account kind to the account responses and React Account type. Update mocks and test existing password and Razor sessions.
2. Add explicit creator identity to GroupRow and set it with the first membership in GroupService. For old groups without reliable creator data, leave it unset and disable claim administration pending review. Never infer ownership from a display name or row order.
3. Agree on session selection, logout and CSRF refresh across React and Razor. Keep one current identity per browser. Define separate Google sign-in and link intents. Allow only local return destinations.
4. Reserve /api/auth for account actions and /api/claims for redemption. Use existing protected /groups routes for creator actions. Route them through the development and production proxies. Make /claim a React route that survives a direct browser visit.
5. Assign one integration owner for Program.cs, AppDbContext, the EF snapshot, App.tsx and shared auth contracts. Keep feature code in separate modules. Generate each additive migration against the latest merged snapshot in sequence. Verify fresh and existing PostgreSQL databases, including legacy guest rows.

Exit when the existing suite passes, password users retain access, placeholders cannot sign in and a new group records its creator atomically.

## Stage 1 — Independent work

### 2.1 Guest sessions

- Add guest session storage, start and revoke endpoints, expiry checks and cookie authentication. Extend /me and logout. Ensure revocation takes effect on the next request.
- Add Continue as guest, a display-name form, a persistent guest indicator and a warning before losing access. Handle expired sessions without silently creating another account.
- Test restart, expiry, logout, CSRF, guest isolation and the group creation policy. Confirm that a guest named Bob cannot access a placeholder named Bob.

### 2.2 Google sign-in

- Configure a test client and environment-specific callbacks. Keep credentials outside the repository. Add external login storage and the Google handler. Resolve by issuer and subject, including concurrent first sign-ins.
- Add the Google button and cancellation/error states. A guest with existing data must choose an explicit upgrade or account switch. Never silently replace the guest session.
- Use a fake provider in CI. Verify returning users, email changes, rejected callbacks and cancellation. Run one real sign-in over HTTPS before release. Missing Google credentials should leave password and guest flows usable.

### 2.4 Personal claims, first slice

- Add claim storage, creator-only issue, replace and revoke operations, and transactional redemption. Enforce one live claim per placeholder and rate-limit issuance and attempts.
- Provide a small creator view for selecting an unclaimed spot, showing its name, copying the link, displaying a locally rendered QR and replacing or revoking the link. Use a direct group URL until the Milestone 3 dashboard links to it.
- First verify with password accounts. GET and previews must never redeem. Show the spot and current account before explicit confirmation. No roster or balances before redemption.
- Test non-creator denial, wrong group, expiry, replacement, revocation, replay and simultaneous redemption. If the claimant already belongs to the group, preserve both spots and leave the claim unused.

## Stage 2 — Integrate

### 2.3 Upgrade an active guest

1. After 2.1, add a password-upgrade action and Secure my account UI. Validate credentials using the existing rules. Update the same user row and revoke guest sessions atomically.
2. After 2.2, bind Google linking to the initiating guest session. Recheck that identity at callback. If the external identity is taken, the session changed or consent was cancelled, leave both accounts intact.
3. Issue a new session after commit and renew CSRF credentials. Test concurrent upgrades, duplicate logins, stale cookies and preservation of creator permissions, membership IDs and balances.

### 2.4 Complete the claim journey

Carry a short-lived pending claim through guest creation, password login and Google redirects. Clear the URL fragment immediately. Recheck the claim and current account on confirmation. Verify that cancellation and switching accounts require fresh confirmation. Keep the claim usable until successful redemption, expiry, replacement or revocation.

## Stage 3 — Release checklist

- [ ] Run dotnet test backend/WhoPayWho.slnx with Docker. In frontend run pnpm test, pnpm lint and pnpm build. Exercise the combined browser flow with Playwright.
- [ ] Alice creates a group as a guest, adds Bob and records an expense using the API fixture. Alice upgrades and retains the ability to issue Bob’s QR. Another member cannot issue it.
- [ ] Bob scans on a second phone over reachable HTTPS, continues as a guest and confirms. Check unchanged membership ID, expense history and balance through the API. Bob upgrades to Google and returns on another device.
- [ ] Repeat with an existing Google account and a copied link. Confirm another browser cannot replay the link or read an unrelated group. Verify no raw claim secrets in logs, database or caches.
- [ ] Document configuration, migration order and recovery limitations in the lessons. Keep each new entry point independently disableable. If rollout fails, pause new issuance and sign-ups while preserving existing sessions, memberships and upgrade data.
