# Localising the live application

The first visit opens in English. Choose Tiếng Việt on the login page or in Account to switch immediately. The preference belongs to the browser, so signing out keeps it. If the browser blocks local storage, language changes still apply to the current session.

## Implementation

[i18n.ts](../frontend/src/shared/i18n.ts) initialises i18next and react-i18next with bundled dictionaries and an English fallback. The language change event updates the document's lang attribute for assistive technology. [LanguageSwitcher](../frontend/src/shared/LanguageSwitcher.tsx) uses a native select with a translated accessible name. The Playful Social prototype keeps its sample English login through a fixed language on the shared view.

Keep content and translations separate. For example, the key `auth:signedIn` inserts the existing name, preserving accents and display casing. Components get their current translator from useTranslation. A language change therefore updates labels without destroying a typed username. A one-time code from an API failure can be translated again when the language changes. Currency-specific formatting stays independent of UI language.

## API boundaries

ASP.NET Core's ProblemDetails supports extension fields. A stable `code` such as `claim_changed` survives translation. The client recognises explicit codes, falls back to HTTP status and uses a generic message for unknown failures. Account routes without a dedicated code use their action and response status. Raw exception messages never become interface copy.

A personal invitation keeps the fragment token out of normal URLs. The page exchanges it once, shows the current names, and submits the reviewed version with the account and claim IDs. A concurrent rename requires reviewing the updated names and clicking again. Successful confirmation refreshes group data and opens the linked group.

## Language comparisons

- **.NET** uses a typed response contract and extension fields on ProblemDetails. Server-rendered applications can use IStringLocalizer. Here the browser owns the display language.
- **Go** can use an exported struct with JSON tags for codes and interpolation data. A map of strings alone cannot express each locale's plural rules.
- **JavaScript** uses i18next resources and React subscriptions. Keys and interpolation variables need tests because a fallback may otherwise conceal a missing translation.
- **Python** offers gettext and ngettext for singular and plural forms. A web API can still send stable codes while the browser chooses the translated message.

## Verification

From frontend run `pnpm exec vitest run src/shared/i18n.test.ts src/features/auth src/features/preview src/features/claims/Claims.test.tsx`. Check translation key and placeholder parity, sample isolation, Google return paths and invitation reconfirmation. Manually switch language before sign-in, reload and verify the selected language remains after sign-out.
