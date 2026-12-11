# GW2 Insight

A self-hosted second screen for Guild Wars 2. Run it on your own PC, open it from any phone or browser on your home network, and track crafting goals, world events, mastery, the Mystic Forge, and the Wizard's Vault against your live account data.

Profiles are local: each profile stores its own ArenaNet API key in a local SQLite file. There are no accounts, no servers, and no telemetry — your API key never leaves your machine except to call the official ArenaNet API. A hosted version is planned at [gw2insight.com](https://gw2insight.com); this repository is the open-source local app.

| Key   | Value                                                |
| ----- | ---------------------------------------------------- |
| App   | `http://127.0.0.1:3042`                              |
| Phone | `http://<pc-lan-ipv4>:3042` on the same Wi-Fi        |
| Data  | `data/gw2.sqlite` (created on first run, gitignored) |

## Setup

```bash
npm install
npm test
npm run dev
```

Open `http://127.0.0.1:3042`. The first visit shows the profile chooser — create a profile, then open Settings and paste an ArenaNet API key ([create one here](https://account.arena.net/applications)). The app checks the key with `/v2/tokeninfo` before saving it. The full key is not shown again after that.

The header switches the active profile. That choice is a cookie in the browser, so each device can sit on a different profile. Header **Sync now** refreshes the active profile.

To run a second local instance against a disposable database, set `GW2_SQLITE_PATH` to an absolute path and start Next on a different port, e.g. `npx next dev -H 127.0.0.1 -p 3043`.

## What the pages do

| Route          | What it reads                                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `/`            | Pinned next steps, plus the Wizard's Vault and current focus                                                                     |
| `/disciplines` | Level a discipline or search its recipes for an item goal; the next verified batch also appears on Hit List and Home when pinned |
| `/lists`       | Saved goals, suggestions, and live batches for pinned crafting goals                                                             |
| `/mastery`     | Central Tyria mastery catalog plus `/v2/account/achievements` when the key has progression                                       |
| `/forge`       | Validated Mystic Forge recipes against bags, bank, materials, and shared slots                                                   |
| `/events`      | Versioned UTC schedules. Completion since daily reset needs `account` and `progression`                                          |

A missing permission, a failed response, or a malformed payload stays unavailable. It is not shown as an empty inventory or a finished goal.

## Catalogs

Validated rows live in `lib/insight/catalog.ts`, `lib/insight/mastery.ts`, `lib/insight/forge.ts`, and `lib/insight/events.ts`. Each row names the wiki or API source it was checked against.

To add a row, copy an existing object, keep the source URL, and add a test that would fail if the new row were treated as live account data. `npm test` runs those checks. The tests use the catalog constants and in-memory SQLite. They do not call ArenaNet.

Disciplines uses a shared, public recipe index in local SQLite. The first visit starts a background import; starter recipes are available while it runs. The index refreshes after a week on the next visit, and a failed refresh leaves the previous catalog intact. Run `npm run recipes:refresh` to refresh it manually or warm it before visiting. This command does not use any profile's ArenaNet key.

## Phone on the same Wi-Fi

1. Leave `npm run dev` running. It listens on all interfaces, port **3042**.
2. Find this PC's IPv4 address (Windows):

```powershell
Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.PrefixOrigin -ne 'WellKnown' }
```

3. On the phone, open `http://<that-address>:3042` and bookmark it.
4. Pick your profile and put your API key in Settings.

If Windows firewall blocks the phone, run this in an elevated PowerShell. It allows the port on private networks only:

```powershell
New-NetFirewallRule -DisplayName "GW2 Insight" -Direction Inbound -Protocol TCP -LocalPort 3042 -Action Allow -Profile Private
```

On Windows you can also double-click `Start GW2 Insight.vbs` to run the dev server with no console window; `powershell -NoProfile -ExecutionPolicy Bypass -File .\start-server.ps1 -Stop` stops it.

HTTPS is not set up. This is a home-LAN tool. Do not commit `data/gw2.sqlite` or any file containing an API key.

## Scripts

| Command                   | What it does                                                    |
| ------------------------- | --------------------------------------------------------------- |
| `npm run dev`             | Start the dev server on `0.0.0.0:3042`                          |
| `npm run build`           | Create and type-check the production build                      |
| `npm run format`          | Apply the repository's readability and formatting rules         |
| `npm run format:check`    | Verify formatting without changing files                        |
| `npm test`                | Run the test suite against in-memory SQLite                     |
| `npm run seed`            | Create the database file and schema without starting the server |
| `npm run recipes:refresh` | Refresh the public recipe index                                 |
| `npm run sync`            | One-off account sync from the command line                      |

See [CONTRIBUTING.md](CONTRIBUTING.md) for the readability rules and review checklist used by
maintainers.

## Credits

GW2 Insight is fan-made and is not affiliated with ArenaNet. Guild Wars 2 and all associated content are property of ArenaNet / NCSOFT.

Development responsibility and AI-assisted execution are documented in [AI_DISCLOSURES.md](AI_DISCLOSURES.md).

The crafting completion mark and recipe button use [Font Awesome Free Circle Check](https://fontawesome.com/icons/circle-check?f=classic&s=solid) and [File Lines](https://fontawesome.com/icons/file-lines?f=classic&s=solid), © Fonticons, Inc., under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
