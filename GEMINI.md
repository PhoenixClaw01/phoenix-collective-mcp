# Phoenix Collective

This extension connects Gemini CLI to the public Phoenix Collective MCP.

- Live endpoint: https://phoenix-collective.app/api/mcp
- 26 tools (25 read-only): satellite rebate status by province, sourced internet comparisons, Nova Scotia town lookups, Starlink offers, published offers, services, partner entry, a reviewed jobs board, Canadian funding and business-support programs, and Canada/US POS and payment-processing cost comparisons. `create_checkout` returns a Stripe Checkout link and charges nothing itself
- No sign-in, no API key, no account
- Answers come from Phoenix Collective's published pages. Phoenix cannot decide a person's eligibility for a rebate.
- Official MCP Registry: `io.github.PhoenixClaw01/phoenix-collective@0.1.8`

For internet questions, call `rebate_check` for a province, then `compare_internet`, then `starlink_offer`. List the tools first, then call a read. `starlink_offer` and `setup_help` include a Starlink referral and any published time-limited promo, with a disclosure. Phoenix Collective is not Starlink. One read-only prompt, `rural-internet-help`, walks the same order and does not write or charge. Phoenix Collective is independent and is not affiliated with any internet provider named in its answers. See [PLUG-IN.md](PLUG-IN.md).
