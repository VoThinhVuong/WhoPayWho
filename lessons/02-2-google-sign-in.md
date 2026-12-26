# Milestones 2.2 and 2.3 — Sign in with Google

WhoPayWho uses the ASP.NET Core OpenID Connect handler with the authorization code flow and PKCE. The handler validates Google’s response before [GoogleSignIn](../backend/src/WhoPayWho.Api/Features/Auth/GoogleSignIn.cs) issues our usual account cookie. Only identity scopes (openid, profile, email) are requested. Google access and refresh tokens are not stored.

## Enable the optional provider

1. Configure a Google OAuth client of type **Web application**, with test users if the consent screen is in testing. Register the exact public callback URL, for example `https://app.example/api/auth/google/callback`. Use a separate client for development.
2. Provide these environment variables to the API process using the hosting platform’s secret store or local environment. Keep the secret out of the frontend, Git and logs.

| Variable | Value |
| --- | --- |
| `Authentication__Google__ClientId` | Google web client ID |
| `Authentication__Google__ClientSecret` | Google web client secret |
| `Authentication__Google__CallbackUrl` | Absolute URL with path `/api/auth/google/callback`. HTTPS is required except for HTTP on localhost or a loopback IP. |

3. Serve React and the API from the same public HTTPS origin. Forward `/api/` with cookies and query strings intact. Keep callback query strings out of proxy logs. Share ASP.NET data protection keys between replicas so any replica can validate a returning user’s protected state.
4. Restart the API. Check `GET /api/auth/google` for `{"enabled":true}`. This reports configuration presence and callback format only. Test an actual sign-in, cancellation, sign-out and repeat sign-in to verify the client settings. Empty settings disable Google while guest and password accounts remain usable.

## Follow one sign-in

A browser posts a form to `/api/auth/google` with `__RequestVerificationToken` from `GET /api/auth/csrf` and an optional `returnUrl` of `/claim`. Other destinations resolve to `/`. The server redirects to Google. The callback validates state, nonce and token through the middleware and then resolves the local user by issuer and subject. A changed email still resolves to the same user. A matching email alone grants no account access.

For a guest upgrade the form targets `/api/auth/google/link`. Protected state binds the link attempt to the initiating guest session. The callback checks that session again and [GoogleAccounts](../backend/src/WhoPayWho.Api/Features/Auth/GoogleAccounts.cs) updates the same user ID inside a transaction. A successful upgrade revokes the guest credentials and issues a new cookie. A conflict with an existing Google login leaves both accounts intact. Fetch a fresh anti-forgery token after the identity changes.

## Verify locally

With Docker running, execute `dotnet test backend/WhoPayWho.slnx --filter FullyQualifiedName~GoogleSignInTests`. The [test provider](../backend/tests/WhoPayWho.Api.Tests/GoogleSignInTests.cs) serves a synthetic signed identity token over an in-process test backchannel. PostgreSQL, OIDC validation, cookies and anti-forgery checks run normally. The test needs no Google credentials.

See [Google’s OpenID Connect guide](https://developers.google.com/identity/openid-connect/openid-connect) for the stable subject identifier and [ASP.NET Core OpenID Connect options](https://learn.microsoft.com/dotnet/api/microsoft.aspnetcore.authentication.openidconnect.openidconnectoptions) for the middleware configuration.

### Local Docker Compose

Google allows [HTTP redirects on localhost](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation). With the default web port, register `http://localhost:8080/api/auth/google/callback` as an authorized redirect URI for the development web client and use that exact value for `GOOGLE_CALLBACK_URL`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for Compose. If you change `WEB_PORT`, change the port in both callback settings.

Run `docker compose up -d --build` from the repository root. Check `http://localhost:8080/api/auth/google` and start sign-in at `http://localhost:8080`. Use the same hostname throughout so the browser returns the sign-in cookies. For Vite, use `https://localhost:5173/api/auth/google/callback` instead. LAN addresses and deployed domains still require HTTPS.
