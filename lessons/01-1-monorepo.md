# Milestone 1.1 — One repository, two toolchains

We moved the five .NET projects together under `backend/` and reserved `frontend/` for React. [Architecture decisions](../docs/architecture.md) explain the product choices. No application behaviour or database schema changed in this milestone.

## What moved together and why

Open [WhoPayWho.slnx](../backend/WhoPayWho.slnx). Its project paths are relative to the solution. The API used to be at `src/WhoPayWho.Api` beside the solution. From the solution's new location that same relative path still works.

Now open [the API project](../backend/src/WhoPayWho.Api/WhoPayWho.Api.csproj). Its ProjectReference reaches Core through the parent directory. Moving the two projects together preserved that relationship too. The solution groups projects for tooling. ProjectReference establishes a compile-time dependency.

The shell uses a different starting point. From the root you now need `backend/` in project paths. The CLI still looks for data.json in the working directory. Running the CLI from a different folder could make existing outings appear to be missing.

## Try it from the root

Start Docker Desktop for the API tests. On the development machine with only .NET 8 and 11 runtimes, use the temporary workaround in [lesson 1](01-authentication.md) first.

```powershell
dotnet build backend/WhoPayWho.slnx
dotnet test backend/WhoPayWho.slnx --no-build
dotnet run --project backend/src/WhoPayWho.Api --launch-profile https
```

Stop the server before continuing. The SDK and local tools look for configuration starting from the working directory and moving up the directory tree. Enter the backend to pick up its local tool manifest and SDK configuration.

```powershell
Push-Location backend
try {
    dotnet tool restore
    dotnet ef --version
} finally {
    Pop-Location
}
```

`global.json` currently contains an empty object, so it pins no SDK. The projects still target net10.0. The tool manifest selects EF CLI 10.0.16. Compose stays at the repository root because it describes the local environment.

## Compare the ecosystems

| Ecosystem | Project boundary | Example from its own directory |
|---|---|---|
| .NET | A .csproj defines one project. A .slnx groups projects. | `dotnet test WhoPayWho.slnx` |
| Go | go.mod defines a module. A go.work can group modules. | `go test ./...` |
| JavaScript | package.json declares dependencies and scripts. npm workspaces can group packages. | `npm test` if configured |
| Python | pyproject.toml can declare dependencies and tool settings. A virtual environment isolates installed packages. | `python -m pytest` with pytest installed |

The Git boundary determines which changes travel together. Each build tool determines which projects compile together. When a future API change affects the React UI, one pull request can include the C# change, generated TypeScript contract and frontend tests.

## Verification and review

All five projects built with zero warnings and errors. All 63 Core tests and 11 API tests passed using .NET 11 runtime roll-forward. EF reported 10.0.16. Testing on the native .NET 10 runtime remains outstanding.

1. Why did the CLI command in the README change while the API's ProjectReference stayed the same?
2. If a local EF command works inside backend but fails at the root, which file would you inspect?
3. Should a generic button import a group feature? Explain using the dependency direction in the architecture document.
