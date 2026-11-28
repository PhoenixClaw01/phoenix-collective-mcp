# phoenix-collective-mcp

Install files for the **Phoenix Collective MCP**: a public, read-only [Model Context Protocol](https://modelcontextprotocol.io) server for rural Canada internet help. It answers from Phoenix Collective's published pages: satellite rebate status by province, sourced internet comparisons, a Nova Scotia town lookup, current offers, services, and a reviewed jobs board.

- **Endpoint (Streamable HTTP):** `https://phoenix-collective.app/api/mcp`
- **Official MCP Registry:** `io.github.PhoenixClaw01/phoenix-collective` (version 0.1.2)
- **Human page:** <https://phoenix-collective.app/connect>
- **Privacy:** <https://phoenix-collective.app/privacy>
- **Auth:** none. No account, no API key, no sign-in.
- **Writes:** none. It does not place orders, take payments, or change anything. All tools carry `readOnlyHint: true`.

This repository holds install and discovery files only. It contains no server code. Phoenix Collective is independent and claims no affiliation with the providers or programs named in its answers.

## Install

### Gemini CLI

```
gemini extensions install https://github.com/PhoenixClaw01/phoenix-collective-mcp
```

### Grok

Add the endpoint as a remote MCP server (URL: `https://phoenix-collective.app/api/mcp`), or use the plugin manifest in [`.grok-plugin/plugin.json`](.grok-plugin/plugin.json) together with [`.mcp.json`](.mcp.json).

### Claude Desktop

Open Settings, then Connectors, then Add custom connector. Enter `https://phoenix-collective.app/api/mcp` and save. (Custom connectors need a Claude plan that supports them.) For a config-file client, use [`.mcp.json`](.mcp.json):

```json
{
  "mcpServers": {
    "phoenix-collective": {
      "type": "http",
      "url": "https://phoenix-collective.app/api/mcp"
    }
  }
}
```

### ChatGPT (custom connector by URL)

Enable Developer mode (Settings, then Connectors, then Advanced), choose Create, and enter the URL `https://phoenix-collective.app/api/mcp` with authentication set to none. Availability depends on your ChatGPT plan.

### Any other MCP client

Point a Streamable HTTP client at `https://phoenix-collective.app/api/mcp`.

## Tools

Live from `tools/list` on 2026-11-28 (server version 0.1.2, 17 tools, all read-only):

| Tool | What it does |
| --- | --- |
| `starlink_offer` | Current Starlink referral offer, Canada service-plans prices still printed on the public page, last-seen Residential figures that are not on that page, the time-limited homepage promo, the human Starlink page link, and disclosure. Read only. |
| `compare_internet` | Sourced plan comparisons for a Canadian province, plus Starlink. Optional region: annapolis-valley (alias valley) or national (alias canada). Omit province for a summary of the published pages. A province without a local table returns only providers whose published pages list service there, plus Starlink. Read only. |
| `rebate_check` | Satellite rebate status for every province and territory, plus the federal Connecting Families Initiative. Omit province for every published status. Status is open, ended, paused, unverified, or none found, with the amount, window, official link, and checked date. Phoenix cannot decide eligibility. Read only. |
| `setup_help` | Phoenix Starlink setup request: address check, referral, and optional local install. Includes the disclosure. Read only. |
| `local_offer` | Live Local and Maps offers, prices, and the request form URL. Read only. Does not take an order or a payment. |
| `slipvault_offer` | The free in-browser SlipVault tool and how to request a paid plan. Read only. Does not take an order or a payment. |
| `content_offers` | Both published content prices, on their own pages, with request links for the approval offer. Read only. Does not start a payment. |
| `services_catalog` | The public services list, prices, and request links. Read only. Does not take an order or a payment. |
| `operating_rules` | How the collective works: who approves, who keeps the accounts, and that this door does not charge. Read only. |
| `partner_entry` | How to start a partner conversation, and the public brief files. Read only. Does not take an order or a payment. |
| `jobs_board` | Open reviewed simple jobs, or an honest empty board while none are published. Optional province, town, kind, and remote_ok. Read only. Does not take an order or a payment. |
| `job_draft_check` | Checks a proposed job and returns problems with a fix hint. Nothing is saved, sent, or announced. Read only. |
| `trust_levels` | How review labels are computed, how completed-job counts work, and what this door does not do. Read only. Does not take an order or a payment. |
| `ns_internet_for_town` | Published Nova Scotia home-internet comparison for a town name, with links to the public page and the markdown twin. A town name is not an address check. Omit town for the published summary. Read only. |
| `listing_self_check` | The free Maps listing questions, or a review of answers you already have. Links the public self-check page and the offer markdown. It does not call Google and it does not rank a listing. Read only. |
| `public_programs_lookup` | Published provincial satellite rebate rows, Build Nova Scotia, and the federal Connecting Families Initiative. Omit province for the summary. Optional program: rebates, build-ns, or connecting-families. Phoenix cannot decide eligibility. Read only. |
| `phoenix_about` | Public offers in plain language, with request links. Read only. Does not take an order or a payment. |

Suggested order for an internet question: `rebate_check`, then `compare_internet`, then `starlink_offer`.

## Files

| File | Purpose |
| --- | --- |
| `server.json` | Mirrors the Official MCP Registry entry |
| `gemini-extension.json`, `GEMINI.md` | Gemini CLI extension |
| `.mcp.json` | Generic MCP client config |
| `.grok-plugin/plugin.json` | Grok plugin manifest |
| `PLUG-IN.md`, `llms.txt` | Machine-readable pointers |

## License

Apache-2.0. See [LICENSE](LICENSE).
