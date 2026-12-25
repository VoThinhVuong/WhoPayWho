# Milestone 2.1 - Guest sessions

## Try it

Run the [local app](../README.md), choose Continue as guest and enter a display name. Create a group under My groups and invitations. Reload the page. A different browser with the same display name cannot see the group.

## Follow the identity

- Adding a guest spot creates a placeholder. It has a membership for calculations and cannot sign in.
- POST /api/auth/guest creates an active user and a guest session in one transaction. Fetch a fresh anti-forgery token before posting, just as for password login.
- [GuestSessions](../backend/src/WhoPayWho.Api/Features/Auth/GuestSessions.cs) stores a SHA-256 digest of a random secret. The protected, persistent HttpOnly cookie contains the user ID and the secret. Requests must pass signature, expiry, account-kind and revocation checks. The 90-day lifetime is absolute.
- GET /api/auth/me returns the current account and its kind. Logout revokes the guest session on the server. Replaying a saved cookie after logout fails.

A guest can create groups and invite friends. Only the creator can issue links. Clearing cookies, signing out or losing the server cookie protection keys can permanently strand a guest. [Upgrade the account](02-3-guest-upgrades.md) first.

## Verify

Run dotnet test backend/WhoPayWho.slnx --filter FullyQualifiedName~Guest with Docker available. The migration test starts from the previous schema. Old groups without reliable creator identity cannot issue links until ownership is established separately.

**Review question** - Why does the database need a session record when the browser already has a protected cookie?
