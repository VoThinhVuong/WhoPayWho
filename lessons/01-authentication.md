# WhoPayWho · Weeks 6–7 · Milestone 1 — Authentication

**Where we paused** — Registration, sign-in and sign-out work. The account integration test passed and the local development database was migrated.

At the end of Milestone 1, group APIs were public. [Milestone 2](02-authorization.md) adds membership checks. The remaining milestones cover the group dashboard, add-expense form, settle-up screen, expense-by-expense explanations and end-to-end testing.

## Try it again

From the repository root in PowerShell, with Docker Desktop running, start PostgreSQL and the API.

```powershell
docker compose up -d --wait db
# Temporary workaround if .NET 10 is missing and .NET 11 is installed
$env:DOTNET_ROLL_FORWARD = "Major"
dotnet run --project backend/src/WhoPayWho.Api --launch-profile https
```

Open [the local account page](https://localhost:7086). Pick a username of 3–32 letters (A–Z), digits or underscores and a password of 15–128 characters. Choose **Create account**. Refresh the page, sign out, then try signing in with the wrong password and finally the correct one.

In your browser's Network panel, inspect the successful POST and the GET after it. Look for `Set-Cookie` on the response and `Cookie` on the next request. Keep those values private.

## Authentication and authorisation

Authentication answers *Who is making this request?* Authorisation answers *May this person perform this action?*

Suppose Alice signs in and requests Vuong's Japan Trip. Her cookie can establish that she is Alice. Only a membership check can establish whether she belongs to Japan Trip. Hiding a link in the UI still leaves the API reachable directly.

## Follow a request through the code

### 1. Render the form

[Pages/Index.cshtml](../backend/src/WhoPayWho.Api/Pages/Index.cshtml) is the HTML template. Razor evaluates C# on the server and sends HTML to the browser. The same page displays the account form or a signed-in greeting based on `User.Identity?.IsAuthenticated`.

[Pages/Index.cshtml.cs](../backend/src/WhoPayWho.Api/Pages/Index.cshtml.cs) contains the C# page model. Razor Pages connects form buttons to methods by convention.

| Button | Handler | Result on success |
|---|---|---|
| Create account | `OnPostRegisterAsync` | Save user and start session |
| Sign in | `OnPostLoginAsync` | Verify credentials and start session |
| Sign out | `OnPostLogoutAsync` | Clear the browser's authentication cookie |

For example, `<button asp-page-handler="Login">Sign in</button>` targets the Login handler. Razor's form tag helper also generates an anti-forgery token. Razor Pages validates it on POST to help prevent another site from submitting a form using your browser's credentials.

### 2. Bind and validate input

```csharp
[BindProperty, Required, StringLength(128, MinimumLength = 15)]
public string Password { get; set; } = "";
```

The square brackets contain C# **attributes**. BindProperty asks the framework to populate the property from the form. Required and StringLength declare validation rules. The username also has a RegularExpression rule.

```csharp
if (!ModelState.IsValid) return Page();
```

The server checks the rules even if someone bypasses browser validation. Returning `Page()` displays the errors in the current request. On success, `RedirectToPage()` prompts a fresh GET so refreshing the result won't resubmit the POST.

### 3. Save an account without claiming a guest

[UserRow.cs](../backend/src/WhoPayWho.Api/Data/Entities/UserRow.cs) keeps the existing user ID and name and adds two nullable properties.

```csharp
public string? Login { get; set; }
public string? PasswordHash { get; set; }
```

A guest named Alice can have both fields set to NULL. If someone registers as Alice, the handler creates a separate row with a new ID and login `ALICE`. Matching display names never grant membership.

The question mark tells C# that a value may be null. The compiler can warn when you access it without checking. EF Core also uses nullability when mapping these fields to PostgreSQL.

[AppDbContext.cs](../backend/src/WhoPayWho.Api/Data/AppDbContext.cs) defines a unique index on Login. The [migration](../backend/src/WhoPayWho.Api/Data/Migrations/20261223163351_AddUserLogin.cs) applies it. Both registration and login use `ToUpperInvariant()` so Alice and alice resolve to the same login. PostgreSQL permits multiple NULL guest logins under this index.

**Why enforce uniqueness in the database?** Two simultaneous requests could both check availability before either inserts a row. The unique index resolves that race. The handler catches the specific index violation and shows a friendly error.

### 4. Hash and verify passwords

```csharp
user.PasswordHash = hasher.HashPassword(user, Password);
```

The built-in Identity password hasher handles salting and hashing. During login, `VerifyHashedPassword` checks the submitted password against the stored hash. An unknown account and a wrong password produce the same message.

We use the Identity password hasher with custom Razor handlers and cookie authentication. This milestone doesn't implement the full Identity account system, password recovery or login throttling.

### 5. Establish an identity

A **claim** is a statement about a user. Our identity has two claims.

| Claim | Example | Purpose |
|---|---|---|
| `ClaimTypes.NameIdentifier` | 12 | Stable database user ID |
| `ClaimTypes.Name` | Alice | Greeting on the page |

```csharp
await HttpContext.SignInAsync(new ClaimsPrincipal(identity));
```

The cookie handler protects the authentication ticket and sends it to the browser. On later requests the browser sends the cookie and authentication middleware reconstructs `HttpContext.User`. The password stays out of the cookie. The configured ticket lifetime is eight hours. A session cookie can disappear sooner when the browser closes.

```text
POST form → validate → verify password → issue cookie → redirect
GET page + cookie → authenticate → populate User → render greeting
POST logout → clear cookie → redirect → render account form
```

## Read Program.cs like a .NET developer

[Program.cs](../backend/src/WhoPayWho.Api/Program.cs) has two jobs. Before `builder.Build()`, it registers services. After that, it assembles the request pipeline.

```csharp
builder.Services.AddScoped<IPasswordHasher<UserRow>, PasswordHasher<UserRow>>();
```

This tells dependency injection which implementation to provide when the page asks for a hasher through its primary constructor.

```csharp
public class IndexModel(AppDbContext db, IPasswordHasher<UserRow> hasher) : PageModel
```

| Lifetime | When an instance is created |
|---|---|
| Transient | Each time the service is resolved |
| Scoped | Once per scope, typically one HTTP request |
| Singleton | Once for the application service provider |

`AddAuthentication().AddCookie()` configures the authentication scheme and its handler. `AddAuthorization()` registers authorisation services. The middleware runs in this order.

```csharp
app.UseAuthentication();
app.UseAuthorization();
app.MapRazorPages();
```

Authentication establishes the caller. Authorisation evaluates applicable access rules. Registering this middleware alone leaves endpoints without access requirements open in this project.

## Compare with Go, JavaScript and Python

These are common equivalents. The exact APIs depend on the framework.

| Concept | C# / ASP.NET Core | Go | JavaScript / Node | Python |
|---|---|---|---|---|
| Nullable text | `string?` | `*string` or `sql.NullString` | `null`, or `string \| null` in TypeScript | `str \| None` |
| Dependency injection | Constructor and service container | Explicit constructor arguments | Factory function or closure | FastAPI `Depends` |
| Server-rendered UI | Razor Pages | `html/template` | Express + EJS | Django templates |
| Validation | Data annotations | Explicit checks or validator tags | Zod schemas | Pydantic fields |
| Password handling | Identity PasswordHasher | bcrypt | bcrypt | argon2-cffi |
| Current user | `HttpContext.User` | Request context | Passport's `req.user` | Django's `request.user` |
| Async database work | `await` on a Task | Usually blocking calls in a goroutine | `await` on a Promise | `await` with an async driver |

The dependency injection idea is particularly portable. In Go you might call `NewAccountHandler(db, hasher)` yourself. In Express, `createAccountHandler(db, hasher)` might return a function that closes over both values. In FastAPI, `Depends(get_db)` tells the framework how to supply the database. In ASP.NET Core the container resolves the constructor's declared types.

## Troubleshooting — Build succeeded, then EF failed to launch

The machine had SDK 11.0.101 and runtimes 8 and 11. WhoPayWho targets .NET 10. The SDK could compile the project, but the EF process requested a .NET 10 runtime. By default the runtime host did not jump to 11.

```powershell
dotnet --list-sdks
dotnet --list-runtimes
```

The **SDK** provides build tools. The **runtime** executes the built application. The `net8.0` directory in the EF tool path can be confusing. Read the error's requested framework and installed frameworks to identify the mismatch.

- **Permanent fix** — Install the [Windows x64 .NET 10 SDK](https://dotnet.microsoft.com/en-us/download/dotnet/10.0) alongside .NET 11. Check for both Microsoft.NETCore.App and Microsoft.AspNetCore.App 10.x.
- **Temporary workaround** — Run `$env:DOTNET_ROLL_FORWARD = "Major"` in the same PowerShell window before running EF, the app or tests. This setting affects that shell and its child processes. Running on 11 doesn't verify behaviour on 10.

The development database already has the migration. For a fresh checkout or a new database, start Docker and run these commands from the repository root.

```powershell
docker compose up -d --wait db
cd backend
dotnet tool restore
dotnet ef database update --project src/WhoPayWho.Api -- --environment Development
cd ..
```

## Verify the milestone

[AccountTests.cs](../backend/tests/WhoPayWho.Api.Tests/AccountTests.cs) uses an in-process ASP.NET Core test server and a disposable PostgreSQL container. Docker must be running.

```powershell
dotnet test backend/tests/WhoPayWho.Api.Tests --filter FullyQualifiedName~AccountTests
```

One integration test passed. It covers registration, automatic sign-in, sign-out, duplicate usernames with different casing, a wrong password, remaining anonymous after failure, and signing back in. The test submits HTTP requests with anti-forgery tokens and cookies. Visual browser review and the full regression suite were outside this check.

## Review questions

1. Why does the browser need a cookie when PostgreSQL already stores the user?
2. Why can a guest have a null login? What would go wrong if registration matched guests by display name?
3. What happens if two people register the same username simultaneously?
4. How do `AddAuthentication` and `UseAuthentication` differ?
5. Why does the page return `Page()` on validation failure and redirect on success?
6. If Alice signs in and knows a group's URL, what evidence is still missing before the API can return that group's expenses?
