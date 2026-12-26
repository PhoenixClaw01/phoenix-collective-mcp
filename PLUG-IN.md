# Plug in

Point your agent here. This is a live MCP anyone can use. No API key, no sign-in, no account.

**Live MCP:** `https://phoenix-collective.app/api/mcp` (Streamable HTTP)  
**Live server:** 0.1.9  
**Official MCP Registry:** `io.github.PhoenixClaw01/phoenix-collective@0.1.8`  
**Human page:** https://phoenix-collective.app/connect  
**Privacy:** https://phoenix-collective.app/privacy

One-line snippet:

```
https://phoenix-collective.app/api/mcp
```

Claude Code:

```
claude mcp add --transport http phoenix-collective https://phoenix-collective.app/api/mcp
```

Installer:

```
npx phoenix-collective-mcp@latest install --client cursor|claude|windsurf
```

## What it does

25 tools answer from Phoenix Collective's published pages: rebate status by province and the federal program, sourced internet comparisons for Canadian provinces, a Nova Scotia town lookup, Starlink offers and setup help, current offers, the services list, how the collective operates, partner entry, Canadian funding and business-support programs, an agent-readiness score for a public website, and Canada/US POS and payment-processing cost comparisons with a switching verdict. 24 are read-only; `create_checkout` returns a Stripe Checkout link and charges nothing itself.

One read-only prompt, `rural-internet-help`, walks a provincial rebate and the federal benefit, then a sourced comparison, then the Starlink page. It does not write or charge.

## Referral and promo

`starlink_offer` reports the published Starlink referral offer, Canada prices still printed on the public page, last-seen Residential figures that are not on that page, and the time-limited homepage promo, together with Phoenix Collective's disclosure. `setup_help` describes a setup request that includes that referral. Phoenix Collective is not Starlink and claims no affiliation with it. Neither tool places an order or takes a payment.

## What it does not do

- No account changes. No tool charges a card; `create_checkout` only returns a Stripe Checkout link.
- Does not decide anyone's eligibility for a rebate or program.
- A town lookup is not an address check.

## Clients

See [README.md](README.md) for Gemini CLI, Grok, Claude Desktop, and ChatGPT custom connector steps.

## Independence

Phoenix Collective is independent. Providers and programs named in answers are named only to report published facts. No endorsement or affiliation is claimed.

## Contact

support@phoenix-collective.app
