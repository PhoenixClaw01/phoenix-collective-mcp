# curl starters

Working one-liners against the live Phoenix Collective public JSON API and OpenAPI spec. No sign-in.

OpenAPI 3.1.0:

```bash
curl -sS 'https://phoenix-collective.app/api/openapi.json'
```

## Rebate check

Every published status:

```bash
curl -sS 'https://phoenix-collective.app/api/v1/rebate-check'
```

One province, with optional `ref` attribution:

```bash
curl -sS 'https://phoenix-collective.app/api/v1/rebate-check?province=NS&ref=curl-demo'
```

Town or postal (postal is not an address check):

```bash
curl -sS 'https://phoenix-collective.app/api/v1/rebate-check?town=Kentville'
curl -sS 'https://phoenix-collective.app/api/v1/rebate-check?postal=B4N1A1'
```

## Compare internet

```bash
curl -sS 'https://phoenix-collective.app/api/v1/compare-internet?province=NS'
curl -sS 'https://phoenix-collective.app/api/v1/compare-internet?town=Kentville&provider=starlink&ref=curl-demo'
```

## POS compare

Defaults (`volume=40000`, `ticket=15`, `country=CA`) when omitted:

```bash
curl -sS 'https://phoenix-collective.app/api/v1/pos-compare'
```

Bookkeeper-style switching verdict:

```bash
curl -sS 'https://phoenix-collective.app/api/v1/pos-compare?volume=40000&ticket=15&country=CA&current_provider=Square&current_monthly_software=180&current_effective_rate_pct=3.2&ref=curl-demo'
```

Aliases `monthly_card_volume` and `average_ticket` are accepted by the live API:

```bash
curl -sS 'https://phoenix-collective.app/api/v1/pos-compare?monthly_card_volume=40000&average_ticket=15&country=CA'
```

## CORS preflight

```bash
curl -sS -D - -o /dev/null -X OPTIONS 'https://phoenix-collective.app/api/v1/rebate-check' \
  -H 'Origin: https://example.com' \
  -H 'Access-Control-Request-Method: GET'
```

## MCP (optional)

The same facts are also on the remote MCP server:

```bash
curl -sS -X POST 'https://phoenix-collective.app/api/mcp' \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```
