# BrowserOS Extension Migration Notes

V12 defines the final OpenClaw-side package shape. To migrate it into the OpenClaw repository,
place this directory at:

```text
extensions/browseros/
```

## Copy Into OpenClaw

Copy these files as production extension files:

```text
extensions/browseros/
├── README.md
├── index.ts
├── openclaw.plugin.json
├── package.json
├── tsconfig.json
├── bin/
│   ├── browseros-shop-manager.mjs
│   ├── browseros-windows-bootstrap.mjs
│   ├── browseros-windows-prerequisites.ps1
│   └── lib/
│       ├── browseros-shop-manager.mjs
│       └── browseros-windows-bootstrap.mjs
└── src/
    ├── browseros-tools.ts
    ├── config.ts
    ├── mcp-client.ts
    └── runtime.ts
```

Do not copy these independent-repository support areas into the OpenClaw extension package:

- `src/adapter/`
- `src/env/`
- `src/runtime/`
- `src/tools/`
- `src/openclaw-extension/openclaw-plugin-entry.ts`
- `third_party/openclaw/`
- `third_party/browseros/`
- `tmp/runtime/`

The `third_party/` directories are frozen reference snapshots only.

## OpenClaw Integration Checks

After copying into OpenClaw:

1. Add the package to the OpenClaw workspace if the extension inventory requires an explicit entry.
2. Run the OpenClaw extension manifest and package-boundary checks.
3. Verify the manifest contract lists the compact public `browseros` gateway plus the core `browseros_*` direct tools.
4. Run a focused plugin registration test that confirms `api.registerTool(...)` receives the same
   tool names as `openclaw.plugin.json`.
5. Run a read-only BrowserOS smoke call with `plugins.entries.browseros.config.mcpUrl`.
6. Run an explicit allowlist interaction smoke with `new_page`, `navigate_page`, `fill`, `click`,
   `get_page_content`, and `close_page`.

## Runtime Boundary

The extension owns the OpenClaw-to-BrowserOS bridge and its controlled local lifecycle:

- OpenClaw plugin loading and `api.registerTool(...)`.
- BrowserOS MCP streamable HTTP calls.
- Tool-name allowlist/denylist policy.
- Strict parsing of `plugins.entries.browseros.config`.
- BrowserOS shop state, process startup, health checks, and Windows bootstrap orchestration.

It does not own BrowserOS source code, credential storage, or OpenClaw core browser runtime behavior.
