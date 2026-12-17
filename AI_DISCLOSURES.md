# AI Disclosures

GW2 Insight is a human-led open-source project. The maintainer designs the application,
translates Guild Wars 2 mechanics into crafting and progression rules, and decides how
the app handles private account data. The maintainer reviews changes and approves releases.

## Development assistance

AI tools helped with the architecture work involved in separating the self-hosted app
from the hosted service. They also helped organize data across ArenaNet’s API endpoints,
including how recipes link to ingredients and crafted items through item IDs.

The maintainer also used these tools for routine coding, testing, debugging, and documentation.

## How the app works

GW2 Insight runs without AI or machine learning. It uses fixed rules, game catalogs, and
your synced inventory and progress to calculate crafting plans and rank goals. The app
doesn’t send your ArenaNet API key, local database, or account snapshots to AI services.
