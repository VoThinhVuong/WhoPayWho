# Installing WhoPayWho

The home-screen shortcut opens the root of the app. Putting a group URL or an invite in the manifest would give every installation the same private destination. The React router selects the appropriate screen after the account check.

The manifest describes the app's identity and icons. Installation and service-worker control are separate states. A person can use the app in a normal tab with a worker already active. An installed shortcut alone does not establish that the user is signed in.

## Implementation and verification

Check the built manifest, regular and maskable icons and Apple touch icon. Launch from a browser and from a home screen. Confirm that installation help is hidden in standalone mode and that dismissing a prompt leaves the form usable. Test both languages.

ASP.NET Core still owns session cookies. Installing the frontend grants no API privileges. The same separation applies with Go's net/http, JavaScript running a Node server or Python serving an ASGI app. The browser handles installation and the server checks each authenticated request.
