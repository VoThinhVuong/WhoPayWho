# Frontend foundation · 1.2

## Follow the first page load

1. [index.html](../frontend/index.html) provides a root element and loads a module.
2. [main.tsx](../frontend/src/main.tsx) mounts React there. StrictMode checks for common mistakes during development, including missing effect cleanup. BrowserRouter connects the current URL to React.
3. [App.tsx](../frontend/src/app/App.tsx) matches a screen. The root URL goes to LoginPage. The route /preview/social opens ReviewPage. Unknown paths redirect to the account screen.
4. Each feature owns its screen and local styles. Use `@/` for imports from the frontend source root. Both TypeScript and Vite need to understand this alias. One checks the code and the other resolves modules at runtime and build time.

## What .NET still does

React controls what the browser renders. ASP.NET Core handles HTTP requests, authentication and access rules. Routing to a React component can change what someone sees, but it cannot authorise an API request.

In development, a relative fetch to `/api/auth/me` goes to the same HTTPS origin as the page. [Vite](../frontend/vite.config.ts) forwards that path to the local API on port 7086. This allows the browser to send same-origin cookies. Anti-forgery checks still matter for state changes. The proxy skips certificate verification for the local ASP.NET development target. Production needs its own routing and trusted HTTPS.

## One change, two checks

If a component declares a required string prop and you pass a number, TypeScript can catch it before shipping. If the server sends an unexpected JSON shape, a TypeScript declaration alone cannot validate the response. Validate external input where it enters the application.

`pnpm run build` first runs TypeScript with no emitted files and then asks Vite to produce production assets. `pnpm test` checks runtime behaviour. [The route tests](../frontend/src/app/App.test.tsx) substitute lightweight screens and use MemoryRouter to test navigation without a browser or database.

## Compare the ecosystems

| Concern | .NET | Go | JavaScript and TypeScript | Python |
| --- | --- | --- | --- | --- |
| Entry point | Program.cs | func main | main.tsx loaded by HTML | A script or module |
| Static checks | C# compiler | Go compiler | TypeScript compiler | Optional tools such as mypy |
| Dependency declaration | .csproj | go.mod | package.json | pyproject.toml |
| Typical tests | xUnit | testing | Vitest | pytest |

The distinction between a server route and a browser route carries over to Go's HTTP handlers and Python's Django views. They receive requests on the server. A React Router link can switch screens without requesting a new HTML document.

## Try it

Follow the [setup guide](../frontend/README.md). Open the sample screens, switch screens and use the browser back button. In the Network tab, compare this with a hard refresh. A production host must serve index.html when someone directly opens a preview URL, while routing API requests to ASP.NET Core.

Run `pnpm test`, `pnpm run lint` and `pnpm run build` inside frontend. Explain which check would detect a mismatched prop type and which would detect a broken redirect.
