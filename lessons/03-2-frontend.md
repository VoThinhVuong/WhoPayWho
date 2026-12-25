# Routing, session boundaries and shared controls

## Follow a request

Open [App.tsx](../frontend/src/app/App.tsx). The design sample and private invitation don't go through the account gate. The sample uses no session and the invitation must first exchange a fragment for a pending invitation. All live group screens wait for the session query. Anonymous users see sign-in. Signing in goes to the dashboard unless a recognised internal destination, such as /claim, was requested. The account avatar opens /account.

React Router owns /g links. ASP.NET owns /groups and /api. A direct browser reload must serve index.html for the first prefix and forward the other two to ASP.NET. The group gate checks availability, redirects non-creators away from settings and offers legacy review information. It never grants permissions. A caller who bypasses React still passes through ASP.NET authentication, anti-forgery and membership filters.

## The lifetime of private data

[queries.ts](../frontend/src/shared/queries.ts) uses TanStack Query. A key such as `['groups', 17, '4', 'events']` scopes group 4 to account 17. The membership ID used to calculate balances comes from the API. Once a mutation succeeds, refreshGroups marks group queries stale and reloads active views. Window focus and the Refresh button cover changes made in another browser. No private data is persisted in a service worker or browser storage. Language preference is separate.

Cancelling a query passes AbortSignal through fetch. ASP.NET supplies HttpContext.RequestAborted as a CancellationToken to the endpoint, which passes it to EF. This resembles Go's request context, JavaScript AbortController and Python's cancellable asyncio tasks. Cancellation cannot undo a transaction that already committed. Mutations have no automatic retry or delayed offline queue. On account transitions cancel old queries, remove private results and clear mutation data.

## Controls

[ui.tsx](../frontend/src/shared/ui.tsx) and [dialog.tsx](../frontend/src/shared/dialog.tsx) use the shadcn approach of local components, variants and Radix primitives. Dialog and Sheet share keyboard handling, focus management, a labelled title and a close button. Forms opt in to submit buttons. Lazy imports keep forms and invitation QR rendering out of the initial account route.

## Verify

Run `pnpm test src/app src/shared` in frontend. Try /g/1 while signed out and a returnTo pointing off site. Only a recognised internal path should be used after sign-in. Sign out, sign in as a different user and confirm that earlier group data is absent.
