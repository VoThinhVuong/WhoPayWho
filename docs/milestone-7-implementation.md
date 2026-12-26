# Milestone 7 — Installable PWA

This milestone follows [optimal settlements](milestone-6-5-implementation.md). Follow the [accepted architecture](architecture.md) and [repository guidance](../CONTEXT.md). The approved choice is online-only event creation with temporary in-memory form state (option A).

## Outcome

People can install WhoPayWho, launch it from their home screen, understand what happens when the connection drops and choose when to apply an update. The first visit needs a connection. After a successful online installation of the service worker, the app can show its interface and reconnect instructions offline. Group records remain online-only.

| Situation | Expected experience |
| --- | --- |
| Launch offline or reload a group link | Show a localized offline screen with Retry. Preserve the intended route. Show no private data or misleading sign-in prompt. |
| Lose connectivity while editing dinner | Keep the mounted form and typed values in memory. Mark the preview stale, disable Save and explain that closing the page loses unsaved changes. |
| Lose connectivity while reviewing transfers | Label visible figures as potentially outdated. Block finalisation and require a fresh review after reconnecting. |
| Return online | Verify the session, check access and refresh the relevant data. Let the person decide whether to submit. |
| A new release is ready | Offer Update and Later. Protect unsaved work in every open tab. |

Persistent local drafts, offline access to private records, queued writes, background sync, push notifications and deployment are out of scope. Keep the existing language preference. No new API, database or settlement algorithm changes are expected.

## 7.1 — App identity and installation

- Add a compatible `vite-plugin-pwa` version using pnpm. Keep the single frontend lockfile. Configure one registration path for production app builds in `frontend/vite.config.ts`. Keep the normal Vite dev server, Vitest and the standalone `scripts/review.mjs` library build free of service-worker generation and registration.
- Supply an original app icon, regular 192 and 512 px PNGs, a separate maskable icon with safe padding, a 180 px Apple touch icon and a favicon. Match the existing Playful Social colors. Verify light and dark system surfaces, rounded crops and standalone safe areas.
- Give the manifest a stable root ID, scope and start URL, WhoPayWho name, standalone display, background and theme colors. Launch at `/` so installed shortcuts never embed a group, invite or account. Add matching metadata to `frontend/index.html`.
- Put installation help on Account and make it reachable from the signed-out screen. Use a user-triggered install prompt when available. Otherwise show relevant browser instructions where supported. Hide redundant install calls to action in standalone mode. Dismissal must leave the app usable. Provide English and Vietnamese labels.

**Verify** manifest and icon responses, standalone launch, install and dismiss states, regular browser use and a successful `pnpm review` build with no worker side effects. Use the production build on localhost for local tests and a trusted HTTPS origin for physical devices.

## 7.2 — Cache only the public app shell

Use a build-time precache allowlist for the generic app HTML, bundled JS and CSS including lazy screens, local fonts, icons and other required public assets. Start with the plugin's generated worker and explicit navigation rules. Move to a custom worker only if the update or routing tests require it.

| Request | Worker behavior |
| --- | --- |
| Known SPA document navigation such as `/`, `/account` and `/g/42/breakdown/latest/7` | Serve the generic precached shell. Resolve identity and data through the application. Never write the requested URL to a runtime cache. |
| `/claim` and authentication return links | Preserve normal online handling of one-time state. Use only the generic shell for SPA routes. Never store invitation values, return parameters or codes as cache entries or analytics. |
| `/api`, `/groups`, `/health`, Google redirects and callbacks, non-GET requests, other origins | Bypass the worker. Preserve real redirects, errors and status codes. Never substitute app HTML or queue a request. |
| Unknown files, missing assets and `review.html` | No app-shell substitution by the worker. Leave the standalone design review independent. |

Keep the API client's `cache: 'no-store'` and TanStack Query's in-memory, account-scoped cache. Do not persist query results, CSRF tokens or mutations. Test route boundaries against `App.tsx` and `returnPath.ts`, especially `/g/` versus `/groups/`. Do not copy a permissive catch-all regex into the worker.

Check the built output and `frontend/nginx.conf`. Serve the manifest and worker with correct content types, revalidate the worker and HTML, and apply immutable caching only to content-hashed assets. Missing worker and bundle URLs must fail instead of returning index HTML. Preserve proxy behavior. Document any hosting rewrite requirements for milestone 9 without deploying or changing the Vercel target here.

**Verify** inspect Cache Storage after viewing personal invitations, events and saved settlements. Assert every key is an expected public asset and no cached body contains the fixture's private names or token. Test online and offline direct loads, a missing JS chunk, real API failures and the independent review build.

## 7.3 — Connection loss and recovery

Consolidate connection signals used by `app/App.tsx`, the event editor and settlement screen. Browser connectivity is a hint. Distinguish a failed request from an expired session, access denial and a server validation error. Avoid retry loops and indefinite loading when the initial account query is paused.

1. During a cold offline launch render a public recovery screen. Retry the account request on explicit Retry or reconnection. Preserve the route without persisting secrets or weakening the existing return-path checks.
2. In an already open session keep the current view mounted when practical. Mark existing values stale, prevent new private reads from looking like empty results and stop preview requests while offline. Disable server actions consistently, including guest upgrades, claims, membership changes, group settings, event mutations and settlement confirmation. Guard submissions as well as buttons. Keep language selection and navigation usable.
3. On reconnect validate `/api/auth/me` before resuming private work. Coordinate with TanStack Query's automatic refetch behavior. For the same account, check group access and refresh relevant revisions. Preserve form inputs while revalidating. If the source event changed or disappeared, require review before submitting. Invalidate an open settlement confirmation even when the amount looks unchanged.
4. On logout, expiry, account change or lost membership, cancel outstanding reads and clear affected private data and forms. Recheck when returning from another tab or a restored browser history entry. Do not display another user's data while revalidating. A failed offline logout must not claim the server session ended.
5. A lost response can follow a successful write. Show an uncertain outcome and guide the user to refresh the affected record before trying again. Keep mutations free of automatic retries and reconnect replay. A local cancellation cannot prove a server rollback.

**Verify** open a partially itemized event, disconnect, reconnect and inspect every field. Change accounts and revoke access in a second session. Drop a response after a successful save and count requests. Reconnection must generate no extra writes.

## 7.4 — Updates without lost work

- Use prompt-based registration. First installation must not reload the page. A waiting version shows one accessible localized prompt with Update and Later. Offer another way to apply a deferred update from Account.
- Track unsaved forms, open confirmations and in-flight submissions. Explain what blocks an update and allow the user to save or explicitly discard work. Never force a refresh during a write, sign-in redirect or claim flow.
- Coordinate activation across controlled tabs. If another tab is busy or cannot confirm readiness, defer activation and tell the user how to proceed. Exchange only readiness and version information. Keep the previous build available until activation is safe.
- After consent, activate once and reload each ready tab once on controller change, preserving its safe route. Verify the session on restart. Avoid reload loops after registration failures, missing chunks or interrupted downloads. The existing app should remain usable when installation fails.

**Verify** serve two distinguishable production builds sequentially at the same origin. Test Later, a dirty second tab, an in-flight mutation, a failed update download and successful activation. Confirm the new build starts offline and obsolete public asset caches are removed only after the transition.

## 7.5 — Browser acceptance and delivery

Extend `frontend/scripts/browser-tests.mjs` and add focused Playwright coverage for the real production worker. Use isolated browser contexts and allow service workers explicitly. Wait for worker control before simulating network loss. Keep the existing membership suite independent of PWA state.

| Check | Passing result |
| --- | --- |
| First visit, repeat visit and offline reload | A fresh profile needs the network. A controlled profile opens the shell offline at root and on a nested event or settlement link. |
| Privacy and auth | Cache inspection finds public assets only. Logout, account switch, Back, invites and Google callback routes retain their expected behavior. |
| Edits and financial actions | Typed inputs survive a temporary disconnect in the same page. No offline or replayed saves. Stale confirmations cannot finalise. |
| Update | Two tabs transition safely between builds, with no lost input, duplicate requests or repeated reloads. |
| Accessibility and devices | English and Vietnamese at 360 px and desktop widths, keyboard operation, announced status changes, no obscured controls. Check Android installation and iOS Add to Home Screen on actual devices when available. Record unverified device checks explicitly. |

Run frontend unit and component tests, lint, type checking, production and review builds, and the focused production browser journey. Smoke-test local nginx routing separately from Vite preview. If API behavior changes, run the affected backend suites and contract checks. Record commands, results, precache size and unresolved device constraints.

Deliver focused Conventional Commits with associated tests and a lesson per step following `CONTEXT.md`. Stop before the broader end-to-end work in milestone 8.
