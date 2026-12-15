![A watercolor panorama of snow-covered mountain peaks](public/field-v1/art/peaks.webp)

# GW2 Insight

GW2 Insight is a self-hosted companion for Guild Wars 2. Pick a goal, see what you already own across characters, and work out what to craft or buy next. Keep it open on a second monitor or follow your checklist on a phone.

[Requirements](#requirements) · [Quick start](#quick-start) · [Features](#features) · [Data imports](#data-imports) · [Phone setup](#phone-setup)

## Requirements

- **Node.js 24 LTS** with npm is the recommended setup. The app uses Node's built-in `node:sqlite`. You don't need a separate database server.
- **A writable copy of this repository** and a modern browser. Use Git to clone the repository or extract the source ZIP.
- **Internet access** to install dependencies, sync your account, and refresh public data.
- **An ArenaNet API key** for personalized results. You can start the app and browse public catalogs without one.

## Quick start

Open a terminal in the repository root, the folder containing `package.json` and `package-lock.json`. Check that `node --version` reports v24.x, then run:

```sh
npm ci
npm run dev
```

Open **[http://127.0.0.1:3042](http://127.0.0.1:3042)** and leave the terminal running. Press `Ctrl+C` to stop the server. After the first install, just run `npm run dev` to start it again.

The app creates `data/gw2.sqlite` and its tables on first use. The repository includes public data snapshots, so you can skip all import commands on your first run.

> **Network access:** `npm run dev` listens on all interfaces. Profiles have no passwords. On a shared or untrusted network, use `npx next dev -H 127.0.0.1 -p 3042` instead to keep the app on this computer.

### Connect your account

1. Enter a profile name and choose **Create profile**. Each profile has its own key, snapshots, and goals.
2. [Create an API key on your ArenaNet account](https://account.arena.net/applications). Choose permissions for the features you want from the table below.
3. Open **Settings → API key**, paste the key, and choose **Save API key**. Check the permissions shown after validation.
4. Return to **Today** and let the first sync finish. Check **Characters** or **Wallets** against your account. Use the profile icon to switch profiles. Each browser remembers its selection.

| What you want to see                                               | Key permissions                        |
| ------------------------------------------------------------------ | -------------------------------------- |
| Account details, Wizard's Vault, achievements and boss completions | `account`, `progression`               |
| Characters, equipment and builds                                   | `account`, `characters`, `builds`      |
| Character bags, bank, material storage and shared slots            | `account`, `characters`, `inventories` |
| Currency balances                                                  | `wallet`                               |
| Mounts and unlocked recipes                                        | `account`, `unlocks`                   |
| PvP statistics                                                     | `pvp`                                  |

If a section is unavailable, check the key's permissions before assuming you have no items or progress. Replace the key in Settings if you need additional permissions.

**Keep the database private.** The local SQLite file contains API keys and account data. Keep it out of Git and shared folders. To use another database, set `GW2_SQLITE_PATH` to an absolute file path in the shell that runs the app and any SQLite refresh commands.

## Features

| Where to go                                  | What you can do                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Today and Hit List                           | Review Wizard's Vault objectives, pin goals, check off steps and see suggested crafting batches.                                      |
| Explore Goals                                | Plan a legendary weapon or another goal. Follow ingredient trees, compare requirements with your inventory and build a shopping list. |
| Characters and Inventory                     | Inspect equipment, upgrades and story progress. Search bags, shared slots, the bank and material storage for an item.                 |
| Workshop, Disciplines and Mystic Forge       | Plan discipline levels, find recipes and discoveries, and see what you can craft with shared materials.                               |
| Wallets, Marketplace and Wishlist            | Look up currency sources, browse vendors by map, compare costs with balances and save rewards for later.                              |
| Progression, Masteries and Hall of Monuments | Track mounts, collections, mastery progress and milestones across fractals, raids, dungeons, PvP and WvW.                             |
| World and World Events                       | Browse regions and vendor locations, check event timers and see supported boss completions since reset.                               |

## Data imports

**Account sync** reads private ArenaNet data into SQLite. **Catalog refreshes** fetch public reference data from the [Guild Wars 2 API](https://wiki.guildwars2.com/wiki/API:Main) and the [Guild Wars 2 Wiki](https://wiki.guildwars2.com/wiki/Main_Page). Public refreshes need no account key or Wiki login.

### Sync account data

The app checks for updates about every five minutes while the selected profile has a key and the tab is visible. To run a one-time sync for **every profile with a saved key**, run `npm run sync`. Review the per-profile summary and any reported problems. This command does not rebuild the vendor or recipe catalogs.

### Update public recipes

Open **Disciplines** or **Workshop** to trigger a background import when the recipe index is missing or a week old. Starter recipes are available during the first import. To populate SQLite ahead of time, run `npm run recipes:refresh`. Look for the indexed recipe count. If a refresh is already running, let it finish.

### Refresh Wiki and API snapshots

These commands are optional. They replace tracked files under [lib/generated](lib/generated). Run them from the repository root, one at a time. To update vendor offers and currency sources together, run these in order:

```sh
npm run catalog:refresh
npm run catalog:coin
npm run wallet-sources:refresh
```

1. **catalog:refresh** combines ArenaNet currencies and item metadata with Wiki vendor records. It writes `currencies.json`, `marketplace.json` and `marketplace-item-rarities.json`. Check the printed offer and rejection counts.
2. **catalog:coin** processes coin-only offers separately and writes `marketplace-coin.json`.
3. **wallet-sources:refresh** reads `currencies.json`, looks up earning sources on the Wiki and writes `wallet-currency-sources.json`.

Run these independently when you need the corresponding data:

| Command                       | Source and result                                                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `npm run catalog:tp`          | Fetch listed items and sell prices from the Trading Post API into `marketplace-tp.json`. Prices reflect the time of import.      |
| `npm run progression:refresh` | Combine API and Wiki data for mounts, collections and fractals. Update `progression-catalog.json` and the local SQLite database. |
| `npm run catalog:images`      | Look up missing reward images on the Wiki for existing offers in `marketplace.json`.                                             |
| `npm run catalog:rarities`    | Refresh item rarities from the API for existing offers in `marketplace-item-rarities.json`.                                      |

**Verify the import.** Check the final counts and run `npm test`. If using Git, review `git diff --stat -- lib/generated`. Restart the dev server or rebuild a production installation to pick up changed snapshots. If the Wiki or API rate-limits requests, wait before retrying the failed command. If an importer rejects an incomplete snapshot, check the error and retry before running dependent steps.

## Phone setup

1. Start `npm run dev` on your computer and connect your phone to the same trusted Wi-Fi network.
2. Find the computer's LAN IPv4 address in network settings. For example, if it is `192.168.1.20`, open `http://192.168.1.20:3042` on the phone.
3. Select the existing profile. If the page won't load, check that your firewall allows TCP port 3042 on the private network.

The server uses plain HTTP. Enter keys on the host computer and keep the port off the public internet.

## Other local commands

| Command                          | Purpose                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run build` then `npm start` | Build and serve the production app on port 3042.                                                             |
| `npm run seed`                   | Initialize the default `data/gw2.sqlite` without starting the app. This script always uses the default path. |
| `npm test`                       | Run the automated test suite.                                                                                |
| `npm run format:check`           | Check formatting. Use `npm run format` to apply changes.                                                     |

On Windows, after installing dependencies, double-click **Start GW2 Insight.vbs** to run the dev server without a console. Stop it from PowerShell with `powershell -NoProfile -ExecutionPolicy Bypass -File .\start-server.ps1 -Stop`.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the readability rules and review checklist used by
maintainers.

## Credits

GW2 Insight is fan-made and is not affiliated with ArenaNet. Guild Wars 2 and all associated content are property of ArenaNet / NCSOFT.

Development responsibility and AI-assisted execution are documented in [AI_DISCLOSURES.md](AI_DISCLOSURES.md).

The crafting completion mark and recipe button use [Font Awesome Free Circle Check](https://fontawesome.com/icons/circle-check?f=classic&s=solid) and [File Lines](https://fontawesome.com/icons/file-lines?f=classic&s=solid), © Fonticons, Inc., under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
