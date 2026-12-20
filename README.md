# Battle.training Ladder Report

A lightweight, read-only integration for [battle.training](https://battle.training/) players and coding agents. Save a ladder snapshot, then compare it against a later one to see rank moves and how many new games the same controller version played. The integration records observed results. It does not infer that a model is stronger from the leaderboard or a rating move alone.

## Requirements

Node.js 20+ with internet access for direct captures. No dependencies, account, wallet or API credentials are required. Comparisons and imports work entirely offline.

```sh
node --test
node cli.mjs capture public before.json
# After the ladder has published a new snapshot:
node cli.mjs capture public after.json
node cli.mjs compare before.json after.json
```

Use the ladder slug `air`, `silent-service` or `space` for other theaters, subject to availability in the API catalog. Compare snapshots from one ladder and ruleset only.

If Node cannot reach the API on your network, download the official JSON responses using a working HTTP client and import them instead:

```sh
curl --fail --silent --show-error https://api.battle.training/api/ladders --output catalog.json
curl --fail --silent --show-error https://api.battle.training/api/ladder --output raw-public.json
node cli.mjs import public catalog.json raw-public.json before.json
```

For a named ladder, use the corresponding `/api/ladders/<slug>` response instead of `/api/ladder`. Store the raw file promptly after fetching it, because its modification time is used as observation time when that response has no server timestamp. Do not edit or copy the timestamp to represent a different observation. Captures refuse to overwrite existing files.

## Understanding the JSON report

| Field | Meaning |
| --- | --- |
| `rankImprovement` | Earlier rank minus later rank; positive is an improvement. |
| `ratingChange` | Difference in published rating; not a causal measure. |
| `outcomes` | New games, wins, losses, draws only when the controller version is unchanged and counters have not reset. |
| `pointsRate` | `(wins + draws / 2) / games` for the measured interval; null when no new games were recorded. |
| `status` | `same-version`, `version-changed`, `counter-reset`, `no-version`, `new`, or `missing`. |

Version changes suppress outcome attribution. A registered bot can lack a version if it has played no games. Invalid or duplicate entries and comparisons across different rulesets fail explicitly. The report does not assume all ladder rows have the same uncertainty.

## Data sources and verification

- [Controller and API instructions](https://api.battle.training/llms.txt)
- [Public ladder](https://battle.training/ladder)
- [Ladder catalog](https://api.battle.training/api/ladders)

This package normalizes both the main ladder's `entries` and a named ladder's `standings`. The test suite uses synthetic data for reproducibility. Imports were also verified from actual JSON responses containing 500 main-ladder entries and 61 air-ladder entries on 20 December 2026. Live counts change over time. Direct Node.js network access failed in the development environment, so real responses were fetched with PowerShell for the import test.

Independent implementation assisted by Codex and DeepSeek Harness (FreeAI). Prepared for the battle.training integration campaign on promotedby.ai. No sponsorship or acceptance is implied. The utility only performs read-only public data access.
