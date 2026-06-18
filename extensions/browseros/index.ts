import {
  definePluginEntry,
  type OpenClawPluginApi,
  type OpenClawPluginConfigSchema,
  type OpenClawPluginToolContext,
} from 'openclaw/plugin-sdk/plugin-entry';

import {
  BROWSEROS_OPENCLAW_PLUGIN_ID,
  browserOSOpenClawConfigSchema,
  browserOSOpenClawToolNames,
} from './src/config.js';
import {
  type BrowserOSOpenClawPageGraphEvidenceProvider,
  createBrowserOSOpenClawTools,
  resolveOpenClawRuntimePluginConfig,
} from './src/runtime.js';

type PageGraphRuntimeProviderModule = {
  createPageGraphRuntimeEvidenceProvider?: () => BrowserOSOpenClawPageGraphEvidenceProvider;
};

function resolveLivePluginConfig(api: OpenClawPluginApi, runtimeConfig: unknown): unknown {
  const runtimePluginConfig = resolveOpenClawRuntimePluginConfig(
    runtimeConfig,
    BROWSEROS_OPENCLAW_PLUGIN_ID,
  );

  if (runtimePluginConfig !== undefined) {
    return runtimePluginConfig;
  }

  return runtimeConfig === undefined ? api.pluginConfig : undefined;
}

function createOptionalPageGraphRuntimeEvidenceProvider(
  api: OpenClawPluginApi,
): BrowserOSOpenClawPageGraphEvidenceProvider {
  let providerPromise: Promise<BrowserOSOpenClawPageGraphEvidenceProvider | null> | undefined;

  async function loadProvider(): Promise<BrowserOSOpenClawPageGraphEvidenceProvider | null> {
    if (providerPromise === undefined) {
      const moduleUrl = new URL(
        '../../scripts/lib/page-graph-runtime-provider.mjs',
        import.meta.url,
      ).href;
      providerPromise = import(moduleUrl)
        .then((module: PageGraphRuntimeProviderModule) => {
          if (typeof module.createPageGraphRuntimeEvidenceProvider !== 'function') {
            api.logger.warn('PageGraph runtime provider module is missing the provider factory');
            return null;
          }

          return module.createPageGraphRuntimeEvidenceProvider();
        })
        .catch((error: unknown) => {
          api.logger.warn(
            'PageGraph runtime provider is unavailable; RouteGraph assist is fail-open',
            {
              error: error instanceof Error ? error.message : String(error),
            },
          );
          return null;
        });
    }

    return providerPromise;
  }

  return async (params) => {
    const provider = await loadProvider();
    return provider?.(params) ?? null;
  };
}

export function registerBrowserOSOpenClawPlugin(api: OpenClawPluginApi): void {
  const pageGraphEvidenceProvider = createOptionalPageGraphRuntimeEvidenceProvider(api);

  api.registerTool(
    (ctx: OpenClawPluginToolContext) => {
      return createBrowserOSOpenClawTools({
        ...(ctx.sessionKey === undefined ? {} : { sessionKey: ctx.sessionKey }),
        openClawContext: ctx,
        logger: api.logger,
        pageGraphEvidenceProvider,
        getConfig: () =>
          resolveLivePluginConfig(api, ctx.getRuntimeConfig?.() ?? ctx.runtimeConfig ?? ctx.config),
      });
    },
    {
      names: [...browserOSOpenClawToolNames],
    },
  );
}

export default definePluginEntry({
  id: BROWSEROS_OPENCLAW_PLUGIN_ID,
  name: 'BrowserOS',
  description: 'BrowserOS MCP automation tools for OpenClaw.',
  configSchema: browserOSOpenClawConfigSchema as OpenClawPluginConfigSchema,
  register: registerBrowserOSOpenClawPlugin,
});

export * from './src/browseros-tools.js';
export * from './src/config.js';
export * from './src/mcp-client.js';
export * from './src/runtime.js';
