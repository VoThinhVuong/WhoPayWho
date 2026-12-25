# Milestone 2.3 - Secure a guest account

Create a group as a guest. On the account page choose Secure my account with a password, or Connect Google if [Google sign-in](02-2-google-sign-in.md) is configured. Sign out after success, then sign in again. Your original group and invitation controls should still be there.

## What changes?

The existing user ID owns the memberships and creator permissions. [PasswordUpgrade](../backend/src/WhoPayWho.Api/Features/Auth/PasswordUpgrade.cs) adds a normalised login and password hash. The entered username is the login. Your guest display name stays the same. [GoogleAccounts](../backend/src/WhoPayWho.Api/Features/Auth/GoogleAccounts.cs) instead links a verified issuer and subject.

Both paths change the account kind and [revoke guest sessions](../backend/src/WhoPayWho.Api/Features/Auth/GuestUpgrade.cs) in one transaction. If the initiating session expired or was revoked, the transaction rolls back. The kind is a concurrency token so two simultaneous upgrades cannot both win. The server issues a new cookie after commit. A duplicate username or Google identity leaves the existing accounts separate.

## Verify

Run dotnet test backend/WhoPayWho.slnx --filter FullyQualifiedName~UpgradeTests with Docker available. See also the [claim lesson](02-4-membership-claims.md) to compare upgrading a user with transferring a single membership.

**Review question** - Why can one upgrade preserve creator access across many groups, while a personal invitation applies to just one spot?
