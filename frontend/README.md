# WhoPayWho web

React, TypeScript and Vite power the browser UI. See the [architecture decisions](../docs/architecture.md) and [frontend lesson](../lessons/01-2-foundation.md).

## Local development

Use Node 24 and pnpm. In a PowerShell terminal at the repository root, start the local database and ASP.NET Core HTTPS profile for live sign-in. Apply migrations first for a fresh database as described in the [root README](../README.md).

```powershell
docker compose up -d --wait db
dotnet run --project backend/src/WhoPayWho.Api --launch-profile https
```

In a second terminal at the repository root, run

```powershell
cd frontend
pnpm install --frozen-lockfile
pnpm run dev
```

Open [sign-in or the dashboard](https://localhost:5173/) or [design previews](https://localhost:5173/preview/social). Preview screens use sample data and can run without the API. Vite uses a self-signed local development certificate, so a browser warning may appear. Only use this setup on localhost.

## Commands from this folder

| Command | What it checks or produces |
| --- | --- |
| `pnpm run lint` | ESLint rules and React Hooks conventions |
| `pnpm test` | Vitest and Testing Library tests under src |
| `pnpm run build` | Strict TypeScript check and production assets in dist |
| `pnpm run preview` | Local check of a completed build |
| `pnpm run review` | Standalone design review in dist/review.html with sample data only |
| `pnpm exec playwright test` | Review screens in a browser after running the review build and installing Playwright Chromium |
| `pnpm contracts:check` | Verify generated API types against a local ASP.NET build |
| `pnpm test:browser` | Build both apps, create an isolated PostgreSQL 18 container and run live and sample Playwright journeys |

Run `pnpm exec playwright install chromium` first, or set PLAYWRIGHT_CHANNEL to chrome or msedge for an installed browser. The browser runner requires Docker and the .NET SDK. It uses temporary loopback ports and stops its own container afterward.

Run the review command after the main build. The main build replaces the contents of dist.

Production hosting must send `/api` and `/groups` requests to ASP.NET Core and other application routes to index.html. The Vite development proxy is local only.
