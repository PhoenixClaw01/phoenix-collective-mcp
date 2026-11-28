# phoenix-collective-mcp

Install files for the **Phoenix Collective MCP**: a public, read-only [Model Context Protocol](https://modelcontextprotocol.io) server for rural Canada internet help. It answers from Phoenix Collective's published pages: satellite rebate status by province, sourced internet comparisons, a Nova Scotia town lookup, current offers, services, and a reviewed jobs board.

- **Endpoint (Streamable HTTP):** `https://phoenix-collective.app/api/mcp`
- **Official MCP Registry:** `io.github.PhoenixClaw01/phoenix-collective` (version 0.1.2)
- **Human page:** <https://phoenix-collective.app/connect>
- **Privacy:** <https://phoenix-collective.app/privacy>
- **Auth:** none. No account, no API key, no sign-in.
- **Writes:** none. It does not place orders, take payments, or change anything. All tools carry `readOnlyHint: true`.

This repository holds install and discovery files, plus a small stdio-to-HTTP bridge so clients that only speak stdio can reach the hosted server. It contains no server business logic. Phoenix Collective is independent and claims no affiliation with the providers or programs named in its answers.

## Install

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

The package name `phoenix-collective-mcp` is reserved in this repo and is **not on npm yet**. After it is published, Claude Desktop and any other stdio client can use:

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

Until the package is on npm, run the script from a clone:

```json
{
  "mcpServers": {
    "phoenix-collective": {
      "command": "node",
      "args": ["/absolute/path/to/phoenix-collective-mcp/bin/phoenix-collective-mcp.js"]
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

OpenAI's help center says full custom MCP connections are for ChatGPT Business and Enterprise/Edu on the web. On Business, only admins and owners can create and publish them. On Enterprise/Edu, admins control who can create a connection, and only admins and owners can publish it. The same article says Pro accounts can connect a custom MCP server for read and fetch tools. Every tool on this server is read-only.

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
| `server.json` | Mirrors the Official MCP Registry entry. The `packages` field is prepared for a later Registry publish; the npm package itself is not published yet. |
| `bin/`, `src/` | Zero-dependency stdio-to-HTTP bridge (`npx -y phoenix-collective-mcp`) |
| `gemini-extension.json`, `GEMINI.md` | Gemini CLI extension |
| `.mcp.json` | Generic MCP client config |
| `.grok-plugin/plugin.json` | Grok plugin manifest |
| `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` | Claude Code plugin and self-hosted marketplace |
| `PLUG-IN.md`, `llms.txt` | Machine-readable pointers |

## License

Apache-2.0. See [LICENSE](LICENSE).
