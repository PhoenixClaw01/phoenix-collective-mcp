# phoenix-collective-mcp

Install files for the **Phoenix Collective MCP**: a public [Model Context Protocol](https://modelcontextprotocol.io) server for rural Canada internet (Starlink offers, satellite rebates, sourced comparisons), Canadian funding and business-support programs, and Canada/US POS and payment-processing cost switching. Answers come from Phoenix Collective's published pages and link to their sources.

- **Endpoint (Streamable HTTP):** `https://phoenix-collective.app/api/mcp`
- **Live server:** 0.1.9
- **Official MCP Registry:** `io.github.PhoenixClaw01/phoenix-collective` (version 0.1.8)
- **npm package:** `phoenix-collective-mcp` 0.2.0
- **Human page:** <https://phoenix-collective.app/connect>
- **Privacy:** <https://phoenix-collective.app/privacy>
- **Auth:** none. No account, no API key, no sign-in.
- **Writes:** 24 of the 25 tools are read-only (`readOnlyHint: true`). `create_checkout` returns a Stripe Checkout link; it charges nothing itself, and the buyer sees the price on Stripe before paying.

This repository holds install and discovery files, plus a small stdio-to-HTTP bridge so clients that only speak stdio can reach the hosted server. It contains no server business logic. Phoenix Collective is independent and claims no affiliation with the providers or programs named in its answers.

## Install

Point clients at the hosted endpoint. No local server is required.

Claude Code:

```
claude mcp add --transport http phoenix-collective https://phoenix-collective.app/api/mcp
```

Cursor, Claude Code, or Windsurf:

```
npx phoenix-collective-mcp@latest install --client cursor
npx phoenix-collective-mcp@latest install --client claude
npx phoenix-collective-mcp@latest install --client windsurf
```

`--dry-run` prints the merged config and writes nothing. The installer keeps other MCP servers already in the file.

### Gemini CLI

```
gemini extensions install https://github.com/PhoenixClaw01/phoenix-collective-mcp
```

### Grok

Add the endpoint as a remote MCP server (URL: `https://phoenix-collective.app/api/mcp`), or use the plugin manifest in [`.grok-plugin/plugin.json`](.grok-plugin/plugin.json) together with [`.mcp.json`](.mcp.json).

### Claude Code (plugin marketplace, free)

This repository is also a Claude Code plugin marketplace. No account, API key, or paid plan is needed; it is a public GitHub repository.

```
claude plugin marketplace add PhoenixClaw01/phoenix-collective-mcp
claude plugin install phoenix-collective@phoenix-collective-plugins
```

Or in one step on Claude Code 2.1.292 or later:

```
claude plugin install phoenix-collective --marketplace PhoenixClaw01/phoenix-collective-mcp
```

Inside a session, `/plugin install phoenix-collective --marketplace PhoenixClaw01/phoenix-collective-mcp` does the same. The marketplace also lists `sa-ecosystem-node`, a read-only Star Atlas MCP. Or skip the plugin and run `claude mcp add --transport http phoenix-collective https://phoenix-collective.app/api/mcp`.

### Claude Desktop

Add a custom connector with the URL `https://phoenix-collective.app/api/mcp` and authentication set to **No sign in**. This server has no account. Custom connectors are available on Free, Pro, Max, Ultra, Team, and Enterprise. A Free account can add one. On Team and Enterprise, an Owner or Primary Owner adds the connector (on Enterprise, a role that can manage libraries can add it too).

Anthropic's custom-connector guide gives these paths:

- **Pro and Max:** Customize, then Connectors, then **+ Add**, then **Add custom connector**. Enter a name and the URL, continue, choose **No sign in**, then **Add**.
- **Team and Enterprise:** Organization settings, then Connectors, then **Add**, then **Custom**, then **Web**, with the same URL and **No sign in**. Members then connect it from Customize, then Connectors.

A second current help article describes the same control as Customize, then Connectors, then **Add**, then **Custom**, then **Web**. Remote connectors are reached from Anthropic's cloud, so the URL has to be public HTTPS on port 443.

Sources: [Get started with custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) and [Use connectors to extend Claude's capabilities](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities).


### npm / Claude Desktop (stdio)

A tiny, zero-dependency Node package in this repository speaks MCP over stdio and forwards each message to the hosted Streamable HTTP endpoint. No API key, sign-in, or environment variable is needed.

The package `phoenix-collective-mcp` is on npm. Claude Desktop and any other stdio client can use:

```json
{
  "mcpServers": {
    "phoenix-collective": {
      "command": "npx",
      "args": ["-y", "phoenix-collective-mcp"]
    }
  }
}
```

For the read-only Star Atlas ecosystem node, pass `--server sa`:

```json
{
  "mcpServers": {
    "sa-ecosystem-node": {
      "command": "npx",
      "args": ["-y", "phoenix-collective-mcp", "--server", "sa"]
    }
  }
}
```

The default User-Agent is `phoenix-collective-mcp-npx/<version>`, so hosted telemetry can tell npx installs apart from other clients.

Each stdin and stdout message is one JSON object followed by a newline. Logs go to stderr only. (Input framed with `Content-Length` is still accepted, counted in bytes.)

`--url <url>` points the bridge at a different Streamable HTTP endpoint. It is restricted so a config file cannot aim the bridge at an internal service:

- `https` is allowed for public hosts. `http` is allowed only for `localhost`, `::1` and `127.0.0.0/8`.
- URLs with credentials (`user:pass@`) and any scheme other than `http` or `https` are refused.
- IP literals in link-local (`169.254.0.0/16`, `fe80::/10`), private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`), CGNAT (`100.64.0.0/10`) and unspecified (`0.0.0.0`) ranges are refused, as are `metadata.google.internal` and internal-only names (`.local`, `.internal`, single-label names).
- Host names are checked by name and are not resolved, and redirects are not followed.

### ChatGPT (custom connector by URL)

Do not turn on Developer mode. On ChatGPT on the web, open **Plugins**, select the plus button, then **Add custom MCP server**. Enter a name. Under Connection, enter `https://phoenix-collective.app/api/mcp`. Set authentication to **No authentication**. Acknowledge the risk warning, then select **Create as a plugin**. Install the plugin before using it. In a chat, type `@` and select it.

OpenAI's help center says full custom MCP connections are for ChatGPT Business and Enterprise/Edu on the web. On Business, only admins and owners can create and publish them. On Enterprise/Edu, admins control who can create a connection, and only admins and owners can publish it. The same article says Pro accounts can connect a custom MCP server for read and fetch tools. All tools except `create_checkout` are read-only.

Sources: [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) and [Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server).

### Config-file clients

Use [`.mcp.json`](.mcp.json). This is the client config shape, not the Claude Desktop custom-connector screen:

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

### Any other MCP client

Point a Streamable HTTP client at `https://phoenix-collective.app/api/mcp`.

## Tools

Live from `tools/list` on 2026-12-26 (server version 0.1.9, 25 tools; all read-only except `create_checkout`):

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
| `job_draft_check` | Checks a proposed job and returns problems with a fix hint. Nothing is saved, sent, or announced. Read only. |
| `trust_levels` | How review labels are computed, how completed-job counts work, and what this door does not do. Read only. Does not take an order or a payment. |
| `ns_internet_for_town` | Published Nova Scotia home-internet comparison for a town name, with links to the public page and the markdown twin. A town name is not an address check. Omit town for the published summary. Read only. |
| `listing_self_check` | The free Maps listing questions, or a review of answers you already have. Links the public self-check page and the offer markdown. It does not call Google and it does not rank a listing. Read only. |
| `public_programs_lookup` | Published provincial satellite rebate rows, Build Nova Scotia, and the federal Connecting Families Initiative. Omit province for the summary. Optional program: rebates, build-ns, or connecting-families. Phoenix cannot decide eligibility. Read only. |
| `phoenix_about` | Public offers in plain language, with request links. Read only. Does not take an order or a payment. |
| `agent_readiness_check` | Scores one public website out of 100 on 12 checks of what an AI agent or crawler can read, with the three fixes worth the most points. Read only. |
| `funding_eligibility_check` | Eligibility-rule fit of ACOA and Nova Scotia programs against an optional business profile. Phoenix cannot decide eligibility. Read only. |
| `ns_innovation_hubs` | Nova Scotia innovation hubs, incubators, regional enterprise networks, Nova Scotia Works, and chambers, with source links. Read only. |
| `business_support_lookup` | National and provincial Canadian business support directory: agencies, Community Futures, networks, hubs, associations, chambers, and federal RDAs. Read only. |
| `program_status_lookup` | Canadian funding and support programs as open, closed, rolling, or unknown, with the official page and checked date. Read only. |
| `pos_cost_compare` | Ranks Square, TouchBistro, Shopify POS, Lightspeed Restaurant, Zoho POS and SumUp by 3-year total cost (software, card processing, starter hardware) for a café, restaurant or shop in Canada or the US. Read only. |
| `pos_switching_verdict` | Honest `stay_put`, `negotiate_first` or `worth_switching` verdict comparing what a business pays today with the tracked POS vendors over 3 years. Read only. |
| `create_checkout` | Returns a Stripe Checkout link for a named offer (`fix_kit` or `fix_kit_org`). Charges nothing itself; the buyer pays on Stripe, where the price is shown first. |
| `order_status` | Looks up a checkout created with `create_checkout` by `session_id`: open, complete or expired, and whether it is paid. Returns no personal or payment details. Read only. |

Suggested order for an internet question: `rebate_check`, then `compare_internet`, then `starlink_offer`. For a POS question: `pos_cost_compare`, then `pos_switching_verdict`.

## Integrations & Starters

The same published facts are also available as CORS-open GET JSON. Parameter names match the live [OpenAPI 3.1.0 spec](https://phoenix-collective.app/api/openapi.json).

- **n8n community node:** [`integrations/n8n-nodes-phoenix-connectivity/`](integrations/n8n-nodes-phoenix-connectivity/) — Check Canadian Rural Internet Rebates (`GET /api/v1/rebate-check`), Compare Rural Canadian Internet (`GET /api/v1/compare-internet`), and Compare Restaurant / Retail POS Switching (`GET /api/v1/pos-compare`). Optional `ref` attribution on every operation.
- **Bookkeeper POS Audit template:** [`integrations/n8n-nodes-phoenix-connectivity/workflows/bookkeeper-pos-audit-workflow.json`](integrations/n8n-nodes-phoenix-connectivity/workflows/bookkeeper-pos-audit-workflow.json) — Manual or Webhook Trigger → Phoenix Connectivity `pos-compare` → formatted summary.
- **Copy-paste starters:** [`examples/`](examples/) — Vercel AI SDK MCP client, LangChain JSON tool wrappers, and curl one-liners.

## Files

| File | Purpose |
| --- | --- |
| `server.json` | Mirrors the Official MCP Registry entry. The `packages` field points at the npm package `phoenix-collective-mcp`. |
| `bin/`, `src/` | Zero-dependency installer (`npx phoenix-collective-mcp@latest install`) and stdio-to-HTTP bridge (`npx -y phoenix-collective-mcp`) |
| `smithery.yaml` | Smithery listing for the remote Streamable HTTP endpoint |
| `gemini-extension.json`, `GEMINI.md` | Gemini CLI extension |
| `.mcp.json` | Generic MCP client config |
| `.grok-plugin/plugin.json` | Grok plugin manifest |
| `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` | Claude Code plugin and self-hosted marketplace |
| `PLUG-IN.md`, `llms.txt` | Machine-readable pointers |
| `integrations/n8n-nodes-phoenix-connectivity/` | n8n community node and Bookkeeper POS Audit workflow |
| `examples/` | Vercel AI SDK, LangChain, and curl starters |

## License

Apache-2.0. See [LICENSE](LICENSE).
