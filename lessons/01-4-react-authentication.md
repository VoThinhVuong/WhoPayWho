# 1.4 — A React sign-in form with ASP.NET Core cookies

The React app stops at the account boundary. On the live route, registration and login establish a real session. The signed-in screen offers sign-out and an explicit link to sample groups. All review routes work with fictional data and read-only sample credentials. No permission to view real group data follows from signing in.

## Trace a login

1. [LoginPage](../frontend/src/features/auth/LoginPage.tsx) asks GET `/api/auth/me` for an existing session. A 401 here just means the visitor needs to sign in. An AbortController cancels that check if the page unmounts.
2. The form submits credentials to a callback. [authApi.ts](../frontend/src/features/auth/authApi.ts) first fetches GET `/api/auth/csrf`. It sends the request token in `X-CSRF-TOKEN` on POST `/api/auth/login`. The browser manages the companion cookie. Vite forwards the request to ASP.NET Core during development.
3. [AuthEndpoints](../backend/src/WhoPayWho.Api/Features/Auth/AuthEndpoints.cs) verifies the token and checks the input against the shared [credentials model](../backend/src/WhoPayWho.Api/Features/Auth/AuthDtos.cs). The same rules apply to the Razor form.
4. [AuthService](../backend/src/WhoPayWho.Api/Features/Auth/AuthService.cs) looks up the normalised login, verifies the hash and creates an identity on success. ASP.NET Core returns a cookie. React receives the public account ID and name.
5. The account screen renders. On refresh, the cookie allows the server to reconstruct the user. On POST `/api/auth/logout`, we fetch another token because the identity has changed. The server clears the cookie.

Try the flow with the browser Network panel open. Compare the response to an incorrect password with an anonymous session check. Both can return 401 but only the first should display a credentials error. Avoid sharing cookie or token values.

## Why extract a service?

A Razor Page returns HTML and redirects. A JSON endpoint returns a body and status code. Both should apply the same registration, hash verification and duplicate-name rules. This separation also lets the existing Razor screen continue working while the React UI evolves.

| Concept | .NET | Go | JavaScript | Python |
|---|---|---|---|---|
| Shared behaviour | Scoped AuthService | Struct with injected database | Service module or factory | Service class or function |
| Check a request before its handler | Endpoint filter | Middleware around http.Handler | Express middleware | Django middleware or decorator |
| Describe incoming data | Credentials and validation attributes | Struct and validator | Runtime schema such as Zod | Pydantic model |

TypeScript types describe expected values at compile time. The server still validates requests. The small account type is currently handwritten. Generating client contracts from OpenAPI remains planned.

## Verify the boundary

Run `dotnet test backend/WhoPayWho.slnx --filter FullyQualifiedName~AccountTests` with Docker available. In `frontend/`, run `pnpm test`. The .NET tests use real PostgreSQL, cookies and anti-forgery checks. The React tests mock HTTP to check navigation and the requests the client makes.

**Review question** — A visitor logs in as Minh, opens a sample group, then signs out. Which transitions require network requests? Why would a request token obtained before sign-in be unsuitable for sign-out?
