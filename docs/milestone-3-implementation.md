# Milestone 3 — Dashboard and group management

**Implemented**

Build on the [accepted architecture](architecture.md) and [group API](../lessons/02-5-api.md). The goal is to sign in, see outstanding amounts, organise a group, invite friends and manage which events count. Keep the CLI and design prototype working.

## Product decisions

### Entry and navigation

| Route | Behaviour |
| --- | --- |
| `/` | Show sign-in when anonymous and the dashboard when authenticated. Resolve the session before rendering either. |
| `/account` | Account, security, guest upgrade, language and sign-out. Reach it through the dashboard avatar. |
| `/my-groups` | Replace with a redirect to the dashboard. |
| `/g/:groupId` | Single scrolling group page with a settings action for the creator. |
| `/g/:groupId/members` | All members, balances, adding people, renaming and creator invitation controls. |
| `/g/:groupId/settings` | Creator controls for group name, currency and permanent deletion. |
| `/invites/:groupId` | Redirect to that group's member page. Preserve existing bookmarks. |
| `/claim` | Preserve private invitation redemption across sign-in and Google callbacks. Open the joined group on success. |
| `/preview/social` | Keep the isolated sample flow. |

Keep `/groups` and `/api` for the server. Preserve safe internal return destinations through authentication. A pending claim takes precedence over the normal dashboard landing page. Keep a persistent, non-blocking account security reminder for guests with a link to upgrade.

### Dashboard

- Use the Playful Social visual language, a mobile-first single column and a responsive wider layout. Use the account avatar for navigation. No bottom navigation.
- Two cards show **You're owed** and **You owe**. Each lists separate totals for every represented currency. Never combine currencies or offset credit in one group against debt in another. A USD 40 credit and USD 30 debt appear as $40.00 and $30.00.
- Show every joined group, newest created first, including empty groups. Use descending group ID under the current identity scheme. Show name, currency, member count, unchecked event count, personal balance and creator indicator. Key links and mutations by ID. Distinguish identical names with a visible group number where needed.
- Use the dashboard's pending-review IDs and group list metadata to show unavailable legacy groups with an explanation. Exclude unverified amounts from totals. Never present missing data as zero.
- Provide a prominent create action and a useful first-group empty state. No active/inactive categories, archiving, search, filtering or custom sorting.

### Creation and member entry

Create a group in a bottom sheet or dialog. Require a trimmed name, offer VND by default and USD as an alternative, and allow optional initial members. The creator is included automatically. On success open the new group. Duplicate group names are allowed even for the same creator.

Use one chip editor for initial members and later additions. Enter commits a chip. Split pasted names on commas and line breaks, flush pending text on submit, trim surrounding whitespace and ignore empty entries. Keep the display casing and Vietnamese diacritics. Compare names case-insensitively within the group, using the existing PostgreSQL collation as the authority.

**Duplicates block the entire submission.** Highlight repeated entries and collisions with existing members, including the creator. Keep the original input editable and focus the first conflict. Never silently discard a duplicate or save a partial list. For example, if Chi already belongs to the group, pasting `An, Binh, Chi, an` flags Chi and the repeated An. No one is added until corrected. An and Ân remain distinct. Two concurrent batches with a shared name must leave one complete batch and no partial additions from the other.

### Group details

1. Show the group name, member initials, member count and add-member action. Open the full member list from the header.
2. Show the caller's balance using `myMembershipId`. If everyone has zero balance, show “Everyone is settled”. If only the caller is at zero, show “You're all settled”. Use text alongside colour for debts and credits.
3. Show **Add event**, **Settle up** and **See breakdown**. Each gives accessible, localised coming-soon feedback. Event entry, event details and editing belong to Milestone 4, settlement workflow to 5 and explanations to 6.
4. List checked and unchecked events together by event date descending, then ID descending. Include title, payer names, date, amount and accessible accounting status. Support refunds and multiple payers. No event detail action yet.
5. Creators can check an event immediately. Before unchecking, explain that the event will count again and may already have been settled outside the app. Cancel leaves it checked. Disable pending controls, submit the explicit target value and refresh balances, event list and dashboard after success. A manual change never creates or alters a saved snapshot.

### Permissions

| Action | Ordinary member | Creator, including a guest creator |
| --- | --- | --- |
| View all members and balances, add placeholders | Yes | Yes |
| Rename own group display name | Yes | Yes |
| Rename another linked member | No | No |
| Rename an unclaimed placeholder, including one with history | No | Yes |
| Remove an unclaimed placeholder without financial history | No | Yes |
| Issue, share, replace or revoke personal invitations | No | Yes |
| Change accounting status, rename group, change unlocked currency | No | Yes |
| Permanently delete the group, including financial history | No | Yes |

Keep personal QR codes and private links in member actions. A claim preserves the membership ID and financial history. Never expose claim tokens to other members. Renaming affects only the group display name. Keep account names, other memberships and frozen snapshots unchanged. No shared invitation link, member departure, ownership transfer or removal of linked members.

### Settings and permanent deletion

The first saved event permanently locks currency, including after deletion of all events. Explain this beside the disabled field. Use a separate destructive action with a confirmation dialog listing group name and ID, affected member and event counts, invitations, any saved snapshot and legacy financial records. Warn that everyone loses access and deletion cannot be undone.

Require the exact current group name, including case and accents, even for guest creators. Never prefill it. Submit the route ID and confirmation together. Recheck creator identity, name and reviewed state under the group lock. A changed group requires a refreshed confirmation. On success close the dialog, cancel and evict group queries, refresh the dashboard and navigate there using history replacement. Other clients must clear stale private data when access disappears. Preserve user accounts and unrelated groups.

## Backend implementation

See the [backend lesson](../lessons/03-1-backend.md) for the implemented contracts. Reuse the authenticated route filters, anti-forgery header, private no-store responses, group-first locking and generated OpenAPI types. Derive authority from the signed-in user on every request.

| Endpoint | Change |
| --- | --- |
| POST `/groups` | Extend the existing request with optional `memberNames: string[]`. Validate creator and names together. Save the group, creator membership and placeholders atomically. Return 201 and GroupResponse. |
| POST `/groups/{groupId}/members/batch` | Accept `{ names: string[] }` from any member. Require at least one nonblank name. Return 201 with the created members in input order. Share validation with single-member creation. |
| GET `/groups/{groupId}/members` | Add placeholder and creator indicators and server-derived rename/removal capabilities. Combine with existing balances by membership ID. Keep invitation state creator-only. |
| PATCH `/groups/{groupId}/members/{id}` | Accept `{ name }` for self or a creator editing an unclaimed spot. Recheck claim status under lock. Return updated MemberResponse. |
| GET and PATCH `/groups/{groupId}` | Expose currency lock status. Reuse existing group update rules. Keep list, detail and creation DTOs consistent. |
| GET `/groups/{groupId}/deletion-preview` | Creator-only impact counts, current name, group ID and review version from one consistent view. |
| DELETE `/groups/{groupId}` | Accept a typed JSON body with `confirmationName` and `reviewVersion`. Explicitly bind the body in ASP.NET Core and verify proxy support. Delete atomically, returning 204. |

Reuse the existing dashboard, event list, accounting, balances, individual placeholder deletion and claim routes. Document 400 validation, 401 expired session, 403 insufficient role, 404 unavailable group and 409 duplicate, stale or locked state. Add stable problem codes and input indices for localised field feedback. Never parse English error text. Keep a translated fallback for unknown failures.

### Migration, consistency and deletion

- Remove the unique group-name index in EF and PostgreSQL, remove the obsolete unique-group exception mapping and update tests, HTTP examples and README. Keep the membership name and group/user uniqueness constraints. Do not change CLI lookup rules. Test upgrading a populated database. A downgrade must stop if duplicates exist rather than deleting or renaming user data.
- Use one transaction for initial creation outside the per-group filter. For existing groups use the filter's transaction. Check batch collisions in a bounded number of queries, including within the batch. Map database uniqueness races to actionable conflicts. Increment the calculation version for membership changes and preserve frozen snapshots.
- Adjust GroupAccess so a successful group deletion skips its normal post-save version update. Ensure stale writes cannot recreate deleted data. Verify FK behaviour across claims, memberships, event inputs, events, legacy repayments and group JSONB. Preserve linked users. Test actual PostgreSQL cascades and rollback rather than relying on EF tracking.
- Bind deletion review to group ID and current version. Ensure all changes affecting the confirmation advance that version or compare the previewed counts too. Include concurrent claims, invitation revocation and accounting changes. Keep pending-review groups blocked for financial operations. Permit only the verified creator to review deletion impact and delete such a group without assigning a currency. Never infer a missing creator.
- Keep an already-issued personal link bound to its original membership. After a rename show the current name on redemption and require reconfirmation if it changed during review. Removal or group deletion invalidates pending invitations.

## Frontend implementation

- Keep routes and providers in `app/`, dashboard and group interactions in `features/`, and reusable controls, translations and API access in `shared/`. Reuse existing auth and claim flows. Shared modules must not depend on features.
- Install dependencies through pnpm with the single frontend lockfile. Adopt TanStack Query for server state, React Hook Form and Zod for forms, i18next and react-i18next for translations, and selected shadcn/ui primitives styled for Playful Social. Retain React Router, Tailwind, Lucide, existing typography and local QR rendering.
- Extend the generated client and replace the lightweight subscription mechanism as consumers migrate. Keep unfinished form data separate from DTOs. Scope query keys by account and group. Invalidate affected lists, details, members, claims, balances, events and dashboard after writes. Cancel stale requests and clear private queries on logout, account change or lost access. Refresh on foreground return and manual refresh. No polling, SignalR or persistent private cache.
- Build AppShell, PageHeader, Button, Dialog, BottomSheet, Money, Avatar, AmountCard, EmptyState, Skeleton and Toast as needed. Provide keyboard access, focus restoration, labelled controls, live feedback, reduced motion, touch-sized targets and layouts that tolerate long names and translated labels. Include initial loading, empty, retry, expired-session and offline states.
- Default to **English** on first visit regardless of browser locale. Offer English and Vietnamese before sign-in and in account settings. Remember the choice locally through logout. Translate all live screens, including authentication, guest upgrades, invitation redemption, forms, errors, confirmations, accessibility labels and coming-soon messages. Preserve user content, provider names and the sample prototype. Map server error codes to translation keys.
- Format VND with Vietnamese grouping and whole units, such as 1.500.000 ₫. Format USD with US grouping and two decimals, such as $1,500.00. Keep currency formatting independent of interface language. Use server-calculated totals and balances.

## Delivery sequence and ownership

Estimates are human engineering hours including tests and documentation. Parallel work reduces elapsed time. It does not reduce the total effort.

| Increment | Owner | Deliverable and verification | Hours |
| --- | --- | --- | ---: |
| 3.1 | Backend agent | Migration, atomic creation and batch operations, permissions, deletion and PostgreSQL tests | 12–18 |
| 3.2 | Lead | Routes, providers, query lifecycle, typed client and reusable controls | 7–11 |
| 3.3 | Localisation agent | Language switcher, shared resources, existing account and claim translations, parity tests | 6–10 |
| 3.4 | Dashboard agent | Summary, group list, chip editor and atomic creation flow | 6–10 |
| 3.5 | Lead | Group overview, member balances, chronological events and accounting controls | 6–9 |
| 3.6 | Dashboard agent | Member actions, renaming, integrated invitation QR and private link management | 7–11 |
| 3.7 | Localisation agent | Settings, currency lock and permanent deletion confirmation | 4–7 |
| 3.8 | Lead and agents | Cross-screen integration, Playwright, responsive review, accessibility and regression fixes | 7–12 |
| **Total** | | | **55–88** |

1. Lead agrees DTOs, problem codes, route contracts, translation namespaces and query keys first. Lead owns package files, shared client, generated types, app routes and CI. Backend agent owns the migration sequence.
2. Start 3.1, 3.2 and 3.3 in parallel. Dashboard agent can build the chip editor against agreed fixtures. Regenerate contracts when the API builds. Avoid concurrent writes to shared files.
3. Integrate 3.4–3.7 after the foundation is ready. Each screen owner supplies both translations and component tests. Coordinate claim component handoff after localisation. Run 3.8 against the integrated application.
4. Complete the milestone without stopping after each increment. Save one Markdown lesson per increment under `lessons/` with implementation details, relevant .NET concepts, comparisons with Go, JavaScript and Python, and verification steps. Keep progress labels and lesson references out of commit messages. Stop before Milestone 4.

## Implementation notes

- [Backend and migration](../lessons/03-1-backend.md), [routing and session isolation](../lessons/03-2-frontend.md) and [localisation](../lessons/03-3-localisation.md)
- [Dashboard](../lessons/03-4-dashboard.md), [group details](../lessons/03-5-group.md), [member actions](../lessons/03-6-members.md) and [settings](../lessons/03-7-group-settings.md)
- [Browser runner and verification](../lessons/03-8-integration.md)

## Acceptance and release checks

Verified locally against disposable PostgreSQL 18 with .NET 11 major roll-forward for the net10.0 projects. Chrome ran the Playwright suite. The live UI was checked at mobile and desktop sizes. Physical QR scanning and a real Google sign-in remain separate device and provider checks.

- [x] PostgreSQL tests cover duplicate group names, case and accent handling, atomic creation, overlapping batches, claims racing renames/removals, role enforcement, frozen history, permanent currency locks and populated schema upgrades.
- [x] Delete as a guest creator and as a registered creator. Reject ordinary members, outsiders, wrong names and stale reviews. Delete only the selected ID among identically named groups. Simulate failure mid-delete and verify full rollback. Verify old links fail and other accounts remain usable.
- [x] Vitest covers formatting, totals presentation, zero-balance distinctions, language persistence, translation key parity, chip validation and cache isolation. Testing Library covers keyboard and touch flows, errors, confirmations, retries and redirects.
- [x] Playwright on a disposable database covers guest creation with multiple members, a second browser claiming a spot, member additions, self-renaming, creator-only controls, English/Vietnamese switching, refresh and deletion. Seed events through the API for mixed status, multiple currencies, refunds and accounting confirmation.
- [x] Review narrow mobile and wider desktop layouts in both languages. Verify no clipped totals, lost focus, accidental submission, mock financial data or untranslated live controls.
- [x] Run `dotnet test backend/WhoPayWho.slnx` with Docker. From backend run `dotnet tool restore` and `dotnet ef migrations has-pending-model-changes --project src/WhoPayWho.Api`. From frontend run `pnpm contracts`, `pnpm contracts:check`, `pnpm lint`, `pnpm test`, `pnpm build` and `pnpm exec playwright test` with WPW_TEST_ORIGIN pointing at the disposable stack.
