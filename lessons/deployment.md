# Deployment — one repository, independent releases

## Run locally

From the repository root with Docker Desktop running, use Linux containers and Docker Compose v2.

```powershell
docker compose up -d --build --wait
docker compose ps -a
```

Open [the app](http://localhost:8080/) or [the design preview](http://localhost:8080/preview/social). No host .NET SDK, Node installation or local certificate is required for this path. This is a built snapshot. Rebuild after changes. Allow time for the first image downloads.

```powershell
docker compose logs --tail 60 migrate api web
docker compose down
```

Down stops the stack and retains the named PostgreSQL volume. Recreating the API can sign you out because the local key ring is ephemeral. Database accounts persist. The default stack shares your existing development database and applies all pending migrations.

For an isolated test run in another PowerShell window, use a different project and host ports. Each project has a separate network, data volume and images.

```powershell
$env:DB_PORT = '55438'
$env:WEB_PORT = '18085'
docker compose -p wpw-check up -d --build --wait
Invoke-RestMethod http://localhost:18085/health
docker compose -p wpw-check down
```

The test volume survives too. Choose another project name for an empty database. Avoid deleting volumes that contain work you need. Host port publishing is restricted to loopback. This local database trusts clients on its Compose network. Never expose that configuration publicly.

For hot reload, use `docker compose up -d db` and run the API and pnpm dev server on the host as described in the [frontend guide](../frontend/README.md). If the database is new, run the EF update in the [root guide](../README.md) first.

## What happens inside Compose

```text
browser localhost:8080
    └── web (NGINX serves Vite dist and SPA routes)
          └── /api/* → api:8080 → db:5432

startup: db healthy → migrate exits successfully → api → web health check
```

Compose resolves service names on its network. Inside the API process, localhost would point back to its own container. In the browser, localhost is your computer. A relative URL such as /api/auth/me works in both setups because Vite or NGINX forwards it.

[Compose](../compose.yaml) uses the same [API image](../backend/Dockerfile) twice. The explicit `--migrate` argument opens a dependency-injection scope, resolves AppDbContext, runs outstanding migrations and exits. An exit code of zero for migrate is expected. The web health check calls the API through the proxy. This is a liveness check. It does not verify ongoing database connectivity.

Both Dockerfiles use multiple stages. The SDK or Node build stage compiles the program. Only the published app or static assets pass to the runtime stage. Copying dependency manifests first allows Docker to reuse expensive restore steps when only source files change.

| Ecosystem | Typical build step | Runtime artifact |
|---|---|---|
| .NET | dotnet publish | DLLs and dependencies on ASP.NET runtime |
| Go | go build | Binary and any required native libraries |
| React + TypeScript | pnpm run build | Static HTML, JS, CSS and fonts |
| Python | Build wheel, install dependencies | Python interpreter and installed application |

## Production design

### Vercel

Select `frontend` as the project root, use the Vite preset, Node 24, pnpm with the committed lockfile, build with `pnpm run build` and publish `dist`. Verify the selected pnpm version in the build log. The local [web Dockerfile](../frontend/Dockerfile) is independent of this pipeline.

The committed [Vercel configuration](../frontend/vercel.json) supports preview deep links only. Once a real HTTPS API origin is available, add the following rule **first** in the rewrites array, replacing the reserved example hostname.

```json
{ "source": "/api/:path*", "destination": "https://api.example.com/api/:path*" }
```

Keep account routes same-origin from the browser's perspective. Verify Set-Cookie forwarding, secure host-only cookies, sign-in, refresh, CSRF rejection and sign-out on a staging domain. Auth responses already set no-store. Require private data to bypass both edge and service-worker caching. Use an isolated staging API for trusted previews. Never give an untrusted PR a route to production credentials or sessions.

### AWS

One option is an ECR image repository, an ECS Fargate service behind an HTTPS load balancer and private RDS PostgreSQL. Compare ongoing load balancer, network and database costs against a smaller deployment before committing. Use the backend directory as the build context.

```powershell
docker build -t whopaywho-api:local backend
```

Configure port 8080 and /health. Inject ConnectionStrings__Default from a managed secret. Restrict access to the database to the application and migration tasks. Give migrations a separate role with schema permissions. Use a durable, shared, protected ASP.NET Data Protection key ring so replicas and new revisions can read existing cookies. Account for TLS termination and trusted proxies, and require secure cookies in production.

### GitHub Actions

[CI](../.github/workflows/ci.yml) checks both projects on pull requests and pushes to main or master. Frontend checks install with the frozen lockfile, lint, test and build. Backend checks build, run Docker-backed integration tests, build the image and validate Compose. This workflow publishes nothing.

For CD, use Vercel Git integration for the frontend and one protected AWS deployment workflow for the backend. Require CI before merge. Configure GitHub OIDC restricted to the expected repository and environment. Push the tested image to ECR tagged with the commit SHA. Deploy by immutable digest. Run a single approved migration task in the VPC, check its exit code, then roll out the same digest to ECS and verify service stability. Keep the previous task definition for rollback. Use backward-compatible database changes because application rollback does not reverse a migration.

Group routes enforce membership. Before any public rollout verify isolation with two accounts in the deployed environment and move client-facing routes behind a consistent API prefix. Group creation and private invitations are live. Expense and settlement previews still use sample data. Keep the local account-keys volume across container replacements. Protect keys at rest in production and use a shared cache for pending invitations across replicas.

## Further reading

- [Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/) and [EF migrations](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/applying)
- [Vercel project roots](https://vercel.com/docs/monorepos), [pnpm detection](https://vercel.com/docs/package-managers) and [rewrites](https://vercel.com/docs/rewrites)
- [GitHub Actions and ECS](https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/amazon-elastic-container-service), [AWS OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) and [private RDS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_VPC.WorkingWithRDSInstanceinaVPC.html)
- [ASP.NET Data Protection in containers](https://learn.microsoft.com/en-us/aspnet/core/security/data-protection/configuration/overview?view=aspnetcore-10.0)

**Review question** — Why can both Docker containers listen on port 8080, and why would sending a browser request directly to api:8080 fail?
