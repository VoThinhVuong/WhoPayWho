using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using WhoPayWho.Api.Features.Auth;

namespace WhoPayWho.Api.Pages;

public class IndexModel(AuthService service) : PageModel
{
    [BindProperty]
    public Credentials Input { get; set; } = new();

    public async Task<IActionResult> OnPostRegisterAsync(CancellationToken ct)
    {
        if (User.HasClaim(GuestSessions.KindClaim, "Guest")) return BadRequest();
        if (!ModelState.IsValid) return Page();
        try { return await CompleteAsync(await service.RegisterAsync(Input, ct), AuthService.UsernameTaken); }
        catch (WhoPayWho.Core.DomainException error)
        {
            ModelState.AddModelError("", error.Message);
            return Page();
        }
    }

    public async Task<IActionResult> OnPostLoginAsync(CancellationToken ct)
    {
        if (User.HasClaim(GuestSessions.KindClaim, "Guest")) return BadRequest();
        if (!ModelState.IsValid) return Page();
        return await CompleteAsync(await service.LoginAsync(Input, ct), AuthService.InvalidCredentials);
    }

    private async Task<IActionResult> CompleteAsync(AccountResponse? account, string error)
    {
        if (account is null)
        {
            ModelState.AddModelError("", error);
            return Page();
        }
        await AuthService.StartSessionAsync(HttpContext, account);
        return RedirectToPage();
    }

    public async Task<IActionResult> OnPostLogoutAsync()
    {
        await HttpContext.SignOutAsync();
        return RedirectToPage();
    }
}
