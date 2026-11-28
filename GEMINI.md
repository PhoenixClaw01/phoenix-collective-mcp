# Phoenix Collective

This extension connects Gemini CLI to the public, read-only Phoenix Collective MCP.

- Live endpoint: https://phoenix-collective.app/api/mcp
- 17 read-only tools: satellite rebate status by province, sourced internet comparisons, Nova Scotia town lookups, published offers, services, partner entry, and a reviewed jobs board
- No sign-in, no API key, no account, no writes, no orders, no payments
- Answers come from Phoenix Collective's published pages. Phoenix cannot decide a person's eligibility for a rebate.
- Official MCP Registry: `io.github.PhoenixClaw01/phoenix-collective@0.1.2`

For internet questions, call `rebate_check` for a province, then `compare_internet`, then `starlink_offer`. List the tools first, then call a read. Phoenix Collective is independent and is not affiliated with any internet provider named in its answers. See [PLUG-IN.md](PLUG-IN.md).
