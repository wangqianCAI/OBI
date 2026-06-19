---
name: pdd-shop-pagegraph
description: Use when the user asks read-only questions about a Pinduoduo shop backend or wants RouteGraph/PageGraph build and validation for PDD shop pages.
---

# PDD Shop RouteGraph

Use this skill for read-only PDD shop backend route recognition, PageGraph
discovery, RouteMap planning metadata, and fixture-backed validation.

Safety boundary:

- Read the `pageGraph` asset declared in `skill.json` (`graphs/final-near-full/page-graph.json`), `navigation-policy.json`, policy files, corpus, and fixtures.
- Never publish, save, delete, refund, upload, export, pay, authorize, or bulk-update shop data.
- Do not store credentials, cookies, tokens, customer data, or raw sensitive ids.
- Do not write the formal graph directly from model output; use reviewed patch gates.

Main build flow:

```bash
bun run page-graph:discover -- \
  --skill skills/pdd-shop \
  --mcp-url http://127.0.0.1:<browseros-port>/mcp \
  --mode read-only \
  --out-dir .artifacts/page-graph-discover-pdd \
  --json

bun run page-graph:build -- \
  --skill skills/pdd-shop \
  --discovery .artifacts/page-graph-discover-pdd/candidate.discovery.json \
  --brain cloud \
  --out-dir .artifacts/page-graph-build-pdd \
  --json
```

Promotion flow:

```bash
bun run page-graph:patch-promotion-dry-run -- \
  --skill skills/pdd-shop \
  --candidate .artifacts/page-graph-build-pdd/candidate.page-graph.patch.json \
  --json
```

Run `page-graph:patch-apply --write` only after the dry-run passes and the
candidate is reviewed.

Runtime assist:

```json
{ "action": "routeGraph", "args": { "mode": "enable", "skillDir": "skills/pdd-shop" } }
```

If no local RouteMap selection model is available, configure the
OpenAI-compatible cloud model environment variables and enable
`routeMapSelection: "cloud"`. The provider must fail open to deterministic
selection if the model is unavailable.
