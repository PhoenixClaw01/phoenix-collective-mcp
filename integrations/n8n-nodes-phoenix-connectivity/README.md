# n8n-nodes-phoenix-connectivity

Community node for the public [Phoenix Collective](https://phoenix-collective.app) JSON API. No sign-in and no API key.

Live OpenAPI 3.1.0 spec: <https://phoenix-collective.app/api/openapi.json>

## Operations

| Operation | Method | Path |
| --- | --- | --- |
| Check Canadian Rural Internet Rebates | `GET` | `/api/v1/rebate-check` |
| Compare Rural Canadian Internet | `GET` | `/api/v1/compare-internet` |
| Compare Restaurant / Retail POS Switching | `GET` | `/api/v1/pos-compare` |

Every operation accepts optional `ref` attribution (`^[A-Za-z0-9._-]{1,64}$`). The value is echoed on hosted receipt and Phoenix action URLs.

### Query parameters (from the live OpenAPI spec)

**`GET /api/v1/rebate-check`**

- `province` — province or territory code or name, e.g. `NS` or `Nova Scotia`
- `town` — published Canadian town name; resolves province when `province` is omitted
- `postal` — Canadian postal code; first letter maps to a province; not an address check
- `ref` — optional publisher attribution

Omit `province`, `town`, and `postal` for every published status.

**`GET /api/v1/compare-internet`**

- `province`
- `town`
- `provider` — published comparison slug, e.g. `telus` or `starlink`
- `ref`

**`GET /api/v1/pos-compare`**

- `volume` — monthly card volume (alias `monthly_card_volume`; default `40000`)
- `ticket` — average ticket (alias `average_ticket`; default `15`)
- `country` — `CA` or `US`; a Canadian province is read as `CA` (default `CA`)
- `currency` — `CAD` or `USD`; used when `country` is omitted
- `current_provider`
- `current_monthly_software`
- `current_effective_rate_pct` — pass with `current_monthly_software` for a stay / negotiate / switch verdict
- `ref`

Phoenix cannot decide rebate eligibility. POS rankings are informational.

## Install

In n8n: **Settings → Community Nodes → Install**, then enter `n8n-nodes-phoenix-connectivity`.

From this repository, after `npm install && npm run build` in this directory, copy or link the package into n8n's custom nodes folder.

## Bookkeeper POS Audit workflow

Import [`workflows/bookkeeper-pos-audit-workflow.json`](workflows/bookkeeper-pos-audit-workflow.json). It runs:

1. Manual Trigger or Webhook Trigger
2. Phoenix Connectivity `posCompare`
3. A formatted summary with verdict, lowest 3-year cost, rankings, and the hosted receipt URL

Default sample inputs: `volume=40000`, `ticket=15`, `country=CA`, `current_provider=Square`, `current_monthly_software=180`, `current_effective_rate_pct=3.2`, `ref=n8n-bookkeeper`.

## License

Apache-2.0
