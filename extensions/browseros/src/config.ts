import {
  BROWSEROS_CHECK_TOOL_NAME,
  BROWSEROS_CLEAR_TOOL_NAME,
  BROWSEROS_CLICK_TOOL_NAME,
  BROWSEROS_DOWNLOAD_FILE_TOOL_NAME,
  BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
  BROWSEROS_FILL_TOOL_NAME,
  BROWSEROS_FOCUS_TOOL_NAME,
  BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  BROWSEROS_HOVER_TOOL_NAME,
  BROWSEROS_LIST_PAGES_TOOL_NAME,
  BROWSEROS_NAVIGATE_PAGE_TOOL_NAME,
  BROWSEROS_NEW_PAGE_TOOL_NAME,
  BROWSEROS_PRESS_KEY_TOOL_NAME,
  BROWSEROS_SELECT_OPTION_TOOL_NAME,
  BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
  BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  BROWSEROS_UNCHECK_TOOL_NAME,
  BROWSEROS_UPLOAD_FILE_TOOL_NAME,
  browserOSToolNames,
} from './browseros-tools.js';

export type JsonSchemaObject = {
  type?: string;
  [key: string]: unknown;
};

export const BROWSEROS_OPENCLAW_PLUGIN_ID = 'browseros';
export const BROWSEROS_OPENCLAW_TOOL_NAME = 'browseros';
export const BROWSEROS_OPENCLAW_TOOL_NAME_PREFIX = `${BROWSEROS_OPENCLAW_TOOL_NAME}_`;
export const BROWSEROS_OPENCLAW_CONFIG_PATH = 'plugins.entries.browseros.config';
export const BROWSEROS_OPENCLAW_MCP_URL_CONFIG_PATH = `${BROWSEROS_OPENCLAW_CONFIG_PATH}.mcpUrl`;
export const BROWSEROS_OPENCLAW_DEFAULT_ENV_ID_CONFIG_PATH = `${BROWSEROS_OPENCLAW_CONFIG_PATH}.defaultEnvId`;
export const BROWSEROS_OPENCLAW_ENVIRONMENTS_CONFIG_PATH = `${BROWSEROS_OPENCLAW_CONFIG_PATH}.environments`;
export const DEFAULT_BROWSEROS_OPENCLAW_ENV_ID = 'browseros';
export const DEFAULT_BROWSEROS_OPENCLAW_TIMEOUT_MS = 65_000;

export type BrowserOSOpenClawEnvironmentIdentity = {
  platform?: string;
  shopId?: string;
  accountId?: string;
  proxyId?: string;
};

export type BrowserOSOpenClawAclRule = {
  id: string;
  effect: 'allow' | 'deny';
  toolName?: string;
  description?: string;
};

export type BrowserOSOpenClawLifecycleConfig = {
  enabled?: boolean;
  protocol?: 'http' | 'https';
  host?: string;
  serverPort?: number;
  mcpPath?: string;
  healthPath?: string;
  startCommand?: string;
  startArgs?: readonly string[];
  workingDir?: string;
  env?: Readonly<Record<string, string>>;
  startupTimeoutMs?: number;
  healthCheckIntervalMs?: number;
};

export type BrowserOSOpenClawPageGraphEvidenceConfig = {
  enabled?: boolean;
  mode?: 'observe-only';
  routeMapSelection?: 'deterministic' | 'local' | 'cloud';
  skillId?: string;
  skillDir?: string;
  graphPath?: string;
};

export type BrowserOSOpenClawEnvironmentConfig = BrowserOSOpenClawEnvironmentIdentity & {
  enabled?: boolean;
  displayName?: string;
  mcpUrl?: string;
  lifecycle?: BrowserOSOpenClawLifecycleConfig;
  allowlist?: readonly string[];
  denylist?: readonly string[];
  acl?: readonly BrowserOSOpenClawAclRule[];
  timeoutMs?: number;
  profileDir?: string;
  downloadsDir?: string;
  uploadsDir?: string;
  proxy?: string;
  timezone?: string;
  locale?: string;
  userAgent?: string;
  platform?: string;
  loginUrl?: string;
  homeUrl?: string;
  loggedInUrlPattern?: string;
  loggedInTitlePattern?: string;
  loggedInSelector?: string;
  loginState?: Readonly<Record<string, unknown>>;
  pageGraphEvidence?: BrowserOSOpenClawPageGraphEvidenceConfig;
  metadata?: Readonly<Record<string, unknown>>;
};

export type BrowserOSOpenClawPluginConfig = BrowserOSOpenClawEnvironmentConfig & {
  defaultEnvId?: string;
  environments?: Readonly<Record<string, BrowserOSOpenClawEnvironmentConfig>>;
};

export type BrowserOSOpenClawPluginConfigIssue = {
  path: string;
  message: string;
};

export type BrowserOSOpenClawPluginConfigParseResult = {
  ok: boolean;
  config: BrowserOSOpenClawPluginConfig;
  issues: readonly BrowserOSOpenClawPluginConfigIssue[];
};

export type BrowserOSOpenClawEnvironmentConfigResolveResult =
  | {
      ok: true;
      envId: string;
      config: BrowserOSOpenClawEnvironmentConfig;
      configPath: string;
      identity: BrowserOSOpenClawEnvironmentIdentity;
      matchedBy: 'default' | 'envId' | 'identity';
    }
  | {
      ok: false;
      envId?: string;
      error: string;
      details: Record<string, unknown>;
    };

const BROWSEROS_TOOL_NAME_SET = new Set<string>(browserOSToolNames);
const environmentIdPattern = /^[a-z0-9][a-z0-9._-]*$/;

const browserOSOpenClawEnvironmentConfigSchemaProperties = {
  enabled: {
    type: 'boolean',
    description: 'Whether this BrowserOS environment can receive tool calls. Defaults to true.',
  },
  displayName: {
    type: 'string',
    minLength: 1,
    description:
      'Unique user-facing controlled shop name shown before every shop-affecting operation.',
  },
  mcpUrl: {
    type: 'string',
    minLength: 1,
    pattern: '^https?://',
    description:
      'BrowserOS MCP streamable HTTP endpoint URL for this environment. Optional when lifecycle.serverPort can derive the endpoint.',
  },
  lifecycle: {
    type: 'object',
    additionalProperties: false,
    properties: {
      enabled: {
        type: 'boolean',
        description:
          'Whether the plugin should ensure this BrowserOS endpoint before MCP calls. Defaults to true when lifecycle is configured.',
      },
      protocol: {
        type: 'string',
        enum: ['http', 'https'],
        description: 'Protocol used to derive the BrowserOS MCP and health URLs. Defaults to http.',
      },
      host: {
        type: 'string',
        minLength: 1,
        description: 'Host used to derive BrowserOS MCP and health URLs. Defaults to 127.0.0.1.',
      },
      serverPort: {
        type: 'integer',
        minimum: 1,
        maximum: 65535,
        description: 'BrowserOS MCP server port for this shop environment.',
      },
      mcpPath: {
        type: 'string',
        minLength: 1,
        description: 'MCP endpoint path on the BrowserOS server. Defaults to /mcp.',
      },
      healthPath: {
        type: 'string',
        minLength: 1,
        description: 'Health endpoint path on the BrowserOS server. Defaults to /health.',
      },
      startCommand: {
        type: 'string',
        minLength: 1,
        description:
          'Command used by the plugin to start this BrowserOS environment when its health endpoint is not ready.',
      },
      startArgs: {
        type: 'array',
        items: {
          type: 'string',
        },
        description:
          'Arguments passed to startCommand. Use explicit args instead of shell-joined command strings.',
      },
      workingDir: {
        type: 'string',
        minLength: 1,
        description: 'Optional working directory for startCommand.',
      },
      env: {
        type: 'object',
        additionalProperties: {
          type: 'string',
        },
        description: 'Extra environment variables passed to startCommand.',
      },
      startupTimeoutMs: {
        type: 'integer',
        minimum: 1,
        description: 'Maximum time to wait for BrowserOS health after startCommand runs.',
      },
      healthCheckIntervalMs: {
        type: 'integer',
        minimum: 1,
        description: 'Polling interval while waiting for BrowserOS health.',
      },
    },
    description:
      'Controlled BrowserOS lifecycle manager settings. When present, users can bind shops to profile/proxy/port data instead of hand-writing every mcpUrl.',
  },
  allowlist: {
    type: 'array',
    uniqueItems: true,
    items: {
      type: 'string',
      enum: [...browserOSToolNames],
    },
    description:
      'BrowserOS native tool names allowed for this environment. When empty or omitted, only read-only tools are available.',
  },
  denylist: {
    type: 'array',
    uniqueItems: true,
    items: {
      type: 'string',
      enum: [...browserOSToolNames],
    },
    description: 'BrowserOS native tool names denied before allowlist checks.',
  },
  acl: {
    type: 'array',
    uniqueItems: true,
    items: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: {
          type: 'string',
          minLength: 1,
          description: 'Stable ACL rule id used in audit details.',
        },
        effect: {
          type: 'string',
          enum: ['allow', 'deny'],
          description: 'ACL effect. Deny rules block matching tool calls.',
        },
        toolName: {
          type: 'string',
          enum: [...browserOSToolNames],
          description: 'Optional BrowserOS native tool name matched by this rule.',
        },
        description: {
          type: 'string',
          minLength: 1,
          description: 'Human-readable ACL rule note.',
        },
      },
      required: ['id', 'effect'],
    },
    description:
      'Environment-level ACL rules evaluated after allowlist/denylist. Deny rules can block tools such as evaluate_script, upload_file, or download_file for a specific shop/account.',
  },
  timeoutMs: {
    type: 'integer',
    minimum: 1,
    description: 'Per BrowserOS MCP call timeout in milliseconds.',
  },
  profileDir: {
    type: 'string',
    minLength: 1,
    description: 'Browser profile or user data directory associated with this environment.',
  },
  downloadsDir: {
    type: 'string',
    minLength: 1,
    description: 'Downloads directory associated with this environment.',
  },
  uploadsDir: {
    type: 'string',
    minLength: 1,
    description: 'Uploads/resources directory associated with this environment.',
  },
  proxy: {
    type: 'string',
    minLength: 1,
    description: 'Proxy descriptor associated with this environment.',
  },
  timezone: {
    type: 'string',
    minLength: 1,
    description: 'Timezone associated with this environment.',
  },
  locale: {
    type: 'string',
    minLength: 1,
    description: 'Locale associated with this environment.',
  },
  userAgent: {
    type: 'string',
    minLength: 1,
    description: 'User agent associated with this environment.',
  },
  platform: {
    type: 'string',
    minLength: 1,
    description:
      'Business platform id, such as pinduoduo or tiktok, used to route first-run and recurring shop tasks.',
  },
  loginUrl: {
    type: 'string',
    minLength: 1,
    pattern: '^https?://',
    description:
      'Backend login URL for this shop environment. Used by the shop manager to open the first-run login flow.',
  },
  homeUrl: {
    type: 'string',
    minLength: 1,
    pattern: '^https?://',
    description:
      'Backend home, dashboard, or product-list URL to open after this shop environment is ready.',
  },
  loggedInUrlPattern: {
    type: 'string',
    minLength: 1,
    description: 'Optional regular expression pattern that identifies logged-in backend URLs.',
  },
  loggedInTitlePattern: {
    type: 'string',
    minLength: 1,
    description: 'Optional regular expression pattern that identifies logged-in page titles.',
  },
  loggedInSelector: {
    type: 'string',
    minLength: 1,
    description:
      'Optional DOM selector that identifies a logged-in backend page. The plugin does not store credentials.',
  },
  loginState: {
    type: 'object',
    additionalProperties: true,
    description:
      'Manager-recorded login readiness state, such as waiting-for-user, ready, expired, or login-required.',
  },
  pageGraphEvidence: {
    type: 'object',
    additionalProperties: false,
    properties: {
      enabled: {
        type: 'boolean',
        description:
          'Opt-in PageGraph runtime evidence flag. Defaults to false and never changes BrowserOS tool behavior.',
      },
      mode: {
        type: 'string',
        enum: ['observe-only'],
        description: 'Only observe-only metadata attachment is supported.',
      },
      routeMapSelection: {
        type: 'string',
        enum: ['deterministic', 'local', 'cloud'],
        description:
          'Optional RouteMap path selection mode. deterministic uses code only, local uses Ollama-compatible edge selection, and cloud uses the PageGraph cloud model configuration.',
      },
      skillId: {
        type: 'string',
        minLength: 1,
        description: 'Optional skill id hint for the PageGraph evidence provider.',
      },
      skillDir: {
        type: 'string',
        minLength: 1,
        description: 'Optional skill directory hint for the PageGraph evidence provider.',
      },
      graphPath: {
        type: 'string',
        minLength: 1,
        description: 'Optional graph path hint for the PageGraph evidence provider.',
      },
    },
    description:
      'Default-off PageGraph metadata attachment. When enabled, observation tools may include safe pageGraphEvidence and optional routeMap metadata, and must fail open.',
  },
  shopId: {
    type: 'string',
    minLength: 1,
    description: 'Business shop id bound to this BrowserOS environment.',
  },
  accountId: {
    type: 'string',
    minLength: 1,
    description: 'Business account id bound to this BrowserOS environment.',
  },
  proxyId: {
    type: 'string',
    minLength: 1,
    description: 'Proxy identity bound to this BrowserOS environment.',
  },
  metadata: {
    type: 'object',
    additionalProperties: true,
    description: 'Opaque environment metadata such as platform, shopId, accountId, or proxyId.',
  },
} as const satisfies Record<string, JsonSchemaObject>;

const browserOSOpenClawEnvironmentConfigSchema = {
  type: 'object',
  additionalProperties: false,
  properties: browserOSOpenClawEnvironmentConfigSchemaProperties,
} as const satisfies JsonSchemaObject;

export function createBrowserOSOpenClawNamespacedToolName(toolName: string): string {
  return `${BROWSEROS_OPENCLAW_TOOL_NAME_PREFIX}${toolName}`;
}

export const browserOSOpenClawNamespacedToolNames = browserOSToolNames.map((toolName) =>
  createBrowserOSOpenClawNamespacedToolName(toolName),
);

export const browserOSOpenClawCoreNativeToolNames = [
  BROWSEROS_LIST_PAGES_TOOL_NAME,
  BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  BROWSEROS_NAVIGATE_PAGE_TOOL_NAME,
  BROWSEROS_NEW_PAGE_TOOL_NAME,
  BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
  'search_dom',
  BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
  BROWSEROS_CLICK_TOOL_NAME,
  BROWSEROS_FILL_TOOL_NAME,
  BROWSEROS_CHECK_TOOL_NAME,
  BROWSEROS_SELECT_OPTION_TOOL_NAME,
  BROWSEROS_PRESS_KEY_TOOL_NAME,
  'scroll',
  BROWSEROS_UPLOAD_FILE_TOOL_NAME,
  'create_window',
] as const satisfies readonly string[];

export const browserOSOpenClawCoreNamespacedToolNames = browserOSOpenClawCoreNativeToolNames.map(
  (toolName) => createBrowserOSOpenClawNamespacedToolName(toolName),
);

export const BROWSEROS_OPENCLAW_RELOAD_PAGE_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('reload_page');
export const BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('go_back');
export const BROWSEROS_OPENCLAW_GO_FORWARD_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('go_forward');
export const BROWSEROS_OPENCLAW_WAIT_TOOL_NAME = createBrowserOSOpenClawNamespacedToolName('wait');
export const BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('wait_for_stable_page');
export const BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('wait_for_page_idle');
export const BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('take_stable_screenshot');
export const BROWSEROS_OPENCLAW_TYPE_TOOL_NAME = createBrowserOSOpenClawNamespacedToolName('type');
export const BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('get_viewport');
export const BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('set_viewport');
export const BROWSEROS_OPENCLAW_STATUS_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('status');
export const BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('get_page_context');
export const BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME =
  createBrowserOSOpenClawNamespacedToolName('get_attachment_paths');

export const browserOSOpenClawDerivedToolNames = [
  BROWSEROS_OPENCLAW_RELOAD_PAGE_TOOL_NAME,
  BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME,
  BROWSEROS_OPENCLAW_GO_FORWARD_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME,
  BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
  BROWSEROS_OPENCLAW_STATUS_TOOL_NAME,
  BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
  BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
] as const;

export const browserOSOpenClawFullToolNames = [
  BROWSEROS_OPENCLAW_TOOL_NAME,
  ...browserOSOpenClawNamespacedToolNames,
  ...browserOSOpenClawDerivedToolNames,
] as readonly string[];

export const browserOSOpenClawToolNames = [
  BROWSEROS_OPENCLAW_TOOL_NAME,
  BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
  ...browserOSOpenClawCoreNamespacedToolNames,
] as readonly string[];

export function resolveBrowserOSOpenClawNativeToolName(toolName: string): string | undefined {
  if (!toolName.startsWith(BROWSEROS_OPENCLAW_TOOL_NAME_PREFIX)) {
    return undefined;
  }

  const nativeToolName = toolName.slice(BROWSEROS_OPENCLAW_TOOL_NAME_PREFIX.length);
  return BROWSEROS_TOOL_NAME_SET.has(nativeToolName) ? nativeToolName : undefined;
}

export const browserOSOpenClawConfigSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawEnvironmentConfigSchemaProperties,
    defaultEnvId: {
      type: 'string',
      minLength: 1,
      description:
        'Default BrowserOS environment id used when a tool call omits envId. Defaults to "browseros".',
    },
    environments: {
      type: 'object',
      additionalProperties: browserOSOpenClawEnvironmentConfigSchema,
      description:
        'Optional environment table keyed by envId. Each entry can override mcpUrl, policy, timeout, profile, directories, platform login metadata, proxy, locale, timezone, userAgent, and metadata.',
    },
  },
} as const satisfies JsonSchemaObject;

const browserOSOpenClawPostActionContextParameter = {
  oneOf: [
    {
      type: 'boolean',
    },
    {
      type: 'object',
      additionalProperties: false,
      properties: {
        includeSnapshot: {
          type: 'boolean',
          description:
            'Whether to include a BrowserOS accessibility snapshot after the action. Defaults to false for post-action context.',
        },
        maxSnapshotChars: {
          type: 'integer',
          minimum: 0,
          maximum: 20000,
          description:
            'Maximum post-action snapshot text characters to return. Defaults to 1000 when snapshot inclusion is requested.',
        },
        expectedRoute: {
          type: 'object',
          additionalProperties: false,
          properties: {
            urlPattern: {
              type: 'string',
              minLength: 1,
              description:
                'Expected URL substring from a RouteMap waitFor edge. After the action, the runtime checks it against the active page without taking a snapshot.',
            },
            titleHint: {
              type: 'string',
              minLength: 1,
              description:
                'Expected page title substring from a RouteMap waitFor edge. After the action, the runtime checks it against the active page without taking a snapshot.',
            },
          },
          description:
            'Lightweight route verification for known RouteMap edges. Prefer this after clicking a route with waitFor; omit includeSnapshot unless the route check fails or page content is needed.',
        },
      },
    },
  ],
  description:
    'Optional post-action context probe. For known RouteMap/waitFor route clicks, prefer expectedRoute first because it returns compact URL/title verification without a snapshot. Use includeSnapshot/maxSnapshotChars only when page content is needed.',
} as const satisfies JsonSchemaObject;

const browserOSOpenClawShopConfirmationIdParameter = {
  type: 'string',
  minLength: 1,
  description:
    'Confirmation id returned by environment mode confirm. The runtime remembers confirmed envIds for this session; pass this id when retrying after selection_required.',
} as const satisfies JsonSchemaObject;

const browserOSOpenClawDirectContextParameter = {
  type: 'object',
  additionalProperties: false,
  properties: {
    envId: {
      type: 'string',
      description:
        'Exact controlled BrowserOS environment id. Direct browseros_* tools accept this gateway-style alias for top-level envId.',
    },
    platform: {
      type: 'string',
      description: 'Optional platform selector alias for direct browseros_* tools.',
    },
    shopId: {
      type: 'string',
      description: 'Optional shop id selector alias for direct browseros_* tools.',
    },
    accountId: {
      type: 'string',
      description: 'Optional account id selector alias for direct browseros_* tools.',
    },
    proxyId: {
      type: 'string',
      description: 'Optional proxy id selector alias for direct browseros_* tools.',
    },
  },
  description:
    'Gateway-style environment context accepted by direct browseros_* tools. It is consumed by the plugin and not passed to BrowserOS MCP.',
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawGatewayToolParameters = {
  type: 'object',
  additionalProperties: true,
  properties: {
    action: {
      type: 'string',
      enum: ['discover', 'environment', 'routeGraph', 'status', 'native'],
      description:
        'BrowserOS gateway action. Use discover without toolName for the native tool quick reference, discover with toolName for exact native args schema, environment for controlled environment list/confirmation/add/delete, routeGraph for session-scoped RouteGraph assist controls, status for environment health, and native to call one BrowserOS native tool.',
    },
    mode: {
      type: 'string',
      enum: ['list', 'confirm', 'add', 'delete', 'status', 'enable', 'disable', 'build', 'plan'],
      description:
        'Action-specific mode. environment uses list, confirm, add, or delete. routeGraph uses status, enable, disable, build, or plan. Other actions ignore mode unless documented in the returned guidance.',
    },
    routeMapSelection: {
      type: 'string',
      enum: ['deterministic', 'local', 'cloud'],
      description:
        'Optional routeGraph enable setting. deterministic uses code-only path selection, local uses Ollama-compatible edge selection, and cloud uses PageGraph cloud model API config.',
    },
    query: {
      type: 'string',
      minLength: 1,
      description:
        'Deprecated discover compatibility field. Prefer action="discover" without query for the full quick reference, then action="discover" with toolName for exact schema.',
    },
    toolName: {
      type: 'string',
      description:
        'BrowserOS native MCP tool name. With discover, returns exact native args schema. With native, selects the tool to execute.',
    },
    context: {
      type: 'object',
      additionalProperties: false,
      properties: {
        envId: {
          type: 'string',
          description:
            'Exact BrowserOS environment id selected from environment list, or the new unique id required by environment mode add.',
        },
      },
      description:
        'Gateway-level environment context. Keep BrowserOS native parameters inside args; do not put env selectors inside args.',
    },
    args: {
      type: 'object',
      additionalProperties: true,
      description:
        'BrowserOS native MCP arguments. Do not put environment add fields here; pass the new id as context.envId and URLs as top-level loginUrl/homeUrl.',
    },
    displayName: {
      type: 'string',
      minLength: 1,
      description:
        'Deprecated environment-add compatibility alias for context.envId. Prefer context.envId; BrowserOS environments have one id and no separate display name.',
    },
    loginUrl: {
      type: 'string',
      minLength: 1,
      pattern: '^https?://',
      description:
        'Optional backend login URL for environment mode add. The plugin records the URL but never stores credentials.',
    },
    homeUrl: {
      type: 'string',
      minLength: 1,
      pattern: '^https?://',
      description: 'Optional backend home URL for environment mode add.',
    },
    proxy: {
      type: 'string',
      minLength: 1,
      description:
        'Optional browser proxy descriptor for environment mode add. This is the actual proxy setting, unlike proxyId which is only an identity label.',
    },
    serverPort: {
      type: 'integer',
      minimum: 1,
      maximum: 65535,
      description:
        'Optional BrowserOS server port override for environment mode add. Omit it to let the plugin allocate a free configured port.',
    },
    enabled: {
      type: 'boolean',
      description: 'Optional enabled flag for environment mode add. Defaults to true.',
    },
    deleteFiles: {
      type: 'boolean',
      description:
        'Deprecated compatibility flag. Environment delete always stops the process, removes the manager record, and deletes managed files.',
    },
    reason: {
      type: 'string',
      minLength: 1,
      description:
        'Optional operator note recorded in the environment disable/delete audit payload.',
    },
    shopConfirmationId: {
      ...browserOSOpenClawShopConfirmationIdParameter,
    },
    envId: {
      type: 'string',
      description:
        'Deprecated compatibility selector. Prefer context.envId so native args stay pure.',
    },
    platform: {
      type: 'string',
      description: 'Deprecated compatibility selector. Prefer context.platform.',
    },
    shopId: {
      type: 'string',
      description: 'Deprecated compatibility selector. Prefer context.shopId.',
    },
    accountId: {
      type: 'string',
      description: 'Deprecated compatibility selector. Prefer context.accountId.',
    },
    proxyId: {
      type: 'string',
      description: 'Deprecated compatibility selector. Prefer context.proxyId.',
    },
    postActionContext: browserOSOpenClawPostActionContextParameter,
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawNativeToolParameters = {
  type: 'object',
  additionalProperties: true,
  properties: {
    envId: {
      type: 'string',
      description:
        'Optional BrowserOS environment id. Direct browseros_* tools also accept context.envId as an alias.',
    },
    platform: {
      type: 'string',
      description:
        'Optional platform selector. This selector is consumed by the plugin and not passed through to BrowserOS MCP.',
    },
    shopId: {
      type: 'string',
      description:
        'Optional shop id selector. This selector is consumed by the plugin and not passed through to BrowserOS MCP.',
    },
    accountId: {
      type: 'string',
      description:
        'Optional account id selector. This selector is consumed by the plugin and not passed through to BrowserOS MCP.',
    },
    proxyId: {
      type: 'string',
      description:
        'Optional proxy id selector. This selector is consumed by the plugin and not passed through to BrowserOS MCP.',
    },
    context: browserOSOpenClawDirectContextParameter,
    shopConfirmationId: browserOSOpenClawShopConfirmationIdParameter,
    postActionContext: browserOSOpenClawPostActionContextParameter,
  },
} as const satisfies JsonSchemaObject;

const browserOSOpenClawLightweightNativeToolParameters = {
  type: 'object',
  additionalProperties: true,
  properties: {
    envId: {
      type: 'string',
    },
    platform: {
      type: 'string',
    },
    shopId: {
      type: 'string',
    },
    accountId: {
      type: 'string',
    },
    proxyId: {
      type: 'string',
    },
    context: browserOSOpenClawDirectContextParameter,
    shopConfirmationId: {
      type: 'string',
    },
    postActionContext: {
      oneOf: [
        {
          type: 'boolean',
        },
        {
          type: 'object',
          additionalProperties: true,
        },
      ],
    },
  },
} as const satisfies JsonSchemaObject;

const browserOSOpenClawNativeCommonParameterProperties = {
  envId: browserOSOpenClawNativeToolParameters.properties.envId,
  platform: browserOSOpenClawNativeToolParameters.properties.platform,
  shopId: browserOSOpenClawNativeToolParameters.properties.shopId,
  accountId: browserOSOpenClawNativeToolParameters.properties.accountId,
  proxyId: browserOSOpenClawNativeToolParameters.properties.proxyId,
  context: browserOSOpenClawNativeToolParameters.properties.context,
  shopConfirmationId: browserOSOpenClawShopConfirmationIdParameter,
  postActionContext: browserOSOpenClawPostActionContextParameter,
} as const satisfies Record<string, JsonSchemaObject>;

const browserOSOpenClawNativePageParameter = {
  type: 'number',
  description: 'BrowserOS page id from list_pages or get_active_page.',
} as const satisfies JsonSchemaObject;

const browserOSOpenClawNativeElementParameter = {
  type: 'number',
  description: 'BrowserOS snapshot element id from take_snapshot.',
} as const satisfies JsonSchemaObject;

const browserOSOpenClawNativeUploadElementParameter = {
  type: 'number',
  description:
    'Legacy alias for the BrowserOS backendNodeId of a real <input type="file"> element. Prefer backendNodeId or selector.',
} as const satisfies JsonSchemaObject;

const browserOSOpenClawNativeUploadBackendNodeIdParameter = {
  type: 'number',
  description:
    'BrowserOS backendNodeId of a real <input type="file"> element, for example result.backendNodeId from search_dom query="input[type=file]". Do not use search_dom nodeId.',
} as const satisfies JsonSchemaObject;

const browserOSOpenClawNativeUploadSelectorParameter = {
  type: 'string',
  minLength: 1,
  description:
    'CSS selector for the target <input type="file">. The gateway resolves it with search_dom and passes the matching backendNodeId to BrowserOS upload_file.',
} as const satisfies JsonSchemaObject;

const browserOSOpenClawNativePageOnlyToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawNativeCommonParameterProperties,
    page: browserOSOpenClawNativePageParameter,
  },
  required: ['page'],
} as const satisfies JsonSchemaObject;

const browserOSOpenClawNativeNoArgToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawNativeCommonParameterProperties,
  },
} as const satisfies JsonSchemaObject;

const browserOSOpenClawNativePageElementToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawNativeCommonParameterProperties,
    page: browserOSOpenClawNativePageParameter,
    element: browserOSOpenClawNativeElementParameter,
  },
  required: ['page', 'element'],
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawNativeToolParameterSchemas = {
  [BROWSEROS_LIST_PAGES_TOOL_NAME]: browserOSOpenClawNativeNoArgToolParameters,
  [BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME]: browserOSOpenClawNativeNoArgToolParameters,
  [BROWSEROS_NAVIGATE_PAGE_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      action: {
        type: 'string',
        enum: ['url', 'back', 'forward', 'reload'],
        description: 'Navigation action. Defaults to url.',
      },
      url: {
        type: 'string',
        minLength: 1,
        description: 'URL to navigate to. Required when action is omitted or set to url.',
      },
    },
    required: ['page'],
  },
  [BROWSEROS_NEW_PAGE_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      url: {
        type: 'string',
        minLength: 1,
        description: 'URL to open in the new BrowserOS page.',
      },
      hidden: {
        type: 'boolean',
        description: 'Whether to create the page as a hidden tab. Defaults to false.',
      },
      background: {
        type: 'boolean',
        description: 'Whether to open the page without stealing focus. Defaults to true.',
      },
      windowId: {
        type: 'number',
        description: 'Optional BrowserOS window id to create the tab in.',
      },
    },
    required: ['url'],
  },
  [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME]: browserOSOpenClawNativePageOnlyToolParameters,
  [BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      format: {
        type: 'string',
        enum: ['png', 'jpeg', 'webp'],
        description: 'Screenshot image format. Defaults to png.',
      },
      quality: {
        type: 'number',
        minimum: 0,
        maximum: 100,
        description: 'Optional compression quality for jpeg or webp screenshots.',
      },
      fullPage: {
        type: 'boolean',
        description: 'Whether to capture the full scrollable page. Defaults to false.',
      },
    },
    required: ['page'],
  },
  search_dom: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      query: {
        type: 'string',
        minLength: 1,
        description: 'Search query: plain text, CSS selector, or XPath expression.',
      },
      limit: {
        type: 'integer',
        minimum: 1,
        maximum: 200,
        description: 'Maximum number of results to return. Defaults to 25.',
      },
    },
    required: ['page', 'query'],
  },
  [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      expression: {
        type: 'string',
        minLength: 1,
        description:
          'JavaScript expression to evaluate in the page context. Use expression, not script.',
      },
    },
    required: ['page', 'expression'],
  },
  [BROWSEROS_CLICK_TOOL_NAME]: {
    type: 'object',
    description:
      'Click a BrowserOS snapshot element id. When this click follows a known RouteMap route with waitFor, pass postActionContext.expectedRoute and omit includeSnapshot so the runtime can verify URL/title cheaply before any fresh snapshot.',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      element: browserOSOpenClawNativeElementParameter,
      button: {
        type: 'string',
        enum: ['left', 'right', 'middle'],
        description: 'Mouse button. Defaults to left.',
      },
      clickCount: {
        type: 'number',
        minimum: 1,
        description: 'Number of clicks. Defaults to 1.',
      },
    },
    required: ['page', 'element'],
  },
  [BROWSEROS_HOVER_TOOL_NAME]: browserOSOpenClawNativePageElementToolParameters,
  [BROWSEROS_FOCUS_TOOL_NAME]: browserOSOpenClawNativePageElementToolParameters,
  [BROWSEROS_CLEAR_TOOL_NAME]: browserOSOpenClawNativePageElementToolParameters,
  [BROWSEROS_CHECK_TOOL_NAME]: browserOSOpenClawNativePageElementToolParameters,
  [BROWSEROS_UNCHECK_TOOL_NAME]: browserOSOpenClawNativePageElementToolParameters,
  [BROWSEROS_FILL_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      element: browserOSOpenClawNativeElementParameter,
      text: {
        type: 'string',
        description: 'Text to type into the element. Empty string is allowed.',
      },
      clear: {
        type: 'boolean',
        description:
          'Whether BrowserOS should clear existing text before typing. Defaults to true.',
      },
    },
    required: ['page', 'element', 'text'],
  },
  [BROWSEROS_SELECT_OPTION_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      element: browserOSOpenClawNativeElementParameter,
      value: {
        type: 'string',
        description: 'Option value or visible text to select.',
      },
    },
    required: ['page', 'element', 'value'],
  },
  [BROWSEROS_PRESS_KEY_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      key: {
        type: 'string',
        minLength: 1,
        description: "Key or key combination like 'Enter', 'Control+A', or 'ArrowDown'.",
      },
    },
    required: ['page', 'key'],
  },
  scroll: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      direction: {
        type: 'string',
        enum: ['up', 'down', 'left', 'right'],
        description: 'Scroll direction. Defaults to down.',
      },
      amount: {
        type: 'number',
        minimum: 1,
        description: 'Number of scroll ticks. Defaults to 3.',
      },
      element: {
        type: 'number',
        description: 'Optional snapshot element id to scroll near. Omit to scroll the page center.',
      },
    },
    required: ['page'],
  },
  [BROWSEROS_UPLOAD_FILE_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      backendNodeId: browserOSOpenClawNativeUploadBackendNodeIdParameter,
      selector: browserOSOpenClawNativeUploadSelectorParameter,
      element: browserOSOpenClawNativeUploadElementParameter,
      files: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'string',
          minLength: 1,
        },
        description:
          'Absolute file paths to upload through the file input. For chat image attachments, call browseros_get_attachment_paths first and pass one returned path here.',
      },
      path: {
        type: 'string',
        minLength: 1,
        description:
          'Compatibility alias for a single upload file. The runtime converts it to files: [path]. For chat image attachments, call browseros_get_attachment_paths first and pass one returned path here.',
      },
    },
    required: ['page'],
    allOf: [
      {
        oneOf: [
          { required: ['backendNodeId'] },
          { required: ['selector'] },
          { required: ['element'] },
        ],
      },
      {
        oneOf: [{ required: ['files'] }, { required: ['path'] }],
      },
    ],
  },
  [BROWSEROS_DOWNLOAD_FILE_TOOL_NAME]: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      page: browserOSOpenClawNativePageParameter,
      element: browserOSOpenClawNativeElementParameter,
      path: {
        type: 'string',
        minLength: 1,
        description:
          'Directory to save the downloaded file into. Defaults to downloadsDir when configured.',
      },
      cwd: {
        type: 'string',
        minLength: 1,
        description: 'Optional working directory used to resolve relative path.',
      },
    },
    required: ['page', 'element'],
  },
  create_window: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...browserOSOpenClawNativeCommonParameterProperties,
      hidden: {
        type: 'boolean',
        description: 'Whether to create the window hidden.',
      },
    },
  },
} as const satisfies Record<string, JsonSchemaObject>;

export function getBrowserOSOpenClawNativeToolParameters(toolName: string): JsonSchemaObject {
  const schemas: Record<string, JsonSchemaObject> = browserOSOpenClawNativeToolParameterSchemas;
  return schemas[toolName] ?? browserOSOpenClawLightweightNativeToolParameters;
}

const browserOSOpenClawDirectRoutingPropertyNames = new Set([
  'envId',
  'platform',
  'shopId',
  'accountId',
  'proxyId',
  'context',
  'shopConfirmationId',
  'postActionContext',
  'args',
]);

function cloneJsonSchemaObject(value: JsonSchemaObject): JsonSchemaObject {
  return JSON.parse(JSON.stringify(value)) as JsonSchemaObject;
}

function stripDirectRoutingPropertiesFromSchema(value: JsonSchemaObject): JsonSchemaObject {
  const schema = cloneJsonSchemaObject(value);
  const properties = schema.properties;
  if (isRecord(properties)) {
    for (const key of browserOSOpenClawDirectRoutingPropertyNames) {
      delete properties[key];
    }
  }

  if (Array.isArray(schema.required)) {
    schema.required = schema.required.filter(
      (key) => typeof key !== 'string' || !browserOSOpenClawDirectRoutingPropertyNames.has(key),
    );
  }

  return schema;
}

function withBrowserOSOpenClawDirectToolAliases(value: JsonSchemaObject): JsonSchemaObject {
  const schema = cloneJsonSchemaObject(value);
  const argsSchema = stripDirectRoutingPropertiesFromSchema(value);
  const topLevelConstraints: JsonSchemaObject = {};

  if (Array.isArray(schema.required) && schema.required.length > 0) {
    topLevelConstraints.required = schema.required;
    delete schema.required;
  }
  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    topLevelConstraints.allOf = schema.allOf;
    delete schema.allOf;
  }

  const properties = isRecord(schema.properties) ? schema.properties : {};
  schema.properties = {
    ...properties,
    context: browserOSOpenClawDirectContextParameter,
    args: {
      ...argsSchema,
      description:
        'Gateway-style native args object accepted by direct browseros_* tools. The runtime merges it with top-level native args and rejects conflicting values.',
    },
  };

  const variants: JsonSchemaObject[] = [];
  if (Object.keys(topLevelConstraints).length > 0) {
    variants.push(topLevelConstraints);
    variants.push({ required: ['args'] });
  }
  if (variants.length > 0) {
    schema.anyOf = variants;
  }

  return schema;
}

export function getBrowserOSOpenClawDirectNativeToolParameters(toolName: string): JsonSchemaObject {
  return withBrowserOSOpenClawDirectToolAliases(getBrowserOSOpenClawNativeToolParameters(toolName));
}

const browserOSOpenClawDerivedCommonParameterProperties = {
  envId: {
    type: 'string',
    description:
      'Optional BrowserOS environment id. When omitted, plugins.entries.browseros.config.defaultEnvId or the built-in default is used.',
  },
  platform: {
    type: 'string',
    description:
      'Optional platform selector. When envId is omitted, the environment table is searched for a matching platform/shop/account/proxy binding.',
  },
  shopId: {
    type: 'string',
    description:
      'Optional shop id selector. When envId is omitted, the environment table is searched for a matching platform/shop/account/proxy binding.',
  },
  accountId: {
    type: 'string',
    description:
      'Optional account id selector. When envId is omitted, the environment table is searched for a matching platform/shop/account/proxy binding.',
  },
  proxyId: {
    type: 'string',
    description:
      'Optional proxy id selector. When envId is omitted, the environment table is searched for a matching platform/shop/account/proxy binding.',
  },
  postActionContext: browserOSOpenClawPostActionContextParameter,
} as const satisfies Record<string, JsonSchemaObject>;

export const browserOSOpenClawDerivedNavigationToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description:
        'Optional BrowserOS page id. When omitted, BrowserOS applies the command to the active page.',
    },
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawWaitToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description: 'Optional BrowserOS page id. When omitted, BrowserOS observes the active page.',
    },
    text: {
      type: 'string',
      minLength: 1,
      description: 'Optional plain text to wait for in the BrowserOS accessibility snapshot.',
    },
    regex: {
      type: 'string',
      minLength: 1,
      description: 'Optional JavaScript regular expression source to wait for in the snapshot.',
    },
    timeoutMs: {
      type: 'integer',
      minimum: 1,
      description: 'Maximum wait time in milliseconds. Defaults to 5000.',
    },
    intervalMs: {
      type: 'integer',
      minimum: 1,
      description:
        'Polling interval in milliseconds when text or regex is provided. Defaults to 250.',
    },
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawWaitForStablePageToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description: 'Optional BrowserOS page id. When omitted, BrowserOS observes the active page.',
    },
    timeoutMs: {
      type: 'integer',
      minimum: 1,
      description: 'Maximum wait time in milliseconds. Defaults to 5000.',
    },
    intervalMs: {
      type: 'integer',
      minimum: 1,
      description: 'Delay between snapshot observations in milliseconds. Defaults to 250.',
    },
    stableSamples: {
      type: 'integer',
      minimum: 2,
      description:
        'Number of consecutive identical accessibility snapshots required. Defaults to 3.',
    },
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawWaitForPageIdleToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description: 'Optional BrowserOS page id. When omitted, BrowserOS observes the active page.',
    },
    timeoutMs: {
      type: 'integer',
      minimum: 1,
      description: 'Maximum wait time in milliseconds. Defaults to 5000.',
    },
    intervalMs: {
      type: 'integer',
      minimum: 1,
      description: 'Delay between idle probes in milliseconds. Defaults to 250.',
    },
    idleMs: {
      type: 'integer',
      minimum: 1,
      description:
        'Required quiet window for DOM mutation, resource timing, and long task signals. Defaults to 500.',
    },
    requiredReadyState: {
      type: 'string',
      enum: ['any', 'interactive', 'complete'],
      description: 'Minimum document.readyState before the page can be considered idle.',
    },
    observeMutations: {
      type: 'boolean',
      description: 'Whether to install and use a MutationObserver quiet signal. Defaults to true.',
    },
    observeLongTasks: {
      type: 'boolean',
      description:
        'Whether to install and use a Long Tasks PerformanceObserver quiet signal when supported. Defaults to true.',
    },
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawTakeStableScreenshotToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description: 'Optional BrowserOS page id. When omitted, BrowserOS observes the active page.',
    },
    timeoutMs: {
      type: 'integer',
      minimum: 1,
      description:
        'Maximum wait time in milliseconds before taking the screenshot. Defaults to 5000.',
    },
    intervalMs: {
      type: 'integer',
      minimum: 1,
      description: 'Delay between snapshot observations in milliseconds. Defaults to 250.',
    },
    stableSamples: {
      type: 'integer',
      minimum: 2,
      description:
        'Number of consecutive identical accessibility snapshots required before screenshot. Defaults to 3.',
    },
    format: {
      type: 'string',
      enum: ['png', 'jpeg', 'webp'],
      description: 'Screenshot image format. Defaults to png.',
    },
    quality: {
      type: 'number',
      minimum: 0,
      maximum: 100,
      description: 'Optional compression quality for jpeg or webp screenshots.',
    },
    fullPage: {
      type: 'boolean',
      description: 'Whether to capture the full scrollable page. Defaults to false.',
    },
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawTypeToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description:
        'Optional BrowserOS page id. When omitted, browseros_type first reads and reuses the active page for the full typing sequence.',
    },
    element: {
      type: 'number',
      description: 'BrowserOS snapshot element id for the input or textarea.',
    },
    text: {
      type: 'string',
      description: 'Text to type into the element. Empty string is allowed.',
    },
    clear: {
      type: 'boolean',
      description: 'Whether to clear the existing element value before typing. Defaults to true.',
    },
    submit: {
      type: 'boolean',
      description:
        'Whether to press a submit key after typing. Defaults to false; when true, submitKey defaults to Enter.',
    },
    submitKey: {
      type: 'string',
      minLength: 1,
      description: 'Key or key combination to press when submit is true. Defaults to Enter.',
    },
  },
  required: ['element', 'text'],
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawGetViewportToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description: 'Optional BrowserOS page id. When omitted, BrowserOS reads the active page.',
    },
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawSetViewportToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description: 'Optional BrowserOS page id. When omitted, BrowserOS updates the active page.',
    },
    width: {
      type: 'integer',
      minimum: 1,
      maximum: 10000,
      description: 'Viewport width in CSS pixels.',
    },
    height: {
      type: 'integer',
      minimum: 1,
      maximum: 10000,
      description: 'Viewport height in CSS pixels.',
    },
    devicePixelRatio: {
      type: 'number',
      minimum: 0.1,
      maximum: 10,
      description: 'Optional device pixel ratio override for viewport metadata only.',
    },
  },
  required: ['width', 'height'],
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawStatusToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawGetPageContextToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...browserOSOpenClawDerivedCommonParameterProperties,
    page: {
      type: 'number',
      description:
        'Optional BrowserOS page id for the snapshot. When omitted, BrowserOS snapshots the active page.',
    },
    includeSnapshot: {
      type: 'boolean',
      description: 'Whether to include a BrowserOS accessibility snapshot. Defaults to true.',
    },
    maxSnapshotChars: {
      type: 'integer',
      minimum: 0,
      maximum: 20000,
      description:
        'Maximum snapshot text characters to return. Defaults to 4000. Use 0 to omit snapshot text.',
    },
  },
} as const satisfies JsonSchemaObject;

export const browserOSOpenClawGetAttachmentPathsToolParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: {
      type: 'integer',
      minimum: 1,
      maximum: 10,
      description:
        'Maximum image attachment paths to return from the latest user turn with images. Defaults to 10.',
    },
    recentUserTurns: {
      type: 'integer',
      minimum: 1,
      maximum: 20,
      description:
        'How many recent user turns to inspect when looking for image attachments. Defaults to 5.',
    },
    stageMissing: {
      type: 'boolean',
      description:
        'When true, if OpenClaw stored image bytes in the session but no matching media file is found, stage a local file under .openclaw/media/browseros-resolved. Defaults to true.',
    },
    includeHashes: {
      type: 'boolean',
      description:
        'Whether to include sha256 values in the returned attachment records. Defaults to false.',
    },
  },
} as const satisfies JsonSchemaObject;

function normalizeEnvironmentId(envId: string): string {
  return envId
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');
}

function assertEnvironmentId(envId: string): string {
  const normalized = normalizeEnvironmentId(envId);

  if (normalized.length === 0 || !environmentIdPattern.test(normalized)) {
    throw new TypeError(`Invalid environment id: ${envId}`);
  }

  return normalized;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readStringArray(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function readTimeoutMs(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return undefined;
  }

  return Math.trunc(value);
}

function readPort(value: unknown): number | undefined {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 65535
  ) {
    return undefined;
  }

  return value;
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function readStrictMcpUrl(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    issues.push({
      path,
      message: 'must be a non-empty HTTP(S) URL string',
    });
    return undefined;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0 || !isHttpUrl(trimmed)) {
    issues.push({
      path,
      message: 'must be a non-empty HTTP(S) URL string',
    });
    return undefined;
  }

  return trimmed;
}

function readStrictToolNameArray(
  value: unknown,
  key: 'allowlist' | 'denylist',
  pathPrefix: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): readonly string[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  const path = `${pathPrefix}.${key}`;
  if (!Array.isArray(value)) {
    issues.push({
      path,
      message: 'must be an array of BrowserOS native tool names',
    });
    return undefined;
  }

  const toolNames: string[] = [];
  for (const [index, item] of value.entries()) {
    const itemPath = `${path}[${index}]`;
    if (typeof item !== 'string') {
      issues.push({
        path: itemPath,
        message: 'must be a BrowserOS native tool name string',
      });
      continue;
    }

    const toolName = item.trim();
    if (toolName.length === 0) {
      issues.push({
        path: itemPath,
        message: 'must not be empty',
      });
      continue;
    }

    if (!BROWSEROS_TOOL_NAME_SET.has(toolName)) {
      issues.push({
        path: itemPath,
        message: `unknown BrowserOS native tool "${toolName}"`,
      });
      continue;
    }

    if (!toolNames.includes(toolName)) {
      toolNames.push(toolName);
    }
  }

  return toolNames;
}

function readStrictTimeoutMs(
  value: unknown,
  pathPrefix: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 1
  ) {
    issues.push({
      path: `${pathPrefix}.timeoutMs`,
      message: 'must be an integer greater than or equal to 1',
    });
    return undefined;
  }

  return value;
}

function readStrictIntegerRange(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
  minimum: number,
  maximum?: number,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < minimum ||
    (maximum !== undefined && value > maximum)
  ) {
    issues.push({
      path,
      message:
        maximum === undefined
          ? `must be an integer greater than or equal to ${minimum}`
          : `must be an integer between ${minimum} and ${maximum}`,
    });
    return undefined;
  }

  return value;
}

function readStrictBoolean(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'boolean') {
    issues.push({
      path,
      message: 'must be a boolean',
    });
    return undefined;
  }

  return value;
}

function readStrictNonEmptyString(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    issues.push({
      path,
      message: 'must be a non-empty string',
    });
    return undefined;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    issues.push({
      path,
      message: 'must be a non-empty string',
    });
    return undefined;
  }

  return trimmed;
}

function readStrictStringArray(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): readonly string[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    issues.push({
      path,
      message: 'must be an array of strings',
    });
    return undefined;
  }

  const strings: string[] = [];
  for (const [index, item] of value.entries()) {
    const itemPath = `${path}[${index}]`;
    const stringValue = readStrictNonEmptyString(item, itemPath, issues);
    if (stringValue !== undefined) {
      strings.push(stringValue);
    }
  }

  return strings;
}

function readStrictStringRecord(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): Readonly<Record<string, string>> | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!isRecord(value)) {
    issues.push({
      path,
      message: 'must be an object with string values',
    });
    return undefined;
  }

  const record: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    const itemPath = `${path}.${key}`;
    const stringValue = readStrictNonEmptyString(item, itemPath, issues);
    if (stringValue !== undefined) {
      record[key] = stringValue;
    }
  }

  return record;
}

function readStrictLifecycleProtocol(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): 'http' | 'https' | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value !== 'http' && value !== 'https') {
    issues.push({
      path,
      message: 'must be "http" or "https"',
    });
    return undefined;
  }

  return value;
}

function readStrictLifecycleConfig(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): BrowserOSOpenClawLifecycleConfig | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!isRecord(value)) {
    issues.push({
      path,
      message: 'must be an object',
    });
    return undefined;
  }

  const config: BrowserOSOpenClawLifecycleConfig = {};
  const enabled = readStrictBoolean(value.enabled, `${path}.enabled`, issues);
  const protocol = readStrictLifecycleProtocol(value.protocol, `${path}.protocol`, issues);
  const host = readStrictNonEmptyString(value.host, `${path}.host`, issues);
  const serverPort = readStrictIntegerRange(
    value.serverPort,
    `${path}.serverPort`,
    issues,
    1,
    65535,
  );
  const mcpPath = readStrictNonEmptyString(value.mcpPath, `${path}.mcpPath`, issues);
  const healthPath = readStrictNonEmptyString(value.healthPath, `${path}.healthPath`, issues);
  const startCommand = readStrictNonEmptyString(value.startCommand, `${path}.startCommand`, issues);
  const startArgs = readStrictStringArray(value.startArgs, `${path}.startArgs`, issues);
  const workingDir = readStrictNonEmptyString(value.workingDir, `${path}.workingDir`, issues);
  const env = readStrictStringRecord(value.env, `${path}.env`, issues);
  const startupTimeoutMs = readStrictIntegerRange(
    value.startupTimeoutMs,
    `${path}.startupTimeoutMs`,
    issues,
    1,
  );
  const healthCheckIntervalMs = readStrictIntegerRange(
    value.healthCheckIntervalMs,
    `${path}.healthCheckIntervalMs`,
    issues,
    1,
  );

  if (enabled !== undefined) {
    config.enabled = enabled;
  }
  if (protocol !== undefined) {
    config.protocol = protocol;
  }
  if (host !== undefined) {
    config.host = host;
  }
  if (serverPort !== undefined) {
    config.serverPort = serverPort;
  }
  if (mcpPath !== undefined) {
    config.mcpPath = mcpPath;
  }
  if (healthPath !== undefined) {
    config.healthPath = healthPath;
  }
  if (startCommand !== undefined) {
    config.startCommand = startCommand;
  }
  if (startArgs !== undefined) {
    config.startArgs = startArgs;
  }
  if (workingDir !== undefined) {
    config.workingDir = workingDir;
  }
  if (env !== undefined) {
    config.env = env;
  }
  if (startupTimeoutMs !== undefined) {
    config.startupTimeoutMs = startupTimeoutMs;
  }
  if (healthCheckIntervalMs !== undefined) {
    config.healthCheckIntervalMs = healthCheckIntervalMs;
  }

  return config;
}

function readStrictRequiredNonEmptyString(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): string | undefined {
  if (value === undefined) {
    issues.push({
      path,
      message: 'is required',
    });
    return undefined;
  }

  return readStrictNonEmptyString(value, path, issues);
}

function readStrictAclEffect(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): 'allow' | 'deny' | undefined {
  if (value === undefined) {
    issues.push({
      path,
      message: 'is required',
    });
    return undefined;
  }

  if (value !== 'allow' && value !== 'deny') {
    issues.push({
      path,
      message: 'must be "allow" or "deny"',
    });
    return undefined;
  }

  return value;
}

function readStrictOptionalToolName(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): string | undefined {
  const toolName = readStrictNonEmptyString(value, path, issues);
  if (toolName === undefined) {
    return undefined;
  }

  if (!BROWSEROS_TOOL_NAME_SET.has(toolName)) {
    issues.push({
      path,
      message: `unknown BrowserOS native tool "${toolName}"`,
    });
    return undefined;
  }

  return toolName;
}

function readStrictAclRules(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): readonly BrowserOSOpenClawAclRule[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    issues.push({
      path,
      message: 'must be an array of ACL rules',
    });
    return undefined;
  }

  const rules: BrowserOSOpenClawAclRule[] = [];
  for (const [index, item] of value.entries()) {
    const itemPath = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.push({
        path: itemPath,
        message: 'must be an object',
      });
      continue;
    }

    const id = readStrictRequiredNonEmptyString(item.id, `${itemPath}.id`, issues);
    const effect = readStrictAclEffect(item.effect, `${itemPath}.effect`, issues);
    const toolName = readStrictOptionalToolName(item.toolName, `${itemPath}.toolName`, issues);
    const description = readStrictNonEmptyString(
      item.description,
      `${itemPath}.description`,
      issues,
    );

    if (id === undefined || effect === undefined) {
      continue;
    }

    rules.push({
      id,
      effect,
      ...(toolName === undefined ? {} : { toolName }),
      ...(description === undefined ? {} : { description }),
    });
  }

  return rules;
}

function readStrictEnvironmentId(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): string | undefined {
  const raw = readStrictNonEmptyString(value, path, issues);
  if (raw === undefined) {
    return undefined;
  }

  try {
    return assertEnvironmentId(raw);
  } catch (error) {
    issues.push({
      path,
      message: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

function readStrictMetadata(
  value: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): Readonly<Record<string, unknown>> | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!isRecord(value)) {
    issues.push({
      path,
      message: 'must be an object',
    });
    return undefined;
  }

  return { ...value };
}

function readStrictPageGraphEvidenceConfig(
  input: unknown,
  path: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): BrowserOSOpenClawPageGraphEvidenceConfig | undefined {
  if (input === undefined) {
    return undefined;
  }
  if (!isRecord(input)) {
    issues.push({
      path,
      message: 'must be an object',
    });
    return undefined;
  }

  const enabled = readStrictBoolean(input.enabled, `${path}.enabled`, issues);
  const mode = input.mode;
  const routeMapSelection = input.routeMapSelection;
  const skillId = readStrictNonEmptyString(input.skillId, `${path}.skillId`, issues);
  const skillDir = readStrictNonEmptyString(input.skillDir, `${path}.skillDir`, issues);
  const graphPath = readStrictNonEmptyString(input.graphPath, `${path}.graphPath`, issues);
  const config: BrowserOSOpenClawPageGraphEvidenceConfig = {};

  if (enabled !== undefined) {
    config.enabled = enabled;
  }
  if (mode !== undefined) {
    if (mode === 'observe-only') {
      config.mode = mode;
    } else {
      issues.push({
        path: `${path}.mode`,
        message: 'must be observe-only',
      });
    }
  }
  if (routeMapSelection !== undefined) {
    if (
      routeMapSelection === 'deterministic' ||
      routeMapSelection === 'local' ||
      routeMapSelection === 'cloud'
    ) {
      config.routeMapSelection = routeMapSelection;
    } else {
      issues.push({
        path: `${path}.routeMapSelection`,
        message: 'must be deterministic, local, or cloud',
      });
    }
  }
  if (skillId !== undefined) {
    config.skillId = skillId;
  }
  if (skillDir !== undefined) {
    config.skillDir = skillDir;
  }
  if (graphPath !== undefined) {
    config.graphPath = graphPath;
  }

  return config;
}

function readStrictEnvironmentConfig(
  input: unknown,
  pathPrefix: string,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): BrowserOSOpenClawEnvironmentConfig {
  if (!isRecord(input)) {
    issues.push({
      path: pathPrefix,
      message: 'must be an object',
    });
    return {};
  }

  const config: BrowserOSOpenClawEnvironmentConfig = {};
  const enabled = readStrictBoolean(input.enabled, `${pathPrefix}.enabled`, issues);
  const displayName = readStrictNonEmptyString(
    input.displayName,
    `${pathPrefix}.displayName`,
    issues,
  );
  const mcpUrl = readStrictMcpUrl(input.mcpUrl, `${pathPrefix}.mcpUrl`, issues);
  const lifecycle = readStrictLifecycleConfig(input.lifecycle, `${pathPrefix}.lifecycle`, issues);
  const allowlist = readStrictToolNameArray(input.allowlist, 'allowlist', pathPrefix, issues);
  const denylist = readStrictToolNameArray(input.denylist, 'denylist', pathPrefix, issues);
  const acl = readStrictAclRules(input.acl, `${pathPrefix}.acl`, issues);
  const timeoutMs = readStrictTimeoutMs(input.timeoutMs, pathPrefix, issues);
  const profileDir = readStrictNonEmptyString(input.profileDir, `${pathPrefix}.profileDir`, issues);
  const downloadsDir = readStrictNonEmptyString(
    input.downloadsDir,
    `${pathPrefix}.downloadsDir`,
    issues,
  );
  const uploadsDir = readStrictNonEmptyString(input.uploadsDir, `${pathPrefix}.uploadsDir`, issues);
  const proxy = readStrictNonEmptyString(input.proxy, `${pathPrefix}.proxy`, issues);
  const timezone = readStrictNonEmptyString(input.timezone, `${pathPrefix}.timezone`, issues);
  const locale = readStrictNonEmptyString(input.locale, `${pathPrefix}.locale`, issues);
  const userAgent = readStrictNonEmptyString(input.userAgent, `${pathPrefix}.userAgent`, issues);
  const platform = readStrictNonEmptyString(input.platform, `${pathPrefix}.platform`, issues);
  const loginUrl = readStrictMcpUrl(input.loginUrl, `${pathPrefix}.loginUrl`, issues);
  const homeUrl = readStrictMcpUrl(input.homeUrl, `${pathPrefix}.homeUrl`, issues);
  const loggedInUrlPattern = readStrictNonEmptyString(
    input.loggedInUrlPattern,
    `${pathPrefix}.loggedInUrlPattern`,
    issues,
  );
  const loggedInTitlePattern = readStrictNonEmptyString(
    input.loggedInTitlePattern,
    `${pathPrefix}.loggedInTitlePattern`,
    issues,
  );
  const loggedInSelector = readStrictNonEmptyString(
    input.loggedInSelector,
    `${pathPrefix}.loggedInSelector`,
    issues,
  );
  const loginState = readStrictMetadata(input.loginState, `${pathPrefix}.loginState`, issues);
  const pageGraphEvidence = readStrictPageGraphEvidenceConfig(
    input.pageGraphEvidence,
    `${pathPrefix}.pageGraphEvidence`,
    issues,
  );
  const shopId = readStrictNonEmptyString(input.shopId, `${pathPrefix}.shopId`, issues);
  const accountId = readStrictNonEmptyString(input.accountId, `${pathPrefix}.accountId`, issues);
  const proxyId = readStrictNonEmptyString(input.proxyId, `${pathPrefix}.proxyId`, issues);
  const metadata = readStrictMetadata(input.metadata, `${pathPrefix}.metadata`, issues);

  if (enabled !== undefined) {
    config.enabled = enabled;
  }
  if (displayName !== undefined) {
    config.displayName = displayName;
  }
  if (mcpUrl !== undefined) {
    config.mcpUrl = mcpUrl;
  }
  if (lifecycle !== undefined) {
    config.lifecycle = lifecycle;
  }
  if (allowlist !== undefined) {
    config.allowlist = allowlist;
  }
  if (denylist !== undefined) {
    config.denylist = denylist;
  }
  if (acl !== undefined) {
    config.acl = acl;
  }
  if (timeoutMs !== undefined) {
    config.timeoutMs = timeoutMs;
  }
  if (profileDir !== undefined) {
    config.profileDir = profileDir;
  }
  if (downloadsDir !== undefined) {
    config.downloadsDir = downloadsDir;
  }
  if (uploadsDir !== undefined) {
    config.uploadsDir = uploadsDir;
  }
  if (proxy !== undefined) {
    config.proxy = proxy;
  }
  if (timezone !== undefined) {
    config.timezone = timezone;
  }
  if (locale !== undefined) {
    config.locale = locale;
  }
  if (userAgent !== undefined) {
    config.userAgent = userAgent;
  }
  if (platform !== undefined) {
    config.platform = platform;
  }
  if (loginUrl !== undefined) {
    config.loginUrl = loginUrl;
  }
  if (homeUrl !== undefined) {
    config.homeUrl = homeUrl;
  }
  if (loggedInUrlPattern !== undefined) {
    config.loggedInUrlPattern = loggedInUrlPattern;
  }
  if (loggedInTitlePattern !== undefined) {
    config.loggedInTitlePattern = loggedInTitlePattern;
  }
  if (loggedInSelector !== undefined) {
    config.loggedInSelector = loggedInSelector;
  }
  if (loginState !== undefined) {
    config.loginState = loginState;
  }
  if (pageGraphEvidence !== undefined) {
    config.pageGraphEvidence = pageGraphEvidence;
  }
  if (shopId !== undefined) {
    config.shopId = shopId;
  }
  if (accountId !== undefined) {
    config.accountId = accountId;
  }
  if (proxyId !== undefined) {
    config.proxyId = proxyId;
  }
  if (metadata !== undefined) {
    config.metadata = metadata;
  }

  return config;
}

function readStrictEnvironments(
  value: unknown,
  issues: BrowserOSOpenClawPluginConfigIssue[],
): Readonly<Record<string, BrowserOSOpenClawEnvironmentConfig>> | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!isRecord(value)) {
    issues.push({
      path: BROWSEROS_OPENCLAW_ENVIRONMENTS_CONFIG_PATH,
      message: 'must be an object keyed by environment id',
    });
    return undefined;
  }

  const environments: Record<string, BrowserOSOpenClawEnvironmentConfig> = {};
  for (const [rawEnvId, rawConfig] of Object.entries(value)) {
    const envPath = `${BROWSEROS_OPENCLAW_ENVIRONMENTS_CONFIG_PATH}.${rawEnvId}`;
    let envId: string;

    try {
      envId = assertEnvironmentId(rawEnvId);
    } catch (error) {
      issues.push({
        path: envPath,
        message: error instanceof Error ? error.message : String(error),
      });
      continue;
    }

    if (environments[envId] !== undefined) {
      issues.push({
        path: envPath,
        message: `duplicates environment id "${envId}" after normalization`,
      });
      continue;
    }

    environments[envId] = readStrictEnvironmentConfig(rawConfig, envPath, issues);
  }

  return environments;
}

function readLenientEnvironmentId(value: unknown): string | undefined {
  const raw = readOptionalString(value);
  if (raw === undefined) {
    return undefined;
  }

  try {
    return assertEnvironmentId(raw);
  } catch {
    return undefined;
  }
}

function readLenientMetadata(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return isRecord(value) ? { ...value } : undefined;
}

function readLenientPageGraphEvidenceConfig(
  input: unknown,
): BrowserOSOpenClawPageGraphEvidenceConfig | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const config: BrowserOSOpenClawPageGraphEvidenceConfig = {};
  const enabled = readBoolean(input.enabled);
  const routeMapSelection = readOptionalString(input.routeMapSelection);
  const skillId = readOptionalString(input.skillId);
  const skillDir = readOptionalString(input.skillDir);
  const graphPath = readOptionalString(input.graphPath);

  if (enabled !== undefined) {
    config.enabled = enabled;
  }
  if (input.mode === 'observe-only') {
    config.mode = input.mode;
  }
  if (
    routeMapSelection === 'deterministic' ||
    routeMapSelection === 'local' ||
    routeMapSelection === 'cloud'
  ) {
    config.routeMapSelection = routeMapSelection;
  }
  if (skillId !== undefined) {
    config.skillId = skillId;
  }
  if (skillDir !== undefined) {
    config.skillDir = skillDir;
  }
  if (graphPath !== undefined) {
    config.graphPath = graphPath;
  }

  return Object.keys(config).length > 0 ? config : undefined;
}

function readLenientStringRecord(value: unknown): Readonly<Record<string, string>> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const record: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    const stringValue = readOptionalString(item);
    if (stringValue !== undefined) {
      record[key] = stringValue;
    }
  }

  return record;
}

function readLenientAclRules(value: unknown): readonly BrowserOSOpenClawAclRule[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const rules: BrowserOSOpenClawAclRule[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }

    const id = readOptionalString(item.id);
    const effect = item.effect;
    const toolName = readOptionalString(item.toolName);
    const description = readOptionalString(item.description);

    if (id === undefined || (effect !== 'allow' && effect !== 'deny')) {
      continue;
    }

    if (toolName !== undefined && !BROWSEROS_TOOL_NAME_SET.has(toolName)) {
      continue;
    }

    rules.push({
      id,
      effect,
      ...(toolName === undefined ? {} : { toolName }),
      ...(description === undefined ? {} : { description }),
    });
  }

  return rules;
}

function readLenientLifecycleConfig(input: unknown): BrowserOSOpenClawLifecycleConfig | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const config: BrowserOSOpenClawLifecycleConfig = {};
  const enabled = readBoolean(input.enabled);
  const protocol =
    input.protocol === 'http' || input.protocol === 'https' ? input.protocol : undefined;
  const host = readOptionalString(input.host);
  const serverPort = readPort(input.serverPort);
  const mcpPath = readOptionalString(input.mcpPath);
  const healthPath = readOptionalString(input.healthPath);
  const startCommand = readOptionalString(input.startCommand);
  const startArgs = readStringArray(input.startArgs);
  const workingDir = readOptionalString(input.workingDir);
  const env = readLenientStringRecord(input.env);
  const startupTimeoutMs = readTimeoutMs(input.startupTimeoutMs);
  const healthCheckIntervalMs = readTimeoutMs(input.healthCheckIntervalMs);

  if (enabled !== undefined) {
    config.enabled = enabled;
  }
  if (protocol !== undefined) {
    config.protocol = protocol;
  }
  if (host !== undefined) {
    config.host = host;
  }
  if (serverPort !== undefined) {
    config.serverPort = serverPort;
  }
  if (mcpPath !== undefined) {
    config.mcpPath = mcpPath;
  }
  if (healthPath !== undefined) {
    config.healthPath = healthPath;
  }
  if (startCommand !== undefined) {
    config.startCommand = startCommand;
  }
  if (startArgs !== undefined) {
    config.startArgs = startArgs;
  }
  if (workingDir !== undefined) {
    config.workingDir = workingDir;
  }
  if (env !== undefined) {
    config.env = env;
  }
  if (startupTimeoutMs !== undefined) {
    config.startupTimeoutMs = startupTimeoutMs;
  }
  if (healthCheckIntervalMs !== undefined) {
    config.healthCheckIntervalMs = healthCheckIntervalMs;
  }

  return config;
}

function readLenientEnvironmentConfig(input: unknown): BrowserOSOpenClawEnvironmentConfig {
  if (!isRecord(input)) {
    return {};
  }

  const config: BrowserOSOpenClawEnvironmentConfig = {};
  const enabled = readBoolean(input.enabled);
  const displayName = readOptionalString(input.displayName);
  const mcpUrl = readOptionalString(input.mcpUrl);
  const lifecycle = readLenientLifecycleConfig(input.lifecycle);
  const allowlist = readStringArray(input.allowlist);
  const denylist = readStringArray(input.denylist);
  const acl = readLenientAclRules(input.acl);
  const timeoutMs = readTimeoutMs(input.timeoutMs);
  const profileDir = readOptionalString(input.profileDir);
  const downloadsDir = readOptionalString(input.downloadsDir);
  const uploadsDir = readOptionalString(input.uploadsDir);
  const proxy = readOptionalString(input.proxy);
  const timezone = readOptionalString(input.timezone);
  const locale = readOptionalString(input.locale);
  const userAgent = readOptionalString(input.userAgent);
  const platform = readOptionalString(input.platform);
  const loginUrl = readOptionalString(input.loginUrl);
  const homeUrl = readOptionalString(input.homeUrl);
  const loggedInUrlPattern = readOptionalString(input.loggedInUrlPattern);
  const loggedInTitlePattern = readOptionalString(input.loggedInTitlePattern);
  const loggedInSelector = readOptionalString(input.loggedInSelector);
  const loginState = readLenientMetadata(input.loginState);
  const pageGraphEvidence = readLenientPageGraphEvidenceConfig(input.pageGraphEvidence);
  const shopId = readOptionalString(input.shopId);
  const accountId = readOptionalString(input.accountId);
  const proxyId = readOptionalString(input.proxyId);
  const metadata = readLenientMetadata(input.metadata);

  if (enabled !== undefined) {
    config.enabled = enabled;
  }
  if (displayName !== undefined) {
    config.displayName = displayName;
  }
  if (mcpUrl !== undefined) {
    config.mcpUrl = mcpUrl;
  }
  if (lifecycle !== undefined) {
    config.lifecycle = lifecycle;
  }
  if (allowlist !== undefined) {
    config.allowlist = allowlist;
  }
  if (denylist !== undefined) {
    config.denylist = denylist;
  }
  if (acl !== undefined) {
    config.acl = acl;
  }
  if (timeoutMs !== undefined) {
    config.timeoutMs = timeoutMs;
  }
  if (profileDir !== undefined) {
    config.profileDir = profileDir;
  }
  if (downloadsDir !== undefined) {
    config.downloadsDir = downloadsDir;
  }
  if (uploadsDir !== undefined) {
    config.uploadsDir = uploadsDir;
  }
  if (proxy !== undefined) {
    config.proxy = proxy;
  }
  if (timezone !== undefined) {
    config.timezone = timezone;
  }
  if (locale !== undefined) {
    config.locale = locale;
  }
  if (userAgent !== undefined) {
    config.userAgent = userAgent;
  }
  if (platform !== undefined) {
    config.platform = platform;
  }
  if (loginUrl !== undefined) {
    config.loginUrl = loginUrl;
  }
  if (homeUrl !== undefined) {
    config.homeUrl = homeUrl;
  }
  if (loggedInUrlPattern !== undefined) {
    config.loggedInUrlPattern = loggedInUrlPattern;
  }
  if (loggedInTitlePattern !== undefined) {
    config.loggedInTitlePattern = loggedInTitlePattern;
  }
  if (loggedInSelector !== undefined) {
    config.loggedInSelector = loggedInSelector;
  }
  if (loginState !== undefined) {
    config.loginState = loginState;
  }
  if (pageGraphEvidence !== undefined) {
    config.pageGraphEvidence = pageGraphEvidence;
  }
  if (shopId !== undefined) {
    config.shopId = shopId;
  }
  if (accountId !== undefined) {
    config.accountId = accountId;
  }
  if (proxyId !== undefined) {
    config.proxyId = proxyId;
  }
  if (metadata !== undefined) {
    config.metadata = metadata;
  }

  return config;
}

function readLenientEnvironments(
  value: unknown,
): Readonly<Record<string, BrowserOSOpenClawEnvironmentConfig>> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const environments: Record<string, BrowserOSOpenClawEnvironmentConfig> = {};
  for (const [rawEnvId, rawConfig] of Object.entries(value)) {
    const envId = readLenientEnvironmentId(rawEnvId);
    if (envId !== undefined && environments[envId] === undefined) {
      environments[envId] = readLenientEnvironmentConfig(rawConfig);
    }
  }

  return environments;
}

function cloneEnvironmentConfig(
  config: BrowserOSOpenClawEnvironmentConfig,
): BrowserOSOpenClawEnvironmentConfig {
  return {
    ...config,
    ...(config.allowlist === undefined ? {} : { allowlist: [...config.allowlist] }),
    ...(config.denylist === undefined ? {} : { denylist: [...config.denylist] }),
    ...(config.lifecycle === undefined
      ? {}
      : {
          lifecycle: {
            ...config.lifecycle,
            ...(config.lifecycle.startArgs === undefined
              ? {}
              : { startArgs: [...config.lifecycle.startArgs] }),
            ...(config.lifecycle.env === undefined ? {} : { env: { ...config.lifecycle.env } }),
          },
        }),
    ...(config.acl === undefined
      ? {}
      : {
          acl: config.acl.map((rule) => ({
            ...rule,
          })),
        }),
    ...(config.loginState === undefined ? {} : { loginState: { ...config.loginState } }),
    ...(config.pageGraphEvidence === undefined
      ? {}
      : { pageGraphEvidence: { ...config.pageGraphEvidence } }),
    ...(config.metadata === undefined ? {} : { metadata: { ...config.metadata } }),
  };
}

export function getBrowserOSOpenClawRootEnvironmentConfig(
  config: BrowserOSOpenClawPluginConfig,
): BrowserOSOpenClawEnvironmentConfig {
  const { defaultEnvId: _defaultEnvId, environments: _environments, ...environmentConfig } = config;
  return cloneEnvironmentConfig(environmentConfig);
}

function mergeEnvironmentConfigs(
  base: BrowserOSOpenClawEnvironmentConfig,
  override?: BrowserOSOpenClawEnvironmentConfig,
): BrowserOSOpenClawEnvironmentConfig {
  return cloneEnvironmentConfig({
    ...base,
    ...(override ?? {}),
  });
}

function createEnvironmentPath(envId: string): string {
  return `${BROWSEROS_OPENCLAW_ENVIRONMENTS_CONFIG_PATH}.${envId}`;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeIdentitySelector(
  identity?: BrowserOSOpenClawEnvironmentIdentity,
): BrowserOSOpenClawEnvironmentIdentity | undefined {
  if (!identity) {
    return undefined;
  }

  const normalized: BrowserOSOpenClawEnvironmentIdentity = {};
  if (isNonEmptyString(identity.platform)) {
    normalized.platform = identity.platform.trim();
  }
  if (isNonEmptyString(identity.shopId)) {
    normalized.shopId = identity.shopId.trim();
  }
  if (isNonEmptyString(identity.accountId)) {
    normalized.accountId = identity.accountId.trim();
  }
  if (isNonEmptyString(identity.proxyId)) {
    normalized.proxyId = identity.proxyId.trim();
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function readMetadataIdentityValue(
  config: BrowserOSOpenClawEnvironmentConfig,
  key: keyof BrowserOSOpenClawEnvironmentIdentity,
): string | undefined {
  const directValue = config[key];
  if (directValue !== undefined) {
    return directValue;
  }

  const metadataValue = config.metadata?.[key];
  return isNonEmptyString(metadataValue) ? metadataValue.trim() : undefined;
}

function getEnvironmentIdentity(
  config: BrowserOSOpenClawEnvironmentConfig,
): BrowserOSOpenClawEnvironmentIdentity {
  const identity: BrowserOSOpenClawEnvironmentIdentity = {};
  const platform = readMetadataIdentityValue(config, 'platform');
  const shopId = readMetadataIdentityValue(config, 'shopId');
  const accountId = readMetadataIdentityValue(config, 'accountId');
  const proxyId = readMetadataIdentityValue(config, 'proxyId');

  if (platform !== undefined) {
    identity.platform = platform;
  }
  if (shopId !== undefined) {
    identity.shopId = shopId;
  }
  if (accountId !== undefined) {
    identity.accountId = accountId;
  }
  if (proxyId !== undefined) {
    identity.proxyId = proxyId;
  }

  return identity;
}

function identityMatches(
  config: BrowserOSOpenClawEnvironmentConfig,
  selector: BrowserOSOpenClawEnvironmentIdentity,
): boolean {
  const identity = getEnvironmentIdentity(config);

  return (
    (selector.shopId === undefined || identity.shopId === selector.shopId) &&
    (selector.platform === undefined || identity.platform === selector.platform) &&
    (selector.accountId === undefined || identity.accountId === selector.accountId) &&
    (selector.proxyId === undefined || identity.proxyId === selector.proxyId)
  );
}

function createIdentityDetails(
  identity: BrowserOSOpenClawEnvironmentIdentity | undefined,
): Record<string, unknown> {
  return identity === undefined ? {} : { identity };
}

export function parseBrowserOSOpenClawPluginConfig(
  input: unknown,
): BrowserOSOpenClawPluginConfigParseResult {
  const issues: BrowserOSOpenClawPluginConfigIssue[] = [];

  if (input === undefined) {
    return {
      ok: true,
      config: {},
      issues,
    };
  }

  if (!isRecord(input)) {
    return {
      ok: false,
      config: {},
      issues: [
        {
          path: BROWSEROS_OPENCLAW_CONFIG_PATH,
          message: 'must be an object',
        },
      ],
    };
  }

  const config: BrowserOSOpenClawPluginConfig = readStrictEnvironmentConfig(
    input,
    BROWSEROS_OPENCLAW_CONFIG_PATH,
    issues,
  );
  const defaultEnvId = readStrictEnvironmentId(
    input.defaultEnvId,
    BROWSEROS_OPENCLAW_DEFAULT_ENV_ID_CONFIG_PATH,
    issues,
  );
  const environments = readStrictEnvironments(input.environments, issues);

  if (defaultEnvId !== undefined) {
    config.defaultEnvId = defaultEnvId;
  }
  if (environments !== undefined) {
    config.environments = environments;
  }

  return {
    ok: issues.length === 0,
    config,
    issues,
  };
}

export function formatBrowserOSOpenClawPluginConfigIssues(
  issues: readonly BrowserOSOpenClawPluginConfigIssue[],
): string {
  return issues.map((issue) => `${issue.path} ${issue.message}`).join('; ');
}

export function resolveBrowserOSOpenClawPluginConfig(
  input: unknown,
): BrowserOSOpenClawPluginConfig {
  if (!isRecord(input)) {
    return {};
  }

  const config: BrowserOSOpenClawPluginConfig = readLenientEnvironmentConfig(input);
  const defaultEnvId = readLenientEnvironmentId(input.defaultEnvId);
  const environments = readLenientEnvironments(input.environments);

  if (defaultEnvId !== undefined) {
    config.defaultEnvId = defaultEnvId;
  }
  if (environments !== undefined) {
    config.environments = environments;
  }

  return config;
}

export function resolveBrowserOSOpenClawEnvironmentConfig(
  config: BrowserOSOpenClawPluginConfig,
  requestedEnvId?: string,
  requestedIdentity?: BrowserOSOpenClawEnvironmentIdentity,
): BrowserOSOpenClawEnvironmentConfigResolveResult {
  const rootConfig = getBrowserOSOpenClawRootEnvironmentConfig(config);
  const environments = config.environments ?? {};
  const availableEnvIds = Object.keys(environments);
  const identitySelector = normalizeIdentitySelector(requestedIdentity);
  let envId: string;
  let matchedBy: 'default' | 'envId' | 'identity' = 'default';

  try {
    if (requestedEnvId !== undefined) {
      envId = assertEnvironmentId(requestedEnvId);
      matchedBy = 'envId';
    } else if (identitySelector !== undefined) {
      const matches = availableEnvIds.filter((candidateEnvId) =>
        identityMatches(
          mergeEnvironmentConfigs(rootConfig, environments[candidateEnvId]),
          identitySelector,
        ),
      );

      if (matches.length === 1) {
        const match = matches[0];
        if (match === undefined) {
          throw new Error('Internal BrowserOS environment identity resolution failed');
        }

        envId = match;
        matchedBy = 'identity';
      } else if (
        matches.length === 0 &&
        availableEnvIds.length === 0 &&
        identityMatches(rootConfig, identitySelector)
      ) {
        envId = config.defaultEnvId ?? DEFAULT_BROWSEROS_OPENCLAW_ENV_ID;
        matchedBy = 'identity';
      } else {
        return {
          ok: false,
          error:
            matches.length > 1
              ? `BrowserOS identity selector matched multiple environments: ${matches.join(', ')}`
              : 'BrowserOS identity selector did not match any configured environment',
          details: {
            configPath: BROWSEROS_OPENCLAW_ENVIRONMENTS_CONFIG_PATH,
            availableEnvIds,
            ...createIdentityDetails(identitySelector),
          },
        };
      }
    } else {
      envId = config.defaultEnvId ?? DEFAULT_BROWSEROS_OPENCLAW_ENV_ID;
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      details: {
        configPath: BROWSEROS_OPENCLAW_ENVIRONMENTS_CONFIG_PATH,
        ...createIdentityDetails(identitySelector),
      },
    };
  }

  const environmentConfig = environments[envId];

  if (
    environmentConfig === undefined &&
    requestedEnvId !== undefined &&
    availableEnvIds.length > 0
  ) {
    return {
      ok: false,
      envId,
      error: `BrowserOS environment "${envId}" is not configured`,
      details: {
        envId,
        configPath: BROWSEROS_OPENCLAW_ENVIRONMENTS_CONFIG_PATH,
        availableEnvIds,
      },
    };
  }

  if (
    environmentConfig === undefined &&
    requestedEnvId === undefined &&
    availableEnvIds.length > 0 &&
    rootConfig.mcpUrl === undefined
  ) {
    return {
      ok: false,
      envId,
      error: `Default BrowserOS environment "${envId}" is not configured`,
      details: {
        envId,
        configPath: config.defaultEnvId
          ? BROWSEROS_OPENCLAW_DEFAULT_ENV_ID_CONFIG_PATH
          : BROWSEROS_OPENCLAW_ENVIRONMENTS_CONFIG_PATH,
        availableEnvIds,
      },
    };
  }

  const mergedConfig = mergeEnvironmentConfigs(rootConfig, environmentConfig);

  if (identitySelector !== undefined && !identityMatches(mergedConfig, identitySelector)) {
    return {
      ok: false,
      envId,
      error: `BrowserOS environment "${envId}" does not match the requested shop/account/proxy identity`,
      details: {
        envId,
        configPath:
          environmentConfig === undefined
            ? BROWSEROS_OPENCLAW_CONFIG_PATH
            : createEnvironmentPath(envId),
        expectedIdentity: identitySelector,
        actualIdentity: getEnvironmentIdentity(mergedConfig),
      },
    };
  }

  return {
    ok: true,
    envId,
    config: mergedConfig,
    configPath:
      environmentConfig === undefined
        ? BROWSEROS_OPENCLAW_CONFIG_PATH
        : createEnvironmentPath(envId),
    identity: getEnvironmentIdentity(mergedConfig),
    matchedBy,
  };
}
