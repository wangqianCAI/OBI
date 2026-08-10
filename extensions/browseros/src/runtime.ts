import { type SpawnOptions, type SpawnSyncReturns, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type { AnyAgentTool } from 'openclaw/plugin-sdk/plugin-entry';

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
  browserOSReadOnlyToolNames,
  browserOSToolNames,
  browserOSTools,
} from './browseros-tools.js';
import {
  BROWSEROS_OPENCLAW_CONFIG_PATH,
  BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
  BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
  BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME,
  BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME,
  BROWSEROS_OPENCLAW_GO_FORWARD_TOOL_NAME,
  BROWSEROS_OPENCLAW_MCP_URL_CONFIG_PATH,
  BROWSEROS_OPENCLAW_PLUGIN_ID,
  BROWSEROS_OPENCLAW_RELOAD_PAGE_TOOL_NAME,
  BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
  BROWSEROS_OPENCLAW_STATUS_TOOL_NAME,
  BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  BROWSEROS_OPENCLAW_TOOL_NAME,
  BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
  type BrowserOSOpenClawEnvironmentConfig,
  type BrowserOSOpenClawEnvironmentIdentity,
  type BrowserOSOpenClawLifecycleConfig,
  type BrowserOSOpenClawPageGraphEvidenceConfig,
  type BrowserOSOpenClawPluginConfig,
  browserOSOpenClawCoreNativeToolNames,
  browserOSOpenClawDerivedNavigationToolParameters,
  browserOSOpenClawDerivedToolNames,
  browserOSOpenClawGatewayToolParameters,
  browserOSOpenClawGetAttachmentPathsToolParameters,
  browserOSOpenClawGetPageContextToolParameters,
  browserOSOpenClawGetViewportToolParameters,
  browserOSOpenClawSetViewportToolParameters,
  browserOSOpenClawStatusToolParameters,
  browserOSOpenClawTakeStableScreenshotToolParameters,
  browserOSOpenClawTypeToolParameters,
  browserOSOpenClawWaitForPageIdleToolParameters,
  browserOSOpenClawWaitForStablePageToolParameters,
  browserOSOpenClawWaitToolParameters,
  createBrowserOSOpenClawNamespacedToolName,
  DEFAULT_BROWSEROS_OPENCLAW_ENV_ID,
  DEFAULT_BROWSEROS_OPENCLAW_TIMEOUT_MS,
  formatBrowserOSOpenClawPluginConfigIssues,
  getBrowserOSOpenClawRootEnvironmentConfig,
  getBrowserOSOpenClawDirectNativeToolParameters,
  getBrowserOSOpenClawNativeToolParameters,
  parseBrowserOSOpenClawPluginConfig,
  resolveBrowserOSOpenClawEnvironmentConfig,
} from './config.js';
import {
  type BrowserOSMcpCallResult,
  BrowserOSMcpClient,
  type BrowserOSMcpClientLike,
} from './mcp-client.js';

export type BrowserOSOpenClawMcpClientFactory = (
  serverUrl: string,
  config: BrowserOSOpenClawEnvironmentConfig,
) => BrowserOSMcpClientLike;

export type BrowserOSOpenClawLifecycleHealthResult = {
  ok: boolean;
  status?: number;
  error?: string;
};

export type BrowserOSOpenClawLifecycleHealthProbe = (
  healthUrl: string,
  config: BrowserOSOpenClawEnvironmentConfig,
) => Promise<BrowserOSOpenClawLifecycleHealthResult>;

export type BrowserOSOpenClawLifecycleStartParams = {
  envId: string;
  command: string;
  args: readonly string[];
  config: BrowserOSOpenClawEnvironmentConfig;
};

export type BrowserOSOpenClawLifecycleStartResult = {
  started: boolean;
  pid?: number;
};

export type BrowserOSOpenClawLifecycleStarter = (
  params: BrowserOSOpenClawLifecycleStartParams,
) => Promise<BrowserOSOpenClawLifecycleStartResult>;

export type BrowserOSOpenClawAuditRecord = BrowserOSOpenClawEnvironmentIdentity & {
  toolCallId: string;
  timestamp: string;
  status: 'ok' | 'failed';
  toolName: string;
  envId: string;
  matchedBy: 'default' | 'envId' | 'identity';
  configPath: string;
  mcpUrl?: string;
  error?: string;
  aclRuleId?: string;
};

export type BrowserOSOpenClawAuditSink = (
  record: BrowserOSOpenClawAuditRecord,
) => void | Promise<void>;

export type BrowserOSOpenClawPageGraphActivePageContext = {
  toolCallId: string;
  nativeToolName: string;
  capturedAt: string;
  result: BrowserOSMcpCallResult;
  pageId?: string;
  urlPath?: string;
};

export type BrowserOSOpenClawPageGraphEvidenceProviderParams = {
  toolCallId: string;
  nativeToolName: string;
  envId: string;
  args: Record<string, unknown>;
  config: BrowserOSOpenClawEnvironmentConfig;
  evidenceConfig: BrowserOSOpenClawPageGraphEvidenceConfig;
  result: BrowserOSMcpCallResult;
  audit: BrowserOSOpenClawAuditRecord;
  taskHint?: string;
  activePage?: BrowserOSOpenClawPageGraphActivePageContext;
};

export type BrowserOSOpenClawPageGraphEvidenceProvider = (
  params: BrowserOSOpenClawPageGraphEvidenceProviderParams,
) =>
  | Promise<Record<string, unknown> | null | undefined>
  | Record<string, unknown>
  | null
  | undefined;

export type BrowserOSOpenClawToolOptions = {
  config?: unknown;
  getConfig?: () => unknown;
  sessionKey?: string;
  logger?: LoggerLike;
  createMcpClient?: BrowserOSOpenClawMcpClientFactory;
  probeLifecycleHealth?: BrowserOSOpenClawLifecycleHealthProbe;
  startLifecycle?: BrowserOSOpenClawLifecycleStarter;
  auditSink?: BrowserOSOpenClawAuditSink;
  pageGraphEvidenceProvider?: BrowserOSOpenClawPageGraphEvidenceProvider;
  now?: () => Date;
  openClawHomeDir?: string;
  localEnvironmentStatePath?: string;
  openClawContext?: unknown;
};

type LoggerLike = {
  debug?(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
};

type NativeToolParams = {
  toolName: string;
  args: Record<string, unknown>;
  envId?: string;
  identity?: BrowserOSOpenClawEnvironmentIdentity;
  postActionContext?: PostActionContextOptions;
  shopConfirmationId?: string;
  contextEnvId?: boolean;
};

type ResolvedNativeToolParams = NativeToolParams & {
  envId: string;
  environmentConfig: BrowserOSOpenClawEnvironmentConfig;
  environmentConfigPath: string;
  lifecycle?: Record<string, unknown>;
};

type ParamResult =
  | {
      ok: true;
      value: NativeToolParams;
    }
  | {
      ok: false;
      error: string;
      toolName?: string;
      envId?: string;
    };
type ParamFailure = Extract<ParamResult, { ok: false }>;

function isParamFailure(value: unknown): value is ParamFailure {
  return isRecord(value) && value.ok === false && typeof value.error === 'string';
}

type DerivedToolParams = {
  args: Record<string, unknown>;
  envId?: string;
  identity?: BrowserOSOpenClawEnvironmentIdentity;
  postActionContext?: PostActionContextOptions;
};

type PostActionContextOptions = {
  expectedRoute?: ExpectedRouteOptions;
  includeSnapshot: boolean;
  maxSnapshotChars: number;
};

type ExpectedRouteOptions = {
  titleHint?: string;
  urlPattern?: string;
};

type GatewayDiscoveryState = {
  quickReferenceSeen: boolean;
  schemaToolNames: Set<string>;
};

type GatewayNativeCallRecord = {
  signature: string;
  toolName: string;
  status: 'ok' | 'failed';
  timestamp: string;
};

type ShopConfirmationRecord = {
  envId: string;
  confirmationId: string;
  confirmedAt: string;
  toolCallId: string;
};

type RouteGraphAssistState = {
  enabled: boolean;
  mode: 'observe-only';
  routeMapSelection?: 'deterministic' | 'local' | 'cloud';
  updatedAt?: string;
  enabledAt?: string;
  disabledAt?: string;
  skillId?: string;
  skillDir?: string;
  graphPath?: string;
};

type BrowserOSWorkflowState = {
  activeEnvironmentLocks: Map<string, string>;
  gatewayDiscovery: GatewayDiscoveryState;
  gatewayNativeCalls: GatewayNativeCallRecord[];
  gatewayNativeCallCount: number;
  pageGraphActivePages: Map<string, BrowserOSOpenClawPageGraphActivePageContext>;
  routeGraphAssist: RouteGraphAssistState;
  confirmedEnvironments: Map<string, ShopConfirmationRecord>;
  fallbackGuard?: BrowserOSFallbackGuard;
};

type BrowserOSSessionWorkflowState = BrowserOSWorkflowState & {
  sessionKey: string;
  updatedAtMs: number;
};

type BrowserOSLocalEnvironmentRecord = {
  envId: string;
  config: BrowserOSOpenClawEnvironmentConfig;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  deletedBy?: string;
  deleteReason?: string;
};

type BrowserOSLocalEnvironmentState = {
  version: 1;
  environments: Record<string, BrowserOSLocalEnvironmentRecord>;
};

type BrowserOSLocalEnvironmentPorts = {
  cdp: number;
  server: number;
  extension: number;
};

type BrowserOSEnvironmentAddParams = {
  envId: string;
  config: BrowserOSOpenClawEnvironmentConfig;
  ports: BrowserOSLocalEnvironmentPorts;
  enabled: boolean;
  upgradedExistingLocalEnvironment: boolean;
  loginUrl?: string;
  homeUrl?: string;
  proxy?: string;
};

type BrowserOSEnvironmentMutationContext = {
  state: BrowserOSLocalEnvironmentState;
  record: BrowserOSLocalEnvironmentRecord;
  statePath: string;
  staticConfig: BrowserOSOpenClawPluginConfig;
  resolvedConfig: BrowserOSOpenClawPluginConfig;
  configuredEnvironment: boolean;
};

type BrowserOSEnvironmentMutationContextResult =
  | {
      ok: true;
      value: BrowserOSEnvironmentMutationContext;
    }
  | {
      ok: false;
      error: string;
      toolName?: string;
      envId?: string;
      details?: Record<string, unknown>;
    };

type BrowserOSManagerLifecycleTemplate = {
  sourceEnvId: string;
  startCommand: string;
  managerScriptPath: string;
  statePath: string;
  lifecycle: BrowserOSOpenClawLifecycleConfig;
};

type BrowserOSManagerBackedEnvironment = {
  config: BrowserOSOpenClawEnvironmentConfig;
  ports: BrowserOSLocalEnvironmentPorts;
  manager: Record<string, unknown>;
};

type BrowserOSManagerBackedEnvironmentResult =
  | {
      ok: true;
      value?: BrowserOSManagerBackedEnvironment;
    }
  | {
      ok: false;
      error: string;
      toolName?: string;
      envId?: string;
      details?: Record<string, unknown>;
    };

type BrowserOSManagerConfigResult =
  | {
      ok: true;
      config: BrowserOSOpenClawPluginConfig;
      template: BrowserOSManagerLifecycleTemplate;
    }
  | {
      ok: false;
      error: string;
      template?: BrowserOSManagerLifecycleTemplate;
      details: Record<string, unknown>;
    };

type BrowserOSManagerRemoveShopResult =
  | {
      ok: true;
      template: BrowserOSManagerLifecycleTemplate;
      deletedPath?: string;
      deletedPaths?: string[];
      removedEnvIds?: string[];
      payload: Record<string, unknown>;
    }
  | {
      ok: false;
      error: string;
      toolName?: string;
      envId?: string;
      details?: Record<string, unknown>;
    };

type BrowserOSFallbackGuard = {
  envId: string;
  reason: string;
  toolCallId: string;
  recordedAt: string;
};

type DerivedParamResult =
  | {
      ok: true;
      value: DerivedToolParams;
    }
  | ParamFailure;

type WaitToolParams = DerivedToolParams & {
  page?: number;
  text?: string;
  regex?: RegExp;
  timeoutMs: number;
  intervalMs: number;
};

type WaitParamResult =
  | {
      ok: true;
      value: WaitToolParams;
    }
  | ParamFailure;

type StablePageToolParams = DerivedToolParams & {
  page?: number;
  timeoutMs: number;
  intervalMs: number;
  stableSamples: number;
};

type StablePageParamResult =
  | {
      ok: true;
      value: StablePageToolParams;
    }
  | ParamFailure;

type PageIdleReadyState = 'any' | 'interactive' | 'complete';

type PageIdleToolParams = DerivedToolParams & {
  page?: number;
  timeoutMs: number;
  intervalMs: number;
  idleMs: number;
  requiredReadyState: PageIdleReadyState;
  observeMutations: boolean;
  observeLongTasks: boolean;
};

type PageIdleParamResult =
  | {
      ok: true;
      value: PageIdleToolParams;
    }
  | ParamFailure;

type ScreenshotFormat = 'png' | 'jpeg' | 'webp';

type StableScreenshotToolParams = StablePageToolParams & {
  format: ScreenshotFormat;
  quality?: number;
  fullPage: boolean;
};

type StableScreenshotParamResult =
  | {
      ok: true;
      value: StableScreenshotToolParams;
    }
  | ParamFailure;

type TypeToolParams = DerivedToolParams & {
  page?: number;
  element: number;
  text: string;
  clear: boolean;
  submit: boolean;
  submitKey: string;
};

type ResolvedTypeToolParams = TypeToolParams & {
  page: number;
};

type TypeParamResult =
  | {
      ok: true;
      value: TypeToolParams;
    }
  | ParamFailure;

type GetViewportToolParams = DerivedToolParams & {
  page?: number;
};

type GetViewportParamResult =
  | {
      ok: true;
      value: GetViewportToolParams;
    }
  | ParamFailure;

type SetViewportToolParams = DerivedToolParams & {
  page?: number;
  width: number;
  height: number;
  devicePixelRatio?: number;
};

type SetViewportParamResult =
  | {
      ok: true;
      value: SetViewportToolParams;
    }
  | ParamFailure;

type PageContextToolParams = DerivedToolParams & {
  page?: number;
  includeSnapshot: boolean;
  maxSnapshotChars: number;
};

type PageContextParamResult =
  | {
      ok: true;
      value: PageContextToolParams;
    }
  | ParamFailure;

type ConfigResult =
  | {
      ok: true;
      value: BrowserOSOpenClawPluginConfig;
    }
  | {
      ok: false;
      error: string;
      details: Record<string, unknown>;
    };

type ToolExecutionContext = {
  options: BrowserOSOpenClawToolOptions;
  sessionKey?: string;
  workflowState: BrowserOSWorkflowState;
  logger: LoggerLike;
  createMcpClient: BrowserOSOpenClawMcpClientFactory;
  probeLifecycleHealth: BrowserOSOpenClawLifecycleHealthProbe;
  startLifecycle: BrowserOSOpenClawLifecycleStarter;
  now: () => Date;
  activeEnvironmentLocks: Map<string, string>;
  gatewayDiscovery: GatewayDiscoveryState;
  gatewayNativeCalls: GatewayNativeCallRecord[];
  gatewayNativeCallCount: number;
  pageGraphActivePages: Map<string, BrowserOSOpenClawPageGraphActivePageContext>;
  routeGraphAssist: RouteGraphAssistState;
  confirmedEnvironments: Map<string, ShopConfirmationRecord>;
  fallbackGuard?: BrowserOSFallbackGuard;
};

type ToolContentItem =
  | {
      type: 'text';
      text: string;
    }
  | {
      type: 'image';
      data: string;
      mimeType: string;
    };

type TextToolResult<TDetails> = {
  content: ToolContentItem[];
  details: TDetails;
};

type BrowserOSOpenClawEndpointEnsureResult =
  | {
      ok: true;
      mcpUrl: string;
      environmentConfig: BrowserOSOpenClawEnvironmentConfig;
      lifecycle: Record<string, unknown>;
    }
  | {
      ok: false;
      error: string;
      details: Record<string, unknown>;
      auditConfig: BrowserOSOpenClawEnvironmentConfig;
    };

const BROWSEROS_TOOL_NAME_SET = new Set<string>(browserOSToolNames);
const BROWSEROS_READONLY_TOOL_NAME_SET = new Set<string>(browserOSReadOnlyToolNames);
const BROWSEROS_SAVE_PDF_TOOL_NAME = 'save_pdf';
const BROWSEROS_SAVE_SCREENSHOT_TOOL_NAME = 'save_screenshot';
const DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_PROTOCOL = 'http';
const DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HOST = '127.0.0.1';
const DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_MCP_PATH = '/mcp';
const DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_PATH = '/health';
const DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_STARTUP_TIMEOUT_MS = 15_000;
const DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_CHECK_INTERVAL_MS = 250;
const DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_TIMEOUT_MS = 3_000;
const DEFAULT_BROWSEROS_OPENCLAW_LOCAL_ENVIRONMENT_BASE_SERVER_PORT = 9201;
const DEFAULT_BROWSEROS_OPENCLAW_MANAGER_STARTUP_TIMEOUT_MS = 65_000;
const DEFAULT_BROWSEROS_OPENCLAW_MANAGER_HEALTH_CHECK_INTERVAL_MS = 500;
const BROWSEROS_OPENCLAW_LOCAL_ENVIRONMENT_STATE_VERSION = 1;
const BROWSEROS_OPENCLAW_DEFAULT_LOCAL_ENVIRONMENT_ALLOWLIST = [
  BROWSEROS_LIST_PAGES_TOOL_NAME,
  BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  BROWSEROS_NEW_PAGE_TOOL_NAME,
  BROWSEROS_NAVIGATE_PAGE_TOOL_NAME,
  BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
  BROWSEROS_CLICK_TOOL_NAME,
  BROWSEROS_FILL_TOOL_NAME,
  BROWSEROS_FOCUS_TOOL_NAME,
  BROWSEROS_CLEAR_TOOL_NAME,
  BROWSEROS_PRESS_KEY_TOOL_NAME,
  BROWSEROS_SELECT_OPTION_TOOL_NAME,
  'scroll',
  BROWSEROS_UPLOAD_FILE_TOOL_NAME,
] as const satisfies readonly string[];
const BROWSEROS_OPENCLAW_DEFAULT_MANAGER_ENVIRONMENT_ALLOWLIST = [
  BROWSEROS_LIST_PAGES_TOOL_NAME,
  BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  BROWSEROS_NEW_PAGE_TOOL_NAME,
  BROWSEROS_NAVIGATE_PAGE_TOOL_NAME,
  'close_page',
  BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
  BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
  BROWSEROS_CLICK_TOOL_NAME,
  BROWSEROS_HOVER_TOOL_NAME,
  BROWSEROS_FOCUS_TOOL_NAME,
  BROWSEROS_CLEAR_TOOL_NAME,
  BROWSEROS_FILL_TOOL_NAME,
  BROWSEROS_PRESS_KEY_TOOL_NAME,
  BROWSEROS_SELECT_OPTION_TOOL_NAME,
  'scroll',
  BROWSEROS_UPLOAD_FILE_TOOL_NAME,
  BROWSEROS_DOWNLOAD_FILE_TOOL_NAME,
] as const satisfies readonly string[];
const DEFAULT_POST_ACTION_CONTEXT_MAX_SNAPSHOT_CHARS = 1_000;
const GATEWAY_NATIVE_REPEAT_LIMIT = 3;
const GATEWAY_NATIVE_RECENT_CALL_LIMIT = 40;
const GATEWAY_NATIVE_CALL_BUDGET = 80;
const BROWSEROS_SEARCH_DOM_TOOL_NAME = 'search_dom';
const BROWSEROS_UPLOAD_FILE_TARGET_GUIDANCE =
  'upload_file requires the backendNodeId of a real <input type="file">. Use selector like input[type=file] or pass result.backendNodeId from search_dom; do not pass search_dom nodeId or operate the OS file picker.';
const PAGE_GRAPH_EVIDENCE_NATIVE_TOOL_NAME_SET = new Set([
  BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  'take_enhanced_snapshot',
]);
const PAGE_GRAPH_ACTIVE_PAGE_MAX_AGE_MS = 5 * 60 * 1000;
const DEFAULT_ROUTE_GRAPH_SKILL_DIR = 'skills/pdd-shop';
const DEFAULT_ROUTE_GRAPH_PATH = `${DEFAULT_ROUTE_GRAPH_SKILL_DIR}/graphs/final-near-full/page-graph.json`;

const noopLogger: LoggerLike = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

function textResult<TDetails>(text: string, details: TDetails): TextToolResult<TDetails> {
  return contentResult(text, details);
}

function contentResult<TDetails>(
  text: string,
  details: TDetails,
  extraContent: ToolContentItem[] = [],
): TextToolResult<TDetails> {
  return {
    content: [
      {
        type: 'text',
        text,
      },
      ...extraContent,
    ],
    details,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readRuntimeConfig(config: unknown, pluginId: string): Record<string, unknown> | undefined {
  if (!isRecord(config)) {
    return undefined;
  }

  const plugins = config.plugins;
  if (!isRecord(plugins)) {
    return undefined;
  }

  const entries = plugins.entries;
  if (!isRecord(entries)) {
    return undefined;
  }

  const entry = entries[pluginId];
  if (!isRecord(entry) || !isRecord(entry.config)) {
    return undefined;
  }

  return entry.config;
}

export function resolveOpenClawRuntimePluginConfig(
  config: unknown,
  pluginId = BROWSEROS_OPENCLAW_PLUGIN_ID,
): Record<string, unknown> | undefined {
  return readRuntimeConfig(config, pluginId);
}

function resolveBrowserOSLocalEnvironmentStatePath(options: BrowserOSOpenClawToolOptions): string {
  if (
    typeof options.localEnvironmentStatePath === 'string' &&
    options.localEnvironmentStatePath.trim().length > 0
  ) {
    return path.resolve(options.localEnvironmentStatePath);
  }

  return path.join(resolveOpenClawHomeDir(options), 'browseros', 'shops.json');
}

function createEmptyLocalEnvironmentState(): BrowserOSLocalEnvironmentState {
  return {
    version: BROWSEROS_OPENCLAW_LOCAL_ENVIRONMENT_STATE_VERSION,
    environments: {},
  };
}

function readLocalEnvironmentState(
  options: BrowserOSOpenClawToolOptions,
): BrowserOSLocalEnvironmentState {
  const statePath = resolveBrowserOSLocalEnvironmentStatePath(options);
  let value: unknown;

  try {
    value = JSON.parse(readFileSync(statePath, 'utf8')) as unknown;
  } catch {
    return createEmptyLocalEnvironmentState();
  }

  if (!isRecord(value) || !isRecord(value.environments)) {
    return createEmptyLocalEnvironmentState();
  }

  const environments: Record<string, BrowserOSLocalEnvironmentRecord> = {};
  for (const [rawEnvId, rawRecord] of Object.entries(value.environments)) {
    if (!isRecord(rawRecord) || !isRecord(rawRecord.config)) {
      continue;
    }

    try {
      const envId = assertEnvironmentId(
        typeof rawRecord.envId === 'string' ? rawRecord.envId : rawEnvId,
      );
      environments[envId] = {
        envId,
        config: rawRecord.config as BrowserOSOpenClawEnvironmentConfig,
        createdAt:
          typeof rawRecord.createdAt === 'string' ? rawRecord.createdAt : new Date(0).toISOString(),
        updatedAt:
          typeof rawRecord.updatedAt === 'string' ? rawRecord.updatedAt : new Date(0).toISOString(),
        ...(typeof rawRecord.deletedAt === 'string' ? { deletedAt: rawRecord.deletedAt } : {}),
        ...(typeof rawRecord.deletedBy === 'string' ? { deletedBy: rawRecord.deletedBy } : {}),
        ...(typeof rawRecord.deleteReason === 'string'
          ? { deleteReason: rawRecord.deleteReason }
          : {}),
      };
    } catch {}
  }

  return {
    version: BROWSEROS_OPENCLAW_LOCAL_ENVIRONMENT_STATE_VERSION,
    environments,
  };
}

function writeLocalEnvironmentState(
  options: BrowserOSOpenClawToolOptions,
  state: BrowserOSLocalEnvironmentState,
): string {
  const statePath = resolveBrowserOSLocalEnvironmentStatePath(options);
  mkdirSync(path.dirname(statePath), { recursive: true });
  writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  return statePath;
}

function readRepairableLocalEnvironmentState(
  options: BrowserOSOpenClawToolOptions,
): BrowserOSLocalEnvironmentState {
  const state = readLocalEnvironmentState(options);
  const hadLegacyEntries = Object.keys(state.environments).length > 0;

  for (const record of Object.values(state.environments)) {
    if (!localEnvironmentNeedsManagerRepair(record)) {
      continue;
    }

    repairLocalEnvironmentManagerLifecycle(options, record);
  }

  if (hadLegacyEntries) {
    writeLocalEnvironmentState(options, createEmptyLocalEnvironmentState());
  }

  return createEmptyLocalEnvironmentState();
}

function mergeBrowserOSPluginConfig(
  base: BrowserOSOpenClawPluginConfig,
  persisted: BrowserOSLocalEnvironmentState,
): BrowserOSOpenClawPluginConfig {
  const deletedEnvIds = new Set(
    Object.entries(persisted.environments)
      .filter(
        ([envId, record]) =>
          record.deletedAt !== undefined &&
          isBrowserOSShopManagerEnvironment(base.environments?.[envId]),
      )
      .map(([envId]) => envId),
  );
  const persistedEnvironments = Object.fromEntries(
    Object.entries(persisted.environments)
      .filter(([, record]) => record.deletedAt === undefined)
      .filter(
        ([envId, record]) =>
          !isBrowserOSShopManagerEnvironment(record.config) ||
          (record.config.enabled === false && base.environments?.[envId] !== undefined),
      )
      .filter(
        ([envId]) =>
          base.environments?.[envId] === undefined ||
          isBrowserOSShopManagerEnvironment(base.environments[envId]),
      )
      .map(([envId, record]) => [envId, record.config]),
  );

  if (Object.keys(persistedEnvironments).length === 0 && deletedEnvIds.size === 0) {
    return base;
  }

  const baseEnvironments = Object.fromEntries(
    Object.entries(base.environments ?? {}).filter(([envId]) => !deletedEnvIds.has(envId)),
  );
  const requestedDefaultEnvId =
    base.defaultEnvId !== undefined && deletedEnvIds.has(base.defaultEnvId)
      ? Object.keys({
          ...baseEnvironments,
          ...persistedEnvironments,
        }).at(0)
      : base.defaultEnvId;
  const { defaultEnvId: _defaultEnvId, environments: _environments, ...restBase } = base;
  const environments = {
    ...baseEnvironments,
    ...persistedEnvironments,
  };
  const firstEnvId = Object.keys(environments).at(0);
  const defaultEnvId =
    requestedDefaultEnvId !== undefined && environments[requestedDefaultEnvId] !== undefined
      ? requestedDefaultEnvId
      : firstEnvId;

  return {
    ...restBase,
    ...(defaultEnvId === undefined ? {} : { defaultEnvId }),
    environments,
  };
}

function normalizeComparablePath(value: string): string {
  return path.resolve(value).toLowerCase();
}

function getEnvironmentInstanceBindings(
  config: BrowserOSOpenClawEnvironmentConfig,
): Array<{ key: string; value: string }> {
  const bindings: Array<{ key: string; value: string }> = [];
  if (config.profileDir !== undefined) {
    bindings.push({ key: 'profileDir', value: normalizeComparablePath(config.profileDir) });
  }

  const ports = readEnvironmentPorts(config);
  if (ports !== undefined) {
    bindings.push({ key: 'cdpPort', value: String(ports.cdp) });
    bindings.push({ key: 'serverPort', value: String(ports.server) });
    bindings.push({ key: 'extensionPort', value: String(ports.extension) });
  }

  return bindings;
}

function validateOneBrowserOSInstancePerEnvironment(
  config: BrowserOSOpenClawPluginConfig,
): ConfigResult | undefined {
  const seen = new Map<string, { envId: string; key: string; value: string }>();
  for (const [envId, environmentConfig] of Object.entries(config.environments ?? {})) {
    for (const binding of getEnvironmentInstanceBindings(environmentConfig)) {
      const bindingKey = `${binding.key}:${binding.value}`;
      const previous = seen.get(bindingKey);
      if (previous !== undefined && previous.envId !== envId) {
        return {
          ok: false,
          error: `BrowserOS environments "${previous.envId}" and "${envId}" share the same ${binding.key}; each shop must use its own BrowserOS browser instance.`,
          details: {
            configPath: BROWSEROS_OPENCLAW_CONFIG_PATH,
            conflict: {
              key: binding.key,
              value: binding.value,
              envIds: [previous.envId, envId],
            },
          },
        };
      }

      seen.set(bindingKey, { envId, ...binding });
    }
  }

  return undefined;
}

function getConfiguredEnvironmentServerPorts(config: BrowserOSOpenClawPluginConfig): Set<number> {
  const ports = new Set<number>();
  const configs = [config, ...Object.values(config.environments ?? {})];

  for (const environmentConfig of configs) {
    const lifecyclePort = environmentConfig.lifecycle?.serverPort;
    if (typeof lifecyclePort === 'number' && Number.isInteger(lifecyclePort)) {
      ports.add(lifecyclePort);
    }

    const mcpUrl = environmentConfig.mcpUrl;
    if (typeof mcpUrl === 'string') {
      try {
        const port = Number(new URL(mcpUrl).port);
        if (Number.isInteger(port) && port >= 1 && port <= 65535) {
          ports.add(port);
        }
      } catch {
        // Strict config parsing reports invalid URLs elsewhere.
      }
    }
  }

  return ports;
}

function getConfiguredEnvironmentPorts(config: BrowserOSOpenClawPluginConfig): Set<number> {
  const ports = getConfiguredEnvironmentServerPorts(config);
  const configs = [config, ...Object.values(config.environments ?? {})];

  for (const environmentConfig of configs) {
    const metadata = environmentConfig.metadata;
    if (!isRecord(metadata)) {
      continue;
    }

    for (const key of ['cdpPort', 'extensionPort'] as const) {
      const port = metadata[key];
      if (typeof port === 'number' && Number.isInteger(port)) {
        ports.add(port);
      }
    }
  }

  return ports;
}

function readEnvironmentPorts(
  config: BrowserOSOpenClawEnvironmentConfig | undefined,
): BrowserOSLocalEnvironmentPorts | undefined {
  const serverPort = readPortLike(config?.lifecycle?.serverPort);
  if (serverPort === undefined) {
    return undefined;
  }

  const metadata = isRecord(config?.metadata) ? config.metadata : {};
  return {
    cdp: readPortLike(metadata.cdpPort) ?? serverPort - 99,
    server: serverPort,
    extension: readPortLike(metadata.extensionPort) ?? serverPort + 100,
  };
}

function allocateBrowserOSLocalEnvironmentPorts(
  config: BrowserOSOpenClawPluginConfig,
  requestedPort?: number,
): BrowserOSLocalEnvironmentPorts {
  const usedPorts = getConfiguredEnvironmentPorts(config);
  if (requestedPort !== undefined) {
    if (usedPorts.has(requestedPort)) {
      throw new Error(`BrowserOS server port ${requestedPort} is already configured`);
    }
    const candidatePorts = {
      cdp: requestedPort - 99,
      server: requestedPort,
      extension: requestedPort + 100,
    };
    if (
      candidatePorts.cdp < 1 ||
      candidatePorts.extension > 65535 ||
      usedPorts.has(candidatePorts.cdp) ||
      usedPorts.has(candidatePorts.extension)
    ) {
      throw new Error(`BrowserOS port triplet around ${requestedPort} is already configured`);
    }
    return {
      ...candidatePorts,
    };
  }

  for (let offset = 0; offset < 500; offset += 1) {
    const candidate = {
      cdp: DEFAULT_BROWSEROS_OPENCLAW_LOCAL_ENVIRONMENT_BASE_SERVER_PORT - 99 + offset,
      server: DEFAULT_BROWSEROS_OPENCLAW_LOCAL_ENVIRONMENT_BASE_SERVER_PORT + offset,
      extension: DEFAULT_BROWSEROS_OPENCLAW_LOCAL_ENVIRONMENT_BASE_SERVER_PORT + 100 + offset,
    };
    if (
      !usedPorts.has(candidate.cdp) &&
      !usedPorts.has(candidate.server) &&
      !usedPorts.has(candidate.extension)
    ) {
      return candidate;
    }
  }

  throw new Error('Could not allocate a free BrowserOS port triplet for the new shop');
}

function readOptionalPortParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535) {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be an integer between 1 and 65535`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function readOptionalHttpUrlParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | string | undefined {
  const text = readOptionalStringParam(value, key, openClawToolName);
  if (text === undefined || isParamFailure(text)) {
    return text;
  }

  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new TypeError();
    }
    return url.toString();
  } catch {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be an http(s) URL`,
      toolName: openClawToolName,
    };
  }
}

function resolveLocalEnvironmentRootDir(
  options: BrowserOSOpenClawToolOptions,
  envId: string,
): string {
  return path.join(resolveOpenClawHomeDir(options), 'browseros', 'shops', envId);
}

function resolveLocalEnvironmentShopsRootDir(options: BrowserOSOpenClawToolOptions): string {
  return path.join(resolveOpenClawHomeDir(options), 'browseros', 'shops');
}

function assertLocalEnvironmentRootIsManaged(
  options: BrowserOSOpenClawToolOptions,
  envId: string,
): string {
  const shopsRoot = path.resolve(resolveLocalEnvironmentShopsRootDir(options));
  const shopRoot = path.resolve(resolveLocalEnvironmentRootDir(options, envId));
  const relativePath = path.relative(shopsRoot, shopRoot);

  if (relativePath.length === 0 || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`Refusing to delete unmanaged BrowserOS environment path: ${shopRoot}`);
  }

  return shopRoot;
}

function createBrowserOSLocalEnvironmentConfig(params: {
  options: BrowserOSOpenClawToolOptions;
  baseConfig: BrowserOSOpenClawPluginConfig;
  envId: string;
  ports: BrowserOSLocalEnvironmentPorts;
  enabled: boolean;
  loginUrl?: string;
  homeUrl?: string;
  proxy?: string;
}): BrowserOSOpenClawEnvironmentConfig {
  const shopRoot = resolveLocalEnvironmentRootDir(params.options, params.envId);
  const baseLifecycle = params.baseConfig.lifecycle;
  const inheritedLifecycle =
    baseLifecycle === undefined
      ? {}
      : {
          ...(baseLifecycle.protocol === undefined ? {} : { protocol: baseLifecycle.protocol }),
          ...(baseLifecycle.host === undefined ? {} : { host: baseLifecycle.host }),
          ...(baseLifecycle.mcpPath === undefined ? {} : { mcpPath: baseLifecycle.mcpPath }),
          ...(baseLifecycle.healthPath === undefined
            ? {}
            : { healthPath: baseLifecycle.healthPath }),
          ...(baseLifecycle.startCommand === undefined
            ? {}
            : { startCommand: baseLifecycle.startCommand }),
          ...(baseLifecycle.startArgs === undefined
            ? {}
            : { startArgs: [...baseLifecycle.startArgs] }),
          ...(baseLifecycle.workingDir === undefined
            ? {}
            : { workingDir: baseLifecycle.workingDir }),
          ...(baseLifecycle.env === undefined ? {} : { env: { ...baseLifecycle.env } }),
          ...(baseLifecycle.startupTimeoutMs === undefined
            ? {}
            : { startupTimeoutMs: baseLifecycle.startupTimeoutMs }),
          ...(baseLifecycle.healthCheckIntervalMs === undefined
            ? {}
            : { healthCheckIntervalMs: baseLifecycle.healthCheckIntervalMs }),
        };
  const loginStatus = params.loginUrl === undefined ? 'login-setup-required' : 'login-required';
  const timestamp = params.options.now?.().toISOString() ?? new Date().toISOString();

  return {
    enabled: params.enabled,
    profileDir: path.join(shopRoot, 'profile'),
    downloadsDir: path.join(shopRoot, 'downloads'),
    uploadsDir: path.join(shopRoot, 'uploads'),
    ...(params.proxy === undefined ? {} : { proxy: params.proxy }),
    ...(params.loginUrl === undefined ? {} : { loginUrl: params.loginUrl }),
    ...(params.homeUrl === undefined ? {} : { homeUrl: params.homeUrl }),
    loginState: {
      status: loginStatus,
      updatedAt: timestamp,
      requiredAction: params.loginUrl === undefined ? 'configure-login-url' : 'open-login',
    },
    allowlist: [...BROWSEROS_OPENCLAW_DEFAULT_LOCAL_ENVIRONMENT_ALLOWLIST],
    lifecycle: {
      ...inheritedLifecycle,
      enabled: baseLifecycle?.enabled ?? true,
      serverPort: params.ports.server,
      mcpPath: baseLifecycle?.mcpPath ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_MCP_PATH,
      healthPath: baseLifecycle?.healthPath ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_PATH,
      startupTimeoutMs:
        baseLifecycle?.startupTimeoutMs ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_STARTUP_TIMEOUT_MS,
      healthCheckIntervalMs:
        baseLifecycle?.healthCheckIntervalMs ??
        DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_CHECK_INTERVAL_MS,
    },
    metadata: {
      managedBy: 'browseros-extension',
      source: 'environment-add',
      localStatePath: resolveBrowserOSLocalEnvironmentStatePath(params.options),
      shopRoot,
      cdpPort: params.ports.cdp,
      serverPort: params.ports.server,
      extensionPort: params.ports.extension,
    },
  };
}

function readNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function readPortLike(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 65535
    ? value
    : undefined;
}

function getBrowserOSManagerStatePath(
  startArgs: readonly string[] | undefined,
  config: BrowserOSOpenClawEnvironmentConfig,
): string | undefined {
  const stateArgIndex = startArgs?.indexOf('--state') ?? -1;
  const statePathFromArgs =
    stateArgIndex >= 0 && startArgs !== undefined
      ? readNonEmptyString(startArgs[stateArgIndex + 1])
      : undefined;
  const statePathFromMetadata = readNonEmptyString(config.metadata?.managerStatePath);

  return statePathFromArgs ?? statePathFromMetadata;
}

function isBrowserOSManagerScriptPath(value: string): boolean {
  return path.basename(value).toLowerCase() === 'browseros-shop-manager.mjs';
}

export function resolveBrowserOSOpenClawExtensionRootDirFromModuleDir(moduleDir: string): string {
  if (existsSync(path.join(moduleDir, 'bin', 'browseros-shop-manager.mjs'))) {
    return moduleDir;
  }

  const parentDir = path.resolve(moduleDir, '..');
  if (existsSync(path.join(parentDir, 'bin', 'browseros-shop-manager.mjs'))) {
    return parentDir;
  }

  return parentDir;
}

function resolveBrowserOSOpenClawExtensionRootDir(): string {
  return resolveBrowserOSOpenClawExtensionRootDirFromModuleDir(
    path.dirname(fileURLToPath(import.meta.url)),
  );
}

function resolveBrowserOSBundledManagerScriptPath(): string {
  return path.join(resolveBrowserOSOpenClawExtensionRootDir(), 'bin', 'browseros-shop-manager.mjs');
}

function resolveBrowserOSBundledManagerStatePath(options: BrowserOSOpenClawToolOptions): string {
  return path.join(resolveOpenClawHomeDir(options), 'browseros-shop-manager', 'state.json');
}

function createBundledBrowserOSManagerLifecycleTemplate(
  options: BrowserOSOpenClawToolOptions,
): BrowserOSManagerLifecycleTemplate | undefined {
  const managerScriptPath = resolveBrowserOSBundledManagerScriptPath();
  try {
    if (!isBrowserOSManagerScriptPath(managerScriptPath)) {
      return undefined;
    }
  } catch {
    return undefined;
  }

  const extensionRoot = resolveBrowserOSOpenClawExtensionRootDir();
  return {
    sourceEnvId: '<bundled>',
    startCommand: process.execPath,
    managerScriptPath,
    statePath: resolveBrowserOSBundledManagerStatePath(options),
    lifecycle: {
      enabled: true,
      mcpPath: DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_MCP_PATH,
      healthPath: DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_PATH,
      workingDir: extensionRoot,
      startupTimeoutMs: DEFAULT_BROWSEROS_OPENCLAW_MANAGER_STARTUP_TIMEOUT_MS,
      healthCheckIntervalMs: DEFAULT_BROWSEROS_OPENCLAW_MANAGER_HEALTH_CHECK_INTERVAL_MS,
    },
  };
}

function localEnvironmentNeedsManagerRepair(record: BrowserOSLocalEnvironmentRecord): boolean {
  return (
    record.deletedAt === undefined &&
    record.config.enabled !== false &&
    record.config.lifecycle?.serverPort !== undefined &&
    record.config.lifecycle.startCommand === undefined
  );
}

function isBrowserOSShopManagerEnvironment(
  config: BrowserOSOpenClawEnvironmentConfig | undefined,
): config is BrowserOSOpenClawEnvironmentConfig {
  return config?.metadata?.managedBy === 'browseros-shop-manager';
}

function createEnvironmentAddParamsFromLocalRecord(
  record: BrowserOSLocalEnvironmentRecord,
): BrowserOSEnvironmentAddParams | undefined {
  const ports = readEnvironmentPorts(record.config);
  if (ports === undefined) {
    return undefined;
  }

  return {
    envId: record.envId,
    config: record.config,
    ports,
    enabled: record.config.enabled ?? true,
    upgradedExistingLocalEnvironment: true,
    ...(record.config.loginUrl === undefined ? {} : { loginUrl: record.config.loginUrl }),
    ...(record.config.homeUrl === undefined ? {} : { homeUrl: record.config.homeUrl }),
    ...(record.config.proxy === undefined ? {} : { proxy: record.config.proxy }),
  };
}

function repairLocalEnvironmentManagerLifecycle(
  options: BrowserOSOpenClawToolOptions,
  record: BrowserOSLocalEnvironmentRecord,
): BrowserOSManagerBackedEnvironment | undefined {
  const template = createBundledBrowserOSManagerLifecycleTemplate(options);
  const addParams = createEnvironmentAddParamsFromLocalRecord(record);
  if (template === undefined || addParams === undefined) {
    return undefined;
  }

  const addShopArgs = createBrowserOSManagerAddShopArgs(template, addParams);
  const result = spawnSync(template.startCommand, addShopArgs, {
    cwd: template.lifecycle.workingDir,
    env: {
      ...process.env,
      ...(template.lifecycle.env ?? {}),
    },
    encoding: 'utf8',
    windowsHide: true,
    timeout: template.lifecycle.startupTimeoutMs ?? 30_000,
  });
  if (result.error !== undefined || result.status !== 0) {
    return undefined;
  }

  try {
    const payload = JSON.parse(result.stdout.trim()) as unknown;
    if (!isRecord(payload) || !isRecord(payload.shop)) {
      return undefined;
    }

    return createBrowserOSManagerBackedEnvironmentConfig({
      options,
      template,
      addParams,
      shop: payload.shop,
    });
  } catch {
    return undefined;
  }
}

function findBrowserOSManagerLifecycleTemplate(
  config: BrowserOSOpenClawPluginConfig,
): BrowserOSManagerLifecycleTemplate | undefined {
  const candidates: Array<[string, BrowserOSOpenClawEnvironmentConfig]> = [
    ['<root>', config],
    ...Object.entries(config.environments ?? {}),
  ];

  for (const [sourceEnvId, environmentConfig] of candidates) {
    const lifecycle = environmentConfig.lifecycle;
    if (lifecycle === undefined) {
      continue;
    }

    const startCommand = readNonEmptyString(lifecycle.startCommand);
    const startArgs = lifecycle.startArgs;
    if (startCommand === undefined || !Array.isArray(startArgs)) {
      continue;
    }

    const managerScriptPath = startArgs.find(isBrowserOSManagerScriptPath);
    const statePath = getBrowserOSManagerStatePath(startArgs, environmentConfig);
    if (managerScriptPath === undefined || statePath === undefined) {
      continue;
    }

    if (
      environmentConfig.metadata?.managedBy !== 'browseros-shop-manager' &&
      !startArgs.includes('start')
    ) {
      continue;
    }

    return {
      sourceEnvId,
      startCommand,
      managerScriptPath,
      statePath,
      lifecycle,
    };
  }

  return undefined;
}

function appendOptionalCliArg(args: string[], key: string, value: unknown): void {
  const text = readNonEmptyString(value);
  if (text === undefined) {
    return;
  }

  args.push(key, text);
}

function createBrowserOSManagerAddShopArgs(
  template: BrowserOSManagerLifecycleTemplate,
  addParams: BrowserOSEnvironmentAddParams,
): string[] {
  const args = [
    template.managerScriptPath,
    'add-shop',
    addParams.envId,
    '--state',
    template.statePath,
    '--json',
    '--cdp-port',
    String(addParams.ports.cdp),
    '--server-port',
    String(addParams.ports.server),
    '--extension-port',
    String(addParams.ports.extension),
  ];

  appendOptionalCliArg(args, '--login-url', addParams.loginUrl ?? addParams.config.loginUrl);
  appendOptionalCliArg(args, '--home-url', addParams.homeUrl ?? addParams.config.homeUrl);
  appendOptionalCliArg(args, '--proxy', addParams.proxy ?? addParams.config.proxy);

  if (addParams.enabled === false) {
    args.push('--enabled', 'false');
  }

  return args;
}

function createBrowserOSManagerRemoveShopArgs(
  template: BrowserOSManagerLifecycleTemplate,
  envId: string,
  deleteFiles: boolean,
): string[] {
  const args = [
    template.managerScriptPath,
    'remove-shop',
    envId,
    '--state',
    template.statePath,
    '--json',
  ];

  args.push('--delete-files');

  return args;
}

function readBrowserOSManagerState(statePath: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(readFileSync(statePath, 'utf8')) as unknown;
    if (!isRecord(value)) {
      return undefined;
    }

    const cleaned = cleanupBrowserOSManagerState(value);
    if (cleaned.changed) {
      writeFileSync(statePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    }

    return value;
  } catch {
    return undefined;
  }
}

const BROWSEROS_RESERVED_MANAGER_ENV_IDS = new Set([
  DEFAULT_BROWSEROS_OPENCLAW_ENV_ID,
  'default-browser',
]);

function getBrowserOSManagerShopInstanceKeys(shop: Record<string, unknown>): string[] {
  const keys: string[] = [];
  const ports = normalizeBrowserOSManagerShopPorts(shop);
  if (ports !== undefined) {
    const metadata = isRecord(shop.metadata) ? shop.metadata : {};
    const oauthCallback = readPortLike(
      isRecord(shop.ports) ? shop.ports.oauthCallback : metadata.oauthCallbackPort,
    );
    keys.push(
      `ports:${ports.cdp}:${ports.server}:${ports.extension}:${
        oauthCallback === undefined ? '' : oauthCallback
      }`,
    );
  }

  const paths = isRecord(shop.paths) ? shop.paths : {};
  const shopRoot = readNonEmptyString(paths.shopRoot);
  if (shopRoot !== undefined) {
    keys.push(`shopRoot:${normalizeComparablePath(shopRoot)}`);
  }

  const profileDir = readNonEmptyString(paths.profileDir);
  if (profileDir !== undefined) {
    keys.push(`profileDir:${normalizeComparablePath(profileDir)}`);
  }

  return keys;
}

function scoreBrowserOSManagerStateShop(envId: string, shop: Record<string, unknown>): number {
  let score = 0;
  if (BROWSEROS_RESERVED_MANAGER_ENV_IDS.has(envId)) {
    score -= 10_000;
  }
  if (!/^shop[._-]/u.test(envId)) {
    score += 100;
  }
  if (readNonEmptyString(shop.loginUrl) !== undefined || readNonEmptyString(shop.homeUrl) !== undefined) {
    score += 50;
  }
  if (envId.includes('-')) {
    score += 10;
  }
  if (readNonEmptyString(shop.name) === envId) {
    score += 2;
  }

  return score - envId.length / 100;
}

function cleanupBrowserOSManagerState(state: Record<string, unknown>): { changed: boolean } {
  if (!isRecord(state.shops)) {
    state.shops = {};
    return { changed: true };
  }

  const shops = state.shops as Record<string, unknown>;
  const entries: Array<{ stateEnvId: string; envId: string; shop: Record<string, unknown> }> = [];
  const removeEnvIds = new Set<string>();
  for (const [stateEnvId, rawShop] of Object.entries(shops)) {
    if (!isRecord(rawShop)) {
      removeEnvIds.add(stateEnvId);
      continue;
    }

    const envId = normalizeEnvId(readNonEmptyString(rawShop.envId) ?? stateEnvId);
    if (envId === undefined || isParamFailure(envId)) {
      removeEnvIds.add(stateEnvId);
      continue;
    }

    entries.push({ stateEnvId, envId, shop: rawShop });
    if (BROWSEROS_RESERVED_MANAGER_ENV_IDS.has(envId)) {
      removeEnvIds.add(stateEnvId);
    }
  }

  const keyToEntries = new Map<
    string,
    Array<{ stateEnvId: string; envId: string; shop: Record<string, unknown> }>
  >();
  for (const entry of entries) {
    for (const key of getBrowserOSManagerShopInstanceKeys(entry.shop)) {
      const group = keyToEntries.get(key) ?? [];
      group.push(entry);
      keyToEntries.set(key, group);
    }
  }

  for (const group of keyToEntries.values()) {
    const uniqueByEnvId = new Map(group.map((entry) => [entry.envId, entry]));
    if (uniqueByEnvId.size <= 1) {
      continue;
    }

    const canonical = [...uniqueByEnvId.values()].sort(
      (left, right) =>
        scoreBrowserOSManagerStateShop(right.envId, right.shop) -
          scoreBrowserOSManagerStateShop(left.envId, left.shop) ||
        left.envId.localeCompare(right.envId),
    )[0];
    if (canonical === undefined) {
      continue;
    }

    for (const entry of group) {
      if (entry.envId !== canonical.envId) {
        removeEnvIds.add(entry.stateEnvId);
      }
    }
  }

  for (const envId of removeEnvIds) {
    delete shops[envId];
  }

  if (removeEnvIds.size > 0) {
    state.updatedAt = new Date().toISOString();
  }

  return { changed: removeEnvIds.size > 0 };
}

function normalizeBrowserOSManagerShopPorts(
  shop: Record<string, unknown>,
): BrowserOSLocalEnvironmentPorts | undefined {
  const ports = isRecord(shop.ports) ? shop.ports : {};
  const server = readPortLike(ports.server);
  if (server === undefined) {
    return undefined;
  }

  return {
    cdp: readPortLike(ports.cdp) ?? server - 99,
    server,
    extension: readPortLike(ports.extension) ?? server + 100,
  };
}

function getBrowserOSManagerShopPaths(
  state: Record<string, unknown>,
  shop: Record<string, unknown>,
  envId: string,
): Record<string, unknown> {
  if (isRecord(shop.paths)) {
    return shop.paths;
  }

  const rootDir =
    readNonEmptyString(state.rootDir) ?? path.dirname(readNonEmptyString(state.statePath) ?? '');
  const shopRoot = path.join(rootDir, 'shops', envId);
  return {
    shopRoot,
    profileDir: path.join(shopRoot, 'profile'),
    downloadsDir: path.join(shopRoot, 'downloads'),
    uploadsDir: path.join(shopRoot, 'uploads'),
  };
}

function createBrowserOSManagerConfigFromState(
  state: Record<string, unknown>,
  template: BrowserOSManagerLifecycleTemplate,
): BrowserOSOpenClawPluginConfig {
  const shops = isRecord(state.shops) ? state.shops : {};
  const environments: Record<string, BrowserOSOpenClawEnvironmentConfig> = {};

  for (const [rawEnvId, rawShop] of Object.entries(shops)) {
    if (!isRecord(rawShop) || rawShop.enabled === false) {
      continue;
    }

    let envId: string;
    try {
      envId = assertEnvironmentId(readNonEmptyString(rawShop.envId) ?? rawEnvId);
    } catch {
      continue;
    }

    const ports = normalizeBrowserOSManagerShopPorts(rawShop);
    if (ports === undefined) {
      continue;
    }

    const paths = getBrowserOSManagerShopPaths(state, rawShop, envId);
    const profileDir = readNonEmptyString(paths.profileDir);
    const downloadsDir = readNonEmptyString(paths.downloadsDir);
    const uploadsDir = readNonEmptyString(paths.uploadsDir);
    const shopRoot =
      readNonEmptyString(paths.shopRoot) ??
      (profileDir === undefined ? undefined : path.dirname(profileDir));
    const loginUrl = readNonEmptyString(rawShop.loginUrl);
    const homeUrl = readNonEmptyString(rawShop.homeUrl);
    const loggedInUrlPattern = readNonEmptyString(rawShop.loggedInUrlPattern);
    const loggedInTitlePattern = readNonEmptyString(rawShop.loggedInTitlePattern);
    const loggedInSelector = readNonEmptyString(rawShop.loggedInSelector);
    const loginState = isRecord(rawShop.loginState) ? rawShop.loginState : undefined;
    const proxy = readNonEmptyString(rawShop.proxy);

    environments[envId] = {
      enabled: true,
      ...(profileDir === undefined ? {} : { profileDir }),
      ...(downloadsDir === undefined ? {} : { downloadsDir }),
      ...(uploadsDir === undefined ? {} : { uploadsDir }),
      ...(proxy === undefined ? {} : { proxy }),
      ...(loginUrl === undefined ? {} : { loginUrl }),
      ...(homeUrl === undefined ? {} : { homeUrl }),
      ...(loggedInUrlPattern === undefined ? {} : { loggedInUrlPattern }),
      ...(loggedInTitlePattern === undefined ? {} : { loggedInTitlePattern }),
      ...(loggedInSelector === undefined ? {} : { loggedInSelector }),
      ...(loginState === undefined ? {} : { loginState }),
      lifecycle: {
        ...(template.lifecycle.protocol === undefined ? {} : { protocol: template.lifecycle.protocol }),
        ...(template.lifecycle.host === undefined ? {} : { host: template.lifecycle.host }),
        enabled: template.lifecycle.enabled ?? true,
        serverPort: ports.server,
        mcpPath: template.lifecycle.mcpPath ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_MCP_PATH,
        healthPath:
          template.lifecycle.healthPath ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_PATH,
        startCommand: template.startCommand,
        startArgs: [template.managerScriptPath, 'start', envId, '--state', template.statePath, '--json'],
        ...(template.lifecycle.workingDir === undefined
          ? {}
          : { workingDir: template.lifecycle.workingDir }),
        ...(template.lifecycle.env === undefined ? {} : { env: { ...template.lifecycle.env } }),
        startupTimeoutMs:
          template.lifecycle.startupTimeoutMs ??
          DEFAULT_BROWSEROS_OPENCLAW_MANAGER_STARTUP_TIMEOUT_MS,
        healthCheckIntervalMs:
          template.lifecycle.healthCheckIntervalMs ??
          DEFAULT_BROWSEROS_OPENCLAW_MANAGER_HEALTH_CHECK_INTERVAL_MS,
      },
      allowlist: [...BROWSEROS_OPENCLAW_DEFAULT_MANAGER_ENVIRONMENT_ALLOWLIST],
      metadata: {
        managedBy: 'browseros-shop-manager',
        managerStatePath: template.statePath,
        managerTemplateEnvId: template.sourceEnvId,
        ...(shopRoot === undefined ? {} : { shopRoot }),
        ...(loginUrl === undefined ? {} : { loginUrl }),
        ...(homeUrl === undefined ? {} : { homeUrl }),
        ...(loggedInUrlPattern === undefined ? {} : { loggedInUrlPattern }),
        ...(loggedInTitlePattern === undefined ? {} : { loggedInTitlePattern }),
        ...(loggedInSelector === undefined ? {} : { loggedInSelector }),
        ...(loginState === undefined ? {} : { loginState }),
        cdpPort: ports.cdp,
        serverPort: ports.server,
        extensionPort: ports.extension,
      },
    };
  }

  return {
    timeoutMs: 65_000,
    environments,
  };
}

function spawnBrowserOSManager(
  template: BrowserOSManagerLifecycleTemplate,
  args: readonly string[],
): SpawnSyncReturns<string> {
  return spawnSync(template.startCommand, [...args], {
    cwd: template.lifecycle.workingDir,
    env: {
      ...process.env,
      ...(template.lifecycle.env ?? {}),
    },
    encoding: 'utf8',
    windowsHide: true,
    timeout: template.lifecycle.startupTimeoutMs ?? 30_000,
  });
}

function readBrowserOSManagerPluginConfig(
  options: BrowserOSOpenClawToolOptions,
  baseConfig: BrowserOSOpenClawPluginConfig,
): BrowserOSManagerConfigResult | undefined {
  const template =
    findBrowserOSManagerLifecycleTemplate(baseConfig) ??
    createBundledBrowserOSManagerLifecycleTemplate(options);
  if (template === undefined) {
    return undefined;
  }

  const state = readBrowserOSManagerState(template.statePath);
  if (state === undefined) {
    return {
      ok: false,
      error: 'BrowserOS shop manager state is not readable',
      template,
      details: {
        manager: {
          templateEnvId: template.sourceEnvId,
          statePath: template.statePath,
        },
      },
    };
  }

  const config = createBrowserOSManagerConfigFromState(state, template);
  const parsed = parseBrowserOSOpenClawPluginConfig(config);
  if (!parsed.ok) {
    return {
      ok: false,
      error: `BrowserOS shop manager state produced invalid config: ${formatBrowserOSOpenClawPluginConfigIssues(
        parsed.issues,
      )}`,
      template,
      details: {
        manager: {
          templateEnvId: template.sourceEnvId,
          statePath: template.statePath,
          configIssues: parsed.issues,
        },
      },
    };
  }

  return {
    ok: true,
    config: parsed.config,
    template,
  };
}

function removeBrowserOSManagerShop(params: {
  executionContext: ToolExecutionContext;
  config: BrowserOSOpenClawPluginConfig;
  envId: string;
  deleteFiles: boolean;
}): BrowserOSManagerRemoveShopResult {
  const template =
    findBrowserOSManagerLifecycleTemplate(params.config) ??
    createBundledBrowserOSManagerLifecycleTemplate(params.executionContext.options);
  if (template === undefined) {
    return {
      ok: false,
      error: 'BrowserOS shop manager is not configured',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: params.envId,
      details: {
        action: 'environment',
        mode: 'delete',
      },
    };
  }

  const removeShopArgs = createBrowserOSManagerRemoveShopArgs(
    template,
    params.envId,
    params.deleteFiles,
  );
  const result = spawnBrowserOSManager(template, removeShopArgs);
  if (result.error !== undefined || result.status !== 0) {
    return {
      ok: false,
      error: `BrowserOS shop manager could not remove environment "${params.envId}"`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: params.envId,
      details: {
        action: 'environment',
        mode: 'delete',
        manager: {
          templateEnvId: template.sourceEnvId,
          startCommand: template.startCommand,
          removeShopArgs,
          statePath: template.statePath,
          exitCode: result.status,
          stderr: result.stderr,
          error: result.error instanceof Error ? result.error.message : undefined,
        },
      },
    };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(result.stdout.trim()) as unknown;
  } catch (error) {
    return {
      ok: false,
      error: `BrowserOS shop manager returned invalid JSON while removing environment "${params.envId}"`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: params.envId,
      details: {
        action: 'environment',
        mode: 'delete',
        manager: {
          templateEnvId: template.sourceEnvId,
          statePath: template.statePath,
          stdout: result.stdout,
          parseError: error instanceof Error ? error.message : String(error),
        },
      },
    };
  }

  if (!isRecord(payload)) {
    return {
      ok: false,
      error: `BrowserOS shop manager returned an invalid remove result for environment "${params.envId}"`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: params.envId,
      details: {
        action: 'environment',
        mode: 'delete',
        manager: {
          templateEnvId: template.sourceEnvId,
          statePath: template.statePath,
          payload,
        },
      },
    };
  }

  return {
    ok: true,
    template,
    ...(readNonEmptyString(payload.deletedPath) === undefined
      ? {}
      : { deletedPath: readNonEmptyString(payload.deletedPath) as string }),
    ...(Array.isArray(payload.deletedPaths)
      ? { deletedPaths: payload.deletedPaths.filter((item): item is string => typeof item === 'string') }
      : {}),
    ...(Array.isArray(payload.removedEnvIds)
      ? { removedEnvIds: payload.removedEnvIds.filter((item): item is string => typeof item === 'string') }
      : {}),
    payload,
  };
}

function mergeBrowserOSManagerConfig(
  base: BrowserOSOpenClawPluginConfig,
  managerConfig: BrowserOSOpenClawPluginConfig | undefined,
): BrowserOSOpenClawPluginConfig {
  if (
    managerConfig === undefined ||
    managerConfig.environments === undefined ||
    Object.keys(managerConfig.environments).length === 0
  ) {
    return base;
  }

  const { defaultEnvId: _managerDefaultEnvId, environments: _managerEnvironments, ...managerRoot } =
    managerConfig;
  const managerEnvironments = Object.fromEntries(
    Object.entries(managerConfig.environments).map(([envId, environmentConfig]) => [
      envId,
      {
        ...managerRoot,
        ...environmentConfig,
      },
    ]),
  );
  const environments = {
    ...Object.fromEntries(
      Object.entries(base.environments ?? {}).filter(
        ([envId, environmentConfig]) =>
          !(
            isBrowserOSShopManagerEnvironment(environmentConfig) &&
            BROWSEROS_RESERVED_MANAGER_ENV_IDS.has(envId)
          ),
      ),
    ),
    ...managerEnvironments,
  };

  return {
    ...base,
    environments,
  };
}

function readManagerShopPorts(
  shop: Record<string, unknown>,
  fallback: BrowserOSLocalEnvironmentPorts,
): BrowserOSLocalEnvironmentPorts {
  const ports = isRecord(shop.ports) ? shop.ports : {};

  return {
    cdp: readPortLike(ports.cdp) ?? fallback.cdp,
    server: readPortLike(ports.server) ?? fallback.server,
    extension: readPortLike(ports.extension) ?? fallback.extension,
  };
}

function createBrowserOSManagerBackedEnvironmentConfig(params: {
  options: BrowserOSOpenClawToolOptions;
  template: BrowserOSManagerLifecycleTemplate;
  addParams: BrowserOSEnvironmentAddParams;
  shop: Record<string, unknown>;
}): BrowserOSManagerBackedEnvironment {
  const fallbackConfig = params.addParams.config;
  const paths = isRecord(params.shop.paths) ? params.shop.paths : {};
  const ports = readManagerShopPorts(params.shop, params.addParams.ports);
  const profileDir = readNonEmptyString(paths.profileDir) ?? fallbackConfig.profileDir;
  const downloadsDir = readNonEmptyString(paths.downloadsDir) ?? fallbackConfig.downloadsDir;
  const uploadsDir = readNonEmptyString(paths.uploadsDir) ?? fallbackConfig.uploadsDir;
  const shopRoot =
    readNonEmptyString(paths.shopRoot) ??
    (profileDir === undefined ? undefined : path.dirname(profileDir));
  const loginState = isRecord(params.shop.loginState)
    ? { ...params.shop.loginState }
    : fallbackConfig.loginState;
  const loginUrl = readNonEmptyString(params.shop.loginUrl) ?? fallbackConfig.loginUrl;
  const homeUrl = readNonEmptyString(params.shop.homeUrl) ?? fallbackConfig.homeUrl;
  const proxy = readNonEmptyString(params.shop.proxy) ?? fallbackConfig.proxy;

  const config: BrowserOSOpenClawEnvironmentConfig = {
    ...fallbackConfig,
    ...(profileDir === undefined ? {} : { profileDir }),
    ...(downloadsDir === undefined ? {} : { downloadsDir }),
    ...(uploadsDir === undefined ? {} : { uploadsDir }),
    ...(loginUrl === undefined ? {} : { loginUrl }),
    ...(homeUrl === undefined ? {} : { homeUrl }),
    ...(proxy === undefined ? {} : { proxy }),
    ...(loginState === undefined ? {} : { loginState }),
    lifecycle: {
      ...(fallbackConfig.lifecycle ?? {}),
      ...(params.template.lifecycle.protocol === undefined
        ? {}
        : { protocol: params.template.lifecycle.protocol }),
      ...(params.template.lifecycle.host === undefined
        ? {}
        : { host: params.template.lifecycle.host }),
      enabled: params.template.lifecycle.enabled ?? true,
      serverPort: ports.server,
      mcpPath: params.template.lifecycle.mcpPath ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_MCP_PATH,
      healthPath:
        params.template.lifecycle.healthPath ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_PATH,
      startCommand: params.template.startCommand,
      startArgs: [
        params.template.managerScriptPath,
        'start',
        params.addParams.envId,
        '--state',
        params.template.statePath,
        '--json',
      ],
      ...(params.template.lifecycle.workingDir === undefined
        ? {}
        : { workingDir: params.template.lifecycle.workingDir }),
      ...(params.template.lifecycle.env === undefined
        ? {}
        : { env: { ...params.template.lifecycle.env } }),
      startupTimeoutMs:
        params.template.lifecycle.startupTimeoutMs ??
        DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_STARTUP_TIMEOUT_MS,
      healthCheckIntervalMs:
        params.template.lifecycle.healthCheckIntervalMs ??
        DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_CHECK_INTERVAL_MS,
    },
    metadata: {
      ...(fallbackConfig.metadata ?? {}),
      managedBy: 'browseros-shop-manager',
      source: 'environment-add-manager',
      localStatePath: resolveBrowserOSLocalEnvironmentStatePath(params.options),
      managerStatePath: params.template.statePath,
      managerTemplateEnvId: params.template.sourceEnvId,
      ...(shopRoot === undefined ? {} : { shopRoot }),
      cdpPort: ports.cdp,
      serverPort: ports.server,
      extensionPort: ports.extension,
    },
  };

  return {
    config,
    ports,
    manager: {
      managedBy: 'browseros-shop-manager',
      templateEnvId: params.template.sourceEnvId,
      statePath: params.template.statePath,
      scriptPath: params.template.managerScriptPath,
      registered: true,
    },
  };
}

function maybeCreateBrowserOSManagerBackedEnvironment(params: {
  executionContext: ToolExecutionContext;
  config: BrowserOSOpenClawPluginConfig;
  addParams: BrowserOSEnvironmentAddParams;
}): BrowserOSManagerBackedEnvironmentResult {
  const template =
    findBrowserOSManagerLifecycleTemplate(params.config) ??
    createBundledBrowserOSManagerLifecycleTemplate(params.executionContext.options);
  if (template === undefined) {
    return { ok: true };
  }

  const addShopArgs = createBrowserOSManagerAddShopArgs(template, params.addParams);
  const result = spawnBrowserOSManager(template, addShopArgs);

  if (result.error !== undefined || result.status !== 0) {
    return {
      ok: false,
      error: `BrowserOS shop manager could not register environment "${params.addParams.envId}"`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: params.addParams.envId,
      details: {
        action: 'environment',
        mode: 'add',
        manager: {
          templateEnvId: template.sourceEnvId,
          startCommand: template.startCommand,
          addShopArgs,
          statePath: template.statePath,
          exitCode: result.status,
          stderr: result.stderr,
          error: result.error instanceof Error ? result.error.message : undefined,
        },
      },
    };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(result.stdout.trim()) as unknown;
  } catch (error) {
    return {
      ok: false,
      error: `BrowserOS shop manager returned invalid JSON for environment "${params.addParams.envId}"`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: params.addParams.envId,
      details: {
        action: 'environment',
        mode: 'add',
        manager: {
          templateEnvId: template.sourceEnvId,
          statePath: template.statePath,
          stdout: result.stdout,
          parseError: error instanceof Error ? error.message : String(error),
        },
      },
    };
  }

  if (!isRecord(payload) || !isRecord(payload.shop)) {
    return {
      ok: false,
      error: `BrowserOS shop manager did not return a shop record for environment "${params.addParams.envId}"`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: params.addParams.envId,
      details: {
        action: 'environment',
        mode: 'add',
        manager: {
          templateEnvId: template.sourceEnvId,
          statePath: template.statePath,
          payload,
        },
      },
    };
  }

  return {
    ok: true,
    value: createBrowserOSManagerBackedEnvironmentConfig({
      options: params.executionContext.options,
      template,
      addParams: params.addParams,
      shop: payload.shop,
    }),
  };
}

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
  const environmentIdPattern = /^[a-z0-9][a-z0-9._-]*$/;
  const normalized = normalizeEnvironmentId(envId);

  if (normalized.length === 0 || !environmentIdPattern.test(normalized)) {
    throw new TypeError(`Invalid environment id: ${envId}`);
  }

  return normalized;
}

function normalizeEnvId(rawEnvId: unknown, toolName?: string): ParamFailure | string | undefined {
  if (typeof rawEnvId !== 'string' || rawEnvId.trim().length === 0) {
    return undefined;
  }

  try {
    return assertEnvironmentId(rawEnvId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: message,
      ...(toolName === undefined ? {} : { toolName }),
    };
  }
}

function normalizeIdentityParam(
  rawValue: unknown,
  key: keyof BrowserOSOpenClawEnvironmentIdentity,
  toolName?: string,
): ParamFailure | string | undefined {
  if (rawValue === undefined || rawValue === null) {
    return undefined;
  }

  if (typeof rawValue !== 'string' || rawValue.trim().length === 0) {
    return {
      ok: false,
      error: `${key} must be a non-empty string when provided`,
      ...(toolName === undefined ? {} : { toolName }),
    };
  }

  return rawValue.trim();
}

function normalizeIdentityParams(
  params: Record<string, unknown>,
  toolName?: string,
): ParamFailure | BrowserOSOpenClawEnvironmentIdentity | undefined {
  const identity: BrowserOSOpenClawEnvironmentIdentity = {};
  const platform = normalizeIdentityParam(params.platform, 'platform', toolName);
  if (platform !== undefined && typeof platform !== 'string') {
    return platform;
  }
  const shopId = normalizeIdentityParam(params.shopId, 'shopId', toolName);
  if (shopId !== undefined && typeof shopId !== 'string') {
    return shopId;
  }
  const accountId = normalizeIdentityParam(params.accountId, 'accountId', toolName);
  if (accountId !== undefined && typeof accountId !== 'string') {
    return accountId;
  }
  const proxyId = normalizeIdentityParam(params.proxyId, 'proxyId', toolName);
  if (proxyId !== undefined && typeof proxyId !== 'string') {
    return proxyId;
  }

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

  return Object.keys(identity).length > 0 ? identity : undefined;
}

function readGatewayContextParam(
  value: unknown,
  toolName = BROWSEROS_OPENCLAW_TOOL_NAME,
): ParamFailure | Record<string, unknown> | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!isRecord(value)) {
    return {
      ok: false,
      error: `${toolName}.context must be an object when provided`,
      toolName,
    };
  }

  return value;
}

function createGatewaySelectorParams(
  rawParams: Record<string, unknown>,
  toolName = BROWSEROS_OPENCLAW_TOOL_NAME,
): ParamFailure | Record<string, unknown> {
  const context = readGatewayContextParam(rawParams.context, toolName);
  if (isParamFailure(context)) {
    return context;
  }

  return {
    ...(rawParams.envId === undefined ? {} : { envId: rawParams.envId }),
    ...(rawParams.platform === undefined ? {} : { platform: rawParams.platform }),
    ...(rawParams.shopId === undefined ? {} : { shopId: rawParams.shopId }),
    ...(rawParams.accountId === undefined ? {} : { accountId: rawParams.accountId }),
    ...(rawParams.proxyId === undefined ? {} : { proxyId: rawParams.proxyId }),
    ...(context ?? {}),
  };
}

const environmentSelectorKeys = ['envId', 'platform', 'shopId', 'accountId', 'proxyId'] as const;

function areParamValuesEquivalent(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }

  return JSON.stringify(stableJsonValue(left)) === JSON.stringify(stableJsonValue(right));
}

function createDirectToolSelectorParams(
  rawParams: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const context = readGatewayContextParam(rawParams.context, openClawToolName);
  if (isParamFailure(context)) {
    return context;
  }

  for (const key of environmentSelectorKeys) {
    if (
      rawParams[key] !== undefined &&
      context?.[key] !== undefined &&
      !areParamValuesEquivalent(rawParams[key], context[key])
    ) {
      return {
        ok: false,
        error: `${openClawToolName}.${key} conflicts with ${openClawToolName}.context.${key}`,
        toolName: openClawToolName,
      };
    }
  }

  return {
    ...Object.fromEntries(
      environmentSelectorKeys.flatMap((key) =>
        rawParams[key] === undefined ? [] : [[key, rawParams[key]]],
      ),
    ),
    ...(context ?? {}),
  };
}

function mergeDirectToolArgs(
  topLevelArgs: Record<string, unknown>,
  nestedArgs: Record<string, unknown>,
  openClawToolName: string,
  envId: string | undefined,
): ParamFailure | Record<string, unknown> {
  const args = { ...topLevelArgs };
  for (const [key, value] of Object.entries(nestedArgs)) {
    if (args[key] !== undefined && !areParamValuesEquivalent(args[key], value)) {
      return {
        ok: false,
        error: `${openClawToolName}.${key} conflicts with ${openClawToolName}.args.${key}`,
        toolName: openClawToolName,
        ...(envId === undefined ? {} : { envId }),
      };
    }
    args[key] = value;
  }

  return args;
}

function normalizePostActionContextParam(
  value: unknown,
  toolName: string,
): ParamFailure | PostActionContextOptions | undefined {
  if (value === undefined || value === false) {
    return undefined;
  }

  if (value === true) {
    return {
      includeSnapshot: false,
      maxSnapshotChars: 0,
    };
  }

  if (!isRecord(value)) {
    return {
      ok: false,
      error: `${toolName}.postActionContext must be a boolean or object when provided`,
      toolName,
    };
  }

  const expectedRoute = normalizeExpectedRouteParam(value.expectedRoute, toolName);
  if (expectedRoute !== undefined && 'ok' in expectedRoute && !expectedRoute.ok) {
    return expectedRoute;
  }

  const includeSnapshot = readOptionalBooleanParam(
    value.includeSnapshot,
    'postActionContext.includeSnapshot',
    toolName,
  );
  if (includeSnapshot !== undefined && typeof includeSnapshot !== 'boolean') {
    return includeSnapshot;
  }

  const maxSnapshotChars = readOptionalIntegerParam(
    value.maxSnapshotChars,
    'postActionContext.maxSnapshotChars',
    toolName,
  );
  if (maxSnapshotChars !== undefined && typeof maxSnapshotChars !== 'number') {
    return maxSnapshotChars;
  }
  if (maxSnapshotChars !== undefined && (maxSnapshotChars < 0 || maxSnapshotChars > 20_000)) {
    return {
      ok: false,
      error: `${toolName}.postActionContext.maxSnapshotChars must be between 0 and 20000`,
      toolName,
    };
  }

  const shouldIncludeSnapshot = includeSnapshot ?? maxSnapshotChars !== undefined;

  return {
    ...(expectedRoute === undefined || 'ok' in expectedRoute ? {} : { expectedRoute }),
    includeSnapshot: shouldIncludeSnapshot,
    maxSnapshotChars:
      maxSnapshotChars ??
      (shouldIncludeSnapshot ? DEFAULT_POST_ACTION_CONTEXT_MAX_SNAPSHOT_CHARS : 0),
  };
}

function normalizeExpectedRouteParam(
  value: unknown,
  toolName: string,
): ParamFailure | ExpectedRouteOptions | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!isRecord(value)) {
    return {
      ok: false,
      error: `${toolName}.postActionContext.expectedRoute must be an object when provided`,
      toolName,
    };
  }

  const urlPattern = readOptionalStringParam(
    value.urlPattern,
    'postActionContext.expectedRoute.urlPattern',
    toolName,
  );
  if (urlPattern !== undefined && typeof urlPattern !== 'string') {
    return urlPattern;
  }

  const titleHint = readOptionalStringParam(
    value.titleHint,
    'postActionContext.expectedRoute.titleHint',
    toolName,
  );
  if (titleHint !== undefined && typeof titleHint !== 'string') {
    return titleHint;
  }

  if (urlPattern === undefined && titleHint === undefined) {
    return {
      ok: false,
      error: `${toolName}.postActionContext.expectedRoute must include urlPattern or titleHint`,
      toolName,
    };
  }

  return {
    ...(urlPattern === undefined ? {} : { urlPattern }),
    ...(titleHint === undefined ? {} : { titleHint }),
  };
}

function normalizeGatewayToolParams(params: unknown): ParamResult {
  if (!isRecord(params)) {
    return {
      ok: false,
      error: 'browseros tool parameters must be an object',
    };
  }

  if (typeof params.toolName !== 'string' || params.toolName.trim().length === 0) {
    return {
      ok: false,
      error: 'browseros.toolName is required',
    };
  }

  const toolName = params.toolName.trim();
  const selectorParams = createGatewaySelectorParams(params, toolName);
  if (isParamFailure(selectorParams)) {
    return selectorParams;
  }

  const envId = normalizeEnvId(selectorParams.envId, toolName);
  if (envId !== undefined && typeof envId !== 'string') {
    return envId;
  }
  const identity = normalizeIdentityParams(selectorParams, toolName);
  if (identity !== undefined && 'ok' in identity && !identity.ok) {
    return identity;
  }
  const shopConfirmationId = readOptionalStringParam(
    params.shopConfirmationId,
    'shopConfirmationId',
    BROWSEROS_OPENCLAW_TOOL_NAME,
  );
  if (shopConfirmationId !== undefined && typeof shopConfirmationId !== 'string') {
    return shopConfirmationId;
  }
  const postActionContext = normalizePostActionContextParam(
    params.postActionContext,
    BROWSEROS_OPENCLAW_TOOL_NAME,
  );
  if (postActionContext !== undefined && 'ok' in postActionContext && !postActionContext.ok) {
    return postActionContext;
  }

  if (params.args !== undefined && !isRecord(params.args)) {
    return {
      ok: false,
      error: 'browseros.args must be an object when provided',
      toolName,
      ...(envId === undefined ? {} : { envId }),
    };
  }

  const rawArgs = (params.args ?? {}) as Record<string, unknown>;
  const normalizedArgs = normalizeNativeToolArgs(toolName, rawArgs, 'browseros.args');
  if (isParamFailure(normalizedArgs)) {
    return {
      ...normalizedArgs,
      ...(envId === undefined ? {} : { envId }),
    };
  }

  return {
    ok: true,
    value: {
      toolName,
      args: normalizedArgs ?? rawArgs,
      ...(envId === undefined ? {} : { envId }),
      ...(identity === undefined || 'ok' in identity ? {} : { identity }),
      ...(postActionContext === undefined || 'ok' in postActionContext
        ? {}
        : { postActionContext }),
      ...(shopConfirmationId === undefined ? {} : { shopConfirmationId }),
      ...(params.contextEnvId === true ? { contextEnvId: true } : {}),
    },
  };
}

function normalizeNamespacedToolParams(toolName: string, params: unknown): ParamResult {
  const openClawToolName = createBrowserOSOpenClawNamespacedToolName(toolName);
  if (params !== undefined && params !== null && !isRecord(params)) {
    return {
      ok: false,
      error: `${openClawToolName} parameters must be an object`,
      toolName,
    };
  }

  const rawParams = (params ?? {}) as Record<string, unknown>;
  const selectorParams = createDirectToolSelectorParams(rawParams, openClawToolName);
  if (isParamFailure(selectorParams)) {
    return selectorParams;
  }

  const envId = normalizeEnvId(selectorParams.envId, toolName);
  if (envId !== undefined && typeof envId !== 'string') {
    return envId;
  }
  const identity = normalizeIdentityParams(selectorParams, toolName);
  if (identity !== undefined && 'ok' in identity && !identity.ok) {
    return identity;
  }
  const shopConfirmationId = readOptionalStringParam(
    rawParams.shopConfirmationId,
    'shopConfirmationId',
    openClawToolName,
  );
  if (shopConfirmationId !== undefined && typeof shopConfirmationId !== 'string') {
    return shopConfirmationId;
  }
  const postActionContext = normalizePostActionContextParam(rawParams.postActionContext, toolName);
  if (postActionContext !== undefined && 'ok' in postActionContext && !postActionContext.ok) {
    return postActionContext;
  }

  if (rawParams.args !== undefined && !isRecord(rawParams.args)) {
    return {
      ok: false,
      error: `${openClawToolName}.args must be an object when provided`,
      toolName,
      ...(envId === undefined ? {} : { envId }),
    };
  }

  const topLevelArgs: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawParams)) {
    if (
      key !== 'envId' &&
      key !== 'platform' &&
      key !== 'shopId' &&
      key !== 'accountId' &&
      key !== 'proxyId' &&
      key !== 'context' &&
      key !== 'args' &&
      key !== 'shopConfirmationId' &&
      key !== 'postActionContext'
    ) {
      topLevelArgs[key] = value;
    }
  }

  const args = mergeDirectToolArgs(
    topLevelArgs,
    (rawParams.args ?? {}) as Record<string, unknown>,
    openClawToolName,
    envId,
  );
  if (isParamFailure(args)) {
    return args;
  }

  const normalizedArgs = normalizeNativeToolArgs(toolName, args, openClawToolName);
  if (isParamFailure(normalizedArgs)) {
    return {
      ...normalizedArgs,
      ...(envId === undefined ? {} : { envId }),
    };
  }

  return {
    ok: true,
    value: {
      toolName,
      args: normalizedArgs ?? args,
      ...(envId === undefined ? {} : { envId }),
      ...(identity === undefined || 'ok' in identity ? {} : { identity }),
      ...(postActionContext === undefined || 'ok' in postActionContext
        ? {}
        : { postActionContext }),
      ...(shopConfirmationId === undefined ? {} : { shopConfirmationId }),
      ...(envId === undefined ? {} : { contextEnvId: true }),
    },
  };
}

function readRequiredNonEmptyStringParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | string {
  const stringValue = readOptionalStringParam(value, key, openClawToolName);
  if (stringValue === undefined) {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be a non-empty string`,
      toolName: openClawToolName,
    };
  }
  return stringValue;
}

function readRequiredPageElementArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | { page: number; element: number } {
  const page = readRequiredNumberParam(args.page, 'page', openClawToolName);
  if (typeof page !== 'number') {
    return page;
  }

  const element = readRequiredNumberParam(args.element, 'element', openClawToolName);
  if (typeof element !== 'number') {
    return element;
  }

  return { page, element };
}

function ensureNoUnsupportedNativeArgs(
  args: Record<string, unknown>,
  allowedArgNames: readonly string[],
  openClawToolName: string,
): ParamFailure | undefined {
  const allowedArgNameSet = new Set(allowedArgNames);
  for (const key of Object.keys(args)) {
    if (!allowedArgNameSet.has(key)) {
      return {
        ok: false,
        error: `${openClawToolName}.${key} is not supported`,
        toolName: openClawToolName,
      };
    }
  }
  return undefined;
}

function normalizeNativePageOnlyArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(args, ['page'], openClawToolName);
  if (unsupported !== undefined) {
    return unsupported;
  }

  const page = readRequiredNumberParam(args.page, 'page', openClawToolName);
  if (typeof page !== 'number') {
    return page;
  }

  return { page };
}

function normalizeNativePageElementArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(args, ['page', 'element'], openClawToolName);
  if (unsupported !== undefined) {
    return unsupported;
  }

  const target = readRequiredPageElementArgs(args, openClawToolName);
  if ('ok' in target) {
    return target;
  }

  return target;
}

function normalizeNativeNavigatePageArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(
    args,
    ['page', 'action', 'url'],
    openClawToolName,
  );
  if (unsupported !== undefined) {
    return unsupported;
  }

  const page = readRequiredNumberParam(args.page, 'page', openClawToolName);
  if (typeof page !== 'number') {
    return page;
  }

  const action = args.action ?? 'url';
  if (action !== 'url' && action !== 'back' && action !== 'forward' && action !== 'reload') {
    return {
      ok: false,
      error: `${openClawToolName}.action must be one of url, back, forward, reload`,
      toolName: openClawToolName,
    };
  }

  const url = readOptionalStringParam(args.url, 'url', openClawToolName);
  if (url !== undefined && typeof url !== 'string') {
    return url;
  }
  if (action === 'url' && url === undefined) {
    return {
      ok: false,
      error: `${openClawToolName}.url must be a non-empty string when action is url`,
      toolName: openClawToolName,
    };
  }

  return {
    page,
    action,
    ...(url === undefined ? {} : { url }),
  };
}

function normalizeNativeNewPageArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(
    args,
    ['url', 'hidden', 'background', 'windowId'],
    openClawToolName,
  );
  if (unsupported !== undefined) {
    return unsupported;
  }

  const url = readRequiredNonEmptyStringParam(args.url, 'url', openClawToolName);
  if (typeof url !== 'string') {
    return url;
  }

  const hidden = readOptionalBooleanParam(args.hidden, 'hidden', openClawToolName);
  if (hidden !== undefined && typeof hidden !== 'boolean') {
    return hidden;
  }

  const background = readOptionalBooleanParam(args.background, 'background', openClawToolName);
  if (background !== undefined && typeof background !== 'boolean') {
    return background;
  }

  const windowId = readOptionalNumberParam(args.windowId, 'windowId', openClawToolName);
  if (windowId !== undefined && typeof windowId !== 'number') {
    return windowId;
  }

  return {
    url,
    ...(hidden === undefined ? {} : { hidden }),
    ...(background === undefined ? {} : { background }),
    ...(windowId === undefined ? {} : { windowId }),
  };
}

function normalizeNativeScreenshotArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(
    args,
    ['page', 'format', 'quality', 'fullPage'],
    openClawToolName,
  );
  if (unsupported !== undefined) {
    return unsupported;
  }

  const page = readRequiredNumberParam(args.page, 'page', openClawToolName);
  if (typeof page !== 'number') {
    return page;
  }

  const format = args.format ?? 'png';
  if (format !== 'png' && format !== 'jpeg' && format !== 'webp') {
    return {
      ok: false,
      error: `${openClawToolName}.format must be one of png, jpeg, webp`,
      toolName: openClawToolName,
    };
  }

  const quality = readOptionalNumberParam(args.quality, 'quality', openClawToolName);
  if (quality !== undefined && typeof quality !== 'number') {
    return quality;
  }
  if (quality !== undefined && (quality < 0 || quality > 100)) {
    return {
      ok: false,
      error: `${openClawToolName}.quality must be between 0 and 100`,
      toolName: openClawToolName,
    };
  }

  const fullPage = readOptionalBooleanParam(args.fullPage, 'fullPage', openClawToolName);
  if (fullPage !== undefined && typeof fullPage !== 'boolean') {
    return fullPage;
  }

  return {
    page,
    format,
    ...(quality === undefined ? {} : { quality }),
    fullPage: fullPage ?? false,
  };
}

function normalizeNativeClickArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(
    args,
    ['page', 'element', 'button', 'clickCount'],
    openClawToolName,
  );
  if (unsupported !== undefined) {
    return unsupported;
  }

  const target = readRequiredPageElementArgs(args, openClawToolName);
  if ('ok' in target) {
    return target;
  }

  const button = args.button ?? 'left';
  if (button !== 'left' && button !== 'right' && button !== 'middle') {
    return {
      ok: false,
      error: `${openClawToolName}.button must be one of left, right, middle`,
      toolName: openClawToolName,
    };
  }

  const clickCount = readOptionalNumberParam(args.clickCount, 'clickCount', openClawToolName);
  if (clickCount !== undefined && typeof clickCount !== 'number') {
    return clickCount;
  }
  if (clickCount !== undefined && clickCount < 1) {
    return {
      ok: false,
      error: `${openClawToolName}.clickCount must be greater than or equal to 1`,
      toolName: openClawToolName,
    };
  }

  return {
    ...target,
    button,
    clickCount: clickCount ?? 1,
  };
}

function normalizeNativeFillArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(
    args,
    ['page', 'element', 'text', 'clear'],
    openClawToolName,
  );
  if (unsupported !== undefined) {
    return unsupported;
  }

  const target = readRequiredPageElementArgs(args, openClawToolName);
  if ('ok' in target) {
    return target;
  }

  const text = readRequiredStringParam(args.text, 'text', openClawToolName);
  if (typeof text !== 'string') {
    return text;
  }

  const clear = readOptionalBooleanParam(args.clear, 'clear', openClawToolName);
  if (clear !== undefined && typeof clear !== 'boolean') {
    return clear;
  }

  return {
    ...target,
    text,
    clear: clear ?? true,
  };
}

function normalizeNativeSelectOptionArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(
    args,
    ['page', 'element', 'value'],
    openClawToolName,
  );
  if (unsupported !== undefined) {
    return unsupported;
  }

  const target = readRequiredPageElementArgs(args, openClawToolName);
  if ('ok' in target) {
    return target;
  }

  const value = readRequiredStringParam(args.value, 'value', openClawToolName);
  if (typeof value !== 'string') {
    return value;
  }

  return {
    ...target,
    value,
  };
}

function normalizeNativePressKeyArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(args, ['page', 'key'], openClawToolName);
  if (unsupported !== undefined) {
    return unsupported;
  }

  const page = readRequiredNumberParam(args.page, 'page', openClawToolName);
  if (typeof page !== 'number') {
    return page;
  }

  const key = readRequiredNonEmptyStringParam(args.key, 'key', openClawToolName);
  if (typeof key !== 'string') {
    return key;
  }

  return {
    page,
    key,
  };
}

function normalizeNativeUploadFileArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(
    args,
    ['page', 'element', 'backendNodeId', 'selector', 'files', 'path', 'nodeId'],
    openClawToolName,
  );
  if (unsupported !== undefined) {
    return unsupported;
  }

  if (args.nodeId !== undefined) {
    return {
      ok: false,
      error: `${openClawToolName}.nodeId is not supported. ${BROWSEROS_UPLOAD_FILE_TARGET_GUIDANCE}`,
      toolName: openClawToolName,
    };
  }

  const page = readRequiredNumberParam(args.page, 'page', openClawToolName);
  if (typeof page !== 'number') {
    return page;
  }

  const element = readOptionalNumberParam(args.element, 'element', openClawToolName);
  if (element !== undefined && typeof element !== 'number') {
    return element;
  }

  const backendNodeId = readOptionalNumberParam(
    args.backendNodeId,
    'backendNodeId',
    openClawToolName,
  );
  if (backendNodeId !== undefined && typeof backendNodeId !== 'number') {
    return backendNodeId;
  }

  const selector = readOptionalStringParam(args.selector, 'selector', openClawToolName);
  if (selector !== undefined && typeof selector !== 'string') {
    return selector;
  }

  const targetCount =
    (element === undefined ? 0 : 1) +
    (backendNodeId === undefined ? 0 : 1) +
    (selector === undefined ? 0 : 1);
  if (targetCount === 0) {
    return {
      ok: false,
      error: `${openClawToolName} requires one upload target: backendNodeId, selector, or legacy element. ${BROWSEROS_UPLOAD_FILE_TARGET_GUIDANCE}`,
      toolName: openClawToolName,
    };
  }
  if (targetCount > 1) {
    return {
      ok: false,
      error: `${openClawToolName} accepts only one upload target: backendNodeId, selector, or legacy element.`,
      toolName: openClawToolName,
    };
  }

  let files: string[];
  if (Array.isArray(args.files)) {
    files = [];
    for (const [index, value] of args.files.entries()) {
      const file = readRequiredNonEmptyStringParam(value, `files[${index}]`, openClawToolName);
      if (typeof file !== 'string') {
        return file;
      }
      files.push(file);
    }
  } else if (args.files !== undefined) {
    return {
      ok: false,
      error: `${openClawToolName}.files must be an array of non-empty strings`,
      toolName: openClawToolName,
    };
  } else {
    const path = readRequiredNonEmptyStringParam(args.path, 'path', openClawToolName);
    if (typeof path !== 'string') {
      return path;
    }
    files = [path];
  }

  if (files.length === 0) {
    return {
      ok: false,
      error: `${openClawToolName}.files must contain at least one file path`,
      toolName: openClawToolName,
    };
  }

  return {
    page,
    ...(selector === undefined ? {} : { selector }),
    ...(selector !== undefined || backendNodeId === undefined ? {} : { element: backendNodeId }),
    ...(selector !== undefined || backendNodeId !== undefined || element === undefined
      ? {}
      : { element }),
    files,
  };
}

function normalizeNativeDownloadFileArgs(
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> {
  const unsupported = ensureNoUnsupportedNativeArgs(
    args,
    ['page', 'element', 'path', 'cwd'],
    openClawToolName,
  );
  if (unsupported !== undefined) {
    return unsupported;
  }

  const target = readRequiredPageElementArgs(args, openClawToolName);
  if ('ok' in target) {
    return target;
  }

  const path = readOptionalStringParam(args.path, 'path', openClawToolName);
  if (path !== undefined && typeof path !== 'string') {
    return path;
  }

  const cwd = readOptionalStringParam(args.cwd, 'cwd', openClawToolName);
  if (cwd !== undefined && typeof cwd !== 'string') {
    return cwd;
  }

  return {
    ...target,
    ...(path === undefined ? {} : { path }),
    ...(cwd === undefined ? {} : { cwd }),
  };
}

function normalizeNativeToolArgs(
  toolName: string,
  args: Record<string, unknown>,
  openClawToolName: string,
): ParamFailure | Record<string, unknown> | undefined {
  if (!BROWSEROS_TOOL_NAME_SET.has(toolName)) {
    return undefined;
  }

  switch (toolName) {
    case BROWSEROS_NAVIGATE_PAGE_TOOL_NAME:
      return normalizeNativeNavigatePageArgs(args, openClawToolName);
    case BROWSEROS_NEW_PAGE_TOOL_NAME:
      return normalizeNativeNewPageArgs(args, openClawToolName);
    case BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME:
      return normalizeNativePageOnlyArgs(args, openClawToolName);
    case BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME:
      return normalizeNativeScreenshotArgs(args, openClawToolName);
    case BROWSEROS_CLICK_TOOL_NAME:
      return normalizeNativeClickArgs(args, openClawToolName);
    case BROWSEROS_HOVER_TOOL_NAME:
    case BROWSEROS_FOCUS_TOOL_NAME:
    case BROWSEROS_CLEAR_TOOL_NAME:
    case BROWSEROS_CHECK_TOOL_NAME:
    case BROWSEROS_UNCHECK_TOOL_NAME:
      return normalizeNativePageElementArgs(args, openClawToolName);
    case BROWSEROS_FILL_TOOL_NAME:
      return normalizeNativeFillArgs(args, openClawToolName);
    case BROWSEROS_SELECT_OPTION_TOOL_NAME:
      return normalizeNativeSelectOptionArgs(args, openClawToolName);
    case BROWSEROS_PRESS_KEY_TOOL_NAME:
      return normalizeNativePressKeyArgs(args, openClawToolName);
    case BROWSEROS_UPLOAD_FILE_TOOL_NAME:
      return normalizeNativeUploadFileArgs(args, openClawToolName);
    case BROWSEROS_DOWNLOAD_FILE_TOOL_NAME:
      return normalizeNativeDownloadFileArgs(args, openClawToolName);
    default:
      return undefined;
  }
}

function normalizeDerivedToolParams(
  openClawToolName: string,
  params: unknown,
  allowedArgNames: readonly string[],
): DerivedParamResult {
  if (params !== undefined && params !== null && !isRecord(params)) {
    return {
      ok: false,
      error: `${openClawToolName} parameters must be an object`,
      toolName: openClawToolName,
    };
  }

  const rawParams = (params ?? {}) as Record<string, unknown>;
  const envId = normalizeEnvId(rawParams.envId, openClawToolName);
  if (envId !== undefined && typeof envId !== 'string') {
    return envId;
  }
  const identity = normalizeIdentityParams(rawParams, openClawToolName);
  if (identity !== undefined && 'ok' in identity && !identity.ok) {
    return identity;
  }
  const postActionContext = normalizePostActionContextParam(
    rawParams.postActionContext,
    openClawToolName,
  );
  if (postActionContext !== undefined && 'ok' in postActionContext && !postActionContext.ok) {
    return postActionContext;
  }

  const allowedArgNameSet = new Set(allowedArgNames);
  const args: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawParams)) {
    if (
      key === 'envId' ||
      key === 'platform' ||
      key === 'shopId' ||
      key === 'accountId' ||
      key === 'proxyId' ||
      key === 'postActionContext'
    ) {
      continue;
    }
    if (!allowedArgNameSet.has(key)) {
      return {
        ok: false,
        error: `${openClawToolName}.${key} is not supported`,
        toolName: openClawToolName,
        ...(envId === undefined ? {} : { envId }),
      };
    }
    args[key] = value;
  }

  return {
    ok: true,
    value: {
      args,
      ...(envId === undefined ? {} : { envId }),
      ...(identity === undefined || 'ok' in identity ? {} : { identity }),
      ...(postActionContext === undefined || 'ok' in postActionContext
        ? {}
        : { postActionContext }),
    },
  };
}

function readOptionalPositiveInteger(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be an integer greater than or equal to 1`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function readOptionalStringParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || value.trim().length === 0) {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be a non-empty string`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function readRequiredStringParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | string {
  if (typeof value !== 'string') {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be a string`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function readRequiredNumberParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be a number`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function readOptionalBooleanParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'boolean') {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be a boolean when provided`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function readOptionalNumberParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be a number when provided`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function readOptionalIntegerParam(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be an integer when provided`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function normalizeWaitToolParams(params: unknown): WaitParamResult {
  const normalized = normalizeDerivedToolParams(BROWSEROS_OPENCLAW_WAIT_TOOL_NAME, params, [
    'page',
    'text',
    'regex',
    'timeoutMs',
    'intervalMs',
  ]);
  if (normalized.ok === false) {
    return normalized;
  }

  const rawPage = normalized.value.args.page;
  if (rawPage !== undefined && typeof rawPage !== 'number') {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_WAIT_TOOL_NAME}.page must be a number when provided`,
      toolName: BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
    };
  }

  const text = readOptionalStringParam(
    normalized.value.args.text,
    'text',
    BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
  );
  if (text !== undefined && typeof text !== 'string') {
    return text;
  }

  const regexSource = readOptionalStringParam(
    normalized.value.args.regex,
    'regex',
    BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
  );
  if (regexSource !== undefined && typeof regexSource !== 'string') {
    return regexSource;
  }

  let regex: RegExp | undefined;
  if (regexSource !== undefined) {
    try {
      regex = new RegExp(regexSource);
    } catch (error) {
      return {
        ok: false,
        error: `${BROWSEROS_OPENCLAW_WAIT_TOOL_NAME}.regex is invalid: ${
          error instanceof Error ? error.message : String(error)
        }`,
        toolName: BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
      };
    }
  }

  const timeoutMs = readOptionalPositiveInteger(
    normalized.value.args.timeoutMs,
    'timeoutMs',
    BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
  );
  if (timeoutMs !== undefined && typeof timeoutMs !== 'number') {
    return timeoutMs;
  }

  const intervalMs = readOptionalPositiveInteger(
    normalized.value.args.intervalMs,
    'intervalMs',
    BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
  );
  if (intervalMs !== undefined && typeof intervalMs !== 'number') {
    return intervalMs;
  }

  return {
    ok: true,
    value: {
      args: normalized.value.args,
      ...(normalized.value.envId === undefined ? {} : { envId: normalized.value.envId }),
      ...(normalized.value.identity === undefined ? {} : { identity: normalized.value.identity }),
      ...(rawPage === undefined ? {} : { page: rawPage }),
      ...(text === undefined ? {} : { text }),
      ...(regex === undefined ? {} : { regex }),
      timeoutMs: timeoutMs ?? 5000,
      intervalMs: intervalMs ?? 250,
    },
  };
}

function normalizeStablePageToolParams(params: unknown): StablePageParamResult {
  const normalized = normalizeDerivedToolParams(
    BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
    params,
    ['page', 'timeoutMs', 'intervalMs', 'stableSamples'],
  );
  if (normalized.ok === false) {
    return normalized;
  }

  const page = readOptionalNumberParam(
    normalized.value.args.page,
    'page',
    BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
  );
  if (page !== undefined && typeof page !== 'number') {
    return page;
  }

  const timeoutMs = readOptionalPositiveInteger(
    normalized.value.args.timeoutMs,
    'timeoutMs',
    BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
  );
  if (timeoutMs !== undefined && typeof timeoutMs !== 'number') {
    return timeoutMs;
  }

  const intervalMs = readOptionalPositiveInteger(
    normalized.value.args.intervalMs,
    'intervalMs',
    BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
  );
  if (intervalMs !== undefined && typeof intervalMs !== 'number') {
    return intervalMs;
  }

  const stableSamples = readOptionalPositiveInteger(
    normalized.value.args.stableSamples,
    'stableSamples',
    BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
  );
  if (stableSamples !== undefined && typeof stableSamples !== 'number') {
    return stableSamples;
  }

  if (stableSamples !== undefined && stableSamples < 2) {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME}.stableSamples must be an integer greater than or equal to 2`,
      toolName: BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
    };
  }

  return {
    ok: true,
    value: {
      args: normalized.value.args,
      ...(normalized.value.envId === undefined ? {} : { envId: normalized.value.envId }),
      ...(normalized.value.identity === undefined ? {} : { identity: normalized.value.identity }),
      ...(page === undefined ? {} : { page }),
      timeoutMs: timeoutMs ?? 5000,
      intervalMs: intervalMs ?? 250,
      stableSamples: stableSamples ?? 3,
    },
  };
}

function readOptionalPageIdleReadyState(
  value: unknown,
  key: string,
  openClawToolName: string,
): ParamFailure | PageIdleReadyState | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value !== 'any' && value !== 'interactive' && value !== 'complete') {
    return {
      ok: false,
      error: `${openClawToolName}.${key} must be one of any, interactive, complete`,
      toolName: openClawToolName,
    };
  }

  return value;
}

function normalizePageIdleToolParams(params: unknown): PageIdleParamResult {
  const normalized = normalizeDerivedToolParams(
    BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
    params,
    [
      'page',
      'timeoutMs',
      'intervalMs',
      'idleMs',
      'requiredReadyState',
      'observeMutations',
      'observeLongTasks',
    ],
  );
  if (normalized.ok === false) {
    return normalized;
  }

  const page = readOptionalNumberParam(
    normalized.value.args.page,
    'page',
    BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  );
  if (page !== undefined && typeof page !== 'number') {
    return page;
  }

  const timeoutMs = readOptionalPositiveInteger(
    normalized.value.args.timeoutMs,
    'timeoutMs',
    BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  );
  if (timeoutMs !== undefined && typeof timeoutMs !== 'number') {
    return timeoutMs;
  }

  const intervalMs = readOptionalPositiveInteger(
    normalized.value.args.intervalMs,
    'intervalMs',
    BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  );
  if (intervalMs !== undefined && typeof intervalMs !== 'number') {
    return intervalMs;
  }

  const idleMs = readOptionalPositiveInteger(
    normalized.value.args.idleMs,
    'idleMs',
    BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  );
  if (idleMs !== undefined && typeof idleMs !== 'number') {
    return idleMs;
  }

  const requiredReadyState = readOptionalPageIdleReadyState(
    normalized.value.args.requiredReadyState,
    'requiredReadyState',
    BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  );
  if (requiredReadyState !== undefined && typeof requiredReadyState !== 'string') {
    return requiredReadyState;
  }

  const observeMutations = readOptionalBooleanParam(
    normalized.value.args.observeMutations,
    'observeMutations',
    BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  );
  if (observeMutations !== undefined && typeof observeMutations !== 'boolean') {
    return observeMutations;
  }

  const observeLongTasks = readOptionalBooleanParam(
    normalized.value.args.observeLongTasks,
    'observeLongTasks',
    BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  );
  if (observeLongTasks !== undefined && typeof observeLongTasks !== 'boolean') {
    return observeLongTasks;
  }

  return {
    ok: true,
    value: {
      args: normalized.value.args,
      ...(normalized.value.envId === undefined ? {} : { envId: normalized.value.envId }),
      ...(normalized.value.identity === undefined ? {} : { identity: normalized.value.identity }),
      ...(page === undefined ? {} : { page }),
      timeoutMs: timeoutMs ?? 5000,
      intervalMs: intervalMs ?? 250,
      idleMs: idleMs ?? 500,
      requiredReadyState: requiredReadyState ?? 'interactive',
      observeMutations: observeMutations ?? true,
      observeLongTasks: observeLongTasks ?? true,
    },
  };
}

function normalizeStableScreenshotToolParams(params: unknown): StableScreenshotParamResult {
  const normalized = normalizeDerivedToolParams(
    BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
    params,
    ['page', 'timeoutMs', 'intervalMs', 'stableSamples', 'format', 'quality', 'fullPage'],
  );
  if (normalized.ok === false) {
    return normalized;
  }

  const page = readOptionalNumberParam(
    normalized.value.args.page,
    'page',
    BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  );
  if (page !== undefined && typeof page !== 'number') {
    return page;
  }

  const timeoutMs = readOptionalPositiveInteger(
    normalized.value.args.timeoutMs,
    'timeoutMs',
    BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  );
  if (timeoutMs !== undefined && typeof timeoutMs !== 'number') {
    return timeoutMs;
  }

  const intervalMs = readOptionalPositiveInteger(
    normalized.value.args.intervalMs,
    'intervalMs',
    BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  );
  if (intervalMs !== undefined && typeof intervalMs !== 'number') {
    return intervalMs;
  }

  const stableSamples = readOptionalPositiveInteger(
    normalized.value.args.stableSamples,
    'stableSamples',
    BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  );
  if (stableSamples !== undefined && typeof stableSamples !== 'number') {
    return stableSamples;
  }
  if (stableSamples !== undefined && stableSamples < 2) {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME}.stableSamples must be an integer greater than or equal to 2`,
      toolName: BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
    };
  }

  const format = normalized.value.args.format ?? 'png';
  if (format !== 'png' && format !== 'jpeg' && format !== 'webp') {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME}.format must be one of png, jpeg, webp`,
      toolName: BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
    };
  }

  const quality = readOptionalNumberParam(
    normalized.value.args.quality,
    'quality',
    BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  );
  if (quality !== undefined && typeof quality !== 'number') {
    return quality;
  }
  if (quality !== undefined && (quality < 0 || quality > 100)) {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME}.quality must be between 0 and 100`,
      toolName: BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
    };
  }
  if (quality !== undefined && format === 'png') {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME}.quality can only be used with jpeg or webp format`,
      toolName: BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
    };
  }

  const fullPage = readOptionalBooleanParam(
    normalized.value.args.fullPage,
    'fullPage',
    BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  );
  if (fullPage !== undefined && typeof fullPage !== 'boolean') {
    return fullPage;
  }

  return {
    ok: true,
    value: {
      args: normalized.value.args,
      ...(normalized.value.envId === undefined ? {} : { envId: normalized.value.envId }),
      ...(normalized.value.identity === undefined ? {} : { identity: normalized.value.identity }),
      ...(page === undefined ? {} : { page }),
      timeoutMs: timeoutMs ?? 5000,
      intervalMs: intervalMs ?? 250,
      stableSamples: stableSamples ?? 3,
      format,
      ...(quality === undefined ? {} : { quality }),
      fullPage: fullPage ?? false,
    },
  };
}

function normalizeTypeToolParams(params: unknown): TypeParamResult {
  const normalized = normalizeDerivedToolParams(BROWSEROS_OPENCLAW_TYPE_TOOL_NAME, params, [
    'page',
    'element',
    'text',
    'clear',
    'submit',
    'submitKey',
  ]);
  if (normalized.ok === false) {
    return normalized;
  }

  const page = readOptionalNumberParam(
    normalized.value.args.page,
    'page',
    BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  );
  if (page !== undefined && typeof page !== 'number') {
    return page;
  }

  const element = readRequiredNumberParam(
    normalized.value.args.element,
    'element',
    BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  );
  if (typeof element !== 'number') {
    return element;
  }

  const text = readRequiredStringParam(
    normalized.value.args.text,
    'text',
    BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  );
  if (typeof text !== 'string') {
    return text;
  }

  const clear = readOptionalBooleanParam(
    normalized.value.args.clear,
    'clear',
    BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  );
  if (clear !== undefined && typeof clear !== 'boolean') {
    return clear;
  }

  const submit = readOptionalBooleanParam(
    normalized.value.args.submit,
    'submit',
    BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  );
  if (submit !== undefined && typeof submit !== 'boolean') {
    return submit;
  }

  const submitKey = readOptionalStringParam(
    normalized.value.args.submitKey,
    'submitKey',
    BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  );
  if (submitKey !== undefined && typeof submitKey !== 'string') {
    return submitKey;
  }

  return {
    ok: true,
    value: {
      args: normalized.value.args,
      ...(normalized.value.envId === undefined ? {} : { envId: normalized.value.envId }),
      ...(normalized.value.identity === undefined ? {} : { identity: normalized.value.identity }),
      ...(normalized.value.postActionContext === undefined
        ? {}
        : { postActionContext: normalized.value.postActionContext }),
      ...(page === undefined ? {} : { page }),
      element,
      text,
      clear: clear ?? true,
      submit: submit ?? false,
      submitKey: submitKey ?? 'Enter',
    },
  };
}

function normalizeGetViewportToolParams(params: unknown): GetViewportParamResult {
  const normalized = normalizeDerivedToolParams(BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME, params, [
    'page',
  ]);
  if (normalized.ok === false) {
    return normalized;
  }

  const page = readOptionalNumberParam(
    normalized.value.args.page,
    'page',
    BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME,
  );
  if (page !== undefined && typeof page !== 'number') {
    return page;
  }

  return {
    ok: true,
    value: {
      args: normalized.value.args,
      ...(normalized.value.envId === undefined ? {} : { envId: normalized.value.envId }),
      ...(normalized.value.identity === undefined ? {} : { identity: normalized.value.identity }),
      ...(page === undefined ? {} : { page }),
    },
  };
}

function normalizeSetViewportDimension(value: unknown, key: string): ParamFailure | number {
  const dimension = readOptionalPositiveInteger(
    value,
    key,
    BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
  );
  if (typeof dimension !== 'number') {
    return (
      dimension ?? {
        ok: false,
        error: `${BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME}.${key} must be an integer greater than or equal to 1`,
        toolName: BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
      }
    );
  }
  if (dimension > 10_000) {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME}.${key} must be less than or equal to 10000`,
      toolName: BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
    };
  }

  return dimension;
}

function normalizeSetViewportToolParams(params: unknown): SetViewportParamResult {
  const normalized = normalizeDerivedToolParams(BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME, params, [
    'page',
    'width',
    'height',
    'devicePixelRatio',
  ]);
  if (normalized.ok === false) {
    return normalized;
  }

  const page = readOptionalNumberParam(
    normalized.value.args.page,
    'page',
    BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
  );
  if (page !== undefined && typeof page !== 'number') {
    return page;
  }

  const width = normalizeSetViewportDimension(normalized.value.args.width, 'width');
  if (typeof width !== 'number') {
    return width;
  }

  const height = normalizeSetViewportDimension(normalized.value.args.height, 'height');
  if (typeof height !== 'number') {
    return height;
  }

  const devicePixelRatio = readOptionalNumberParam(
    normalized.value.args.devicePixelRatio,
    'devicePixelRatio',
    BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
  );
  if (devicePixelRatio !== undefined && typeof devicePixelRatio !== 'number') {
    return devicePixelRatio;
  }
  if (devicePixelRatio !== undefined && (devicePixelRatio < 0.1 || devicePixelRatio > 10)) {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME}.devicePixelRatio must be between 0.1 and 10`,
      toolName: BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
    };
  }

  return {
    ok: true,
    value: {
      args: normalized.value.args,
      ...(normalized.value.envId === undefined ? {} : { envId: normalized.value.envId }),
      ...(normalized.value.identity === undefined ? {} : { identity: normalized.value.identity }),
      ...(page === undefined ? {} : { page }),
      width,
      height,
      ...(devicePixelRatio === undefined ? {} : { devicePixelRatio }),
    },
  };
}

function normalizeStatusToolParams(params: unknown): DerivedParamResult {
  return normalizeDerivedToolParams(BROWSEROS_OPENCLAW_STATUS_TOOL_NAME, params, []);
}

function normalizePageContextToolParams(params: unknown): PageContextParamResult {
  const normalized = normalizeDerivedToolParams(
    BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
    params,
    ['page', 'includeSnapshot', 'maxSnapshotChars'],
  );
  if (normalized.ok === false) {
    return normalized;
  }

  const page = readOptionalNumberParam(
    normalized.value.args.page,
    'page',
    BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
  );
  if (page !== undefined && typeof page !== 'number') {
    return page;
  }

  const includeSnapshot = readOptionalBooleanParam(
    normalized.value.args.includeSnapshot,
    'includeSnapshot',
    BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
  );
  if (includeSnapshot !== undefined && typeof includeSnapshot !== 'boolean') {
    return includeSnapshot;
  }

  const maxSnapshotChars = readOptionalIntegerParam(
    normalized.value.args.maxSnapshotChars,
    'maxSnapshotChars',
    BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
  );
  if (maxSnapshotChars !== undefined && typeof maxSnapshotChars !== 'number') {
    return maxSnapshotChars;
  }
  if (maxSnapshotChars !== undefined && (maxSnapshotChars < 0 || maxSnapshotChars > 20_000)) {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME}.maxSnapshotChars must be between 0 and 20000`,
      toolName: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
    };
  }

  return {
    ok: true,
    value: {
      args: normalized.value.args,
      ...(normalized.value.envId === undefined ? {} : { envId: normalized.value.envId }),
      ...(normalized.value.identity === undefined ? {} : { identity: normalized.value.identity }),
      ...(page === undefined ? {} : { page }),
      includeSnapshot: includeSnapshot ?? true,
      maxSnapshotChars: maxSnapshotChars ?? 4000,
    },
  };
}

function createDefaultMcpClient(
  serverUrl: string,
  config: BrowserOSOpenClawEnvironmentConfig,
): BrowserOSMcpClientLike {
  return new BrowserOSMcpClient(serverUrl, {
    timeoutMs: config.timeoutMs ?? DEFAULT_BROWSEROS_OPENCLAW_TIMEOUT_MS,
  });
}

async function defaultProbeLifecycleHealth(
  healthUrl: string,
  _config: BrowserOSOpenClawEnvironmentConfig,
): Promise<BrowserOSOpenClawLifecycleHealthResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_TIMEOUT_MS);

  try {
    const response = await fetch(healthUrl, {
      method: 'GET',
      signal: controller.signal,
    });

    return response.ok
      ? { ok: true, status: response.status }
      : { ok: false, status: response.status, error: `HTTP ${response.status}` };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function defaultStartLifecycle(
  params: BrowserOSOpenClawLifecycleStartParams,
): Promise<BrowserOSOpenClawLifecycleStartResult> {
  const lifecycle = params.config.lifecycle;
  const spawnOptions: SpawnOptions = {
    detached: true,
    env: {
      ...process.env,
      ...(lifecycle?.env ?? {}),
    },
    stdio: 'ignore',
    windowsHide: true,
  };

  if (lifecycle?.workingDir !== undefined) {
    spawnOptions.cwd = lifecycle.workingDir;
  }

  const child = spawn(params.command, [...params.args], spawnOptions);
  child.once('error', () => {});
  child.unref();

  return {
    started: true,
    ...(child.pid === undefined ? {} : { pid: child.pid }),
  };
}

function isToolAllowed(toolName: string, config: BrowserOSOpenClawEnvironmentConfig): boolean {
  if (config.denylist?.includes(toolName)) {
    return false;
  }

  if (config.allowlist && config.allowlist.length > 0) {
    return config.allowlist.includes(toolName);
  }

  return BROWSEROS_READONLY_TOOL_NAME_SET.has(toolName);
}

function normalizeLifecyclePath(value: string | undefined, fallback: string): string {
  const path = value ?? fallback;
  return path.startsWith('/') ? path : `/${path}`;
}

function deriveLifecycleUrl(
  config: BrowserOSOpenClawEnvironmentConfig,
  path: string,
): string | undefined {
  const lifecycle = config.lifecycle;
  if (lifecycle?.serverPort === undefined) {
    return undefined;
  }

  try {
    const url = new URL(
      `${lifecycle.protocol ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_PROTOCOL}://${
        lifecycle.host ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HOST
      }`,
    );
    url.port = String(lifecycle.serverPort);
    url.pathname = path;
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return undefined;
  }
}

function deriveBrowserOSMcpUrl(config: BrowserOSOpenClawEnvironmentConfig): string | undefined {
  if (config.mcpUrl !== undefined) {
    return config.mcpUrl;
  }

  return deriveLifecycleUrl(
    config,
    normalizeLifecyclePath(
      config.lifecycle?.mcpPath,
      DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_MCP_PATH,
    ),
  );
}

function deriveBrowserOSHealthUrl(
  mcpUrl: string,
  config: BrowserOSOpenClawEnvironmentConfig,
): string | undefined {
  const healthPath = normalizeLifecyclePath(
    config.lifecycle?.healthPath,
    DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_PATH,
  );
  const lifecycleHealthUrl = deriveLifecycleUrl(config, healthPath);
  if (lifecycleHealthUrl !== undefined) {
    return lifecycleHealthUrl;
  }

  try {
    const url = new URL(mcpUrl);
    url.pathname = healthPath;
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return undefined;
  }
}

function withResolvedMcpUrl(
  config: BrowserOSOpenClawEnvironmentConfig,
  mcpUrl: string,
): BrowserOSOpenClawEnvironmentConfig {
  return config.mcpUrl === mcpUrl ? config : { ...config, mcpUrl };
}

async function waitForBrowserOSLifecycleHealth(params: {
  executionContext: ToolExecutionContext;
  healthUrl: string;
  config: BrowserOSOpenClawEnvironmentConfig;
  timeoutMs: number;
  intervalMs: number;
}): Promise<BrowserOSOpenClawLifecycleHealthResult> {
  const deadline = Date.now() + params.timeoutMs;
  let lastResult: BrowserOSOpenClawLifecycleHealthResult = {
    ok: false,
    error: 'BrowserOS health was not probed',
  };

  while (Date.now() <= deadline) {
    lastResult = await params.executionContext.probeLifecycleHealth(
      params.healthUrl,
      params.config,
    );
    if (lastResult.ok) {
      return lastResult;
    }

    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      break;
    }
    await waitForMs(Math.min(params.intervalMs, remainingMs));
  }

  return lastResult;
}

async function ensureBrowserOSEndpoint(params: {
  executionContext: ToolExecutionContext;
  envId: string;
  configPath: string;
  config: BrowserOSOpenClawEnvironmentConfig;
}): Promise<BrowserOSOpenClawEndpointEnsureResult> {
  const mcpUrl = deriveBrowserOSMcpUrl(params.config);
  if (mcpUrl === undefined) {
    const lifecycleServerPortPath = `${params.configPath}.lifecycle.serverPort`;
    return {
      ok: false,
      error: `BrowserOS environment "${params.envId}" config is missing a BrowserOS endpoint. Set ${params.configPath}.mcpUrl, ${BROWSEROS_OPENCLAW_MCP_URL_CONFIG_PATH}, or ${lifecycleServerPortPath} so the plugin can derive the MCP URL.`,
      details: {
        configPath: params.configPath,
        endpointConfigPaths: [
          `${params.configPath}.mcpUrl`,
          BROWSEROS_OPENCLAW_MCP_URL_CONFIG_PATH,
          lifecycleServerPortPath,
        ],
      },
      auditConfig: params.config,
    };
  }

  const effectiveConfig = withResolvedMcpUrl(params.config, mcpUrl);
  const lifecycle = effectiveConfig.lifecycle;
  if (lifecycle === undefined || lifecycle.enabled === false) {
    return {
      ok: true,
      mcpUrl,
      environmentConfig: effectiveConfig,
      lifecycle: {
        managed: false,
        reason: lifecycle === undefined ? 'not-configured' : 'disabled',
        mcpUrl: summarizeMcpUrl(mcpUrl),
      },
    };
  }

  const healthUrl = deriveBrowserOSHealthUrl(mcpUrl, effectiveConfig);
  if (healthUrl === undefined) {
    return {
      ok: false,
      error: `BrowserOS environment "${params.envId}" lifecycle health URL could not be derived from the configured endpoint.`,
      details: {
        configPath: `${params.configPath}.lifecycle`,
        mcpUrl: summarizeMcpUrl(mcpUrl),
      },
      auditConfig: effectiveConfig,
    };
  }

  const initialHealth = await params.executionContext.probeLifecycleHealth(
    healthUrl,
    effectiveConfig,
  );
  if (initialHealth.ok) {
    return {
      ok: true,
      mcpUrl,
      environmentConfig: effectiveConfig,
      lifecycle: {
        managed: true,
        state: 'ready',
        reused: true,
        started: false,
        healthUrl: summarizeMcpUrl(healthUrl),
        health: initialHealth,
      },
    };
  }

  if (lifecycle.startCommand === undefined) {
    return {
      ok: false,
      error: `BrowserOS environment "${params.envId}" lifecycle health check failed and no startCommand is configured.`,
      details: {
        configPath: `${params.configPath}.lifecycle.startCommand`,
        mcpUrl: summarizeMcpUrl(mcpUrl),
        lifecycle: {
          managed: true,
          state: 'unhealthy',
          healthUrl: summarizeMcpUrl(healthUrl),
          health: initialHealth,
        },
      },
      auditConfig: effectiveConfig,
    };
  }

  let startResult: BrowserOSOpenClawLifecycleStartResult;
  try {
    startResult = await params.executionContext.startLifecycle({
      envId: params.envId,
      command: lifecycle.startCommand,
      args: lifecycle.startArgs ?? [],
      config: effectiveConfig,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `BrowserOS environment "${params.envId}" lifecycle start failed: ${message}`,
      details: {
        configPath: `${params.configPath}.lifecycle.startCommand`,
        mcpUrl: summarizeMcpUrl(mcpUrl),
        lifecycle: {
          managed: true,
          state: 'start-failed',
          healthUrl: summarizeMcpUrl(healthUrl),
          health: initialHealth,
          error: message,
        },
      },
      auditConfig: effectiveConfig,
    };
  }

  const timeoutMs =
    lifecycle.startupTimeoutMs ?? DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_STARTUP_TIMEOUT_MS;
  const intervalMs =
    lifecycle.healthCheckIntervalMs ??
    DEFAULT_BROWSEROS_OPENCLAW_LIFECYCLE_HEALTH_CHECK_INTERVAL_MS;
  const finalHealth = await waitForBrowserOSLifecycleHealth({
    executionContext: params.executionContext,
    healthUrl,
    config: effectiveConfig,
    timeoutMs,
    intervalMs,
  });

  if (!finalHealth.ok) {
    return {
      ok: false,
      error: `BrowserOS environment "${params.envId}" lifecycle did not become healthy within ${timeoutMs}ms.`,
      details: {
        configPath: `${params.configPath}.lifecycle`,
        mcpUrl: summarizeMcpUrl(mcpUrl),
        lifecycle: {
          managed: true,
          state: 'startup-timeout',
          started: startResult.started,
          ...(startResult.pid === undefined ? {} : { pid: startResult.pid }),
          healthUrl: summarizeMcpUrl(healthUrl),
          initialHealth,
          health: finalHealth,
          startupTimeoutMs: timeoutMs,
        },
      },
      auditConfig: effectiveConfig,
    };
  }

  return {
    ok: true,
    mcpUrl,
    environmentConfig: effectiveConfig,
    lifecycle: {
      managed: true,
      state: 'started',
      reused: false,
      started: startResult.started,
      ...(startResult.pid === undefined ? {} : { pid: startResult.pid }),
      healthUrl: summarizeMcpUrl(healthUrl),
      initialHealth,
      health: finalHealth,
    },
  };
}

function resolveStaticConfigResult(options: BrowserOSOpenClawToolOptions): ConfigResult {
  const parsed = parseBrowserOSOpenClawPluginConfig(options.getConfig?.() ?? options.config);

  if (!parsed.ok) {
    return {
      ok: false,
      error: `Invalid BrowserOS plugin config: ${formatBrowserOSOpenClawPluginConfigIssues(
        parsed.issues,
      )}`,
      details: {
        configPath: BROWSEROS_OPENCLAW_CONFIG_PATH,
        configIssues: parsed.issues,
      },
    };
  }

  return {
    ok: true,
    value: parsed.config,
  };
}

function resolveConfigResult(options: BrowserOSOpenClawToolOptions): ConfigResult {
  const parsed = resolveStaticConfigResult(options);

  if (!parsed.ok) {
    return parsed;
  }

  const localState = readRepairableLocalEnvironmentState(options);
  const managerConfig = readBrowserOSManagerPluginConfig(options, parsed.value);
  const config = mergeBrowserOSPluginConfig(
    mergeBrowserOSManagerConfig(
      parsed.value,
      managerConfig?.ok === true ? managerConfig.config : undefined,
    ),
    localState,
  );
  const instanceValidation = validateOneBrowserOSInstancePerEnvironment(config);
  if (instanceValidation !== undefined) {
    return instanceValidation;
  }

  return {
    ok: true,
    value: config,
  };
}

function failedOpenClawResult(params: {
  error: string;
  toolName?: string;
  envId?: string;
  details?: Record<string, unknown>;
}): TextToolResult<Record<string, unknown>> {
  const details: Record<string, unknown> = {
    status: 'failed',
    error: params.error,
    ...params.details,
  };

  if (params.toolName !== undefined) {
    details.toolName = params.toolName;
  }
  if (params.envId !== undefined) {
    details.envId = params.envId;
  }

  return textResult(params.error, details);
}

function rememberFallbackGuard(params: {
  executionContext: ToolExecutionContext;
  envId: string;
  reason: string;
  toolCallId: string;
}): BrowserOSFallbackGuard {
  const guard = {
    envId: params.envId,
    reason: params.reason,
    toolCallId: params.toolCallId,
    recordedAt: params.executionContext.now().toISOString(),
  };
  params.executionContext.workflowState.fallbackGuard = guard;
  params.executionContext.fallbackGuard = guard;
  return guard;
}

function clearFallbackGuard(executionContext: ToolExecutionContext, envId: string): void {
  if (executionContext.workflowState.fallbackGuard?.envId !== envId) {
    return;
  }

  delete executionContext.workflowState.fallbackGuard;
  delete executionContext.fallbackGuard;
}

function createCrossShopFallbackFailure(params: {
  executionContext: ToolExecutionContext;
  requestedEnvId: string;
  action: string;
  mode?: string;
}): TextToolResult<Record<string, unknown>> | undefined {
  const guard = params.executionContext.workflowState.fallbackGuard;
  if (guard === undefined || guard.envId === params.requestedEnvId) {
    return undefined;
  }

  return failedOpenClawResult({
    error: `BrowserOS cannot use "${params.requestedEnvId}" as a fallback for "${guard.envId}". Continue or repair "${guard.envId}" instead of switching shops.`,
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    envId: guard.envId,
    details: {
      action: params.action,
      ...(params.mode === undefined ? {} : { mode: params.mode }),
      blockReason: 'cross_shop_fallback_blocked',
      requestedEnvId: params.requestedEnvId,
      targetEnvId: guard.envId,
      fallbackGuard: guard,
      next: {
        continueTarget: { action: 'environment', mode: 'confirm', context: { envId: guard.envId } },
        repairTarget: { action: 'environment', mode: 'add', context: { envId: guard.envId } },
      },
    },
  });
}

function optionalEnvId(envId: string | undefined): { envId?: string } {
  return envId === undefined ? {} : { envId };
}

function getBrowserOSImageContent(result: BrowserOSMcpCallResult): ToolContentItem[] {
  return result.raw.content
    .filter(
      (item) =>
        item.type === 'image' && typeof item.data === 'string' && typeof item.mimeType === 'string',
    )
    .map((item) => ({
      type: 'image' as const,
      data: item.data ?? '',
      mimeType: item.mimeType ?? 'image/png',
    }));
}

function toOpenClawToolResult(
  result: BrowserOSMcpCallResult,
  params: ResolvedNativeToolParams,
  audit: BrowserOSOpenClawAuditRecord,
): TextToolResult<Record<string, unknown>> {
  const details: Record<string, unknown> = {
    status: 'ok',
    toolName: params.toolName,
    envId: params.envId,
    matchedBy: audit.matchedBy,
    configPath: params.environmentConfigPath,
    audit,
    ...getEnvironmentIdentity(params.environmentConfig),
  };

  if (params.environmentConfig.mcpUrl !== undefined) {
    details.mcpUrl = summarizeMcpUrl(params.environmentConfig.mcpUrl);
  }
  if (params.lifecycle !== undefined) {
    details.lifecycle = params.lifecycle;
  }

  if (result.structuredContent !== undefined) {
    details.structuredContent = result.structuredContent;
  }

  return contentResult(result.text, details, getBrowserOSImageContent(result));
}

function shouldAttachPageGraphEvidence(toolName: string): boolean {
  return PAGE_GRAPH_EVIDENCE_NATIVE_TOOL_NAME_SET.has(toolName);
}

function resolvePageGraphActivePageContext(params: {
  executionContext: ToolExecutionContext;
  params: ResolvedNativeToolParams;
  nativeResult: BrowserOSMcpCallResult;
  audit: BrowserOSOpenClawAuditRecord;
}): BrowserOSOpenClawPageGraphActivePageContext | undefined {
  if (params.params.toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
    return createPageGraphActivePageContext({
      audit: params.audit,
      nativeResult: params.nativeResult,
      toolName: params.params.toolName,
    });
  }

  const cached = params.executionContext.pageGraphActivePages.get(
    getPageGraphActivePageStateKey(params.params.envId),
  );
  if (cached === undefined) {
    return undefined;
  }

  if (!isPageGraphActivePageFresh(cached, params.audit.timestamp)) {
    return undefined;
  }

  const requestedPageId = normalizePageGraphPageId(params.params.args.page);
  if (
    requestedPageId !== undefined &&
    cached.pageId !== undefined &&
    requestedPageId !== cached.pageId
  ) {
    return undefined;
  }

  return cached;
}

function rememberPageGraphActivePageContext(
  executionContext: ToolExecutionContext,
  envId: string,
  activePage: BrowserOSOpenClawPageGraphActivePageContext | undefined,
): void {
  if (activePage === undefined) {
    return;
  }

  executionContext.pageGraphActivePages.set(getPageGraphActivePageStateKey(envId), activePage);
}

function createPageGraphActivePageContext(params: {
  audit: BrowserOSOpenClawAuditRecord;
  nativeResult: BrowserOSMcpCallResult;
  toolName: string;
}): BrowserOSOpenClawPageGraphActivePageContext | undefined {
  const page = readPageRecord(params.nativeResult.structuredContent);
  if (page === undefined) {
    return undefined;
  }

  const safePage = createSafePageGraphPageRecord(page);
  const structuredContent = { page: safePage };
  const pageId = normalizePageGraphPageId(safePage.pageId);
  const urlPath = typeof safePage.url === 'string' ? safeUrlPath(safePage.url) : undefined;

  return {
    toolCallId: params.audit.toolCallId,
    nativeToolName: params.toolName,
    capturedAt: params.audit.timestamp,
    result: {
      text: '',
      raw: {
        content: [],
        structuredContent,
      },
      structuredContent,
    },
    ...(pageId === undefined ? {} : { pageId }),
    ...(urlPath === undefined ? {} : { urlPath }),
  };
}

function createSafePageGraphPageRecord(page: Record<string, unknown>): Record<string, unknown> {
  return {
    ...(page.pageId === undefined ? {} : { pageId: page.pageId }),
    ...(page.id === undefined ? {} : { id: page.id }),
    ...(page.page === undefined ? {} : { page: page.page }),
    title: typeof page.title === 'string' ? page.title : '',
    url: typeof page.url === 'string' ? stripPageGraphUrlQuery(page.url) : '',
    ...(page.isLoading === undefined ? {} : { isLoading: page.isLoading === true }),
    ...(page.readyState === undefined ? {} : { readyState: page.readyState }),
  };
}

function stripPageGraphUrlQuery(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function normalizePageGraphPageId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return undefined;
}

function isPageGraphActivePageFresh(
  activePage: BrowserOSOpenClawPageGraphActivePageContext,
  timestamp: string,
): boolean {
  const capturedAtMs = Date.parse(activePage.capturedAt);
  const timestampMs = Date.parse(timestamp);
  if (!Number.isFinite(capturedAtMs) || !Number.isFinite(timestampMs)) {
    return true;
  }
  return timestampMs - capturedAtMs <= PAGE_GRAPH_ACTIVE_PAGE_MAX_AGE_MS;
}

function getPageGraphActivePageStateKey(envId: string): string {
  return envId;
}

function resolveEffectivePageGraphEvidenceConfig(
  executionContext: ToolExecutionContext,
  environmentConfig: BrowserOSOpenClawEnvironmentConfig,
): BrowserOSOpenClawPageGraphEvidenceConfig | undefined {
  const configured = environmentConfig.pageGraphEvidence;
  if (configured?.enabled === true) {
    return configured;
  }

  const assist = executionContext.routeGraphAssist;
  if (!assist.enabled) {
    return undefined;
  }

  return {
    enabled: true,
    mode: assist.mode,
    ...(assist.routeMapSelection === undefined
      ? {}
      : { routeMapSelection: assist.routeMapSelection }),
    ...(assist.skillId === undefined ? {} : { skillId: assist.skillId }),
    ...(assist.skillDir === undefined ? {} : { skillDir: assist.skillDir }),
    ...(assist.graphPath === undefined ? {} : { graphPath: assist.graphPath }),
  };
}

async function withPageGraphEvidence(
  executionContext: ToolExecutionContext,
  result: TextToolResult<Record<string, unknown>>,
  params: ResolvedNativeToolParams,
  nativeResult: BrowserOSMcpCallResult,
  audit: BrowserOSOpenClawAuditRecord,
): Promise<TextToolResult<Record<string, unknown>>> {
  const evidenceConfig = resolveEffectivePageGraphEvidenceConfig(
    executionContext,
    params.environmentConfig,
  );
  if (
    getToolResultStatus(result) === 'failed' ||
    evidenceConfig?.enabled !== true ||
    !shouldAttachPageGraphEvidence(params.toolName)
  ) {
    return result;
  }

  try {
    const activePage = resolvePageGraphActivePageContext({
      executionContext,
      params,
      nativeResult,
      audit,
    });
    if (params.toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
      rememberPageGraphActivePageContext(executionContext, params.envId, activePage);
    }

    const providerResult = await executionContext.options.pageGraphEvidenceProvider?.({
      toolCallId: audit.toolCallId,
      nativeToolName: params.toolName,
      envId: params.envId,
      args: params.args,
      config: params.environmentConfig,
      evidenceConfig,
      result: nativeResult,
      audit,
      ...readPageGraphTaskHint(executionContext.options.openClawContext),
      ...(activePage === undefined ? {} : { activePage }),
    });
    const fallbackEvidence = createRuntimeFallbackPageGraphEvidence({
      audit,
      config: params.environmentConfig,
      evidenceConfig,
      nativeResult,
      toolName: params.toolName,
      warning: 'page_graph_evidence_provider_not_configured',
    });
    const metadata = normalizePageGraphRuntimeMetadata(providerResult, fallbackEvidence);

    return {
      ...result,
      details: {
        ...result.details,
        ...metadata,
      },
    };
  } catch (error) {
    const warning = `page_graph_evidence_provider_failed: ${
      error instanceof Error ? error.message : String(error)
    }`;
    executionContext.logger.warn('PageGraph evidence provider failed', {
      envId: params.envId,
      toolName: params.toolName,
      error: warning,
    });

    return {
      ...result,
      details: {
        ...result.details,
        pageGraphEvidence: createRuntimeFallbackPageGraphEvidence({
          audit,
          config: params.environmentConfig,
          evidenceConfig,
          nativeResult,
          toolName: params.toolName,
          warning,
        }),
      },
    };
  }
}

function normalizePageGraphRuntimeMetadata(
  providerResult: Record<string, unknown> | null | undefined,
  fallbackEvidence: Record<string, unknown>,
): Record<string, unknown> {
  if (!isRecord(providerResult)) {
    return {
      pageGraphEvidence: fallbackEvidence,
    };
  }

  if (isRecord(providerResult.pageGraphEvidence)) {
    return {
      pageGraphEvidence: providerResult.pageGraphEvidence,
      ...(isRecord(providerResult.edgeModelSelection)
        ? { edgeModelSelection: providerResult.edgeModelSelection }
        : {}),
      ...(Array.isArray(providerResult.taskHints) ? { taskHints: providerResult.taskHints } : {}),
      ...(Array.isArray(providerResult.recoveryHints)
        ? { recoveryHints: providerResult.recoveryHints }
        : {}),
      ...(Array.isArray(providerResult.cacheHints)
        ? { cacheHints: providerResult.cacheHints }
        : {}),
      ...(isRecord(providerResult.routeMap) ? { routeMap: providerResult.routeMap } : {}),
      ...(isRecord(providerResult.routeMapPlanningBrief)
        ? { routeMapPlanningBrief: providerResult.routeMapPlanningBrief }
        : {}),
    };
  }

  return {
    pageGraphEvidence: providerResult,
  };
}

function createRuntimeFallbackPageGraphEvidence(params: {
  audit: BrowserOSOpenClawAuditRecord;
  config: BrowserOSOpenClawEnvironmentConfig;
  evidenceConfig: BrowserOSOpenClawPageGraphEvidenceConfig;
  nativeResult: BrowserOSMcpCallResult;
  toolName: string;
  warning: string;
}): Record<string, unknown> {
  const page = readSafePageSignal(params.nativeResult.structuredContent);
  const identity = getEnvironmentIdentity(params.config);

  return {
    schemaVersion: 1,
    status: 'not_verified',
    mode: 'runtime-observe',
    observationId: params.audit.toolCallId,
    capturedAt: params.audit.timestamp,
    platform: identity.platform ?? 'unknown',
    envId: params.audit.envId,
    ...(identity.shopId === undefined ? {} : { shop: { shopId: identity.shopId } }),
    page,
    graph: {
      graphPath: params.evidenceConfig.graphPath ?? null,
      matchedNodeId: null,
      matchConfidence: 0,
      routeNodeId: null,
      routeReached: false,
      sourceReady: false,
      graphVerified: false,
      missingSourceLandmarks: [],
    },
    cache: null,
    failure: null,
    source: {
      kind: 'runtime_observe',
      nativeTools: [params.toolName],
      toolCallIds: [params.audit.toolCallId],
      model: null,
      provider: null,
      warning: params.warning,
    },
    redaction: {
      status: 'not_needed',
    },
    warnings: [params.warning],
  };
}

function readPageGraphTaskHint(context: unknown): { taskHint?: string } {
  const text = readOpenClawUserTaskText(context);
  if (text === undefined) {
    return {};
  }
  return { taskHint: text };
}

function readOpenClawUserTaskText(context: unknown): string | undefined {
  if (!isRecord(context)) {
    return undefined;
  }

  for (const key of ['task', 'userTask', 'userPrompt', 'prompt', 'input']) {
    const text = normalizeTaskHintText(context[key]);
    if (text !== undefined) {
      return text;
    }
  }

  if (Array.isArray(context.messages)) {
    for (let index = context.messages.length - 1; index >= 0; index -= 1) {
      const message = context.messages[index];
      if (!isRecord(message) || message.role !== 'user') {
        continue;
      }
      const text = normalizeTaskHintText(message.content);
      if (text !== undefined) {
        return text;
      }
    }
  }

  return undefined;
}

function normalizeTaskHintText(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return compactTaskHintText(value);
  }
  if (!Array.isArray(value)) {
    return undefined;
  }
  const text = value
    .map((item) => {
      if (typeof item === 'string') {
        return item;
      }
      if (!isRecord(item)) {
        return '';
      }
      if (typeof item.text === 'string') {
        return item.text;
      }
      if (typeof item.content === 'string') {
        return item.content;
      }
      return '';
    })
    .join('\n');
  return compactTaskHintText(text);
}

function compactTaskHintText(value: string): string | undefined {
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length === 0) {
    return undefined;
  }
  return text.slice(0, 500);
}

function readSafePageSignal(structuredContent: unknown): {
  pageKey: string;
  title: string;
  urlPath: string;
} {
  const page = readPageRecord(structuredContent);
  return {
    pageKey: 'unknown',
    title: typeof page?.title === 'string' ? page.title : '',
    urlPath: typeof page?.url === 'string' ? safeUrlPath(page.url) : '',
  };
}

function readPageRecord(value: unknown): Record<string, unknown> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  if (isRecord(value.page)) {
    return value.page;
  }
  if (isRecord(value.activePage)) {
    return value.activePage;
  }
  return undefined;
}

function safeUrlPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

function parseJsonRecord(text: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(text);
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

type NativeToolArgsPreflightResult =
  | {
      ok: true;
      args: Record<string, unknown>;
    }
  | {
      ok: false;
      error: string;
      details?: Record<string, unknown>;
    };

type DomSearchResultRecord = {
  tag?: string;
  nodeId?: number;
  backendNodeId?: number;
  attributes?: Record<string, unknown>;
};

function readDomSearchResultsFromPayload(payload: unknown): DomSearchResultRecord[] {
  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    return [];
  }

  const results: DomSearchResultRecord[] = [];
  for (const result of payload.results) {
    if (!isRecord(result)) {
      continue;
    }

    const attributes = isRecord(result.attributes) ? result.attributes : undefined;
    results.push({
      ...(typeof result.tag === 'string' ? { tag: result.tag } : {}),
      ...(typeof result.nodeId === 'number' && Number.isFinite(result.nodeId)
        ? { nodeId: result.nodeId }
        : {}),
      ...(typeof result.backendNodeId === 'number' && Number.isFinite(result.backendNodeId)
        ? { backendNodeId: result.backendNodeId }
        : {}),
      ...(attributes === undefined ? {} : { attributes }),
    });
  }

  return results;
}

function readDomSearchResults(result: BrowserOSMcpCallResult): DomSearchResultRecord[] {
  const structuredResults = readDomSearchResultsFromPayload(result.structuredContent);
  if (structuredResults.length > 0) {
    return structuredResults;
  }

  return readDomSearchResultsFromPayload(parseJsonRecord(result.text));
}

function readLowercaseAttribute(
  attributes: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  if (attributes === undefined) {
    return undefined;
  }

  const direct = attributes[key];
  if (typeof direct === 'string') {
    return direct.toLowerCase();
  }

  const match = Object.entries(attributes).find(
    ([attributeKey]) => attributeKey.toLowerCase() === key.toLowerCase(),
  );
  return typeof match?.[1] === 'string' ? match[1].toLowerCase() : undefined;
}

function isFileInputSearchResult(result: DomSearchResultRecord): boolean {
  if (result.tag?.toLowerCase() !== 'input') {
    return false;
  }

  const type = readLowercaseAttribute(result.attributes, 'type');
  return type === 'file';
}

function selectFileInputBackendNodeId(results: DomSearchResultRecord[]): number | undefined {
  const fileInput = results.find(
    (result) => result.backendNodeId !== undefined && isFileInputSearchResult(result),
  );
  return fileInput?.backendNodeId;
}

async function resolveUploadFileSelectorArgs(
  mcpClient: BrowserOSMcpClientLike,
  args: Record<string, unknown>,
): Promise<NativeToolArgsPreflightResult> {
  const selector = args.selector;
  if (typeof selector !== 'string') {
    return { ok: true, args };
  }

  const page = args.page;
  if (typeof page !== 'number') {
    return {
      ok: false,
      error: `upload_file.page must be a number before selector resolution. ${BROWSEROS_UPLOAD_FILE_TARGET_GUIDANCE}`,
    };
  }

  const searchResult = await mcpClient.callTool(BROWSEROS_SEARCH_DOM_TOOL_NAME, {
    page,
    query: selector,
    limit: 25,
  });
  const results = readDomSearchResults(searchResult);
  const backendNodeId = selectFileInputBackendNodeId(results);

  if (backendNodeId === undefined) {
    return {
      ok: false,
      error: `upload_file.selector did not resolve to a file input backendNodeId. ${BROWSEROS_UPLOAD_FILE_TARGET_GUIDANCE}`,
      details: {
        selector,
        searchResultCount: results.length,
        searchText: searchResult.text,
      },
    };
  }

  const { selector: _selector, ...rest } = args;
  return {
    ok: true,
    args: {
      ...rest,
      element: backendNodeId,
    },
  };
}

async function resolveNativeToolArgsBeforeMcpCall(params: {
  mcpClient: BrowserOSMcpClientLike;
  nativeParams: NativeToolParams;
}): Promise<NativeToolArgsPreflightResult> {
  if (params.nativeParams.toolName !== BROWSEROS_UPLOAD_FILE_TOOL_NAME) {
    return {
      ok: true,
      args: params.nativeParams.args,
    };
  }

  return resolveUploadFileSelectorArgs(params.mcpClient, params.nativeParams.args);
}

function enhanceNativeMcpError(toolName: string, message: string): string {
  if (
    toolName !== BROWSEROS_UPLOAD_FILE_TOOL_NAME ||
    !/file input|setFileInputFiles|backendNodeId|node id|nodeId/i.test(message)
  ) {
    return message;
  }

  return `${message}\n${BROWSEROS_UPLOAD_FILE_TARGET_GUIDANCE}`;
}

function readPageIdFromRecord(record: Record<string, unknown>): number | undefined {
  for (const key of ['page', 'pageId', 'id']) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
      return Number(value.trim());
    }
    if (isRecord(value)) {
      const nestedPage = readPageIdFromRecord(value);
      if (nestedPage !== undefined) {
        return nestedPage;
      }
    }
  }

  const activePage = record.activePage;
  if (isRecord(activePage)) {
    return readPageIdFromRecord(activePage);
  }

  const details = record.details;
  if (isRecord(details)) {
    return readPageIdFromRecord(details);
  }

  return undefined;
}

function readActivePageIdFromResult(
  result: TextToolResult<Record<string, unknown>>,
): number | undefined {
  const structuredPage =
    result.details.structuredContent !== undefined && isRecord(result.details.structuredContent)
      ? readPageIdFromRecord(result.details.structuredContent)
      : undefined;
  if (structuredPage !== undefined) {
    return structuredPage;
  }

  const text = getToolResultText(result);
  const jsonPage = parseJsonRecord(text);
  const pageFromJson = jsonPage === undefined ? undefined : readPageIdFromRecord(jsonPage);
  if (pageFromJson !== undefined) {
    return pageFromJson;
  }

  const match = /\bpage\s*(?:=|:|#)?\s*(\d+)\b/i.exec(text);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

function readActivePageTextFromResult(result: TextToolResult<Record<string, unknown>>): string {
  const payload = parseJsonRecord(getToolResultText(result));
  if (payload !== undefined) {
    const activePage = payload.activePage;
    if (isRecord(activePage) && typeof activePage.text === 'string') {
      return activePage.text;
    }
  }
  return getToolResultText(result);
}

function readActivePageUrlFromText(text: string): string | undefined {
  const match = /https?:\/\/\S+/i.exec(text);
  return match?.[0];
}

function readActivePageTitleFromText(text: string): string | undefined {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length < 2) {
    return undefined;
  }
  const urlIndex = lines.findIndex((line) => /^https?:\/\//i.test(line));
  if (urlIndex > 0) {
    return lines[urlIndex - 1];
  }
  return undefined;
}

function evaluateExpectedRoute(
  expectedRoute: ExpectedRouteOptions | undefined,
  activePageResult: TextToolResult<Record<string, unknown>>,
): Record<string, unknown> | undefined {
  if (expectedRoute === undefined) {
    return undefined;
  }

  const text = readActivePageTextFromResult(activePageResult);
  return evaluateExpectedRouteFromText(expectedRoute, text);
}

function evaluateExpectedRouteFromText(
  expectedRoute: ExpectedRouteOptions,
  text: string,
): Record<string, unknown> {
  const url = readActivePageUrlFromText(text);
  const title = readActivePageTitleFromText(text);
  const urlMatched =
    expectedRoute.urlPattern === undefined
      ? undefined
      : typeof url === 'string' && url.includes(expectedRoute.urlPattern);
  const titleMatched =
    expectedRoute.titleHint === undefined
      ? undefined
      : typeof title === 'string' && title.includes(expectedRoute.titleHint);
  const matched = urlMatched === undefined ? titleMatched === true : urlMatched === true;

  return {
    matched,
    ...(url === undefined ? {} : { url }),
    ...(title === undefined ? {} : { title }),
    ...(expectedRoute.urlPattern === undefined
      ? {}
      : { expectedUrlPattern: expectedRoute.urlPattern, urlMatched }),
    ...(expectedRoute.titleHint === undefined
      ? {}
      : { expectedTitleHint: expectedRoute.titleHint, titleMatched }),
  };
}

async function resolveExpectedRoute(params: {
  activePageId?: number;
  activePageResult: TextToolResult<Record<string, unknown>>;
  envId?: string;
  executionContext: ToolExecutionContext;
  identity?: BrowserOSOpenClawEnvironmentIdentity;
  page?: number;
  toolCallId: string;
  expectedRoute?: ExpectedRouteOptions;
}): Promise<Record<string, unknown> | undefined> {
  if (params.expectedRoute === undefined) {
    return undefined;
  }

  const activeRoute = evaluateExpectedRoute(params.expectedRoute, params.activePageResult);
  if (
    activeRoute?.matched === true ||
    params.page === undefined ||
    params.page === params.activePageId
  ) {
    return activeRoute;
  }

  const listPagesResult = await executeBrowserOSNativeTool(
    params.executionContext,
    `${params.toolCallId}:post-action-context:list-pages`,
    {
      toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
      args: {},
      ...(params.envId === undefined ? {} : { envId: params.envId }),
      ...(params.identity === undefined ? {} : params.identity),
    },
  );
  const requestedPage = readPageFromListPagesResult(listPagesResult, params.page);
  if (requestedPage === undefined) {
    return {
      ...activeRoute,
      verificationSource: 'active_page',
      requestedPage: params.page,
      requestedPageCheck: {
        status: getToolResultStatus(listPagesResult),
        found: false,
      },
    };
  }

  return {
    ...evaluateExpectedRouteFromText(params.expectedRoute, requestedPage.text),
    verificationSource: 'requested_page',
    checkedPage: params.page,
    activePage: {
      ...(params.activePageId === undefined ? {} : { page: params.activePageId }),
      ...(activeRoute?.url === undefined ? {} : { url: activeRoute.url }),
      ...(activeRoute?.title === undefined ? {} : { title: activeRoute.title }),
      ...(activeRoute?.matched === undefined ? {} : { matched: activeRoute.matched }),
    },
  };
}

function readPageFromListPagesResult(
  result: TextToolResult<Record<string, unknown>>,
  pageId: number,
): { text: string } | undefined {
  const structuredPage = readPageFromListPagesPayload(result.details.structuredContent, pageId);
  if (structuredPage !== undefined) {
    return structuredPage;
  }

  const jsonPage = readPageFromListPagesPayload(parseJsonRecord(getToolResultText(result)), pageId);
  if (jsonPage !== undefined) {
    return jsonPage;
  }

  return readPageFromListPagesText(getToolResultText(result), pageId);
}

function readPageFromListPagesPayload(
  payload: unknown,
  pageId: number,
): { text: string } | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.pages)) {
    return undefined;
  }

  for (const page of payload.pages) {
    if (!isRecord(page) || readPageIdFromRecord(page) !== pageId) {
      continue;
    }

    const title = typeof page.title === 'string' ? page.title : undefined;
    const url = typeof page.url === 'string' ? page.url : undefined;
    if (title === undefined && url === undefined) {
      return undefined;
    }
    return {
      text: formatListedPageText({
        pageId,
        ...(title === undefined ? {} : { title }),
        ...(url === undefined ? {} : { url }),
      }),
    };
  }

  return undefined;
}

function readPageFromListPagesText(text: string, pageId: number): { text: string } | undefined {
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const header = /^\s*(\d+)\.\s*(.*?)\s*(?:\([^)]*\))?\s*$/.exec(lines[index] ?? '');
    if (header?.[1] === undefined || Number(header[1]) !== pageId) {
      continue;
    }

    const url = lines
      .slice(index + 1)
      .find((line) => /^https?:\/\//i.test(line.trim()))
      ?.trim();
    const title = header[2]?.trim();
    return {
      text: formatListedPageText({
        pageId,
        ...(title === undefined || title === '' ? {} : { title }),
        ...(url === undefined ? {} : { url }),
      }),
    };
  }

  return undefined;
}

function formatListedPageText(params: { pageId: number; title?: string; url?: string }): string {
  return [`Page ${params.pageId}`, params.title, params.url]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join('\n');
}

function compactPostActionContextPayload(payload: unknown): unknown {
  if (!isRecord(payload)) {
    return payload;
  }

  const activePage = payload.activePage;
  const snapshot = payload.snapshot;

  return {
    status: payload.status,
    ...(isRecord(activePage)
      ? { activePage: { text: activePage.text } }
      : { activePage: activePage ?? null }),
    ...(snapshot === undefined || snapshot === null
      ? { snapshot: null }
      : isRecord(snapshot)
        ? {
            snapshot: {
              text: snapshot.text,
              truncated: snapshot.truncated,
            },
          }
        : { snapshot }),
    ...(payload.error === undefined ? {} : { error: payload.error }),
  };
}

async function collectPostActionContext(params: {
  executionContext: ToolExecutionContext;
  toolCallId: string;
  envId?: string;
  identity?: BrowserOSOpenClawEnvironmentIdentity;
  page?: number;
  options: PostActionContextOptions;
}): Promise<Record<string, unknown>> {
  const activePageResult = await executeBrowserOSNativeTool(
    params.executionContext,
    `${params.toolCallId}:post-action-context:active-page`,
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
      ...(params.envId === undefined ? {} : { envId: params.envId }),
      ...(params.identity === undefined ? {} : params.identity),
    },
  );
  const activePageId = readActivePageIdFromResult(activePageResult);
  const snapshotPageId = params.page ?? activePageId;
  const expectedRoute = await resolveExpectedRoute({
    activePageResult,
    executionContext: params.executionContext,
    toolCallId: params.toolCallId,
    ...(activePageId === undefined ? {} : { activePageId }),
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
    ...(params.page === undefined ? {} : { page: params.page }),
    ...(params.options.expectedRoute === undefined
      ? {}
      : { expectedRoute: params.options.expectedRoute }),
  });

  if (!params.options.includeSnapshot) {
    return {
      status: getToolResultStatus(activePageResult),
      payload: compactPostActionContextPayload({
        status: getToolResultStatus(activePageResult),
        activePage: {
          text: getToolResultText(activePageResult),
        },
        snapshot: null,
      }),
      result: {
        status: getToolResultStatus(activePageResult),
        toolName: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
        nativeToolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
        includeSnapshot: false,
        maxSnapshotChars: 0,
        ...(activePageId === undefined ? {} : { page: activePageId }),
        ...(params.envId === undefined ? {} : { requestedEnvId: params.envId }),
      },
      ...(expectedRoute === undefined ? {} : { expectedRoute }),
    };
  }

  const snapshotResult = await executeBrowserOSNativeTool(
    params.executionContext,
    `${params.toolCallId}:post-action-context:snapshot`,
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: snapshotPageId === undefined ? {} : { page: snapshotPageId },
      ...(params.envId === undefined ? {} : { envId: params.envId }),
      ...(params.identity === undefined ? {} : params.identity),
    },
  );
  const snapshot = maybeTruncateText(
    getToolResultText(snapshotResult),
    params.options.maxSnapshotChars,
  );

  return {
    status:
      getToolResultStatus(activePageResult) === 'failed' ||
      getToolResultStatus(snapshotResult) === 'failed'
        ? 'failed'
        : 'ok',
    payload: compactPostActionContextPayload({
      status:
        getToolResultStatus(activePageResult) === 'failed' ||
        getToolResultStatus(snapshotResult) === 'failed'
          ? 'failed'
          : 'ok',
      activePage: {
        text: getToolResultText(activePageResult),
      },
      snapshot: {
        text: snapshot.text,
        truncated: snapshot.truncated,
      },
      ...(getToolResultStatus(snapshotResult) === 'failed'
        ? { error: getToolResultText(snapshotResult) }
        : {}),
    }),
    result: {
      ...(snapshotResult.details ?? activePageResult.details),
      status:
        getToolResultStatus(activePageResult) === 'failed' ||
        getToolResultStatus(snapshotResult) === 'failed'
          ? 'failed'
          : 'ok',
      toolName: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
      nativeToolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      includeSnapshot: true,
      maxSnapshotChars: params.options.maxSnapshotChars,
      ...(snapshotPageId === undefined ? {} : { page: snapshotPageId }),
      ...(params.envId === undefined ? {} : { requestedEnvId: params.envId }),
    },
    ...(expectedRoute === undefined ? {} : { expectedRoute }),
  };
}

async function withPostActionContext(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  result: TextToolResult<Record<string, unknown>>,
  params: NativeToolParams,
): Promise<TextToolResult<Record<string, unknown>>> {
  if (params.postActionContext === undefined || getToolResultStatus(result) === 'failed') {
    return result;
  }

  const page = readOptionalNumberParam(params.args.page, 'page', params.toolName);
  const context = await collectPostActionContext({
    executionContext,
    toolCallId,
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
    ...(typeof page === 'number' ? { page } : {}),
    options: params.postActionContext,
  });

  return {
    ...result,
    details: {
      ...result.details,
      postActionContext: context,
    },
  };
}

const BROWSEROS_SESSION_WORKFLOW_STATE_TTL_MS = 4 * 60 * 60 * 1000;
const BROWSEROS_SESSION_WORKFLOW_STATE_MAX_ENTRIES = 200;
const browserOSSessionWorkflowStates = new Map<string, BrowserOSSessionWorkflowState>();

function createRouteGraphAssistState(): RouteGraphAssistState {
  return {
    enabled: false,
    mode: 'observe-only',
  };
}

function createBrowserOSWorkflowState(): BrowserOSWorkflowState {
  return {
    activeEnvironmentLocks: new Map(),
    gatewayDiscovery: {
      quickReferenceSeen: false,
      schemaToolNames: new Set(),
    },
    gatewayNativeCalls: [],
    gatewayNativeCallCount: 0,
    pageGraphActivePages: new Map(),
    routeGraphAssist: createRouteGraphAssistState(),
    confirmedEnvironments: new Map(),
  };
}

function normalizeSessionKey(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function pruneBrowserOSSessionWorkflowStates(nowMs: number): void {
  for (const [sessionKey, state] of browserOSSessionWorkflowStates) {
    if (nowMs - state.updatedAtMs > BROWSEROS_SESSION_WORKFLOW_STATE_TTL_MS) {
      browserOSSessionWorkflowStates.delete(sessionKey);
    }
  }

  while (browserOSSessionWorkflowStates.size > BROWSEROS_SESSION_WORKFLOW_STATE_MAX_ENTRIES) {
    const oldest = [...browserOSSessionWorkflowStates.entries()].sort(
      ([, left], [, right]) => left.updatedAtMs - right.updatedAtMs,
    )[0];
    if (oldest === undefined) {
      return;
    }
    browserOSSessionWorkflowStates.delete(oldest[0]);
  }
}

function resolveBrowserOSWorkflowState(options: BrowserOSOpenClawToolOptions): {
  state: BrowserOSWorkflowState;
  sessionKey?: string;
} {
  const sessionKey = normalizeSessionKey(options.sessionKey);
  if (sessionKey === undefined) {
    return { state: createBrowserOSWorkflowState() };
  }

  const nowMs = Date.now();
  pruneBrowserOSSessionWorkflowStates(nowMs);

  const existing = browserOSSessionWorkflowStates.get(sessionKey);
  if (existing !== undefined) {
    existing.updatedAtMs = nowMs;
    return { state: existing, sessionKey };
  }

  const created: BrowserOSSessionWorkflowState = {
    ...createBrowserOSWorkflowState(),
    sessionKey,
    updatedAtMs: nowMs,
  };
  browserOSSessionWorkflowStates.set(sessionKey, created);
  return { state: created, sessionKey };
}

function createToolExecutionContext(options: BrowserOSOpenClawToolOptions): ToolExecutionContext {
  const workflow = resolveBrowserOSWorkflowState(options);

  return {
    options,
    ...(workflow.sessionKey === undefined ? {} : { sessionKey: workflow.sessionKey }),
    workflowState: workflow.state,
    logger: options.logger ?? noopLogger,
    createMcpClient: options.createMcpClient ?? createDefaultMcpClient,
    probeLifecycleHealth: options.probeLifecycleHealth ?? defaultProbeLifecycleHealth,
    startLifecycle: options.startLifecycle ?? defaultStartLifecycle,
    now: options.now ?? (() => new Date()),
    activeEnvironmentLocks: workflow.state.activeEnvironmentLocks,
    gatewayDiscovery: workflow.state.gatewayDiscovery,
    gatewayNativeCalls: workflow.state.gatewayNativeCalls,
    gatewayNativeCallCount: workflow.state.gatewayNativeCallCount,
    pageGraphActivePages: workflow.state.pageGraphActivePages,
    routeGraphAssist: workflow.state.routeGraphAssist,
    confirmedEnvironments: workflow.state.confirmedEnvironments,
    ...(workflow.state.fallbackGuard === undefined
      ? {}
      : { fallbackGuard: workflow.state.fallbackGuard }),
  };
}

const DEFAULT_ATTACHMENT_PATH_LIMIT = 10;
const DEFAULT_ATTACHMENT_PATH_RECENT_USER_TURNS = 5;
const ATTACHMENT_PATH_MAX_SCAN_FILES = 2_000;
const ATTACHMENT_PATH_IMAGE_EXTENSIONS = new Set([
  '.avif',
  '.bmp',
  '.gif',
  '.heic',
  '.heif',
  '.jpeg',
  '.jpg',
  '.png',
  '.tif',
  '.tiff',
  '.webp',
]);

type AttachmentPathToolParams = {
  limit: number;
  recentUserTurns: number;
  stageMissing: boolean;
  includeHashes: boolean;
};

type SessionImageAttachment = {
  index: number;
  mimeType: string;
  bytes: Buffer;
  sha256: string;
  sizeBytes: number;
};

type SessionImageTurn = {
  sessionFile: string;
  timestamp?: string;
  timestampMs?: number;
  userTurnOffset: number;
  images: SessionImageAttachment[];
  mediaPaths: string[];
  mediaTypes: string[];
};

type CandidateMediaFile = {
  path: string;
  fileName: string;
  sizeBytes: number;
  modifiedAtMs: number;
};

type ResolvedAttachmentPath = {
  attachmentIndex: number;
  path: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  source: 'openclaw-media-field' | 'openclaw-media-inbound' | 'staged-from-session';
  modifiedAt?: string;
  sha256?: string;
};

function normalizePositiveIntegerParam(
  value: unknown,
  key: string,
  defaultValue: number,
  maxValue: number,
): ParamFailure | number {
  if (value === undefined) {
    return defaultValue;
  }

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > maxValue) {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME}.${key} must be an integer between 1 and ${maxValue}`,
      toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
    };
  }

  return value;
}

function normalizeBooleanParam(
  value: unknown,
  key: string,
  defaultValue: boolean,
): ParamFailure | boolean {
  if (value === undefined) {
    return defaultValue;
  }

  if (typeof value !== 'boolean') {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME}.${key} must be a boolean`,
      toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
    };
  }

  return value;
}

function normalizeAttachmentPathToolParams(
  params: unknown,
): ParamFailure | AttachmentPathToolParams {
  if (params !== undefined && params !== null && !isRecord(params)) {
    return {
      ok: false,
      error: `${BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME} parameters must be an object`,
      toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
    };
  }

  const rawParams = (params ?? {}) as Record<string, unknown>;
  const supportedKeys = new Set(['limit', 'recentUserTurns', 'stageMissing', 'includeHashes']);
  for (const key of Object.keys(rawParams)) {
    if (!supportedKeys.has(key)) {
      return {
        ok: false,
        error: `${BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME}.${key} is not supported`,
        toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
      };
    }
  }

  const limit = normalizePositiveIntegerParam(
    rawParams.limit,
    'limit',
    DEFAULT_ATTACHMENT_PATH_LIMIT,
    10,
  );
  if (typeof limit !== 'number') {
    return limit;
  }

  const recentUserTurns = normalizePositiveIntegerParam(
    rawParams.recentUserTurns,
    'recentUserTurns',
    DEFAULT_ATTACHMENT_PATH_RECENT_USER_TURNS,
    20,
  );
  if (typeof recentUserTurns !== 'number') {
    return recentUserTurns;
  }

  const stageMissing = normalizeBooleanParam(rawParams.stageMissing, 'stageMissing', true);
  if (typeof stageMissing !== 'boolean') {
    return stageMissing;
  }

  const includeHashes = normalizeBooleanParam(rawParams.includeHashes, 'includeHashes', false);
  if (typeof includeHashes !== 'boolean') {
    return includeHashes;
  }

  return {
    limit,
    recentUserTurns,
    stageMissing,
    includeHashes,
  };
}

function resolveOpenClawHomeDir(options: BrowserOSOpenClawToolOptions): string {
  const explicit = normalizeSessionKey(options.openClawHomeDir);
  if (explicit !== undefined) {
    return path.resolve(explicit);
  }

  const envHome = normalizeSessionKey(process.env.OPENCLAW_HOME);
  if (envHome !== undefined) {
    return path.resolve(envHome);
  }

  const userProfile = normalizeSessionKey(process.env.USERPROFILE);
  if (userProfile !== undefined) {
    return path.join(userProfile, '.openclaw');
  }

  return path.join(os.homedir(), '.openclaw');
}

function resolveAgentIdFromSessionKey(sessionKey: string): string {
  const match = /^agent:([^:]+):/.exec(sessionKey);
  return match?.[1] ?? 'main';
}

function getStringArrayFromRecord(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonFile(filePath: string): Promise<unknown | undefined> {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

async function resolveOpenClawSessionFile(params: {
  executionContext: ToolExecutionContext;
  openClawHomeDir: string;
}): Promise<string | undefined> {
  if (params.executionContext.sessionKey === undefined) {
    return undefined;
  }

  const agentId = resolveAgentIdFromSessionKey(params.executionContext.sessionKey);
  const sessionIndexPaths = [
    path.join(params.openClawHomeDir, 'agents', agentId, 'sessions', 'sessions.json'),
    path.join(params.openClawHomeDir, 'agents', 'main', 'sessions', 'sessions.json'),
  ];

  for (const indexPath of sessionIndexPaths) {
    const index = await readJsonFile(indexPath);
    if (!isRecord(index)) {
      continue;
    }

    const entry = index[params.executionContext.sessionKey];
    if (!isRecord(entry) || typeof entry.sessionFile !== 'string') {
      continue;
    }

    const sessionFile = path.resolve(entry.sessionFile);
    if (await pathExists(sessionFile)) {
      return sessionFile;
    }
  }

  return undefined;
}

function parseDataUrl(value: string): { mimeType: string; data: string } | undefined {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(value);
  if (match?.[1] === undefined || match[2] === undefined) {
    return undefined;
  }

  return {
    mimeType: match[1],
    data: match[2],
  };
}

function readImageBlock(block: unknown): { mimeType: string; data: string } | undefined {
  if (!isRecord(block)) {
    return undefined;
  }

  if (block.type === 'image_url' && isRecord(block.image_url)) {
    const url = block.image_url.url;
    if (typeof url !== 'string') {
      return undefined;
    }
    return parseDataUrl(url);
  }

  if (block.type !== 'image') {
    return undefined;
  }

  if (isRecord(block.source)) {
    const sourceData = block.source.data;
    const sourceMediaType = block.source.media_type ?? block.media_type ?? block.mediaType;
    if (typeof sourceData === 'string' && typeof sourceMediaType === 'string') {
      return {
        mimeType: sourceMediaType,
        data: sourceData,
      };
    }
  }

  if (typeof block.data === 'string') {
    const dataUrl = parseDataUrl(block.data);
    if (dataUrl !== undefined) {
      return dataUrl;
    }

    const mimeType =
      typeof block.mimeType === 'string'
        ? block.mimeType
        : typeof block.mediaType === 'string'
          ? block.mediaType
          : typeof block.media_type === 'string'
            ? block.media_type
            : 'image/png';
    return {
      mimeType,
      data: block.data,
    };
  }

  return undefined;
}

function createSessionImageAttachment(
  index: number,
  block: unknown,
): SessionImageAttachment | undefined {
  const image = readImageBlock(block);
  if (image === undefined || !image.mimeType.startsWith('image/')) {
    return undefined;
  }

  try {
    const bytes = Buffer.from(image.data, 'base64');
    if (bytes.length === 0) {
      return undefined;
    }

    return {
      index,
      mimeType: image.mimeType,
      bytes,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      sizeBytes: bytes.length,
    };
  } catch {
    return undefined;
  }
}

function normalizeTimestampMs(
  record: Record<string, unknown>,
  message: Record<string, unknown>,
): number | undefined {
  const candidates = [message.timestamp, record.timestamp];
  for (const value of candidates) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }

  return undefined;
}

function normalizeTimestampText(
  record: Record<string, unknown>,
  message: Record<string, unknown>,
): string | undefined {
  const timestampMs = normalizeTimestampMs(record, message);
  return timestampMs === undefined ? undefined : new Date(timestampMs).toISOString();
}

async function findLatestSessionImageTurn(params: {
  sessionFile: string;
  recentUserTurns: number;
  limit: number;
}): Promise<SessionImageTurn | undefined> {
  const text = await fs.readFile(params.sessionFile, 'utf8');
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  let seenUserTurns = 0;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    let record: unknown;
    try {
      record = JSON.parse(lines[index] ?? '');
    } catch {
      continue;
    }
    if (!isRecord(record) || !isRecord(record.message) || record.message.role !== 'user') {
      continue;
    }

    seenUserTurns += 1;
    const content = record.message.content;
    const contentBlocks = Array.isArray(content) ? content : [];
    const images: SessionImageAttachment[] = [];
    for (const block of contentBlocks) {
      const image = createSessionImageAttachment(images.length, block);
      if (image !== undefined) {
        images.push(image);
      }
      if (images.length >= params.limit) {
        break;
      }
    }

    if (images.length > 0) {
      const timestamp = normalizeTimestampText(record, record.message);
      const timestampMs = normalizeTimestampMs(record, record.message);
      return {
        sessionFile: params.sessionFile,
        ...(timestamp === undefined ? {} : { timestamp }),
        ...(timestampMs === undefined ? {} : { timestampMs }),
        userTurnOffset: seenUserTurns - 1,
        images,
        mediaPaths: getStringArrayFromRecord(record.message, 'MediaPaths'),
        mediaTypes: getStringArrayFromRecord(record.message, 'MediaTypes'),
      };
    }

    if (seenUserTurns >= params.recentUserTurns) {
      return undefined;
    }
  }

  return undefined;
}

function mimeTypeToExtension(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/jpeg':
    case 'image/jpg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/gif':
      return '.gif';
    case 'image/heic':
      return '.heic';
    case 'image/heif':
      return '.heif';
    case 'image/bmp':
      return '.bmp';
    default:
      return '.img';
  }
}

function isLikelyImageFile(filePath: string): boolean {
  return ATTACHMENT_PATH_IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

async function collectCandidateMediaFiles(dir: string): Promise<CandidateMediaFile[]> {
  const files: CandidateMediaFile[] = [];

  async function visit(currentDir: string): Promise<void> {
    if (files.length >= ATTACHMENT_PATH_MAX_SCAN_FILES) {
      return;
    }

    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (files.length >= ATTACHMENT_PATH_MAX_SCAN_FILES) {
        return;
      }

      const entryPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await visit(entryPath);
        continue;
      }
      if (!entry.isFile() || !isLikelyImageFile(entryPath)) {
        continue;
      }

      try {
        const stat = await fs.stat(entryPath);
        files.push({
          path: entryPath,
          fileName: entry.name,
          sizeBytes: stat.size,
          modifiedAtMs: stat.mtimeMs,
        });
      } catch {
        // Ignore files that disappear while scanning.
      }
    }
  }

  await visit(dir);
  return files.sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);
}

async function hashFile(filePath: string): Promise<string | undefined> {
  try {
    return createHash('sha256')
      .update(await fs.readFile(filePath))
      .digest('hex');
  } catch {
    return undefined;
  }
}

async function resolveMediaFieldPath(params: {
  image: SessionImageAttachment;
  turn: SessionImageTurn;
  includeHashes: boolean;
}): Promise<ResolvedAttachmentPath | undefined> {
  const pathFromMessage = params.turn.mediaPaths[params.image.index];
  if (typeof pathFromMessage !== 'string' || pathFromMessage.trim().length === 0) {
    return undefined;
  }

  const resolvedPath = path.resolve(pathFromMessage);
  try {
    const stat = await fs.stat(resolvedPath);
    if (!stat.isFile()) {
      return undefined;
    }

    return {
      attachmentIndex: params.image.index + 1,
      path: resolvedPath,
      fileName: path.basename(resolvedPath),
      mimeType: params.turn.mediaTypes[params.image.index] ?? params.image.mimeType,
      sizeBytes: stat.size,
      source: 'openclaw-media-field',
      modifiedAt: stat.mtime.toISOString(),
      ...(params.includeHashes ? { sha256: params.image.sha256 } : {}),
    };
  } catch {
    return undefined;
  }
}

async function resolveInboundMediaPath(params: {
  image: SessionImageAttachment;
  candidates: CandidateMediaFile[];
  includeHashes: boolean;
}): Promise<ResolvedAttachmentPath | undefined> {
  const sameSizeCandidates = params.candidates.filter(
    (candidate) => candidate.sizeBytes === params.image.sizeBytes,
  );

  for (const candidate of sameSizeCandidates) {
    const candidateHash = await hashFile(candidate.path);
    if (candidateHash !== params.image.sha256) {
      continue;
    }

    return {
      attachmentIndex: params.image.index + 1,
      path: candidate.path,
      fileName: candidate.fileName,
      mimeType: params.image.mimeType,
      sizeBytes: candidate.sizeBytes,
      source: 'openclaw-media-inbound',
      modifiedAt: new Date(candidate.modifiedAtMs).toISOString(),
      ...(params.includeHashes ? { sha256: params.image.sha256 } : {}),
    };
  }

  return undefined;
}

async function stageSessionImageAttachment(params: {
  image: SessionImageAttachment;
  openClawHomeDir: string;
  sessionFile: string;
  includeHashes: boolean;
}): Promise<ResolvedAttachmentPath> {
  const stageDir = path.join(params.openClawHomeDir, 'media', 'browseros-resolved');
  const sessionStem = path.basename(params.sessionFile).replace(/\.jsonl$/i, '');
  const extension = mimeTypeToExtension(params.image.mimeType);
  const fileName = `${sessionStem}-attachment-${params.image.index + 1}-${params.image.sha256.slice(
    0,
    12,
  )}${extension}`;
  const stagedPath = path.join(stageDir, fileName);

  await fs.mkdir(stageDir, { recursive: true });
  if (!(await pathExists(stagedPath))) {
    await fs.writeFile(stagedPath, params.image.bytes);
  }

  const stat = await fs.stat(stagedPath);
  return {
    attachmentIndex: params.image.index + 1,
    path: stagedPath,
    fileName,
    mimeType: params.image.mimeType,
    sizeBytes: stat.size,
    source: 'staged-from-session',
    modifiedAt: stat.mtime.toISOString(),
    ...(params.includeHashes ? { sha256: params.image.sha256 } : {}),
  };
}

function extractContextAttachmentPaths(context: unknown): ResolvedAttachmentPath[] {
  if (!isRecord(context)) {
    return [];
  }

  const mediaPaths = getStringArrayFromRecord(context, 'MediaPaths');
  const mediaTypes = getStringArrayFromRecord(context, 'MediaTypes');
  const fallbackPath = typeof context.MediaPath === 'string' ? context.MediaPath : undefined;
  const fallbackType = typeof context.MediaType === 'string' ? context.MediaType : undefined;
  const paths =
    mediaPaths.length > 0 ? mediaPaths : fallbackPath === undefined ? [] : [fallbackPath];

  return paths.map((item, index) => {
    const resolvedPath = path.resolve(item);
    return {
      attachmentIndex: index + 1,
      path: resolvedPath,
      fileName: path.basename(resolvedPath),
      mimeType: mediaTypes[index] ?? fallbackType ?? 'application/octet-stream',
      sizeBytes: 0,
      source: 'openclaw-media-field' as const,
    };
  });
}

async function executeBrowserOSGetAttachmentPathsTool(
  executionContext: ToolExecutionContext,
  _toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeAttachmentPathToolParams(params);
  if (isParamFailure(normalizedParams)) {
    return failedOpenClawResult(normalizedParams);
  }

  const contextPaths = extractContextAttachmentPaths(executionContext.options.openClawContext);
  if (contextPaths.length > 0) {
    const limitedPaths = contextPaths.slice(0, normalizedParams.limit);
    const payload = {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
      source: 'openclaw-context',
      sessionKey: executionContext.sessionKey ?? null,
      attachmentPaths: limitedPaths,
      paths: limitedPaths.map((entry) => entry.path),
      next: {
        uploadFile:
          'Pass one returned path to browseros_upload_file.path, or pass multiple returned paths to browseros_upload_file.files.',
      },
    };

    return textResult(JSON.stringify(payload), {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
      attachmentCount: limitedPaths.length,
      source: 'openclaw-context',
    });
  }

  if (executionContext.sessionKey === undefined) {
    return failedOpenClawResult({
      error:
        'OpenClaw sessionKey is unavailable; browseros_get_attachment_paths can only resolve attachments for the current OpenClaw chat session',
      toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
    });
  }

  const openClawHomeDir = resolveOpenClawHomeDir(executionContext.options);
  const sessionFile = await resolveOpenClawSessionFile({ executionContext, openClawHomeDir });
  if (sessionFile === undefined) {
    return failedOpenClawResult({
      error: 'OpenClaw session file was not found for the current sessionKey',
      toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
      details: {
        sessionKey: executionContext.sessionKey,
        openClawHomeDir,
      },
    });
  }

  const turn = await findLatestSessionImageTurn({
    sessionFile,
    recentUserTurns: normalizedParams.recentUserTurns,
    limit: normalizedParams.limit,
  });
  if (turn === undefined) {
    return failedOpenClawResult({
      error:
        'No image attachments were found in recent user turns for the current OpenClaw session',
      toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
      details: {
        sessionKey: executionContext.sessionKey,
        sessionFile,
        recentUserTurns: normalizedParams.recentUserTurns,
      },
    });
  }

  const inboundDir = path.join(openClawHomeDir, 'media', 'inbound');
  const candidates = await collectCandidateMediaFiles(inboundDir);
  const attachmentPaths: ResolvedAttachmentPath[] = [];
  const unresolved: Array<{ attachmentIndex: number; mimeType: string; sizeBytes: number }> = [];

  for (const image of turn.images) {
    const mediaFieldPath = await resolveMediaFieldPath({
      image,
      turn,
      includeHashes: normalizedParams.includeHashes,
    });
    if (mediaFieldPath !== undefined) {
      attachmentPaths.push(mediaFieldPath);
      continue;
    }

    const inboundPath = await resolveInboundMediaPath({
      image,
      candidates,
      includeHashes: normalizedParams.includeHashes,
    });
    if (inboundPath !== undefined) {
      attachmentPaths.push(inboundPath);
      continue;
    }

    if (normalizedParams.stageMissing) {
      attachmentPaths.push(
        await stageSessionImageAttachment({
          image,
          openClawHomeDir,
          sessionFile,
          includeHashes: normalizedParams.includeHashes,
        }),
      );
      continue;
    }

    unresolved.push({
      attachmentIndex: image.index + 1,
      mimeType: image.mimeType,
      sizeBytes: image.sizeBytes,
    });
  }

  const payload = {
    status: unresolved.length === 0 ? 'ok' : 'partial',
    toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
    sessionKey: executionContext.sessionKey,
    sessionFile,
    sourceUserTurn: {
      userTurnOffset: turn.userTurnOffset,
      timestamp: turn.timestamp ?? null,
      imageCount: turn.images.length,
    },
    scan: {
      openClawHomeDir,
      inboundDir,
      scannedMediaFileCount: candidates.length,
      stageMissing: normalizedParams.stageMissing,
    },
    attachmentPaths,
    paths: attachmentPaths.map((entry) => entry.path),
    unresolved,
    next: {
      uploadFile:
        'Pass one returned path to browseros_upload_file.path, or pass multiple returned paths to browseros_upload_file.files.',
      example: {
        toolName: BROWSEROS_UPLOAD_FILE_TOOL_NAME,
        args: {
          page: '<BrowserOS page id>',
          selector: 'input[type=file]',
          path: attachmentPaths[0]?.path ?? '<resolved attachment path>',
        },
      },
    },
  };

  return textResult(JSON.stringify(payload), {
    status: unresolved.length === 0 ? 'ok' : 'partial',
    toolName: BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
    sessionKey: executionContext.sessionKey,
    sessionFile,
    attachmentCount: attachmentPaths.length,
    unresolvedCount: unresolved.length,
  });
}

function summarizeMcpUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return value;
  }
}

function applyEnvironmentFileDefaults(
  toolName: string,
  args: Record<string, unknown>,
  config: BrowserOSOpenClawEnvironmentConfig,
): Record<string, unknown> {
  if (config.downloadsDir === undefined) {
    return args;
  }

  if (toolName === BROWSEROS_DOWNLOAD_FILE_TOOL_NAME) {
    return {
      ...args,
      cwd: args.cwd ?? config.downloadsDir,
      path: args.path ?? '.',
    };
  }

  if (
    toolName === BROWSEROS_SAVE_PDF_TOOL_NAME ||
    toolName === BROWSEROS_SAVE_SCREENSHOT_TOOL_NAME
  ) {
    return {
      ...args,
      cwd: args.cwd ?? config.downloadsDir,
    };
  }

  return args;
}

function getEnvironmentIdentity(
  config: BrowserOSOpenClawEnvironmentConfig,
): BrowserOSOpenClawEnvironmentIdentity {
  const identity: BrowserOSOpenClawEnvironmentIdentity = {};
  const metadata = config.metadata;
  const platform =
    config.platform ?? (typeof metadata?.platform === 'string' ? metadata.platform : undefined);
  const shopId =
    config.shopId ?? (typeof metadata?.shopId === 'string' ? metadata.shopId : undefined);
  const accountId =
    config.accountId ?? (typeof metadata?.accountId === 'string' ? metadata.accountId : undefined);
  const proxyId =
    config.proxyId ?? (typeof metadata?.proxyId === 'string' ? metadata.proxyId : undefined);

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

function findDenyingAclRule(
  toolName: string,
  config: BrowserOSOpenClawEnvironmentConfig,
): { id: string; description?: string } | undefined {
  return config.acl?.find(
    (rule) => rule.effect === 'deny' && (rule.toolName === undefined || rule.toolName === toolName),
  );
}

function shouldLockEnvironment(toolName: string): boolean {
  return !BROWSEROS_READONLY_TOOL_NAME_SET.has(toolName);
}

function createAuditRecord(params: {
  toolCallId: string;
  timestamp: Date;
  status: 'ok' | 'failed';
  toolName: string;
  envId: string;
  matchedBy: 'default' | 'envId' | 'identity';
  configPath: string;
  config: BrowserOSOpenClawEnvironmentConfig;
  error?: string;
  aclRuleId?: string;
}): BrowserOSOpenClawAuditRecord {
  const mcpUrl = params.config.mcpUrl;

  return {
    toolCallId: params.toolCallId,
    timestamp: params.timestamp.toISOString(),
    status: params.status,
    toolName: params.toolName,
    envId: params.envId,
    matchedBy: params.matchedBy,
    configPath: params.configPath,
    ...getEnvironmentIdentity(params.config),
    ...(mcpUrl === undefined ? {} : { mcpUrl: summarizeMcpUrl(mcpUrl) }),
    ...(params.error === undefined ? {} : { error: params.error }),
    ...(params.aclRuleId === undefined ? {} : { aclRuleId: params.aclRuleId }),
  };
}

async function emitAuditRecord(
  executionContext: ToolExecutionContext,
  record: BrowserOSOpenClawAuditRecord,
): Promise<void> {
  executionContext.logger.info('BrowserOS tool audit', record);

  try {
    await executionContext.options.auditSink?.(record);
  } catch (error) {
    executionContext.logger.warn('BrowserOS audit sink failed', {
      error: error instanceof Error ? error.message : String(error),
      envId: record.envId,
      toolName: record.toolName,
      toolCallId: record.toolCallId,
    });
  }
}

async function executeBrowserOSNativeTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  nativeParams: NativeToolParams,
): Promise<TextToolResult<Record<string, unknown>>> {
  const configResult = resolveConfigResult(executionContext.options);
  if (configResult.ok === false) {
    return failedOpenClawResult({
      error: configResult.error,
      toolName: nativeParams.toolName,
      envId: nativeParams.envId ?? DEFAULT_BROWSEROS_OPENCLAW_ENV_ID,
      details: configResult.details,
    });
  }

  const config = configResult.value;
  const earlyShopConfirmationFailure = validateGatewayShopConfirmation(
    executionContext,
    nativeParams,
  );
  if (earlyShopConfirmationFailure !== undefined) {
    return earlyShopConfirmationFailure;
  }

  const environmentConfigResult = resolveBrowserOSOpenClawEnvironmentConfig(
    config,
    nativeParams.envId,
    nativeParams.identity,
  );
  if (environmentConfigResult.ok === false) {
    return failedOpenClawResult({
      error: environmentConfigResult.error,
      toolName: nativeParams.toolName,
      ...optionalEnvId(environmentConfigResult.envId ?? nativeParams.envId),
      details: environmentConfigResult.details,
    });
  }

  const environmentPluginConfig = environmentConfigResult.config;
  const crossShopFallbackFailure = createCrossShopFallbackFailure({
    executionContext,
    requestedEnvId: environmentConfigResult.envId,
    action: 'native',
  });
  if (crossShopFallbackFailure !== undefined) {
    return crossShopFallbackFailure;
  }

  const makeAudit = (
    status: 'ok' | 'failed',
    error?: string,
    aclRuleId?: string,
    auditConfig: BrowserOSOpenClawEnvironmentConfig = environmentPluginConfig,
  ): BrowserOSOpenClawAuditRecord =>
    createAuditRecord({
      toolCallId,
      timestamp: executionContext.now(),
      status,
      toolName: nativeParams.toolName,
      envId: environmentConfigResult.envId,
      matchedBy: environmentConfigResult.matchedBy,
      configPath: environmentConfigResult.configPath,
      config: auditConfig,
      ...(error === undefined ? {} : { error }),
      ...(aclRuleId === undefined ? {} : { aclRuleId }),
    });
  const failedWithAudit = async (
    error: string,
    details?: Record<string, unknown>,
    aclRuleId?: string,
    auditConfig: BrowserOSOpenClawEnvironmentConfig = environmentPluginConfig,
  ): Promise<TextToolResult<Record<string, unknown>>> => {
    const audit = makeAudit('failed', error, aclRuleId, auditConfig);
    await emitAuditRecord(executionContext, audit);
    if (environmentConfigResult.envId !== DEFAULT_BROWSEROS_OPENCLAW_ENV_ID) {
      rememberFallbackGuard({
        executionContext,
        envId: environmentConfigResult.envId,
        reason: error,
        toolCallId,
      });
    }

    return failedOpenClawResult({
      error,
      toolName: nativeParams.toolName,
      envId: environmentConfigResult.envId,
      details: {
        ...(details ?? {}),
        ...getEnvironmentIdentity(auditConfig),
        matchedBy: environmentConfigResult.matchedBy,
        configPath: details?.configPath ?? environmentConfigResult.configPath,
        audit,
      },
    });
  };

  if (environmentPluginConfig.enabled === false) {
    return failedWithAudit(`BrowserOS environment "${environmentConfigResult.envId}" is disabled`);
  }

  if (!BROWSEROS_TOOL_NAME_SET.has(nativeParams.toolName)) {
    return failedWithAudit(`Unknown BrowserOS tool "${nativeParams.toolName}"`);
  }

  if (!isToolAllowed(nativeParams.toolName, environmentPluginConfig)) {
    return failedWithAudit(
      `Tool "${nativeParams.toolName}" is not allowed for BrowserOS environment "${environmentConfigResult.envId}"`,
    );
  }

  const denyingAclRule = findDenyingAclRule(nativeParams.toolName, environmentPluginConfig);
  if (denyingAclRule !== undefined) {
    return failedWithAudit(
      `Tool "${nativeParams.toolName}" is denied by BrowserOS environment ACL rule "${denyingAclRule.id}"`,
      {
        aclRuleId: denyingAclRule.id,
        ...(denyingAclRule.description === undefined
          ? {}
          : { aclRuleDescription: denyingAclRule.description }),
      },
      denyingAclRule.id,
    );
  }

  const lockRequired = shouldLockEnvironment(nativeParams.toolName);
  const existingLock = executionContext.activeEnvironmentLocks.get(environmentConfigResult.envId);
  if (lockRequired && existingLock !== undefined && existingLock !== toolCallId) {
    return failedWithAudit(
      `BrowserOS environment "${environmentConfigResult.envId}" is locked by tool call "${existingLock}"`,
      {
        lockedByToolCallId: existingLock,
      },
    );
  }

  const ownsLock = lockRequired && existingLock === undefined;
  if (ownsLock) {
    executionContext.activeEnvironmentLocks.set(environmentConfigResult.envId, toolCallId);
  }

  let effectiveEnvironmentConfig = environmentPluginConfig;

  try {
    const endpointResult = await ensureBrowserOSEndpoint({
      executionContext,
      envId: environmentConfigResult.envId,
      configPath: environmentConfigResult.configPath,
      config: environmentPluginConfig,
    });
    if (!endpointResult.ok) {
      return failedWithAudit(
        endpointResult.error,
        endpointResult.details,
        undefined,
        endpointResult.auditConfig,
      );
    }

    effectiveEnvironmentConfig = endpointResult.environmentConfig;
    const mcpClient = executionContext.createMcpClient(
      endpointResult.mcpUrl,
      effectiveEnvironmentConfig,
    );
    const argsPreflight = await resolveNativeToolArgsBeforeMcpCall({
      mcpClient,
      nativeParams,
    });
    if (!argsPreflight.ok) {
      return failedWithAudit(
        argsPreflight.error,
        argsPreflight.details,
        undefined,
        effectiveEnvironmentConfig,
      );
    }

    const resolvedParams: ResolvedNativeToolParams = {
      ...nativeParams,
      args: argsPreflight.args,
      envId: environmentConfigResult.envId,
      environmentConfig: effectiveEnvironmentConfig,
      environmentConfigPath: environmentConfigResult.configPath,
      lifecycle: endpointResult.lifecycle,
    };
    const result = await mcpClient.callTool(
      nativeParams.toolName,
      applyEnvironmentFileDefaults(
        nativeParams.toolName,
        argsPreflight.args,
        effectiveEnvironmentConfig,
      ),
    );

    const audit = makeAudit('ok', undefined, undefined, effectiveEnvironmentConfig);
    await emitAuditRecord(executionContext, audit);
    clearFallbackGuard(executionContext, environmentConfigResult.envId);

    const openClawResult = toOpenClawToolResult(result, resolvedParams, audit);
    const resultWithEvidence = await withPageGraphEvidence(
      executionContext,
      openClawResult,
      resolvedParams,
      result,
      audit,
    );
    return withPostActionContext(executionContext, toolCallId, resultWithEvidence, nativeParams);
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const message = enhanceNativeMcpError(nativeParams.toolName, rawMessage);
    executionContext.logger.error('BrowserOS MCP tool failed', {
      envId: environmentConfigResult.envId,
      toolName: nativeParams.toolName,
      error: message,
    });

    return failedWithAudit(message, undefined, undefined, effectiveEnvironmentConfig);
  } finally {
    if (
      ownsLock &&
      executionContext.activeEnvironmentLocks.get(environmentConfigResult.envId) === toolCallId
    ) {
      executionContext.activeEnvironmentLocks.delete(environmentConfigResult.envId);
    }
  }
}

function getToolResultText(result: TextToolResult<Record<string, unknown>>): string {
  return result.content
    .filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('\n');
}

function getToolResultStatus(result: TextToolResult<Record<string, unknown>>): 'ok' | 'failed' {
  return result.details.status === 'failed' ? 'failed' : 'ok';
}

function createDerivedToolResult(params: {
  openClawToolName: string;
  nativeToolName: string;
  result: TextToolResult<Record<string, unknown>>;
  successText: string;
  extraDetails?: Record<string, unknown>;
}): TextToolResult<Record<string, unknown>> {
  const status = getToolResultStatus(params.result);
  const nativeText = getToolResultText(params.result);

  return textResult(status === 'ok' ? params.successText : nativeText, {
    ...params.result.details,
    ...(params.extraDetails ?? {}),
    status,
    toolName: params.openClawToolName,
    nativeToolName: params.nativeToolName,
    nativeResult: params.result.details,
  });
}

function isPotentialStaleElementError(text: string): boolean {
  return /stale|detached|not\s+found|missing|invalid\s+element|element\s+\d+|no\s+node|snapshot/i.test(
    text,
  );
}

function createViewportSnapshotScript(): string {
  return `
(() => JSON.stringify({
  url: window.location.href,
  viewport: {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    outerWidth: window.outerWidth,
    outerHeight: window.outerHeight,
    devicePixelRatio: window.devicePixelRatio,
    visualViewport: window.visualViewport
      ? {
          width: window.visualViewport.width,
          height: window.visualViewport.height,
          scale: window.visualViewport.scale,
          offsetLeft: window.visualViewport.offsetLeft,
          offsetTop: window.visualViewport.offsetTop,
        }
      : null,
  },
  screen: {
    width: window.screen.width,
    height: window.screen.height,
    availWidth: window.screen.availWidth,
    availHeight: window.screen.availHeight,
    colorDepth: window.screen.colorDepth,
    pixelDepth: window.screen.pixelDepth,
  },
  scroll: {
    x: window.scrollX,
    y: window.scrollY,
  },
}))()`.trim();
}

function createSetViewportScript(params: SetViewportToolParams): string {
  const width = JSON.stringify(params.width);
  const height = JSON.stringify(params.height);
  const devicePixelRatio = JSON.stringify(params.devicePixelRatio ?? null);

  return `
(() => {
  const requested = {
    width: ${width},
    height: ${height},
    devicePixelRatio: ${devicePixelRatio},
  };
  try {
    if (typeof window.resizeTo === "function") {
      window.resizeTo(requested.width, requested.height);
    }
  } catch {}
  return JSON.stringify({
    url: window.location.href,
    requested,
    viewport: {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      devicePixelRatio: window.devicePixelRatio,
      visualViewport: window.visualViewport
        ? {
            width: window.visualViewport.width,
            height: window.visualViewport.height,
            scale: window.visualViewport.scale,
            offsetLeft: window.visualViewport.offsetLeft,
            offsetTop: window.visualViewport.offsetTop,
          }
        : null,
    },
  });
})()`.trim();
}

function createViewportNativeParams(
  params: GetViewportToolParams | SetViewportToolParams,
  script: string,
): NativeToolParams {
  return {
    toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    args: {
      ...(params.page === undefined ? {} : { page: params.page }),
      script,
    },
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

function createViewportResult(params: {
  openClawToolName: string;
  viewportParams: GetViewportToolParams | SetViewportToolParams;
  result: TextToolResult<Record<string, unknown>>;
}): TextToolResult<Record<string, unknown>> {
  const status = getToolResultStatus(params.result);
  const nativeText = getToolResultText(params.result);

  return textResult(nativeText, {
    ...params.result.details,
    status,
    toolName: params.openClawToolName,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    derivedFrom: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    nativeResult: params.result.details,
    ...(params.viewportParams.page === undefined ? {} : { page: params.viewportParams.page }),
    ...('width' in params.viewportParams ? { width: params.viewportParams.width } : {}),
    ...('height' in params.viewportParams ? { height: params.viewportParams.height } : {}),
    ...('devicePixelRatio' in params.viewportParams &&
    params.viewportParams.devicePixelRatio !== undefined
      ? { devicePixelRatio: params.viewportParams.devicePixelRatio }
      : {}),
    ...(params.viewportParams.envId === undefined
      ? {}
      : { requestedEnvId: params.viewportParams.envId }),
  });
}

async function executeBrowserOSGetViewportTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeGetViewportToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const viewportParams = normalizedParams.value;
  const nativeResult = await executeBrowserOSNativeTool(
    executionContext,
    toolCallId,
    createViewportNativeParams(viewportParams, createViewportSnapshotScript()),
  );

  return createViewportResult({
    openClawToolName: BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME,
    viewportParams,
    result: nativeResult,
  });
}

async function executeBrowserOSSetViewportTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeSetViewportToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const viewportParams = normalizedParams.value;
  const nativeResult = await executeBrowserOSNativeTool(
    executionContext,
    toolCallId,
    createViewportNativeParams(viewportParams, createSetViewportScript(viewportParams)),
  );

  return createViewportResult({
    openClawToolName: BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
    viewportParams,
    result: nativeResult,
  });
}

function createStatusNativeParams(params: DerivedToolParams, toolName: string): NativeToolParams {
  return {
    toolName,
    args: {},
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

function createStatusResult(params: {
  status: 'ok' | 'failed';
  text: string;
  statusParams: DerivedToolParams;
  nativeResults: Array<{
    step: string;
    toolName: string;
    status: 'ok' | 'failed';
    result: Record<string, unknown>;
  }>;
  error?: string;
}): TextToolResult<Record<string, unknown>> {
  return textResult(params.text, {
    ...(params.nativeResults.at(-1)?.result ?? {}),
    status: params.status,
    toolName: BROWSEROS_OPENCLAW_STATUS_TOOL_NAME,
    nativeToolName: params.nativeResults.at(-1)?.toolName,
    derivedFrom: [BROWSEROS_LIST_PAGES_TOOL_NAME, BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME],
    nativeResults: params.nativeResults,
    ...(params.statusParams.envId === undefined
      ? {}
      : { requestedEnvId: params.statusParams.envId }),
    ...(params.error === undefined ? {} : { error: params.error }),
  });
}

async function executeBrowserOSStatusTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeStatusToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const statusParams = normalizedParams.value;
  const nativeResults: Array<{
    step: string;
    toolName: string;
    status: 'ok' | 'failed';
    result: Record<string, unknown>;
  }> = [];

  for (const step of [
    { step: 'list-pages', toolName: BROWSEROS_LIST_PAGES_TOOL_NAME },
    { step: 'active-page', toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME },
  ]) {
    const nativeResult = await executeBrowserOSNativeTool(
      executionContext,
      `${toolCallId}:${step.step}`,
      createStatusNativeParams(statusParams, step.toolName),
    );
    const status = getToolResultStatus(nativeResult);

    nativeResults.push({
      step: step.step,
      toolName: step.toolName,
      status,
      result: nativeResult.details,
    });

    if (status === 'failed') {
      return createStatusResult({
        status: 'failed',
        text: getToolResultText(nativeResult),
        statusParams,
        nativeResults,
        error: getToolResultText(nativeResult),
      });
    }
  }

  return createStatusResult({
    status: 'ok',
    text: 'BrowserOS environment status ok.',
    statusParams,
    nativeResults,
  });
}

function createPageContextNativeParams(
  params: PageContextToolParams,
  toolName: string,
  args: Record<string, unknown>,
): NativeToolParams {
  return {
    toolName,
    args,
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

function maybeTruncateText(text: string, maxChars: number): { text: string; truncated: boolean } {
  if (maxChars <= 0) {
    return { text: '', truncated: text.length > 0 };
  }
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }

  return {
    text: text.slice(0, maxChars),
    truncated: true,
  };
}

function createPageContextResult(params: {
  status: 'ok' | 'failed';
  contextParams: PageContextToolParams;
  activePageResult: TextToolResult<Record<string, unknown>>;
  snapshotResult?: TextToolResult<Record<string, unknown>>;
  snapshotText?: string;
  snapshotTruncated?: boolean;
  error?: string;
}): TextToolResult<Record<string, unknown>> {
  const payload = {
    status: params.status,
    activePage: {
      text: getToolResultText(params.activePageResult),
      details: params.activePageResult.details,
    },
    snapshot:
      params.snapshotResult === undefined
        ? null
        : {
            text: params.snapshotText ?? '',
            truncated: params.snapshotTruncated ?? false,
            details: params.snapshotResult.details,
          },
    ...(params.error === undefined ? {} : { error: params.error }),
  };
  const nativeResults = [
    {
      step: 'active-page',
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      status: getToolResultStatus(params.activePageResult),
      result: params.activePageResult.details,
    },
    ...(params.snapshotResult === undefined
      ? []
      : [
          {
            step: 'snapshot',
            toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
            status: getToolResultStatus(params.snapshotResult),
            result: params.snapshotResult.details,
          },
        ]),
  ];

  return textResult(JSON.stringify(payload), {
    ...(params.snapshotResult?.details ?? params.activePageResult.details),
    status: params.status,
    toolName: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
    nativeToolName: params.snapshotResult?.details.toolName ?? BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    derivedFrom: [...new Set(nativeResults.map((result) => result.toolName))],
    nativeResults,
    includeSnapshot: params.contextParams.includeSnapshot,
    maxSnapshotChars: params.contextParams.maxSnapshotChars,
    ...(params.contextParams.page === undefined ? {} : { page: params.contextParams.page }),
    ...(params.contextParams.envId === undefined
      ? {}
      : { requestedEnvId: params.contextParams.envId }),
    ...(params.error === undefined ? {} : { error: params.error }),
  });
}

async function executeBrowserOSGetPageContextTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizePageContextToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const contextParams = normalizedParams.value;
  const activePageResult = await executeBrowserOSNativeTool(
    executionContext,
    `${toolCallId}:active-page`,
    createPageContextNativeParams(contextParams, BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, {}),
  );
  if (getToolResultStatus(activePageResult) === 'failed') {
    return createPageContextResult({
      status: 'failed',
      contextParams,
      activePageResult,
      error: getToolResultText(activePageResult),
    });
  }

  if (!contextParams.includeSnapshot || contextParams.maxSnapshotChars === 0) {
    return createPageContextResult({
      status: 'ok',
      contextParams,
      activePageResult,
    });
  }

  const activePageId = contextParams.page ?? readActivePageIdFromResult(activePageResult);
  const snapshotResult = await executeBrowserOSNativeTool(
    executionContext,
    `${toolCallId}:snapshot`,
    createPageContextNativeParams(
      contextParams,
      BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      activePageId === undefined ? {} : { page: activePageId },
    ),
  );
  if (getToolResultStatus(snapshotResult) === 'failed') {
    return createPageContextResult({
      status: 'failed',
      contextParams,
      activePageResult,
      snapshotResult,
      error: getToolResultText(snapshotResult),
    });
  }

  const snapshot = maybeTruncateText(
    getToolResultText(snapshotResult),
    contextParams.maxSnapshotChars,
  );

  return createPageContextResult({
    status: 'ok',
    contextParams,
    activePageResult,
    snapshotResult,
    snapshotText: snapshot.text,
    snapshotTruncated: snapshot.truncated,
  });
}

function createNavigationDerivedToolParams(
  params: DerivedToolParams,
  script: string,
): NativeToolParams {
  return {
    toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    args: {
      ...(params.args.page === undefined ? {} : { page: params.args.page }),
      script,
    },
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

async function executeBrowserOSNavigationDerivedTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
  spec: {
    openClawToolName: string;
    script: string;
    successText: string;
  },
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeDerivedToolParams(spec.openClawToolName, params, ['page']);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const nativeResult = await executeBrowserOSNativeTool(
    executionContext,
    toolCallId,
    createNavigationDerivedToolParams(normalizedParams.value, spec.script),
  );

  return createDerivedToolResult({
    openClawToolName: spec.openClawToolName,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    result: nativeResult,
    successText: spec.successText,
    extraDetails: {
      derivedFrom: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
      elementReferencePolicy: {
        status: 'stale-after-navigation',
        reason:
          'BrowserOS snapshot element ids are scoped to the observed page state and must be refreshed after navigation.',
        recovery: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
      },
    },
  });
}

function waitForMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function matchesWaitCondition(snapshotText: string, params: WaitToolParams): boolean {
  if (params.text !== undefined && snapshotText.includes(params.text)) {
    return true;
  }

  return params.regex?.test(snapshotText) ?? false;
}

function createSnapshotObservationArgs(params: { page?: number }): Record<string, unknown> {
  return params.page === undefined ? {} : { page: params.page };
}

function createWaitNativeParams(params: WaitToolParams): NativeToolParams {
  return {
    toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    args: createSnapshotObservationArgs(params),
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

function createStablePageNativeParams(params: StablePageToolParams): NativeToolParams {
  return {
    toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    args: createSnapshotObservationArgs(params),
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

function createWaitResult(params: {
  toolName: string;
  status: 'ok' | 'failed';
  text: string;
  waitParams: WaitToolParams;
  attempts: number;
  nativeResult?: TextToolResult<Record<string, unknown>>;
  error?: string;
}): TextToolResult<Record<string, unknown>> {
  return textResult(params.text, {
    ...(params.nativeResult?.details ?? {}),
    status: params.status,
    toolName: params.toolName,
    nativeToolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    derivedFrom: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    attempts: params.attempts,
    timeoutMs: params.waitParams.timeoutMs,
    intervalMs: params.waitParams.intervalMs,
    ...(params.waitParams.envId === undefined ? {} : { requestedEnvId: params.waitParams.envId }),
    ...(params.waitParams.page === undefined ? {} : { page: params.waitParams.page }),
    ...(params.waitParams.text === undefined ? {} : { text: params.waitParams.text }),
    ...(params.waitParams.regex === undefined ? {} : { regex: params.waitParams.regex.source }),
    ...(params.error === undefined ? {} : { error: params.error }),
    ...(params.nativeResult === undefined ? {} : { nativeResult: params.nativeResult.details }),
  });
}

async function executeBrowserOSWaitTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeWaitToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const waitParams = normalizedParams.value;
  if (waitParams.text === undefined && waitParams.regex === undefined) {
    await waitForMs(waitParams.timeoutMs);
    return createWaitResult({
      toolName: BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
      status: 'ok',
      text: `BrowserOS wait completed after ${waitParams.timeoutMs}ms.`,
      waitParams,
      attempts: 0,
    });
  }

  const startedAt = Date.now();
  let attempts = 0;
  let lastResult: TextToolResult<Record<string, unknown>> | undefined;

  while (true) {
    attempts += 1;
    lastResult = await executeBrowserOSNativeTool(
      executionContext,
      `${toolCallId}:snapshot:${attempts}`,
      createWaitNativeParams(waitParams),
    );

    if (getToolResultStatus(lastResult) === 'failed') {
      return createWaitResult({
        toolName: BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
        status: 'failed',
        text: getToolResultText(lastResult),
        waitParams,
        attempts,
        nativeResult: lastResult,
        error: getToolResultText(lastResult),
      });
    }

    const snapshotText = getToolResultText(lastResult);
    if (matchesWaitCondition(snapshotText, waitParams)) {
      return createWaitResult({
        toolName: BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
        status: 'ok',
        text: `BrowserOS wait matched after ${attempts} observation(s).`,
        waitParams,
        attempts,
        nativeResult: lastResult,
      });
    }

    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs >= waitParams.timeoutMs) {
      return createWaitResult({
        toolName: BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
        status: 'failed',
        text: `BrowserOS wait timed out after ${waitParams.timeoutMs}ms.`,
        waitParams,
        attempts,
        nativeResult: lastResult,
        error: 'timeout',
      });
    }

    await waitForMs(Math.min(waitParams.intervalMs, waitParams.timeoutMs - elapsedMs));
  }
}

function createStablePageResult(params: {
  status: 'ok' | 'failed';
  text: string;
  stablePageParams: StablePageToolParams;
  attempts: number;
  stableObservations: number;
  nativeResult?: TextToolResult<Record<string, unknown>>;
  error?: string;
}): TextToolResult<Record<string, unknown>> {
  return textResult(params.text, {
    ...(params.nativeResult?.details ?? {}),
    status: params.status,
    toolName: BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
    nativeToolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    derivedFrom: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    attempts: params.attempts,
    stableSamples: params.stablePageParams.stableSamples,
    stableObservations: params.stableObservations,
    timeoutMs: params.stablePageParams.timeoutMs,
    intervalMs: params.stablePageParams.intervalMs,
    ...(params.stablePageParams.envId === undefined
      ? {}
      : { requestedEnvId: params.stablePageParams.envId }),
    ...(params.stablePageParams.page === undefined ? {} : { page: params.stablePageParams.page }),
    ...(params.error === undefined ? {} : { error: params.error }),
    ...(params.nativeResult === undefined ? {} : { nativeResult: params.nativeResult.details }),
  });
}

async function executeBrowserOSWaitForStablePageTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeStablePageToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const stablePageParams = normalizedParams.value;
  const startedAt = Date.now();
  let attempts = 0;
  let stableObservations = 0;
  let previousSnapshotText: string | undefined;
  let lastResult: TextToolResult<Record<string, unknown>> | undefined;

  while (true) {
    attempts += 1;
    lastResult = await executeBrowserOSNativeTool(
      executionContext,
      `${toolCallId}:stable-snapshot:${attempts}`,
      createStablePageNativeParams(stablePageParams),
    );

    if (getToolResultStatus(lastResult) === 'failed') {
      return createStablePageResult({
        status: 'failed',
        text: getToolResultText(lastResult),
        stablePageParams,
        attempts,
        stableObservations,
        nativeResult: lastResult,
        error: getToolResultText(lastResult),
      });
    }

    const snapshotText = getToolResultText(lastResult);
    stableObservations = previousSnapshotText === snapshotText ? stableObservations + 1 : 1;
    previousSnapshotText = snapshotText;

    if (stableObservations >= stablePageParams.stableSamples) {
      return createStablePageResult({
        status: 'ok',
        text: `BrowserOS page stabilized after ${attempts} observation(s).`,
        stablePageParams,
        attempts,
        stableObservations,
        nativeResult: lastResult,
      });
    }

    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs >= stablePageParams.timeoutMs) {
      return createStablePageResult({
        status: 'failed',
        text: `BrowserOS page did not stabilize after ${stablePageParams.timeoutMs}ms.`,
        stablePageParams,
        attempts,
        stableObservations,
        nativeResult: lastResult,
        error: 'timeout',
      });
    }

    await waitForMs(Math.min(stablePageParams.intervalMs, stablePageParams.timeoutMs - elapsedMs));
  }
}

function createPageIdleProbeScript(params: PageIdleToolParams): string {
  const idleMs = JSON.stringify(params.idleMs);
  const requiredReadyState = JSON.stringify(params.requiredReadyState);
  const observeMutations = JSON.stringify(params.observeMutations);
  const observeLongTasks = JSON.stringify(params.observeLongTasks);

  return `
(() => {
  const idleMs = ${idleMs};
  const requiredReadyState = ${requiredReadyState};
  const observeMutations = ${observeMutations};
  const observeLongTasks = ${observeLongTasks};
  const stateKey = "__browserosOpenClawPageIdle";
  const mutationObserverKey = "__browserosOpenClawPageIdleMutationObserver";
  const longTaskObserverKey = "__browserosOpenClawPageIdleLongTaskObserver";
  const nowEpochMs = Date.now();
  const readyStateRank = {
    loading: 0,
    interactive: 1,
    complete: 2,
  };
  const supportedEntryTypes =
    typeof PerformanceObserver !== "undefined" &&
    Array.isArray(PerformanceObserver.supportedEntryTypes)
      ? PerformanceObserver.supportedEntryTypes
      : [];
  const longTaskSupported = supportedEntryTypes.includes("longtask");
  const getReadyStateOk = () => {
    if (requiredReadyState === "any") {
      return true;
    }

    return (
      (readyStateRank[document.readyState] ?? 0) >=
      (readyStateRank[requiredReadyState] ?? readyStateRank.complete)
    );
  };
  const ensureState = () => {
    if (!window[stateKey]) {
      window[stateKey] = {
        installedAtEpochMs: nowEpochMs,
        lastMutationAtEpochMs: nowEpochMs,
        mutationCount: 0,
        mutationObserverError: null,
        lastObservedResourceEndEpochMs: 0,
        lastResourceAtEpochMs: nowEpochMs,
        resourceCount: performance.getEntriesByType("resource").length,
        lastLongTaskAtEpochMs: nowEpochMs,
        longTaskCount: 0,
        longTaskObserverError: null,
      };
    }

    return window[stateKey];
  };
  const round = (value) => (Number.isFinite(value) ? Math.round(value) : null);
  const resourceEndEpochMs = (resource) =>
    performance.timeOrigin +
    (Number.isFinite(resource.responseEnd)
      ? resource.responseEnd
      : resource.startTime + resource.duration);
  const updateResources = (state) => {
    const resources = performance.getEntriesByType("resource");
    const latestResourceEndEpochMs = resources.reduce(
      (latest, resource) => Math.max(latest, resourceEndEpochMs(resource)),
      0,
    );
    if (
      resources.length !== state.resourceCount ||
      latestResourceEndEpochMs > state.lastObservedResourceEndEpochMs
    ) {
      state.resourceCount = resources.length;
      state.lastObservedResourceEndEpochMs = latestResourceEndEpochMs;
      state.lastResourceAtEpochMs = Math.max(nowEpochMs, latestResourceEndEpochMs);
    }
  };
  const updateLongTasks = (state, entries) => {
    for (const entry of entries) {
      state.longTaskCount += 1;
      state.lastLongTaskAtEpochMs = Math.max(
        state.lastLongTaskAtEpochMs,
        performance.timeOrigin + entry.startTime + entry.duration,
      );
    }
  };
  const installMutationObserver = (state) => {
    if (!observeMutations || window[mutationObserverKey] || typeof MutationObserver === "undefined") {
      return;
    }
    try {
      const target = document.documentElement || document.body || document;
      const observer = new MutationObserver((mutations) => {
        state.mutationCount += mutations.length;
        state.lastMutationAtEpochMs = Date.now();
      });
      observer.observe(target, {
        attributes: true,
        childList: true,
        characterData: true,
        subtree: true,
      });
      window[mutationObserverKey] = observer;
    } catch (error) {
      state.mutationObserverError = error instanceof Error ? error.message : String(error);
    }
  };
  const installLongTaskObserver = (state) => {
    if (!observeLongTasks || !longTaskSupported || window[longTaskObserverKey]) {
      return;
    }
    try {
      const observer = new PerformanceObserver((list) => {
        updateLongTasks(state, list.getEntries());
      });
      observer.observe({ type: "longtask", buffered: true });
      window[longTaskObserverKey] = observer;
    } catch (error) {
      state.longTaskObserverError = error instanceof Error ? error.message : String(error);
    }
  };

  const state = ensureState();
  installMutationObserver(state);
  installLongTaskObserver(state);
  updateResources(state);
  if (observeLongTasks) {
    try {
      updateLongTasks(state, performance.getEntriesByType("longtask"));
    } catch {}
  }

  const readyStateOk = getReadyStateOk();
  const lastSignalEpochMs = Math.max(
    state.installedAtEpochMs,
    observeMutations ? state.lastMutationAtEpochMs : 0,
    state.lastResourceAtEpochMs,
    observeLongTasks ? state.lastLongTaskAtEpochMs : 0,
  );
  const quietForMs = Math.max(0, nowEpochMs - lastSignalEpochMs);
  const idle = readyStateOk && quietForMs >= idleMs;

  return JSON.stringify({
    url: window.location.href,
    timestamp: new Date().toISOString(),
    idle,
    readyState: document.readyState,
    readyStateOk,
    requiredReadyState,
    idleMs,
    quietForMs: round(quietForMs),
    lastSignalAgeMs: round(quietForMs),
    observeMutations,
    observeLongTasks,
    mutationObserverInstalled: Boolean(window[mutationObserverKey]),
    mutationObserverError: state.mutationObserverError,
    mutationCount: state.mutationCount,
    resourceCount: state.resourceCount,
    longTaskSupported,
    longTaskObserverInstalled: Boolean(window[longTaskObserverKey]),
    longTaskObserverError: state.longTaskObserverError,
    longTaskCount: state.longTaskCount,
    lastSignalEpochMs: round(lastSignalEpochMs),
    installedAtEpochMs: round(state.installedAtEpochMs),
    note:
      "Page idle probe uses DOM mutations, resource timing, readyState, and Long Tasks API when available; it does not capture live network requests or response bodies.",
  });
})()`.trim();
}

function createPageIdleNativeParams(params: PageIdleToolParams): NativeToolParams {
  return {
    toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    args: {
      ...(params.page === undefined ? {} : { page: params.page }),
      script: createPageIdleProbeScript(params),
    },
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

function parsePageIdleProbe(text: string):
  | { ok: true; value: Record<string, unknown> }
  | {
      ok: false;
      error: string;
    } {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!isRecord(parsed)) {
      return {
        ok: false,
        error: 'BrowserOS page idle probe did not return a JSON object.',
      };
    }

    return {
      ok: true,
      value: parsed,
    };
  } catch (error) {
    return {
      ok: false,
      error: `BrowserOS page idle probe returned invalid JSON: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
}

function createPageIdleResult(params: {
  status: 'ok' | 'failed';
  text: string;
  idleParams: PageIdleToolParams;
  attempts: number;
  idleProbe?: Record<string, unknown>;
  nativeResult?: TextToolResult<Record<string, unknown>>;
  error?: string;
}): TextToolResult<Record<string, unknown>> {
  return textResult(params.text, {
    ...(params.nativeResult?.details ?? {}),
    status: params.status,
    toolName: BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    derivedFrom: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    attempts: params.attempts,
    timeoutMs: params.idleParams.timeoutMs,
    intervalMs: params.idleParams.intervalMs,
    idleMs: params.idleParams.idleMs,
    requiredReadyState: params.idleParams.requiredReadyState,
    observeMutations: params.idleParams.observeMutations,
    observeLongTasks: params.idleParams.observeLongTasks,
    ...(params.idleParams.envId === undefined ? {} : { requestedEnvId: params.idleParams.envId }),
    ...(params.idleParams.page === undefined ? {} : { page: params.idleParams.page }),
    ...(params.idleProbe === undefined ? {} : { idleProbe: params.idleProbe }),
    ...(params.error === undefined ? {} : { error: params.error }),
    ...(params.nativeResult === undefined ? {} : { nativeResult: params.nativeResult.details }),
  });
}

async function executeBrowserOSWaitForPageIdleTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizePageIdleToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const idleParams = normalizedParams.value;
  const startedAt = Date.now();
  let attempts = 0;
  let lastResult: TextToolResult<Record<string, unknown>> | undefined;
  let lastIdleProbe: Record<string, unknown> | undefined;

  while (true) {
    attempts += 1;
    lastResult = await executeBrowserOSNativeTool(
      executionContext,
      `${toolCallId}:idle-probe:${attempts}`,
      createPageIdleNativeParams(idleParams),
    );

    if (getToolResultStatus(lastResult) === 'failed') {
      return createPageIdleResult({
        status: 'failed',
        text: getToolResultText(lastResult),
        idleParams,
        attempts,
        ...(lastIdleProbe === undefined ? {} : { idleProbe: lastIdleProbe }),
        nativeResult: lastResult,
        error: getToolResultText(lastResult),
      });
    }

    const parsedProbe = parsePageIdleProbe(getToolResultText(lastResult));
    if (parsedProbe.ok === false) {
      return createPageIdleResult({
        status: 'failed',
        text: parsedProbe.error,
        idleParams,
        attempts,
        nativeResult: lastResult,
        error: parsedProbe.error,
      });
    }

    lastIdleProbe = parsedProbe.value;
    if (lastIdleProbe.idle === true) {
      return createPageIdleResult({
        status: 'ok',
        text: `BrowserOS page became idle after ${attempts} probe(s).`,
        idleParams,
        attempts,
        idleProbe: lastIdleProbe,
        nativeResult: lastResult,
      });
    }

    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs >= idleParams.timeoutMs) {
      return createPageIdleResult({
        status: 'failed',
        text: `BrowserOS page did not become idle after ${idleParams.timeoutMs}ms.`,
        idleParams,
        attempts,
        idleProbe: lastIdleProbe,
        nativeResult: lastResult,
        error: 'timeout',
      });
    }

    await waitForMs(Math.min(idleParams.intervalMs, idleParams.timeoutMs - elapsedMs));
  }
}

function createStableScreenshotNativeParams(params: StableScreenshotToolParams): NativeToolParams {
  return {
    toolName: BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
    args: {
      ...(params.page === undefined ? {} : { page: params.page }),
      format: params.format,
      ...(params.quality === undefined ? {} : { quality: params.quality }),
      fullPage: params.fullPage,
    },
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

function createStableScreenshotResult(params: {
  status: 'ok' | 'failed';
  text: string;
  screenshotParams: StableScreenshotToolParams;
  attempts: number;
  stableObservations: number;
  stableSnapshotResult?: TextToolResult<Record<string, unknown>>;
  screenshotResult?: TextToolResult<Record<string, unknown>>;
  error?: string;
}): TextToolResult<Record<string, unknown>> {
  const nativeResults = [
    ...(params.stableSnapshotResult === undefined
      ? []
      : [
          {
            step: 'stable-snapshot',
            toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
            status: getToolResultStatus(params.stableSnapshotResult),
            result: params.stableSnapshotResult.details,
          },
        ]),
    ...(params.screenshotResult === undefined
      ? []
      : [
          {
            step: 'screenshot',
            toolName: BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
            status: getToolResultStatus(params.screenshotResult),
            result: params.screenshotResult.details,
          },
        ]),
  ];
  const screenshotContent =
    params.screenshotResult?.content.filter((item) => item.type === 'image') ?? [];

  return contentResult(
    params.text,
    {
      ...(params.screenshotResult?.details ?? params.stableSnapshotResult?.details ?? {}),
      status: params.status,
      toolName: BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
      nativeToolName:
        params.screenshotResult === undefined
          ? BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME
          : BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
      derivedFrom: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME, BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME],
      nativeResults,
      attempts: params.attempts,
      stableSamples: params.screenshotParams.stableSamples,
      stableObservations: params.stableObservations,
      timeoutMs: params.screenshotParams.timeoutMs,
      intervalMs: params.screenshotParams.intervalMs,
      format: params.screenshotParams.format,
      fullPage: params.screenshotParams.fullPage,
      ...(params.screenshotParams.quality === undefined
        ? {}
        : { quality: params.screenshotParams.quality }),
      ...(params.screenshotParams.envId === undefined
        ? {}
        : { requestedEnvId: params.screenshotParams.envId }),
      ...(params.screenshotParams.page === undefined ? {} : { page: params.screenshotParams.page }),
      ...(params.error === undefined ? {} : { error: params.error }),
    },
    screenshotContent,
  );
}

async function executeBrowserOSTakeStableScreenshotTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeStableScreenshotToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const screenshotParams = normalizedParams.value;
  const startedAt = Date.now();
  let attempts = 0;
  let stableObservations = 0;
  let previousSnapshotText: string | undefined;
  let lastSnapshotResult: TextToolResult<Record<string, unknown>> | undefined;

  while (true) {
    attempts += 1;
    lastSnapshotResult = await executeBrowserOSNativeTool(
      executionContext,
      `${toolCallId}:stable-snapshot:${attempts}`,
      createStablePageNativeParams(screenshotParams),
    );

    if (getToolResultStatus(lastSnapshotResult) === 'failed') {
      return createStableScreenshotResult({
        status: 'failed',
        text: getToolResultText(lastSnapshotResult),
        screenshotParams,
        attempts,
        stableObservations,
        stableSnapshotResult: lastSnapshotResult,
        error: getToolResultText(lastSnapshotResult),
      });
    }

    const snapshotText = getToolResultText(lastSnapshotResult);
    stableObservations = previousSnapshotText === snapshotText ? stableObservations + 1 : 1;
    previousSnapshotText = snapshotText;

    if (stableObservations >= screenshotParams.stableSamples) {
      const screenshotResult = await executeBrowserOSNativeTool(
        executionContext,
        `${toolCallId}:screenshot`,
        createStableScreenshotNativeParams(screenshotParams),
      );
      if (getToolResultStatus(screenshotResult) === 'failed') {
        return createStableScreenshotResult({
          status: 'failed',
          text: getToolResultText(screenshotResult),
          screenshotParams,
          attempts,
          stableObservations,
          stableSnapshotResult: lastSnapshotResult,
          screenshotResult,
          error: getToolResultText(screenshotResult),
        });
      }

      return createStableScreenshotResult({
        status: 'ok',
        text: `BrowserOS stable screenshot captured after ${attempts} observation(s).`,
        screenshotParams,
        attempts,
        stableObservations,
        stableSnapshotResult: lastSnapshotResult,
        screenshotResult,
      });
    }

    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs >= screenshotParams.timeoutMs) {
      return createStableScreenshotResult({
        status: 'failed',
        text: `BrowserOS page did not stabilize before screenshot after ${screenshotParams.timeoutMs}ms.`,
        screenshotParams,
        attempts,
        stableObservations,
        stableSnapshotResult: lastSnapshotResult,
        error: 'timeout',
      });
    }

    await waitForMs(Math.min(screenshotParams.intervalMs, screenshotParams.timeoutMs - elapsedMs));
  }
}

function createTypeNativeParams(
  params: ResolvedTypeToolParams,
  toolName: string,
  args: Record<string, unknown>,
): NativeToolParams {
  return {
    toolName,
    args,
    ...(params.envId === undefined ? {} : { envId: params.envId }),
    ...(params.identity === undefined ? {} : { identity: params.identity }),
  };
}

function createTypeNativeSteps(params: ResolvedTypeToolParams): Array<{
  step: string;
  nativeToolName: string;
  args: Record<string, unknown>;
}> {
  const targetArgs: Record<string, unknown> = {
    page: params.page,
    element: params.element,
  };
  const steps: Array<{
    step: string;
    nativeToolName: string;
    args: Record<string, unknown>;
  }> = [
    {
      step: 'focus',
      nativeToolName: BROWSEROS_FOCUS_TOOL_NAME,
      args: targetArgs,
    },
  ];

  if (params.clear) {
    steps.push({
      step: 'clear',
      nativeToolName: BROWSEROS_CLEAR_TOOL_NAME,
      args: targetArgs,
    });
  }

  steps.push({
    step: 'fill',
    nativeToolName: BROWSEROS_FILL_TOOL_NAME,
    args: {
      ...targetArgs,
      text: params.text,
      clear: false,
    },
  });

  if (params.submit) {
    steps.push({
      step: 'submit',
      nativeToolName: BROWSEROS_PRESS_KEY_TOOL_NAME,
      args: {
        page: params.page,
        key: params.submitKey,
      },
    });
  }

  return steps;
}

function resolveTypeLockEnvId(
  executionContext: ToolExecutionContext,
  params: TypeToolParams,
): string | undefined {
  const configResult = resolveConfigResult(executionContext.options);
  if (configResult.ok === false) {
    return undefined;
  }

  const environmentConfigResult = resolveBrowserOSOpenClawEnvironmentConfig(
    configResult.value,
    params.envId,
    params.identity,
  );

  return environmentConfigResult.ok ? environmentConfigResult.envId : undefined;
}

function createTypeResult(params: {
  status: 'ok' | 'failed';
  text: string;
  typeParams: ResolvedTypeToolParams;
  nativeResults: Array<{
    step: string;
    toolName: string;
    status: 'ok' | 'failed';
    result: Record<string, unknown>;
  }>;
  activePageResult?: TextToolResult<Record<string, unknown>> | undefined;
  postActionContext?: Record<string, unknown> | undefined;
  error?: string;
}): TextToolResult<Record<string, unknown>> {
  return textResult(params.text, {
    status: params.status,
    toolName: BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
    nativeToolName: params.nativeResults.at(-1)?.toolName,
    derivedFrom: [...new Set(params.nativeResults.map((result) => result.toolName))],
    nativeResults: params.nativeResults,
    ...(params.activePageResult === undefined
      ? {}
      : {
          activePageReuse: {
            status: getToolResultStatus(params.activePageResult),
            result: params.activePageResult.details,
          },
        }),
    ...(params.postActionContext === undefined
      ? {}
      : { postActionContext: params.postActionContext }),
    page: params.typeParams.page,
    element: params.typeParams.element,
    textLength: params.typeParams.text.length,
    clear: params.typeParams.clear,
    submit: params.typeParams.submit,
    ...(params.typeParams.submit ? { submitKey: params.typeParams.submitKey } : {}),
    ...(params.typeParams.envId === undefined ? {} : { requestedEnvId: params.typeParams.envId }),
    ...(params.error === undefined ? {} : { error: params.error }),
  });
}

async function resolveActivePageForType(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: TypeToolParams,
): Promise<
  | {
      ok: true;
      page: number;
      result?: TextToolResult<Record<string, unknown>>;
    }
  | {
      ok: false;
      result: TextToolResult<Record<string, unknown>>;
    }
> {
  if (params.page !== undefined) {
    return {
      ok: true,
      page: params.page,
    };
  }

  const activePageResult = await executeBrowserOSNativeTool(
    executionContext,
    `${toolCallId}:active-page`,
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
      ...(params.envId === undefined ? {} : { envId: params.envId }),
      ...(params.identity === undefined ? {} : { identity: params.identity }),
    },
  );
  if (getToolResultStatus(activePageResult) === 'failed') {
    return {
      ok: false,
      result: activePageResult,
    };
  }

  const page = readActivePageIdFromResult(activePageResult);
  if (page === undefined) {
    return {
      ok: false,
      result: failedOpenClawResult({
        error:
          'BrowserOS active page could not be resolved. Pass browseros_type.page explicitly or ensure get_active_page returns a page id.',
        toolName: BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
        details: {
          nativeResult: activePageResult.details,
        },
      }),
    };
  }

  return {
    ok: true,
    page,
    result: activePageResult,
  };
}

async function executeBrowserOSTypeTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeTypeToolParams(params);
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const typeParams = normalizedParams.value;
  const envId = resolveTypeLockEnvId(executionContext, typeParams);
  const existingLock =
    envId === undefined ? undefined : executionContext.activeEnvironmentLocks.get(envId);

  if (envId !== undefined && existingLock !== undefined) {
    return failedOpenClawResult({
      error: `BrowserOS environment "${envId}" is locked by tool call "${existingLock}"`,
      toolName: BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
      envId,
      details: {
        lockedByToolCallId: existingLock,
      },
    });
  }

  if (envId !== undefined) {
    executionContext.activeEnvironmentLocks.set(envId, toolCallId);
  }

  const nativeResults: Array<{
    step: string;
    toolName: string;
    status: 'ok' | 'failed';
    result: Record<string, unknown>;
  }> = [];

  try {
    const activePage = await resolveActivePageForType(executionContext, toolCallId, typeParams);
    if (activePage.ok === false) {
      return failedOpenClawResult({
        error: getToolResultText(activePage.result),
        toolName: BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
        ...(envId === undefined ? {} : { envId }),
        details: {
          nativeResult: activePage.result.details,
        },
      });
    }

    const resolvedTypeParams: ResolvedTypeToolParams = {
      ...typeParams,
      page: activePage.page,
    };

    for (const step of createTypeNativeSteps(resolvedTypeParams)) {
      const nativeResult = await executeBrowserOSNativeTool(
        executionContext,
        toolCallId,
        createTypeNativeParams(resolvedTypeParams, step.nativeToolName, step.args),
      );
      const status = getToolResultStatus(nativeResult);
      nativeResults.push({
        step: step.step,
        toolName: step.nativeToolName,
        status,
        result: nativeResult.details,
      });

      if (status === 'failed') {
        const staleElementRecovery =
          isPotentialStaleElementError(getToolResultText(nativeResult)) &&
          resolvedTypeParams.postActionContext !== undefined
            ? await collectPostActionContext({
                executionContext,
                toolCallId,
                ...(resolvedTypeParams.envId === undefined
                  ? {}
                  : { envId: resolvedTypeParams.envId }),
                ...(resolvedTypeParams.identity === undefined
                  ? {}
                  : { identity: resolvedTypeParams.identity }),
                page: resolvedTypeParams.page,
                options: resolvedTypeParams.postActionContext,
              })
            : undefined;
        return createTypeResult({
          status: 'failed',
          text: getToolResultText(nativeResult),
          typeParams: resolvedTypeParams,
          nativeResults,
          activePageResult: activePage.result,
          postActionContext: staleElementRecovery,
          error: getToolResultText(nativeResult),
        });
      }
    }

    const postActionContext =
      resolvedTypeParams.postActionContext === undefined
        ? undefined
        : await collectPostActionContext({
            executionContext,
            toolCallId,
            ...(resolvedTypeParams.envId === undefined ? {} : { envId: resolvedTypeParams.envId }),
            ...(resolvedTypeParams.identity === undefined
              ? {}
              : { identity: resolvedTypeParams.identity }),
            page: resolvedTypeParams.page,
            options: resolvedTypeParams.postActionContext,
          });

    const submitText = typeParams.submit ? ` and pressed ${typeParams.submitKey}` : '';
    return createTypeResult({
      status: 'ok',
      text: `BrowserOS typed ${typeParams.text.length} character(s) into [${typeParams.element}]${submitText}.`,
      typeParams: resolvedTypeParams,
      nativeResults,
      activePageResult: activePage.result,
      postActionContext,
    });
  } finally {
    if (envId !== undefined && executionContext.activeEnvironmentLocks.get(envId) === toolCallId) {
      executionContext.activeEnvironmentLocks.delete(envId);
    }
  }
}

export function createBrowserOSOpenClawTool(
  options: BrowserOSOpenClawToolOptions = {},
): AnyAgentTool {
  const executionContext = createToolExecutionContext(options);

  return createBrowserOSOpenClawToolFromContext(executionContext);
}

function createBrowserOSOpenClawToolFromContext(
  executionContext: ToolExecutionContext,
): AnyAgentTool {
  return {
    label: 'BrowserOS',
    name: BROWSEROS_OPENCLAW_TOOL_NAME,
    description:
      'Control BrowserOS through one compact gateway. Actions: discover, environment, routeGraph, status, native. An empty call means read-only environment/list only; never use an empty call to add a shop. To add a shop, call { action: "environment", mode: "add", context: { envId: "shop-a" }, homeUrl: "https://...", loginUrl: "https://..." }. The new unique shop id must be context.envId, not args.name. BrowserOS auto-allocates ports. Use environment disable to turn off a local shop and delete to remove a local shop record. Use routeGraph status/enable/disable for session-scoped RouteGraph assist. Use discover without toolName for the native tool quick reference, then discover with an exact toolName for that native tool args schema. For shop-affecting tasks: first call { action: "environment", mode: "list" }, show the returned controlled shop list to the user, then after the user confirms one shop call { action: "environment", mode: "confirm", context: { envId: "<chosen-env-id>" } }. If the list is empty and the user only asked to inspect, tell the user no controlled shops are configured. If the user explicitly asked to create shops, continue with one explicit environment/add call per shop. Do not call BrowserOS native or direct tools until a controlled shop exists. Pass the returned shopConfirmationId and exact context.envId to action="native". Never use another envId as a fallback for a slow, unhealthy, or failed target shop. If the selected shop fails, repair or continue that exact envId. Before concluding that an SPA/new-tab flow is impossible, call list_pages/get_active_page and take_snapshot on the candidate page because merchant backends often open creation forms in another tab/page. BrowserOS native parameters belong inside args; environment routing belongs in context.',
    parameters: browserOSOpenClawGatewayToolParameters as AnyAgentTool['parameters'],
    execute: async (toolCallId, params) => {
      return executeBrowserOSGatewayTool(executionContext, toolCallId, params);
    },
  };
}

type BrowserOSGatewayAction = 'discover' | 'environment' | 'native' | 'routeGraph' | 'status';

const browserOSGatewayActions = new Set<string>([
  'discover',
  'environment',
  'native',
  'routeGraph',
  'status',
]);

function getBrowserOSGatewayAction(
  rawParams: Record<string, unknown>,
): BrowserOSGatewayAction | undefined {
  if (rawParams.action === undefined) {
    return undefined;
  }
  if (typeof rawParams.action !== 'string' || !browserOSGatewayActions.has(rawParams.action)) {
    return undefined;
  }

  return rawParams.action as BrowserOSGatewayAction;
}

function createBrowserOSGatewayFailure(error: string, details?: Record<string, unknown>) {
  return failedOpenClawResult({
    error,
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    ...(details === undefined ? {} : { details }),
  });
}

const browserOSGatewayRootParameterNames = new Set([
  'action',
  'toolName',
  'args',
  'context',
  'mode',
  'query',
  'displayName',
  'loginUrl',
  'homeUrl',
  'proxy',
  'serverPort',
  'enabled',
  'deleteFiles',
  'reason',
  'shopConfirmationId',
  'envId',
  'platform',
  'shopId',
  'accountId',
  'proxyId',
  'postActionContext',
]);

const browserOSGatewayMisnestedNativeArgExamples = [
  'page',
  'element',
  'expression',
  'text',
  'url',
  'files',
  'path',
  'key',
  'value',
  'selector',
  'fullPage',
] as const;

function findMisnestedBrowserOSGatewayArgs(rawParams: Record<string, unknown>): string[] {
  return browserOSGatewayMisnestedNativeArgExamples.filter(
    (key) => rawParams[key] !== undefined && !browserOSGatewayRootParameterNames.has(key),
  );
}

function createBrowserOSGatewayMisnestedArgsFailure(
  rawParams: Record<string, unknown>,
  misplacedKeys: string[],
) {
  const rawAction =
    typeof rawParams.action === 'string' && rawParams.action.trim().length > 0
      ? rawParams.action.trim()
      : undefined;
  const rawToolName =
    typeof rawParams.toolName === 'string' && rawParams.toolName.trim().length > 0
      ? rawParams.toolName.trim()
      : undefined;
  const inferredNativeToolName =
    rawToolName ??
    (rawAction !== undefined && (browserOSToolNames as readonly string[]).includes(rawAction)
      ? rawAction
      : undefined);
  const misplacedArgs = Object.fromEntries(
    misplacedKeys.map((key) => [key, rawParams[key]]).filter(([, value]) => value !== undefined),
  );
  const correctedShape =
    rawAction !== undefined && browserOSGatewayActions.has(rawAction) && rawAction !== 'native'
      ? {
          action: rawAction,
          args: misplacedArgs,
        }
      : {
          action: 'native',
          toolName: inferredNativeToolName ?? '<native BrowserOS tool name>',
          args: misplacedArgs,
        };

  return createBrowserOSGatewayFailure(
    'browseros gateway arguments are nested incorrectly: put BrowserOS/native parameters inside args',
    {
      misplacedRootKeys: misplacedKeys,
      message:
        'The compact browseros gateway only accepts action/toolName/context/args and a few gateway control fields at the top level. Move page, expression, element, text, url, files, and similar BrowserOS parameters into args.',
      correctedShape,
      schemaHint:
        'If you are unsure about parameters, call { "action": "discover", "toolName": "<toolName>" } before retrying with { "action": "native", "context": { "envId": "<env-id>" }, "toolName": "<toolName>", "args": { ... } }.',
    },
  );
}

function readGatewayArgs(
  rawParams: Record<string, unknown>,
): ParamFailure | Record<string, unknown> {
  if (rawParams.args === undefined) {
    return {};
  }
  if (!isRecord(rawParams.args)) {
    return {
      ok: false,
      error: 'browseros.args must be an object when provided',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    };
  }

  return rawParams.args;
}

function createGatewayActionParams(
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const selectorParams = createGatewaySelectorParams(rawParams);

  return {
    ...args,
    ...(isParamFailure(selectorParams) ? {} : selectorParams),
    ...(rawParams.postActionContext === undefined
      ? {}
      : { postActionContext: rawParams.postActionContext }),
  };
}

function omitKeys(
  record: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const omitted = new Set(keys);
  return Object.fromEntries(Object.entries(record).filter(([key]) => !omitted.has(key)));
}

function createGatewayNativeCallParams(
  rawParams: Record<string, unknown>,
  nativeToolName: string,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const selectorParams = createGatewaySelectorParams(rawParams, nativeToolName);

  return {
    toolName: nativeToolName,
    args,
    ...(isParamFailure(selectorParams) ? {} : selectorParams),
    ...(isRecord(rawParams.context) && rawParams.context.envId !== undefined
      ? { contextEnvId: true }
      : {}),
    ...(rawParams.shopConfirmationId === undefined
      ? {}
      : { shopConfirmationId: rawParams.shopConfirmationId }),
    ...(rawParams.postActionContext === undefined
      ? {}
      : { postActionContext: rawParams.postActionContext }),
  };
}

async function executeGatewayNativeTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  rawParams: Record<string, unknown>,
  nativeToolName: string,
  args: Record<string, unknown>,
): Promise<TextToolResult<Record<string, unknown>>> {
  const normalizedParams = normalizeGatewayToolParams(
    createGatewayNativeCallParams(rawParams, nativeToolName, args),
  );
  if (normalizedParams.ok === false) {
    return failedOpenClawResult(normalizedParams);
  }

  const shopConfirmationFailure = validateGatewayShopConfirmation(
    executionContext,
    normalizedParams.value,
  );
  if (shopConfirmationFailure !== undefined) {
    return shopConfirmationFailure;
  }

  return executeBrowserOSNativeTool(executionContext, toolCallId, normalizedParams.value);
}

function cloneJsonSchema(value: unknown): unknown {
  if (!isRecord(value) && !Array.isArray(value)) {
    return value;
  }

  return JSON.parse(JSON.stringify(value)) as unknown;
}

function stripGatewayNativeSelectorsFromSchema(value: unknown): unknown {
  const schema = cloneJsonSchema(value);
  if (!isRecord(schema)) {
    return schema;
  }

  const properties = schema.properties;
  if (isRecord(properties)) {
    for (const key of [
      'envId',
      'platform',
      'shopId',
      'accountId',
      'proxyId',
      'context',
      'shopConfirmationId',
      'postActionContext',
      'args',
    ]) {
      delete properties[key];
    }
  }

  if (Array.isArray(schema.required)) {
    schema.required = schema.required.filter(
      (key) =>
        key !== 'envId' &&
        key !== 'platform' &&
        key !== 'shopId' &&
        key !== 'accountId' &&
        key !== 'proxyId' &&
        key !== 'context' &&
        key !== 'shopConfirmationId' &&
        key !== 'postActionContext' &&
        key !== 'args',
    );
  }

  return schema;
}

function readGatewayString(
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = rawParams[key] ?? args[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function readGatewayPositiveInteger(
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
  key: string,
  fallback: number,
): number {
  const value = rawParams[key] ?? args[key];
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim().length > 0
        ? Number(value)
        : fallback;
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

function createNativeCallShape(toolName: string): Record<string, unknown> {
  return {
    action: 'native',
    context: { envId: '<confirmed-env-id>' },
    toolName,
    args: '<BrowserOS native parameters>',
    shopConfirmationId: '<shopConfirmationId from environment confirm>',
  };
}

function stableJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stableJsonValue(item));
  }
  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, stableJsonValue(item)]),
  );
}

function createGatewayNativeCallSignature(params: {
  toolName: string;
  selectorParams: Record<string, unknown>;
  args: Record<string, unknown>;
  shopConfirmationId?: unknown;
}): string {
  return JSON.stringify(
    stableJsonValue({
      toolName: params.toolName,
      context: params.selectorParams,
      args: params.args,
      shopConfirmationId: params.shopConfirmationId,
    }),
  );
}

function createQuickReferenceRequiredFailure(params: {
  action: 'discover' | 'native';
  toolName?: string;
}) {
  return createBrowserOSGatewayFailure(
    params.action === 'discover'
      ? 'browseros discover quick reference is required before exact native schema lookup'
      : 'browseros discover quick reference is required before native execution',
    {
      action: params.action,
      ...(params.toolName === undefined ? {} : { nativeToolName: params.toolName }),
      requiredSequence: [
        { action: 'discover' },
        { action: 'discover', toolName: params.toolName ?? '<native BrowserOS tool name>' },
        { action: 'native', toolName: params.toolName ?? '<native BrowserOS tool name>' },
      ],
      next: {
        quickReference: { action: 'discover' },
      },
    },
  );
}

function createSchemaRequiredBeforeNativeFailure(toolName: string) {
  return createBrowserOSGatewayFailure(
    'browseros discover(toolName) is required before native execution',
    {
      action: 'native',
      nativeToolName: toolName,
      requiredSequence: [
        { action: 'discover' },
        { action: 'discover', toolName },
        { action: 'native', toolName },
      ],
      next: {
        exactSchema: { action: 'discover', toolName },
      },
    },
  );
}

function createGatewayNativeLoopGuardFailure(params: {
  reason: 'repeated_call' | 'call_budget_exceeded';
  toolName: string;
  recentCalls: GatewayNativeCallRecord[];
  repeatedCallCount?: number;
}) {
  return createBrowserOSGatewayFailure('browseros native loop guard stopped repeated execution', {
    action: 'native',
    nativeToolName: params.toolName,
    loopGuard: {
      reason: params.reason,
      ...(params.repeatedCallCount === undefined
        ? {}
        : { repeatedCallCount: params.repeatedCallCount }),
      repeatLimit: GATEWAY_NATIVE_REPEAT_LIMIT,
      callBudget: GATEWAY_NATIVE_CALL_BUDGET,
    },
    message:
      'Stop repeating the same BrowserOS native call. Re-read the quick reference or take an explicit snapshot/status before choosing a different next action.',
    recentNativeCalls: params.recentCalls.map((record) => ({
      toolName: record.toolName,
      status: record.status,
      timestamp: record.timestamp,
    })),
    next: {
      quickReference: { action: 'discover' },
      status: { action: 'status' },
    },
  });
}

function checkGatewayNativeLoopGuard(
  executionContext: ToolExecutionContext,
  toolName: string,
  signature: string,
): TextToolResult<Record<string, unknown>> | undefined {
  if (executionContext.gatewayNativeCallCount >= GATEWAY_NATIVE_CALL_BUDGET) {
    return createGatewayNativeLoopGuardFailure({
      reason: 'call_budget_exceeded',
      toolName,
      recentCalls: executionContext.gatewayNativeCalls.slice(-5),
    });
  }

  const repeatedCalls = executionContext.gatewayNativeCalls.filter(
    (record) => record.signature === signature,
  );
  if (repeatedCalls.length >= GATEWAY_NATIVE_REPEAT_LIMIT) {
    return createGatewayNativeLoopGuardFailure({
      reason: 'repeated_call',
      toolName,
      recentCalls: executionContext.gatewayNativeCalls.slice(-5),
      repeatedCallCount: repeatedCalls.length,
    });
  }

  return undefined;
}

function recordGatewayNativeCall(params: {
  executionContext: ToolExecutionContext;
  signature: string;
  toolName: string;
  result: TextToolResult<Record<string, unknown>>;
}): void {
  params.executionContext.gatewayNativeCallCount += 1;
  params.executionContext.workflowState.gatewayNativeCallCount =
    params.executionContext.gatewayNativeCallCount;
  params.executionContext.gatewayNativeCalls.push({
    signature: params.signature,
    toolName: params.toolName,
    status: getToolResultStatus(params.result),
    timestamp: params.executionContext.now().toISOString(),
  });

  while (params.executionContext.gatewayNativeCalls.length > GATEWAY_NATIVE_RECENT_CALL_LIMIT) {
    params.executionContext.gatewayNativeCalls.shift();
  }
}

function createBrowserOSToolQuickReference() {
  return browserOSTools.map((tool) => ({
    name: tool.name,
    category: tool.category,
    purpose: tool.description,
  }));
}

function createBrowserOSGatewayDiscoveryResult(
  executionContext: ToolExecutionContext,
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): TextToolResult<Record<string, unknown>> {
  const toolName =
    readGatewayString(rawParams, args, 'toolName') ?? readGatewayString(rawParams, args, 'target');
  if (toolName !== undefined) {
    if (!executionContext.gatewayDiscovery.quickReferenceSeen) {
      return createQuickReferenceRequiredFailure({ action: 'discover', toolName });
    }

    const tool = browserOSTools.find((candidate) => candidate.name === toolName);
    if (tool === undefined) {
      return createBrowserOSGatewayFailure('BrowserOS native tool was not found', {
        action: 'discover',
        toolName,
        nativeToolCount: browserOSTools.length,
        next: {
          quickReference: { action: 'discover' },
          exactSchema: { action: 'discover', toolName: '<native BrowserOS tool name>' },
        },
      });
    }

    executionContext.gatewayDiscovery.schemaToolNames.add(tool.name);

    const payload = {
      action: 'discover',
      mode: 'schema',
      kind: 'native',
      toolName: tool.name,
      category: tool.category,
      access: tool.access,
      description: tool.description,
      parameters: stripGatewayNativeSelectorsFromSchema(
        getBrowserOSOpenClawNativeToolParameters(tool.name),
      ),
      callShape: createNativeCallShape(tool.name),
      next: {
        beforeShopAffectingNative:
          'Call environment list, ask the user to confirm one controlled shop, then call environment confirm and pass the returned shopConfirmationId.',
        listEnvironment: { action: 'environment', mode: 'list' },
      },
    };

    return textResult(JSON.stringify(payload), {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      action: 'discover',
      discoverMode: 'schema',
      schemaTarget: tool.name,
    });
  }

  const legacyQuery = readGatewayString(rawParams, args, 'query');
  const toolQuickReference = createBrowserOSToolQuickReference();
  executionContext.gatewayDiscovery.quickReferenceSeen = true;

  const payload = {
    action: 'discover',
    mode: 'quick_reference',
    actions: [
      {
        action: 'discover',
        description:
          'Call without toolName for this native tool quick reference, or with toolName for exact BrowserOS native args schema.',
      },
      {
        action: 'environment',
        description:
          'List BrowserOS environments, confirm one exact envId after user approval, add one manager-backed environment, disable an environment, or clean-delete an environment.',
      },
      {
        action: 'routeGraph',
        description:
          'Enable, disable, or inspect session-scoped RouteGraph assist. Use build mode for the persistent graph build command plan.',
      },
      {
        action: 'status',
        description: 'Probe selected BrowserOS environment reachability and active page state.',
      },
      {
        action: 'native',
        description:
          'Call one BrowserOS native MCP tool by toolName. Shop-affecting calls require context.envId and shopConfirmationId.',
      },
    ],
    toolQuickReference,
    workflowHints: [
      'For shop-affecting tasks, call environment list before native.',
      'After the user confirms one shop from the list, call environment confirm with context.envId.',
      'Never switch to shop-a/shop-b as fallback when the requested shop is slow, unhealthy, or missing context; continue, confirm, repair, or add that exact envId.',
      'For SPA or multi-tab merchant flows, call list_pages, then get_active_page, then take_snapshot on the likely page before concluding the form is unavailable.',
      'Use discover(toolName) instead of a separate schema action.',
      'RouteGraph assist is optional and session-scoped: call routeGraph enable before a task when you want compact route metadata attached to observation tools.',
      'Use take_snapshot -> element id -> click/fill. For a known RouteMap waitFor route, pass click.postActionContext.expectedRoute first; request a fresh snapshot only when content is needed or route verification fails.',
    ],
    next: {
      listEnvironment: { action: 'environment', mode: 'list' },
      exactSchema: { action: 'discover', toolName: '<native BrowserOS tool name>' },
    },
    ...(legacyQuery === undefined
      ? {}
      : {
          legacyQuery,
          queryCompatibility:
            'query is deprecated; this response returns the full quick reference. Pick an exact toolName from toolQuickReference, then call discover(toolName).',
        }),
  };

  return textResult(JSON.stringify(payload), {
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    action: 'discover',
    discoverMode: 'quick_reference',
    query: legacyQuery ?? null,
    nativeToolCount: toolQuickReference.length,
    defaultPublicToolCount: 1,
  });
}

type ControlledEnvironmentSummary = {
  envId: string;
  enabled: boolean;
  status: string;
  configPath: string;
  mcpUrl?: string;
  ports?: BrowserOSLocalEnvironmentPorts;
  paths?: Record<string, string>;
  loginState?: unknown;
};

function getControlledEnvironmentSummaries(
  executionContext: ToolExecutionContext,
  config: BrowserOSOpenClawPluginConfig,
): ControlledEnvironmentSummary[] {
  const envIds =
    config.environments === undefined || Object.keys(config.environments).length === 0
      ? []
      : Object.keys(config.environments);

  return envIds.flatMap((envId) => {
    const resolved = resolveBrowserOSOpenClawEnvironmentConfig(config, envId);
    if (!resolved.ok) {
      return [];
    }

    const mcpUrl = deriveBrowserOSMcpUrl(resolved.config);
    const ports = readEnvironmentPorts(resolved.config);
    const paths: Record<string, string> = {};
    for (const [key, value] of Object.entries({
      profileDir: resolved.config.profileDir,
      downloadsDir: resolved.config.downloadsDir,
      uploadsDir: resolved.config.uploadsDir,
      shopRoot: readNonEmptyString(resolved.config.metadata?.shopRoot),
    })) {
      if (typeof value === 'string') {
        paths[key] = value;
      }
    }
    return [
      {
        envId: resolved.envId,
        enabled: resolved.config.enabled !== false,
        status:
          resolved.config.enabled === false
            ? 'disabled'
            : mcpUrl === undefined
              ? 'missing-endpoint'
              : 'configured',
        configPath: resolved.configPath,
        ...(mcpUrl === undefined ? {} : { mcpUrl: summarizeMcpUrl(mcpUrl) }),
        ...(ports === undefined ? {} : { ports }),
        ...(Object.keys(paths).length === 0 ? {} : { paths }),
        ...(resolved.config.loginState === undefined
          ? {}
          : { loginState: resolved.config.loginState }),
      },
    ];
  });
}

function createShopConfirmationId(envId: string): string {
  return `browseros-confirm:${envId}:${randomUUID()}`;
}

function rememberShopConfirmation(params: {
  executionContext: ToolExecutionContext;
  envId: string;
  toolCallId: string;
}): ShopConfirmationRecord {
  const record: ShopConfirmationRecord = {
    envId: params.envId,
    confirmationId: createShopConfirmationId(params.envId),
    confirmedAt: params.executionContext.now().toISOString(),
    toolCallId: params.toolCallId,
  };

  params.executionContext.confirmedEnvironments.set(params.envId, record);
  return record;
}

function hasControlledEnvironmentTable(config: BrowserOSOpenClawPluginConfig): boolean {
  return config.environments !== undefined && Object.keys(config.environments).length > 0;
}

function createEnvironmentListPayload(
  executionContext: ToolExecutionContext,
  config: BrowserOSOpenClawPluginConfig,
  requestedEnvId?: string,
): Record<string, unknown> {
  const controlledShops = getControlledEnvironmentSummaries(executionContext, config);
  const requestedShop =
    requestedEnvId === undefined
      ? undefined
      : controlledShops.find((shop) => shop.envId === requestedEnvId);
  const hasControlledShops = controlledShops.length > 0;

  return {
    action: 'environment',
    mode: 'list',
    controlledShopCount: controlledShops.length,
    hasControlledShops,
    prompt: !hasControlledShops
      ? 'No controlled shops are configured. If the user only asked to inspect, tell them there are no shops. If the user explicitly asked to create shops, continue with one environment mode add call per shop using context.envId and top-level loginUrl/homeUrl. Do not call BrowserOS native or direct tools until a controlled shop exists.'
      : requestedShop === undefined
        ? 'Ask the user to choose one controlled shop from this list before operating.'
        : `Ask the user to confirm whether the target environment id is "${requestedShop.envId}" before operating.`,
    controlledShops,
    ...(hasControlledShops
      ? {
          next: {
            afterUserConfirms: {
              action: 'environment',
              mode: 'confirm',
              context: { envId: requestedEnvId ?? '<chosen-env-id>' },
            },
          },
        }
      : {}),
  };
}

function readEnvironmentMode(
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): 'list' | 'confirm' | 'add' | 'delete' | undefined {
  const mode = readGatewayString(rawParams, args, 'mode');
  if (mode === undefined) {
    return 'list';
  }

  return mode === 'list' ||
    mode === 'confirm' ||
    mode === 'add' ||
    mode === 'delete'
    ? mode
    : undefined;
}

function readGatewayEnvId(rawParams: Record<string, unknown>): ParamFailure | string | undefined {
  const selectorParams = createGatewaySelectorParams(rawParams);
  if (isParamFailure(selectorParams)) {
    return selectorParams;
  }

  const envId = normalizeEnvId(selectorParams.envId, BROWSEROS_OPENCLAW_TOOL_NAME);
  return envId === undefined || typeof envId === 'string' ? envId : envId;
}

function readEnvironmentAddEnvId(
  rawParams: Record<string, unknown>,
): ParamFailure | string | undefined {
  const envId = readGatewayEnvId(rawParams);
  if (envId !== undefined) {
    return envId;
  }

  return normalizeEnvId(rawParams.displayName, BROWSEROS_OPENCLAW_TOOL_NAME);
}

function createEnvironmentConfigFailure(
  configResult: ConfigResult,
): TextToolResult<Record<string, unknown>> {
  if (configResult.ok) {
    return failedOpenClawResult({
      error: 'Invalid BrowserOS plugin config',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    });
  }

  return failedOpenClawResult({
    error: configResult.error,
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    details: configResult.details,
  });
}

function readRouteGraphMode(
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): 'build' | 'disable' | 'enable' | 'plan' | 'status' | undefined {
  const mode = readGatewayString(rawParams, args, 'mode');
  if (mode === undefined) {
    return 'status';
  }

  return mode === 'build' ||
    mode === 'disable' ||
    mode === 'enable' ||
    mode === 'plan' ||
    mode === 'status'
    ? mode
    : undefined;
}

function readRouteMapSelectionMode(
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): 'deterministic' | 'local' | 'cloud' | undefined {
  const value =
    readGatewayString(rawParams, args, 'routeMapSelection') ??
    readGatewayString(rawParams, args, 'selection');
  return value === 'deterministic' || value === 'local' || value === 'cloud'
    ? value
    : undefined;
}

function createRouteGraphAssistSummary(
  executionContext: ToolExecutionContext,
): Record<string, unknown> {
  const assist = executionContext.routeGraphAssist;

  return {
    enabled: assist.enabled,
    mode: assist.mode,
    scope: executionContext.sessionKey === undefined ? 'tool-instance' : 'session',
    sessionKeyAvailable: executionContext.sessionKey !== undefined,
    providerConfigured: executionContext.options.pageGraphEvidenceProvider !== undefined,
    ...(assist.routeMapSelection === undefined
      ? {}
      : { routeMapSelection: assist.routeMapSelection }),
    ...(assist.skillId === undefined ? {} : { skillId: assist.skillId }),
    ...(assist.skillDir === undefined ? {} : { skillDir: assist.skillDir }),
    ...(assist.graphPath === undefined ? {} : { graphPath: assist.graphPath }),
    ...(assist.enabledAt === undefined ? {} : { enabledAt: assist.enabledAt }),
    ...(assist.disabledAt === undefined ? {} : { disabledAt: assist.disabledAt }),
    ...(assist.updatedAt === undefined ? {} : { updatedAt: assist.updatedAt }),
  };
}

function createRouteGraphBuildPlan(params: {
  skillDir: string;
  mcpUrl?: string;
  goal?: string;
  brain?: string;
}): Record<string, unknown> {
  const discover = [
    'bun',
    'run',
    'page-graph:discover',
    '--',
    '--skill',
    params.skillDir,
    '--mode',
    'read-only',
    ...(params.mcpUrl === undefined ? [] : ['--mcp-url', params.mcpUrl]),
    ...(params.goal === undefined ? [] : ['--goal', params.goal]),
    '--json',
  ];
  const build = [
    'bun',
    'run',
    'page-graph:build',
    '--',
    '--skill',
    params.skillDir,
    '--discovery',
    '<candidate.discovery.json>',
    '--brain',
    params.brain ?? 'cloud',
    '--json',
  ];
  const dryRun = [
    'bun',
    'run',
    'page-graph:patch-promotion-dry-run',
    '--',
    '--skill',
    params.skillDir,
    '--candidate',
    '<candidate.page-graph.patch.json>',
    '--json',
  ];
  const apply = [
    'bun',
    'run',
    'page-graph:patch-apply',
    '--',
    '--skill',
    params.skillDir,
    '--candidate',
    '<candidate.page-graph.patch.json>',
    '--write',
    '--json',
  ];

  return {
    execution: 'operator_cli_required',
    reason:
      'Graph building is a persistent read-only workflow. The BrowserOS plugin exposes the session control entry, but does not run long repository scripts inside the OpenClaw UI runtime.',
    commands: {
      discover,
      build,
      dryRun,
      applyAfterReview: apply,
    },
    artifacts: {
      discovery: '.artifacts/page-graph-discover-*/candidate.discovery.json',
      candidatePatch: '.artifacts/page-graph-build-*/candidate.page-graph.patch.json',
      graph: defaultRouteGraphPathForSkillDir(params.skillDir),
    },
    reviewBoundary:
      'Only reviewed read-only route/source candidates should be applied. Dynamic business data should stay in observations, not in the formal graph.',
  };
}

type RuntimeRouteGraphNode = {
  nodeId: string;
  displayName?: string;
  businessDomain?: string;
  risk?: string;
  match?: {
    urlPatterns?: readonly string[];
    titleHints?: readonly string[];
    landmarks?: readonly string[];
    landmarkGroups?: readonly (readonly string[])[];
  };
  fields?: readonly string[];
  supportedActions?: readonly string[];
  interactionPatterns?: readonly Record<string, unknown>[];
};

type RuntimeRouteGraphEdge = {
  edgeId: string;
  from: string;
  to: string;
  action?: string;
  nativeTool?: string;
  targetHint?: string;
  risk?: string;
  waitFor?: {
    landmarks?: readonly string[];
    urlPattern?: string;
    timeoutMs?: number;
  };
  recovery?: readonly string[];
};

type RuntimeRouteGraphAction = {
  actionId: string;
  type?: string;
  risk?: string;
  nativeTool?: string;
  verify?: string;
  requiresConfirmation?: boolean;
};

type RuntimeRouteGraphStateTransition = {
  transitionId: string;
  nodeId: string;
  trigger?: string;
  type?: string;
  targetState?: string;
  modelRole?: string;
  locatorHints?: readonly Record<string, unknown>[];
  progressEvidence?: readonly string[];
  targetStateEvidence?: readonly string[];
  risk?: string;
  waitFor?: {
    landmarks?: readonly string[];
    timeoutMs?: number;
  };
};

type RuntimeRouteGraph = {
  platform?: string;
  nodes?: RuntimeRouteGraphNode[];
  edges?: RuntimeRouteGraphEdge[];
  actions?: RuntimeRouteGraphAction[];
  stateTransitions?: RuntimeRouteGraphStateTransition[];
  informationSources?: Array<{
    sourceId?: string;
    pageNode?: string;
    object?: string;
    provides?: readonly string[];
  }>;
};

type RuntimeRouteGraphPathCandidate = {
  pathId: string;
  intent: string | null;
  targetNodeId: string;
  nodeIds: string[];
  edgeIds: string[];
  stateTransitionIds: string[];
  score: number;
  reason: string;
  warnings: string[];
};

type RuntimeRouteGraphPlan = Record<string, unknown> & {
  candidatePaths: RuntimeRouteGraphPathCandidate[];
  relevantPages: Record<string, unknown>[];
};

type RuntimeRouteGraphSkill = {
  graph: RuntimeRouteGraph;
  graphPath: string;
  skillDir?: string;
  skillId?: string;
};

function isDefaultRouteGraphSkillDir(skillDir: string): boolean {
  return (
    skillDir === DEFAULT_ROUTE_GRAPH_SKILL_DIR ||
    path.normalize(skillDir).endsWith(path.normalize(DEFAULT_ROUTE_GRAPH_SKILL_DIR))
  );
}

function defaultRouteGraphPathForSkillDir(skillDir: string): string {
  return isDefaultRouteGraphSkillDir(skillDir)
    ? `${skillDir}/graphs/final-near-full/page-graph.json`
    : `${skillDir}/page-graph.json`;
}

async function executeBrowserOSRouteGraphPlanTool(params: {
  executionContext: ToolExecutionContext;
  toolCallId: string;
  rawParams: Record<string, unknown>;
  args: Record<string, unknown>;
  skillDir: string;
  graphPath: string;
}): Promise<TextToolResult<Record<string, unknown>>> {
  const task =
    readGatewayString(params.rawParams, params.args, 'task') ??
    readGatewayString(params.rawParams, params.args, 'goal') ??
    readGatewayString(params.rawParams, params.args, 'intent');
  const currentNodeId =
    readGatewayString(params.rawParams, params.args, 'currentNodeId') ?? 'pdd.home.dashboard';
  const maxDepth = readGatewayPositiveInteger(params.rawParams, params.args, 'maxDepth', 4);
  const pathLimit = readGatewayPositiveInteger(params.rawParams, params.args, 'pathLimit', 6);
  const nodeLimit = readGatewayPositiveInteger(params.rawParams, params.args, 'nodeLimit', 8);

  try {
    const skill = await loadRuntimeRouteGraphSkill({
      graphPath: params.graphPath,
      skillDir: params.skillDir,
    });
    const plan = buildRuntimeRouteGraphPlan({
      currentNodeId,
      generatedAt: params.executionContext.now().toISOString(),
      graph: skill.graph,
      graphPath: skill.graphPath,
      maxDepth,
      nodeLimit,
      pathLimit,
      ...(skill.skillDir === undefined ? {} : { skillDir: skill.skillDir }),
      ...(skill.skillId === undefined ? {} : { skillId: skill.skillId }),
      ...(task === undefined ? {} : { task }),
    });

    return textResult(JSON.stringify(plan), {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      action: 'routeGraph',
      mode: 'plan',
      toolCallId: params.toolCallId,
      graphPath: skill.graphPath,
      currentNodeId,
      pathCount: plan.candidatePaths.length,
      nodeCount: plan.relevantPages.length,
    });
  } catch (error) {
    return createBrowserOSGatewayFailure('browseros routeGraph plan failed', {
      action: 'routeGraph',
      mode: 'plan',
      currentNodeId,
      graphPath: params.graphPath,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function loadRuntimeRouteGraphSkill(params: {
  skillDir: string;
  graphPath: string;
}): Promise<RuntimeRouteGraphSkill> {
  const skillDir = path.isAbsolute(params.skillDir)
    ? params.skillDir
    : path.resolve(process.cwd(), params.skillDir);
  const manifestPath = path.join(skillDir, 'skill.json');
  let skillId: string | undefined;
  let graphPath = path.isAbsolute(params.graphPath)
    ? params.graphPath
    : path.resolve(process.cwd(), params.graphPath);

  try {
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')) as Record<string, unknown>;
    if (typeof manifest.skillId === 'string' && manifest.skillId.trim().length > 0) {
      skillId = manifest.skillId.trim();
    }
    if (
      params.graphPath === DEFAULT_ROUTE_GRAPH_PATH &&
      typeof manifest.pageGraph === 'string' &&
      manifest.pageGraph.trim().length > 0
    ) {
      graphPath = path.isAbsolute(manifest.pageGraph)
        ? manifest.pageGraph
        : path.join(skillDir, manifest.pageGraph);
    }
  } catch {
    // A plain graphPath is still valid; skill metadata is optional for routeGraph plan.
  }

  const graph = JSON.parse(await fs.readFile(graphPath, 'utf8')) as RuntimeRouteGraph;
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    throw new Error(`${graphPath}: route graph requires nodes and edges arrays`);
  }

  return {
    graph,
    graphPath,
    skillDir,
    ...(skillId === undefined ? {} : { skillId }),
  };
}

function buildRuntimeRouteGraphPlan(params: {
  currentNodeId: string;
  generatedAt: string;
  graph: RuntimeRouteGraph;
  graphPath: string;
  maxDepth: number;
  nodeLimit: number;
  pathLimit: number;
  skillDir?: string;
  skillId?: string;
  task?: string;
}): RuntimeRouteGraphPlan {
  const paths = selectRuntimeRouteGraphPaths({
    currentNodeId: params.currentNodeId,
    graph: params.graph,
    maxDepth: params.maxDepth,
    pathLimit: params.pathLimit,
    ...(params.task === undefined ? {} : { task: params.task }),
  });
  const selectedNodeIds = uniqueStrings([
    params.currentNodeId,
    ...paths.flatMap((candidate) => candidate.nodeIds),
  ]).slice(0, params.nodeLimit);
  const selectedEdgeIds = new Set(paths.flatMap((candidate) => candidate.edgeIds));
  const selectedTransitionIds = new Set(paths.flatMap((candidate) => candidate.stateTransitionIds));

  const relevantPages = selectedNodeIds
    .map((nodeId) => params.graph.nodes?.find((node) => node.nodeId === nodeId))
    .filter(isRuntimeRouteGraphNode)
    .map((node) => summarizeRuntimeRouteGraphNode(node));
  const routeCandidates = (params.graph.edges ?? [])
    .filter((edge) => selectedEdgeIds.has(edge.edgeId))
    .map((edge) => summarizeRuntimeRouteGraphEdge(edge, params.graph.actions ?? []));
  const stateTransitions = (params.graph.stateTransitions ?? [])
    .filter((transition) => selectedTransitionIds.has(transition.transitionId))
    .map(summarizeRuntimeRouteGraphStateTransition);

  return {
    action: 'routeGraph',
    mode: 'plan',
    status: 'planned',
    generatedAt: params.generatedAt,
    skillId: params.skillId ?? null,
    skillDir: params.skillDir ?? null,
    graphPath: params.graphPath,
    task: params.task ?? null,
    currentNodeId: params.currentNodeId,
    snapshotAuthority:
      'RouteGraph plan is assistive only. Live BrowserOS observations remain authoritative.',
    candidatePaths: paths,
    relevantPages,
    routeCandidates,
    stateTransitions,
    planningBrief: {
      currentNodeId: params.currentNodeId,
      task: params.task ?? null,
      selectedPath:
        paths[0] === undefined
          ? null
          : {
              intent: paths[0].intent,
              nodeIds: paths[0].nodeIds,
              edgeIds: paths[0].edgeIds,
              stateTransitionIds: paths[0].stateTransitionIds,
              warnings: paths[0].warnings,
            },
      pages: relevantPages.map((page) => ({
        nodeId: page.nodeId,
        displayName: page.displayName,
        businessDomain: page.businessDomain,
        risk: page.risk,
      })),
      routes: routeCandidates.map((route) => ({
        edgeId: route.edgeId,
        from: route.from,
        to: route.to,
        action: route.action,
        nativeTool: route.nativeTool,
        risk: route.risk,
        requiresConfirmation: route.requiresConfirmation,
      })),
      samePageStates: stateTransitions.map((transition) => ({
        transitionId: transition.transitionId,
        nodeId: transition.nodeId,
        trigger: transition.trigger,
        risk: transition.risk,
      })),
    },
    next: {
      enableObserveAssist: {
        action: 'routeGraph',
        args: {
          mode: 'enable',
          ...(params.skillDir === undefined ? {} : { skillDir: params.skillDir }),
          graphPath: params.graphPath,
        },
      },
      observeLivePage:
        'Call get_active_page and take_snapshot next; use the live snapshot to validate this plan before acting.',
    },
  };
}

function selectRuntimeRouteGraphPaths(params: {
  currentNodeId: string;
  graph: RuntimeRouteGraph;
  maxDepth: number;
  pathLimit: number;
  task?: string;
}): RuntimeRouteGraphPathCandidate[] {
  const nodes = params.graph.nodes ?? [];
  const edges = params.graph.edges ?? [];
  const nodeById = new Map(nodes.map((node) => [node.nodeId, node]));
  if (!nodeById.has(params.currentNodeId)) {
    return [];
  }

  const edgeById = new Map(edges.map((edge) => [edge.edgeId, edge]));
  const taskTerms = tokenizeRuntimeRouteGraphTask(params.task);
  const scoredNodes = new Map(
    nodes.map((node) => [node.nodeId, scoreRuntimeRouteGraphNode(params.graph, node, taskTerms)]),
  );
  const adjacency = new Map<string, RuntimeRouteGraphEdge[]>();
  for (const edge of edges) {
    const bucket = adjacency.get(edge.from) ?? [];
    bucket.push(edge);
    adjacency.set(edge.from, bucket);
  }

  const queue: Array<{
    edgeIds: string[];
    nodeIds: string[];
    riskPenalty: number;
  }> = [{ edgeIds: [], nodeIds: [params.currentNodeId], riskPenalty: 0 }];
  const paths: Array<{
    edgeIds: string[];
    nodeIds: string[];
    riskPenalty: number;
    score: number;
  }> = [];

  while (queue.length > 0) {
    const candidate = queue.shift();
    if (candidate === undefined) {
      break;
    }
    const nodeId = candidate.nodeIds.at(-1);
    if (nodeId === undefined) {
      continue;
    }
    const depth = candidate.edgeIds.length;
    if (depth > 0) {
      const targetScore = scoredNodes.get(nodeId)?.score ?? 0;
      const edgeScore = candidate.edgeIds.reduce(
        (score, edgeId) =>
          score + scoreRuntimeRouteGraphEdge(edgeById.get(edgeId), taskTerms),
        0,
      );
      const score = targetScore + edgeScore - candidate.riskPenalty - depth * 2;
      if (score > 0 || taskTerms.length === 0) {
        paths.push({ ...candidate, score });
      }
    }
    if (depth >= params.maxDepth) {
      continue;
    }
    for (const edge of adjacency.get(nodeId) ?? []) {
      if (candidate.nodeIds.includes(edge.to)) {
        continue;
      }
      queue.push({
        edgeIds: [...candidate.edgeIds, edge.edgeId],
        nodeIds: [...candidate.nodeIds, edge.to],
        riskPenalty: candidate.riskPenalty + runtimeRouteGraphRiskPenalty(edge.risk),
      });
    }
  }

  return paths
    .sort((left, right) => right.score - left.score || left.edgeIds.length - right.edgeIds.length)
    .slice(0, params.pathLimit)
    .map((pathCandidate) => {
      const targetNodeId = pathCandidate.nodeIds.at(-1) ?? params.currentNodeId;
      const firstEdge = edgeById.get(pathCandidate.edgeIds[0] ?? '');
      const targetNode = nodeById.get(targetNodeId);
      const stateTransitionIds = selectRuntimeRouteGraphStateTransitions({
        graph: params.graph,
        nodeIds: pathCandidate.nodeIds,
        taskTerms,
      });
      const riskyEdges = pathCandidate.edgeIds
        .map((edgeId) => edgeById.get(edgeId))
        .filter((edge): edge is RuntimeRouteGraphEdge => edge !== undefined && isHighRiskRuntimeRouteGraph(edge.risk));

      return {
        pathId: `path.${pathCandidate.nodeIds.join('__')}`,
        intent: firstEdge?.action ?? targetNode?.businessDomain ?? null,
        targetNodeId,
        nodeIds: pathCandidate.nodeIds,
        edgeIds: pathCandidate.edgeIds,
        stateTransitionIds,
        score: Math.round(pathCandidate.score * 100) / 100,
        reason:
          scoredNodes.get(targetNodeId)?.reason ??
          'best available graph path from the current node',
        warnings: riskyEdges.map(
          (edge) => `${edge.action ?? edge.edgeId} crosses ${edge.risk} and may require confirmation`,
        ),
      };
    });
}

function summarizeRuntimeRouteGraphNode(node: RuntimeRouteGraphNode): Record<string, unknown> {
  return {
    nodeId: node.nodeId,
    displayName: node.displayName ?? node.nodeId,
    businessDomain: node.businessDomain ?? null,
    risk: node.risk ?? null,
    fields: node.fields ?? [],
    supportedActions: node.supportedActions ?? [],
    match: {
      urlPatterns: node.match?.urlPatterns ?? [],
      titleHints: node.match?.titleHints ?? [],
      landmarks: node.match?.landmarks ?? [],
    },
  };
}

function summarizeRuntimeRouteGraphEdge(
  edge: RuntimeRouteGraphEdge,
  actions: readonly RuntimeRouteGraphAction[],
): Record<string, unknown> {
  const action = actions.find((candidate) => candidate.actionId === edge.action);
  return {
    edgeId: edge.edgeId,
    from: edge.from,
    to: edge.to,
    action: edge.action ?? null,
    nativeTool: edge.nativeTool ?? action?.nativeTool ?? null,
    targetHint: edge.targetHint ?? null,
    risk: edge.risk ?? action?.risk ?? null,
    requiresConfirmation: action?.requiresConfirmation === true || isHighRiskRuntimeRouteGraph(edge.risk),
    waitFor: edge.waitFor ?? null,
    recovery: edge.recovery ?? [],
  };
}

function summarizeRuntimeRouteGraphStateTransition(
  transition: RuntimeRouteGraphStateTransition,
): Record<string, unknown> {
  return {
    transitionId: transition.transitionId,
    nodeId: transition.nodeId,
    trigger: transition.trigger ?? null,
    type: transition.type ?? null,
    targetState: transition.targetState ?? null,
    modelRole: transition.modelRole ?? null,
    locatorHints: transition.locatorHints ?? [],
    progressEvidence: transition.progressEvidence ?? [],
    targetStateEvidence: transition.targetStateEvidence ?? [],
    risk: transition.risk ?? null,
    waitFor: transition.waitFor ?? null,
  };
}

function selectRuntimeRouteGraphStateTransitions(params: {
  graph: RuntimeRouteGraph;
  nodeIds: readonly string[];
  taskTerms: readonly string[];
}): string[] {
  const nodeIdSet = new Set(params.nodeIds);
  const selected: string[] = [];
  for (const transition of params.graph.stateTransitions ?? []) {
    if (!nodeIdSet.has(transition.nodeId)) {
      continue;
    }
    const score = scoreRuntimeRouteGraphText(params.taskTerms, [
      transition.transitionId,
      transition.trigger,
      transition.targetState,
      transition.modelRole,
      ...(transition.progressEvidence ?? []),
      ...(transition.targetStateEvidence ?? []),
    ]);
    if (score > 0 || selected.length === 0) {
      selected.push(transition.transitionId);
    }
    if (selected.length >= 6) {
      break;
    }
  }
  return selected;
}

function scoreRuntimeRouteGraphNode(
  graph: RuntimeRouteGraph,
  node: RuntimeRouteGraphNode,
  taskTerms: readonly string[],
): { reason: string | null; score: number } {
  const sources = (graph.informationSources ?? [])
    .filter((source) => source.pageNode === node.nodeId)
    .flatMap((source) => [source.object, ...(source.provides ?? [])]);
  const score =
    scoreRuntimeRouteGraphText(taskTerms, [
      node.nodeId,
      node.displayName,
      node.businessDomain,
      ...(node.fields ?? []),
      ...(node.supportedActions ?? []),
      ...(node.match?.urlPatterns ?? []),
      ...(node.match?.titleHints ?? []),
      ...(node.match?.landmarks ?? []),
      ...(node.match?.landmarkGroups ?? []).flat(),
      ...sources,
    ]) - runtimeRouteGraphRiskPenalty(node.risk);

  return {
    reason: score > 0 ? 'task terms match graph node capabilities and landmarks' : null,
    score,
  };
}

function scoreRuntimeRouteGraphEdge(
  edge: RuntimeRouteGraphEdge | undefined,
  taskTerms: readonly string[],
): number {
  if (edge === undefined) {
    return 0;
  }
  return scoreRuntimeRouteGraphText(taskTerms, [
    edge.edgeId,
    edge.action,
    edge.targetHint,
    edge.to,
    edge.waitFor?.urlPattern,
    ...(edge.waitFor?.landmarks ?? []),
  ]);
}

function scoreRuntimeRouteGraphText(taskTerms: readonly string[], values: readonly unknown[]): number {
  const text = normalizeRuntimeRouteGraphText(values.join(' '));
  if (!text || taskTerms.length === 0) {
    return 0;
  }
  let score = 0;
  for (const term of taskTerms) {
    if (text.includes(term)) {
      score += term.length >= 3 ? 12 : 8;
    }
  }
  return score;
}

function tokenizeRuntimeRouteGraphTask(task: unknown): string[] {
  const text = normalizeRuntimeRouteGraphText(task);
  const terms = new Set<string>();
  for (const token of text.split(/[^0-9a-z\u4e00-\u9fff]+/u)) {
    if (token.length >= 2) {
      terms.add(token);
    }
  }
  for (const char of text.match(/[\u4e00-\u9fff]/gu) ?? []) {
    terms.add(char);
  }
  for (let index = 0; index < text.length - 1; index += 1) {
    const pair = text.slice(index, index + 2);
    if (/^[\u4e00-\u9fff]{2}$/u.test(pair)) {
      terms.add(pair);
    }
  }
  return [...terms].filter((term) => !isWeakRuntimeRouteGraphTerm(term));
}

function isWeakRuntimeRouteGraphTerm(term: string): boolean {
  return new Set(['一个', '一件', '一下', '查看', '帮我', '进行', '商品']).has(term);
}

function normalizeRuntimeRouteGraphText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

function runtimeRouteGraphRiskPenalty(risk: unknown): number {
  return isHighRiskRuntimeRouteGraph(risk) ? 8 : 0;
}

function isHighRiskRuntimeRouteGraph(risk: unknown): boolean {
  return risk === 'L2' || risk === 'L3' || risk === 'L4';
}

function isRuntimeRouteGraphNode(value: RuntimeRouteGraphNode | undefined): value is RuntimeRouteGraphNode {
  return value !== undefined;
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

function executeBrowserOSRouteGraphTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): TextToolResult<Record<string, unknown>> | Promise<TextToolResult<Record<string, unknown>>> {
  const mode = readRouteGraphMode(rawParams, args);
  if (mode === undefined) {
    return createBrowserOSGatewayFailure('browseros routeGraph mode is not supported', {
      supportedModes: ['status', 'enable', 'disable', 'build', 'plan'],
    });
  }

  if (mode === 'enable') {
    const now = executionContext.now().toISOString();
    const skillId = readGatewayString(rawParams, args, 'skillId');
    const skillDir = readGatewayString(rawParams, args, 'skillDir') ?? DEFAULT_ROUTE_GRAPH_SKILL_DIR;
    const graphPath =
      readGatewayString(rawParams, args, 'graphPath') ?? defaultRouteGraphPathForSkillDir(skillDir);
    const routeMapSelection = readRouteMapSelectionMode(rawParams, args);

    executionContext.routeGraphAssist.enabled = true;
    executionContext.routeGraphAssist.mode = 'observe-only';
    executionContext.routeGraphAssist.enabledAt ??= now;
    executionContext.routeGraphAssist.updatedAt = now;
    delete executionContext.routeGraphAssist.disabledAt;
    if (skillId !== undefined) {
      executionContext.routeGraphAssist.skillId = skillId;
    }
    executionContext.routeGraphAssist.skillDir = skillDir;
    executionContext.routeGraphAssist.graphPath = graphPath;
    if (routeMapSelection === undefined) {
      delete executionContext.routeGraphAssist.routeMapSelection;
    } else {
      executionContext.routeGraphAssist.routeMapSelection = routeMapSelection;
    }

    const payload = {
      action: 'routeGraph',
      mode,
      status: 'enabled',
      routeGraphAssist: createRouteGraphAssistSummary(executionContext),
      behavior:
        'Observation tools now may attach observe-only PageGraph/RouteMap metadata for this session. BrowserOS snapshots remain authoritative.',
      next: {
        inspect: { action: 'routeGraph', args: { mode: 'status' } },
        plan: { action: 'routeGraph', args: { mode: 'plan', task: '<user task>' } },
        useDuringTask:
          'Continue normal BrowserOS calls. get_active_page and take_snapshot can carry routeMapPlanningBrief when a provider is configured.',
        disable: { action: 'routeGraph', args: { mode: 'disable' } },
      },
    };

    return textResult(JSON.stringify(payload), {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      action: 'routeGraph',
      mode,
      toolCallId,
      routeGraphAssistEnabled: true,
    });
  }

  if (mode === 'disable') {
    const now = executionContext.now().toISOString();
    executionContext.routeGraphAssist.enabled = false;
    executionContext.routeGraphAssist.updatedAt = now;
    executionContext.routeGraphAssist.disabledAt = now;

    const payload = {
      action: 'routeGraph',
      mode,
      status: 'disabled',
      routeGraphAssist: createRouteGraphAssistSummary(executionContext),
      behavior:
        'Runtime returns to plain BrowserOS behavior unless the environment config has pageGraphEvidence.enabled=true.',
      next: {
        enable: { action: 'routeGraph', args: { mode: 'enable' } },
      },
    };

    return textResult(JSON.stringify(payload), {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      action: 'routeGraph',
      mode,
      toolCallId,
      routeGraphAssistEnabled: false,
    });
  }

  const configResult = resolveConfigResult(executionContext.options);
  if (!configResult.ok) {
    return createEnvironmentConfigFailure(configResult);
  }

  const selectorParams = createGatewaySelectorParams(rawParams);
  if (isParamFailure(selectorParams)) {
    return failedOpenClawResult(selectorParams);
  }
  const envId = normalizeEnvId(selectorParams.envId, BROWSEROS_OPENCLAW_TOOL_NAME);
  if (envId !== undefined && typeof envId !== 'string') {
    return failedOpenClawResult(envId);
  }
  const identity = normalizeIdentityParams(selectorParams, BROWSEROS_OPENCLAW_TOOL_NAME);
  if (isParamFailure(identity)) {
    return failedOpenClawResult(identity);
  }
  let envConfig = getBrowserOSOpenClawRootEnvironmentConfig(configResult.value);
  if (envId !== undefined || identity !== undefined) {
    const resolved = resolveBrowserOSOpenClawEnvironmentConfig(configResult.value, envId, identity);
    if (!resolved.ok) {
      return failedOpenClawResult({
        error: resolved.error,
        toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
        ...optionalEnvId(resolved.envId ?? envId),
        details: resolved.details,
      });
    }
    envConfig = resolved.config;
  }

  const configuredEvidence = envConfig.pageGraphEvidence;
  const skillDir =
    readGatewayString(rawParams, args, 'skillDir') ??
      executionContext.routeGraphAssist.skillDir ??
      configuredEvidence?.skillDir ??
      (configuredEvidence?.skillId === undefined
        ? undefined
        : `skills/${configuredEvidence.skillId}`) ??
    DEFAULT_ROUTE_GRAPH_SKILL_DIR;
  const graphPath =
    readGatewayString(rawParams, args, 'graphPath') ??
    executionContext.routeGraphAssist.graphPath ??
    configuredEvidence?.graphPath ??
    defaultRouteGraphPathForSkillDir(skillDir);
  const requestedGoal = readGatewayString(rawParams, args, 'goal');
  const requestedBrain = readGatewayString(rawParams, args, 'brain');
  const mcpUrl = deriveBrowserOSMcpUrl(envConfig);
  const nextEnableArgs = {
    mode: 'enable',
    ...(configuredEvidence?.skillId === undefined ? {} : { skillId: configuredEvidence.skillId }),
    skillDir,
    graphPath,
  };

  if (mode === 'build') {
    const payload = {
      action: 'routeGraph',
      mode,
      status: 'planned',
      routeGraphAssist: createRouteGraphAssistSummary(executionContext),
      buildPlan: createRouteGraphBuildPlan({
        skillDir,
        ...(mcpUrl === undefined ? {} : { mcpUrl }),
        ...(requestedGoal === undefined ? {} : { goal: requestedGoal }),
        ...(requestedBrain === undefined ? {} : { brain: requestedBrain }),
      }),
      next: {
        afterGraphApplied: {
          action: 'routeGraph',
          args: nextEnableArgs,
        },
      },
    };

    return textResult(JSON.stringify(payload), {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      action: 'routeGraph',
      mode,
      toolCallId,
    });
  }

  if (mode === 'plan') {
    return executeBrowserOSRouteGraphPlanTool({
      args,
      executionContext,
      graphPath,
      rawParams,
      skillDir,
      toolCallId,
    });
  }

  const payload = {
    action: 'routeGraph',
    mode,
    status: executionContext.routeGraphAssist.enabled ? 'enabled' : 'disabled',
    routeGraphAssist: createRouteGraphAssistSummary(executionContext),
    configuredPageGraphEvidence: {
      enabled: configuredEvidence?.enabled === true,
      ...(configuredEvidence?.skillId === undefined ? {} : { skillId: configuredEvidence.skillId }),
      ...(configuredEvidence?.skillDir === undefined
        ? {}
        : { skillDir: configuredEvidence.skillDir }),
      ...(configuredEvidence?.graphPath === undefined
        ? {}
        : { graphPath: configuredEvidence.graphPath }),
      ...(configuredEvidence?.routeMapSelection === undefined
        ? {}
        : { routeMapSelection: configuredEvidence.routeMapSelection }),
    },
    graphPath,
    next: {
      enable: {
        action: 'routeGraph',
        args: nextEnableArgs,
      },
      plan: {
        action: 'routeGraph',
        args: { mode: 'plan', skillDir, graphPath, task: '<user task>' },
      },
      buildPersistentGraph: { action: 'routeGraph', args: { mode: 'build', skillDir } },
      disable: { action: 'routeGraph', args: { mode: 'disable' } },
    },
  };

  return textResult(JSON.stringify(payload), {
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    action: 'routeGraph',
    mode,
    toolCallId,
    routeGraphAssistEnabled: executionContext.routeGraphAssist.enabled,
  });
}

function normalizeEnvironmentAddParams(
  executionContext: ToolExecutionContext,
  config: BrowserOSOpenClawPluginConfig,
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
  existingLocalRecord?: BrowserOSLocalEnvironmentRecord,
): ParamFailure | BrowserOSEnvironmentAddParams {
  const envId = readEnvironmentAddEnvId(rawParams);
  if (isParamFailure(envId)) {
    return envId;
  }
  if (envId === undefined) {
    return {
      ok: false,
      error: 'browseros environment context.envId is required for add',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    };
  }
  if (BROWSEROS_RESERVED_MANAGER_ENV_IDS.has(envId)) {
    return {
      ok: false,
      error:
        `browseros environment add cannot use reserved BrowserOS envId "${envId}"; choose a unique controlled shop envId`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId,
    };
  }

  const existingConfig = existingLocalRecord?.config;
  const serverPort = readOptionalPortParam(
    rawParams.serverPort ?? args.serverPort,
    'serverPort',
    BROWSEROS_OPENCLAW_TOOL_NAME,
  );
  if (serverPort !== undefined && typeof serverPort !== 'number') {
    return serverPort;
  }

  const loginUrl = readOptionalHttpUrlParam(
    rawParams.loginUrl ?? args.loginUrl,
    'loginUrl',
    BROWSEROS_OPENCLAW_TOOL_NAME,
  );
  if (loginUrl !== undefined && typeof loginUrl !== 'string') {
    return loginUrl;
  }

  const homeUrl = readOptionalHttpUrlParam(
    rawParams.homeUrl ?? args.homeUrl,
    'homeUrl',
    BROWSEROS_OPENCLAW_TOOL_NAME,
  );
  if (homeUrl !== undefined && typeof homeUrl !== 'string') {
    return homeUrl;
  }

  const proxy = readOptionalStringParam(
    rawParams.proxy ?? args.proxy,
    'proxy',
    BROWSEROS_OPENCLAW_TOOL_NAME,
  );
  if (proxy !== undefined && typeof proxy !== 'string') {
    return proxy;
  }

  const enabled = readOptionalBooleanParam(
    rawParams.enabled ?? args.enabled,
    'enabled',
    BROWSEROS_OPENCLAW_TOOL_NAME,
  );
  if (enabled !== undefined && typeof enabled !== 'boolean') {
    return enabled;
  }

  let allocatedPorts: BrowserOSLocalEnvironmentPorts;
  try {
    allocatedPorts =
      serverPort === undefined
        ? (readEnvironmentPorts(existingLocalRecord?.config) ??
          allocateBrowserOSLocalEnvironmentPorts(config))
        : allocateBrowserOSLocalEnvironmentPorts(config, serverPort);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId,
    };
  }

  const effectiveLoginUrl = loginUrl ?? existingConfig?.loginUrl;
  const effectiveHomeUrl = homeUrl ?? existingConfig?.homeUrl;
  const effectiveProxy = proxy ?? existingConfig?.proxy;
  const effectiveEnabled = enabled ?? existingConfig?.enabled ?? true;

  return {
    envId,
    ports: allocatedPorts,
    enabled: effectiveEnabled,
    upgradedExistingLocalEnvironment: existingLocalRecord !== undefined,
    ...(effectiveLoginUrl === undefined ? {} : { loginUrl: effectiveLoginUrl }),
    ...(effectiveHomeUrl === undefined ? {} : { homeUrl: effectiveHomeUrl }),
    ...(effectiveProxy === undefined ? {} : { proxy: effectiveProxy }),
    config: createBrowserOSLocalEnvironmentConfig({
      options: executionContext.options,
      baseConfig: {
        ...config,
        ...existingLocalRecord?.config,
      },
      envId,
      ports: allocatedPorts,
      enabled: effectiveEnabled,
      ...(effectiveLoginUrl === undefined ? {} : { loginUrl: effectiveLoginUrl }),
      ...(effectiveHomeUrl === undefined ? {} : { homeUrl: effectiveHomeUrl }),
      ...(effectiveProxy === undefined ? {} : { proxy: effectiveProxy }),
    }),
  };
}

function executeBrowserOSEnvironmentAddTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  config: BrowserOSOpenClawPluginConfig,
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): TextToolResult<Record<string, unknown>> {
  const existingState = readLocalEnvironmentState(executionContext.options);
  const requestedEnvId = readEnvironmentAddEnvId(rawParams);
  if (isParamFailure(requestedEnvId)) {
    return failedOpenClawResult(requestedEnvId);
  }
  const existingLocalRecord =
    requestedEnvId === undefined ? undefined : existingState.environments[requestedEnvId];

  const addParams = normalizeEnvironmentAddParams(
    executionContext,
    config,
    rawParams,
    args,
    existingLocalRecord,
  );
  if (isParamFailure(addParams)) {
    return failedOpenClawResult(addParams);
  }

  const staticConfigResult = resolveStaticConfigResult(executionContext.options);
  if (!staticConfigResult.ok) {
    return createEnvironmentConfigFailure(staticConfigResult);
  }
  if (staticConfigResult.value.environments?.[addParams.envId] !== undefined) {
    return createBrowserOSGatewayFailure('BrowserOS environment is already configured', {
      action: 'environment',
      mode: 'add',
      envId: addParams.envId,
      configPath: `${BROWSEROS_OPENCLAW_CONFIG_PATH}.environments.${addParams.envId}`,
      configuredEnvironment: true,
    });
  }

  const managerBackedEnvironment = maybeCreateBrowserOSManagerBackedEnvironment({
    executionContext,
    config,
    addParams,
  });
  if (!managerBackedEnvironment.ok) {
    return failedOpenClawResult(managerBackedEnvironment);
  }

  const managerBacked = managerBackedEnvironment.value;
  const hadExistingLocalRecord = existingLocalRecord !== undefined;
  const environmentConfig = managerBacked?.config ?? addParams.config;
  const environmentPorts = managerBacked?.ports ?? addParams.ports;
  const state = existingState;
  const now = executionContext.now().toISOString();
  if (managerBacked === undefined) {
    state.environments[addParams.envId] = {
      envId: addParams.envId,
      config: environmentConfig,
      createdAt: state.environments[addParams.envId]?.createdAt ?? now,
      updatedAt: now,
    };
  } else {
    delete state.environments[addParams.envId];
  }
  const managerConfig = readBrowserOSManagerPluginConfig(executionContext.options, staticConfigResult.value);
  if (managerBacked !== undefined && managerConfig?.ok !== true) {
    return failedOpenClawResult({
      error:
        managerConfig?.error ??
        `BrowserOS shop manager registered environment "${addParams.envId}" but did not export it`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: addParams.envId,
      details: managerConfig?.details ?? {
        action: 'environment',
        mode: 'add',
        manager: managerBacked.manager,
      },
    });
  }
  const mergedStaticConfig = mergeBrowserOSManagerConfig(
    staticConfigResult.value,
    managerConfig?.ok === true ? managerConfig.config : undefined,
  );
  const instanceValidation = validateOneBrowserOSInstancePerEnvironment(
    mergeBrowserOSPluginConfig(mergedStaticConfig, state),
  );
  if (instanceValidation !== undefined && !instanceValidation.ok) {
    return failedOpenClawResult({
      error: instanceValidation.error,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId: addParams.envId,
      details: instanceValidation.details,
    });
  }
  let statePath = resolveBrowserOSLocalEnvironmentStatePath(executionContext.options);
  if (managerBacked === undefined) {
    statePath = writeLocalEnvironmentState(executionContext.options, state);
  } else if (typeof managerBacked.manager.statePath === 'string') {
    statePath = managerBacked.manager.statePath;
  }
  const mergedConfig = mergeBrowserOSPluginConfig(mergedStaticConfig, state);
  const environment = getControlledEnvironmentSummaries(executionContext, mergedConfig).find(
    (shop) => shop.envId === addParams.envId,
  );
  const mcpUrl = deriveBrowserOSMcpUrl(environmentConfig);
  const payload = {
    action: 'environment',
    mode: 'add',
    status: addParams.upgradedExistingLocalEnvironment ? 'updated' : 'added',
    context: { envId: addParams.envId },
    environment,
    persisted: {
      statePath,
      configPath: `${BROWSEROS_OPENCLAW_CONFIG_PATH}.environments.${addParams.envId}`,
      durable: true,
      source: managerBacked === undefined ? 'openclaw-local-state' : 'browseros-shop-manager',
      upgradedExistingLocalEnvironment: addParams.upgradedExistingLocalEnvironment,
    },
    lifecycle: {
      ports: environmentPorts,
      mcpUrl: mcpUrl === undefined ? undefined : summarizeMcpUrl(mcpUrl),
      autoAllocatedServerPort: rawParams.serverPort === undefined && args.serverPort === undefined,
      inheritedStartCommand: environmentConfig.lifecycle?.startCommand !== undefined,
      autoConfiguredStartCommand: managerBacked !== undefined,
      ...(managerBacked?.manager === undefined
        ? {}
        : { manager: managerBacked.manager }),
    },
    next: {
      list: { action: 'environment', mode: 'list' },
      confirm: { action: 'environment', mode: 'confirm', context: { envId: addParams.envId } },
      login:
        addParams.config.loginUrl === undefined
          ? 'Configure loginUrl/homeUrl before opening a first-run login flow.'
          : 'Open the configured loginUrl in this shop profile, complete human login, then mark login state ready through configuration or local state.',
    },
    audit: {
      toolCallId,
      timestamp: now,
      envId: addParams.envId,
      ports: environmentPorts,
      upgradedExistingLocalEnvironment: addParams.upgradedExistingLocalEnvironment,
      ...(managerBacked?.manager === undefined
        ? {}
        : { manager: managerBacked.manager }),
    },
  };

  return textResult(JSON.stringify(payload), {
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    action: 'environment',
    mode: 'add',
    envId: addParams.envId,
    environmentStatus: addParams.upgradedExistingLocalEnvironment ? 'updated' : 'added',
    serverPort: environmentPorts.server,
    cdpPort: environmentPorts.cdp,
    extensionPort: environmentPorts.extension,
    statePath,
    autoConfiguredStartCommand: managerBacked !== undefined,
    upgradedExistingLocalEnvironment: addParams.upgradedExistingLocalEnvironment,
  });
}

function createEnvironmentMutationContext(
  executionContext: ToolExecutionContext,
  envId: string,
  mode: 'disable' | 'delete',
): BrowserOSEnvironmentMutationContextResult {
  const state = readLocalEnvironmentState(executionContext.options);
  const record = state.environments[envId];
  const statePath = resolveBrowserOSLocalEnvironmentStatePath(executionContext.options);
  const staticConfigResult = resolveStaticConfigResult(executionContext.options);
  if (!staticConfigResult.ok) {
    return {
      ok: false,
      error: staticConfigResult.error,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId,
    };
  }

  const configuredConfig = staticConfigResult.value.environments?.[envId];
  const configuredEnvironment = configuredConfig !== undefined;
  if (configuredEnvironment) {
    return {
      ok: false,
      error: `BrowserOS environment "${envId}" is defined by OpenClaw configuration`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId,
      details: {
        action: 'environment',
        mode,
        localStatePath: statePath,
        configPath: `${BROWSEROS_OPENCLAW_CONFIG_PATH}.environments.${envId}`,
        configuredEnvironment: true,
        next: {
          updateOpenClawConfig:
            'This environment comes from OpenClaw configuration. Remove it from OpenClaw config; BrowserOS manager-backed environments should live in manager state only.',
        },
      },
    };
  }

  const managerConfig = readBrowserOSManagerPluginConfig(
    executionContext.options,
    staticConfigResult.value,
  );
  const resolvedConfig = mergeBrowserOSPluginConfig(
    mergeBrowserOSManagerConfig(
      staticConfigResult.value,
      managerConfig?.ok === true ? managerConfig.config : undefined,
    ),
    state,
  );
  const resolvedEnvironmentResult = resolveBrowserOSOpenClawEnvironmentConfig(
    resolvedConfig,
    envId,
  );
  const resolvedConfigEnvironment = resolvedEnvironmentResult.ok
    ? resolvedEnvironmentResult.config
    : undefined;
  const effectiveRecord =
    resolvedConfigEnvironment === undefined
      ? record
      : {
          envId,
          config: resolvedConfigEnvironment,
          createdAt:
            record !== undefined && !isBrowserOSShopManagerEnvironment(record.config)
              ? record.createdAt
              : new Date(0).toISOString(),
          updatedAt:
            record !== undefined && !isBrowserOSShopManagerEnvironment(record.config)
              ? record.updatedAt
              : new Date(0).toISOString(),
        };

  if (effectiveRecord === undefined) {
    return {
      ok: false,
      error: `BrowserOS environment "${envId}" is not managed by local BrowserOS shop state`,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      envId,
      details: {
        action: 'environment',
        mode,
        localStatePath: statePath,
        configPath: `${BROWSEROS_OPENCLAW_CONFIG_PATH}.environments.${envId}`,
        configuredEnvironment: false,
        next: { list: { action: 'environment', mode: 'list' } },
      },
    };
  }

  return {
    ok: true,
    value: {
      state,
      record: effectiveRecord,
      statePath,
      staticConfig: staticConfigResult.value,
      resolvedConfig,
      configuredEnvironment,
    },
  };
}

function clearEnvironmentRuntimeSelections(
  executionContext: ToolExecutionContext,
  envId: string,
): void {
  executionContext.confirmedEnvironments.delete(envId);
}

function executeBrowserOSEnvironmentDisableTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  envId: string,
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): TextToolResult<Record<string, unknown>> {
  const mutationContext = createEnvironmentMutationContext(executionContext, envId, 'disable');
  if (!mutationContext.ok) {
    return failedOpenClawResult(mutationContext);
  }
  const localContext = mutationContext.value;

  const now = executionContext.now().toISOString();
  const reason = readGatewayString(rawParams, args, 'reason');
  const previousConfig = localContext.record.config;
  const disabledConfig: BrowserOSOpenClawEnvironmentConfig = {
    ...previousConfig,
    enabled: false,
    metadata: {
      ...(previousConfig.metadata ?? {}),
      disabledAt: now,
      disabledBy: BROWSEROS_OPENCLAW_TOOL_NAME,
      ...(reason === undefined ? {} : { disableReason: reason }),
    },
  };
  const {
    deletedAt: _deletedAt,
    deletedBy: _deletedBy,
    deleteReason: _deleteReason,
    ...activeRecord
  } = localContext.record;
  localContext.state.environments[envId] = {
    ...activeRecord,
    config: disabledConfig,
    updatedAt: now,
  };

  const statePath = writeLocalEnvironmentState(executionContext.options, localContext.state);
  clearEnvironmentRuntimeSelections(executionContext, envId);
  const mergedConfig = mergeBrowserOSPluginConfig(localContext.resolvedConfig, localContext.state);
  const environment = getControlledEnvironmentSummaries(executionContext, mergedConfig).find(
    (shop) => shop.envId === envId,
  );
  const payload = {
    action: 'environment',
    mode: 'disable',
    status: 'disabled',
    context: { envId },
    environment,
    persisted: {
      statePath,
      durable: true,
    },
    audit: {
      toolCallId,
      timestamp: now,
      envId,
      ...(reason === undefined ? {} : { reason }),
    },
    next: {
      list: { action: 'environment', mode: 'list' },
      enable:
        'Re-enable by updating the local BrowserOS shop state or adding the shop again after delete.',
    },
  };

  return textResult(JSON.stringify(payload), {
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    action: 'environment',
    mode: 'disable',
    envId,
    statePath,
  });
}

function executeBrowserOSEnvironmentDeleteTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  envId: string,
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): TextToolResult<Record<string, unknown>> {
  const mutationContext = createEnvironmentMutationContext(executionContext, envId, 'delete');
  if (!mutationContext.ok) {
    return failedOpenClawResult(mutationContext);
  }
  const localContext = mutationContext.value;

  const deleteFiles = readOptionalBooleanParam(
    rawParams.deleteFiles ?? args.deleteFiles,
    'deleteFiles',
    BROWSEROS_OPENCLAW_TOOL_NAME,
  );
  if (deleteFiles !== undefined && typeof deleteFiles !== 'boolean') {
    return failedOpenClawResult(deleteFiles);
  }

  const now = executionContext.now().toISOString();
  const reason = readGatewayString(rawParams, args, 'reason');
  const deletedRecord = localContext.record;
  let deletedPath: string | undefined;
  let deletedPaths: string[] = [];
  let removedEnvIds = [envId];
  let statePath = localContext.statePath;
  let mergedConfig: BrowserOSOpenClawPluginConfig;
  const managerBacked = isBrowserOSShopManagerEnvironment(deletedRecord.config);

  if (managerBacked) {
    const managerRemoval = removeBrowserOSManagerShop({
      executionContext,
      config: localContext.resolvedConfig,
      envId,
      deleteFiles: deleteFiles === true,
    });
    if (!managerRemoval.ok) {
      if (!localContext.configuredEnvironment) {
        return failedOpenClawResult(managerRemoval);
      }

      localContext.state.environments[envId] = {
        ...deletedRecord,
        deletedAt: now,
        deletedBy: BROWSEROS_OPENCLAW_TOOL_NAME,
        ...(reason === undefined ? {} : { deleteReason: reason }),
        updatedAt: now,
      };
    } else {
      deletedPath = managerRemoval.deletedPath;
      deletedPaths = managerRemoval.deletedPaths ?? (deletedPath === undefined ? [] : [deletedPath]);
      removedEnvIds = managerRemoval.removedEnvIds ?? [envId];
      if (localContext.configuredEnvironment) {
        localContext.state.environments[envId] = {
          ...deletedRecord,
          deletedAt: now,
          deletedBy: BROWSEROS_OPENCLAW_TOOL_NAME,
          ...(reason === undefined ? {} : { deleteReason: reason }),
          updatedAt: now,
        };
      } else {
        delete localContext.state.environments[envId];
      }
    }
  } else {
    delete localContext.state.environments[envId];
    try {
      deletedPath = assertLocalEnvironmentRootIsManaged(executionContext.options, envId);
      rmSync(deletedPath, { recursive: true, force: true });
      deletedPaths = [deletedPath];
    } catch (error) {
      return createBrowserOSGatewayFailure(error instanceof Error ? error.message : String(error), {
        action: 'environment',
        mode: 'delete',
        envId,
        statePath,
        deleteFiles: true,
      });
    }
  }

  if (Object.keys(localContext.state.environments).length > 0 || existsSync(statePath)) {
    statePath = writeLocalEnvironmentState(executionContext.options, localContext.state);
  }
  clearEnvironmentRuntimeSelections(executionContext, envId);

  if (managerBacked) {
    const managerConfig = readBrowserOSManagerPluginConfig(
      executionContext.options,
      localContext.staticConfig,
    );
    mergedConfig = mergeBrowserOSPluginConfig(
      mergeBrowserOSManagerConfig(
        localContext.staticConfig,
        managerConfig?.ok === true ? managerConfig.config : undefined,
      ),
      localContext.state,
    );
  } else {
    mergedConfig = mergeBrowserOSPluginConfig(localContext.resolvedConfig, localContext.state);
  }

  const payload = {
    action: 'environment',
    mode: 'delete',
    status: 'deleted',
    context: { envId },
    deleteFiles: true,
    cleanDelete: true,
    ...(deletedPath === undefined ? {} : { deletedPath }),
    deletedPaths,
    removedEnvIds,
    persisted: {
      statePath,
      durable: true,
    },
    deletedEnvironment: {
      envId: deletedRecord.envId,
      createdAt: deletedRecord.createdAt,
      updatedAt: deletedRecord.updatedAt,
    },
    remainingControlledShops: getControlledEnvironmentSummaries(executionContext, mergedConfig),
    audit: {
      toolCallId,
      timestamp: now,
      envId,
      deleteFiles: true,
      cleanDelete: true,
      ...(reason === undefined ? {} : { reason }),
    },
    next: {
      list: { action: 'environment', mode: 'list' },
      addAgain: { action: 'environment', mode: 'add', context: { envId } },
    },
  };

  return textResult(JSON.stringify(payload), {
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    action: 'environment',
    mode: 'delete',
    envId,
    statePath,
    deleteFiles: true,
    cleanDelete: true,
    ...(deletedPath === undefined ? {} : { deletedPath }),
  });
}

function executeBrowserOSEnvironmentTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): TextToolResult<Record<string, unknown>> {
  const configResult = resolveConfigResult(executionContext.options);
  if (!configResult.ok) {
    return createEnvironmentConfigFailure(configResult);
  }

  const mode = readEnvironmentMode(rawParams, args);
  if (mode === undefined) {
    return createBrowserOSGatewayFailure('browseros environment mode is not supported', {
      supportedModes: ['list', 'confirm', 'add', 'delete'],
    });
  }

  const config = configResult.value;
  if (mode === 'list') {
    const payload = createEnvironmentListPayload(executionContext, config);
    return textResult(JSON.stringify(payload), {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      action: 'environment',
      mode,
      controlledShopCount: (payload.controlledShops as unknown[]).length,
    });
  }

  const envId = readGatewayEnvId(rawParams);
  if (isParamFailure(envId)) {
    return failedOpenClawResult(envId);
  }

  if (mode === 'add') {
    return executeBrowserOSEnvironmentAddTool(
      executionContext,
      toolCallId,
      config,
      rawParams,
      args,
    );
  }

  if (envId === undefined) {
    const payload = createEnvironmentListPayload(executionContext, config);
    return createBrowserOSGatewayFailure('browseros environment context.envId is required', {
      action: 'environment',
      mode,
      selectionRequired: true,
      ...payload,
    });
  }

  if (mode === 'delete') {
    return executeBrowserOSEnvironmentDeleteTool(
      executionContext,
      toolCallId,
      envId,
      rawParams,
      args,
    );
  }

  const resolved = resolveBrowserOSOpenClawEnvironmentConfig(config, envId);
  if (!resolved.ok) {
    return failedOpenClawResult({
      error: resolved.error,
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      ...optionalEnvId(resolved.envId ?? envId),
      details: resolved.details,
    });
  }

  if (mode === 'confirm') {
    const crossShopFallbackFailure = createCrossShopFallbackFailure({
      executionContext,
      requestedEnvId: resolved.envId,
      action: 'environment',
      mode,
    });
    if (crossShopFallbackFailure !== undefined) {
      return crossShopFallbackFailure;
    }

    const environment = getControlledEnvironmentSummaries(executionContext, config).find(
      (shop) => shop.envId === resolved.envId,
    );
    const confirmation = rememberShopConfirmation({
      executionContext,
      envId: resolved.envId,
      toolCallId,
    });
    const shopConfirmationId = confirmation.confirmationId;
    const payload = {
      action: 'environment',
      mode,
      status: 'confirmed',
      context: { envId: resolved.envId },
      shopConfirmationId,
      environment,
      confirmation: {
        remembered: true,
        confirmedAt: confirmation.confirmedAt,
        note: 'The runtime remembers this envId for the current session. Future shop-affecting calls may pass the same context.envId without asking the user again.',
      },
      next: {
        native: {
          action: 'native',
          context: { envId: resolved.envId },
          toolName: '<BrowserOS native tool name>',
          args: '<BrowserOS native parameters>',
          shopConfirmationId,
        },
        directTool: {
          toolName: 'browseros_<native tool name>',
          parameters: {
            envId: resolved.envId,
            shopConfirmationId,
            '<BrowserOS native parameter>': '<value>',
          },
        },
      },
    };

    return textResult(JSON.stringify(payload), {
      status: 'ok',
      toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
      action: 'environment',
      mode,
      envId: resolved.envId,
      shopConfirmationId,
      confirmationRemembered: true,
    });
  }

  return createBrowserOSGatewayFailure('browseros environment mode is not supported', {
    supportedModes: ['list', 'confirm', 'add', 'delete'],
    action: 'environment',
    mode,
    envId: resolved.envId,
  });
}

function shouldRequireShopConfirmation(
  config: BrowserOSOpenClawPluginConfig,
  toolName: string,
): boolean {
  return hasControlledEnvironmentTable(config) && !BROWSEROS_READONLY_TOOL_NAME_SET.has(toolName);
}

function shouldRequireExactEnvId(config: BrowserOSOpenClawPluginConfig): boolean {
  return hasControlledEnvironmentTable(config);
}

function createShopSelectionRequiredResult(params: {
  executionContext: ToolExecutionContext;
  config: BrowserOSOpenClawPluginConfig;
  nativeParams: NativeToolParams;
  reason: string;
  requestedEnvId?: string;
}): TextToolResult<Record<string, unknown>> {
  const listPayload = createEnvironmentListPayload(
    params.executionContext,
    params.config,
    params.requestedEnvId,
  );
  const payload = {
    status: 'selection_required',
    reason: params.reason,
    toolName: params.nativeParams.toolName,
    requestedEnvId: params.requestedEnvId ?? null,
    ...listPayload,
    next: {
      callFirst: { action: 'environment', mode: 'list' },
      afterUserConfirms: {
        action: 'environment',
        mode: 'confirm',
        context: { envId: params.requestedEnvId ?? '<chosen-env-id>' },
      },
      thenRetryNativeWith: {
        action: 'native',
        context: { envId: params.requestedEnvId ?? '<confirmed-env-id>' },
        toolName: params.nativeParams.toolName,
        args: params.nativeParams.args,
        shopConfirmationId: '<shopConfirmationId returned by environment confirm>',
      },
      thenRetryDirectToolWith: {
        toolName: createBrowserOSOpenClawNamespacedToolName(params.nativeParams.toolName),
        parameters: {
          envId: params.requestedEnvId ?? '<confirmed-env-id>',
          shopConfirmationId: '<shopConfirmationId returned by environment confirm>',
          ...params.nativeParams.args,
        },
      },
    },
  };

  return failedOpenClawResult({
    error: 'BrowserOS shop selection is required before this native operation',
    toolName: BROWSEROS_OPENCLAW_TOOL_NAME,
    ...optionalEnvId(params.requestedEnvId),
    details: {
      action: 'native',
      selectionRequired: true,
      selectionStatus: 'selection_required',
      reason: params.reason,
      nativeToolName: params.nativeParams.toolName,
      payload,
    },
  });
}

function validateGatewayShopConfirmation(
  executionContext: ToolExecutionContext,
  nativeParams: NativeToolParams,
): TextToolResult<Record<string, unknown>> | undefined {
  const configResult = resolveConfigResult(executionContext.options);
  if (!configResult.ok) {
    return createEnvironmentConfigFailure(configResult);
  }

  const config = configResult.value;
  if (
    shouldRequireExactEnvId(config) &&
    (nativeParams.envId === undefined || nativeParams.contextEnvId !== true)
  ) {
    return createShopSelectionRequiredResult({
      executionContext,
      config,
      nativeParams,
      reason: 'missing_exact_context_env_id',
    });
  }

  if (!shouldRequireShopConfirmation(config, nativeParams.toolName)) {
    return undefined;
  }

  const confirmedEnvId = nativeParams.envId;
  if (confirmedEnvId === undefined) {
    return createShopSelectionRequiredResult({
      executionContext,
      config,
      nativeParams,
      reason: 'missing_exact_context_env_id',
    });
  }

  const controlledShops = getControlledEnvironmentSummaries(executionContext, config);
  if (!controlledShops.some((shop) => shop.envId === confirmedEnvId)) {
    return createShopSelectionRequiredResult({
      executionContext,
      config,
      nativeParams,
      reason: 'unknown_context_env_id',
      requestedEnvId: confirmedEnvId,
    });
  }

  const confirmation = executionContext.confirmedEnvironments.get(confirmedEnvId);
  if (confirmation === undefined) {
    return createShopSelectionRequiredResult({
      executionContext,
      config,
      nativeParams,
      reason: 'missing_shop_confirmation_id',
      requestedEnvId: confirmedEnvId,
    });
  }

  if (
    nativeParams.shopConfirmationId !== undefined &&
    nativeParams.shopConfirmationId !== confirmation.confirmationId
  ) {
    return createShopSelectionRequiredResult({
      executionContext,
      config,
      nativeParams,
      reason: 'mismatched_shop_confirmation_id',
      requestedEnvId: confirmedEnvId,
    });
  }

  return undefined;
}

function readGatewayNativeToolName(
  rawParams: Record<string, unknown>,
  args: Record<string, unknown>,
): string | undefined {
  const rawToolName = rawParams.toolName ?? args.toolName;
  return typeof rawToolName === 'string' && rawToolName.trim().length > 0
    ? rawToolName.trim()
    : undefined;
}

async function executeBrowserOSGatewayTool(
  executionContext: ToolExecutionContext,
  toolCallId: string,
  params: unknown,
): Promise<TextToolResult<Record<string, unknown>>> {
  if (!isRecord(params)) {
    return createBrowserOSGatewayFailure('browseros tool parameters must be an object');
  }

  const misplacedRootKeys = findMisnestedBrowserOSGatewayArgs(params);
  if (misplacedRootKeys.length > 0) {
    return createBrowserOSGatewayMisnestedArgsFailure(params, misplacedRootKeys);
  }

  const args = readGatewayArgs(params);
  if (isParamFailure(args)) {
    return failedOpenClawResult(args);
  }
  const selectorParams = createGatewaySelectorParams(params);
  if (isParamFailure(selectorParams)) {
    return failedOpenClawResult(selectorParams);
  }

  const action =
    getBrowserOSGatewayAction(params) ?? (Object.keys(params).length === 0 ? 'environment' : undefined);
  if (params.action !== undefined && action === undefined) {
    return createBrowserOSGatewayFailure('browseros.action is not supported', {
      action: params.action,
      supportedActions: [...browserOSGatewayActions],
    });
  }

  if (action === undefined || action === 'native') {
    const nativeToolName = readGatewayNativeToolName(params, args);
    if (nativeToolName === undefined) {
      return createBrowserOSGatewayFailure(
        action === 'native'
          ? 'browseros.toolName is required for action native'
          : 'browseros.action or browseros.toolName is required',
        { action: action ?? null },
      );
    }

    if (!executionContext.gatewayDiscovery.quickReferenceSeen) {
      return createQuickReferenceRequiredFailure({ action: 'native', toolName: nativeToolName });
    }
    if (!executionContext.gatewayDiscovery.schemaToolNames.has(nativeToolName)) {
      return createSchemaRequiredBeforeNativeFailure(nativeToolName);
    }

    const nativeArgs = omitKeys(args, ['toolName']);
    const signature = createGatewayNativeCallSignature({
      toolName: nativeToolName,
      selectorParams,
      args: nativeArgs,
      shopConfirmationId: params.shopConfirmationId,
    });
    const loopGuardFailure = checkGatewayNativeLoopGuard(
      executionContext,
      nativeToolName,
      signature,
    );
    if (loopGuardFailure !== undefined) {
      return loopGuardFailure;
    }

    const result = await executeGatewayNativeTool(
      executionContext,
      toolCallId,
      params,
      nativeToolName,
      nativeArgs,
    );
    recordGatewayNativeCall({
      executionContext,
      signature,
      toolName: nativeToolName,
      result,
    });
    return result;
  }

  switch (action) {
    case 'discover':
      return createBrowserOSGatewayDiscoveryResult(executionContext, params, args);
    case 'environment':
      return executeBrowserOSEnvironmentTool(executionContext, toolCallId, params, args);
    case 'routeGraph':
      return executeBrowserOSRouteGraphTool(executionContext, toolCallId, params, args);
    case 'status':
      return executeBrowserOSStatusTool(
        executionContext,
        toolCallId,
        createGatewayActionParams(params, args),
      );
  }
}

function getBrowserOSToolDescription(toolName: string): string {
  return (
    browserOSTools.find((tool) => tool.name === toolName)?.description ??
    `Call BrowserOS native MCP tool "${toolName}".`
  );
}

export function createBrowserOSOpenClawNamespacedTool(
  toolName: string,
  options: BrowserOSOpenClawToolOptions = {},
): AnyAgentTool {
  const executionContext = createToolExecutionContext(options);

  return createBrowserOSOpenClawNamespacedToolFromContext(toolName, executionContext);
}

function createBrowserOSOpenClawNamespacedToolFromContext(
  toolName: string,
  executionContext: ToolExecutionContext,
): AnyAgentTool {
  const openClawToolName = createBrowserOSOpenClawNamespacedToolName(toolName);

  return {
    label: 'BrowserOS',
    name: openClawToolName,
    description: `${getBrowserOSToolDescription(toolName)} Arguments are passed through to BrowserOS native MCP tool "${toolName}". Read-only tools work by default; interactive, write, and sensitive tools require allowlist configuration.`,
    parameters: getBrowserOSOpenClawDirectNativeToolParameters(
      toolName,
    ) as AnyAgentTool['parameters'],
    execute: async (toolCallId, params) => {
      const normalizedParams = normalizeNamespacedToolParams(toolName, params);
      if (normalizedParams.ok === false) {
        return failedOpenClawResult(normalizedParams);
      }

      return executeBrowserOSNativeTool(executionContext, toolCallId, normalizedParams.value);
    },
  };
}

function createBrowserOSOpenClawDerivedToolFromContext(
  openClawToolName: string,
  executionContext: ToolExecutionContext,
): AnyAgentTool {
  if (openClawToolName === BROWSEROS_OPENCLAW_TYPE_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Focus an input element, optionally clear it, type text through BrowserOS fill, and optionally press a submit key.',
      parameters: browserOSOpenClawTypeToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSTypeTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Read fixed viewport, visual viewport, screen, and scroll metadata through BrowserOS evaluate_script. Requires evaluate_script to be allowlisted.',
      parameters: browserOSOpenClawGetViewportToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSGetViewportTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Request a BrowserOS page viewport resize through a fixed evaluate_script command and return requested and actual viewport metadata. Requires evaluate_script to be allowlisted.',
      parameters: browserOSOpenClawSetViewportToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSSetViewportTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_WAIT_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Wait for time to pass or poll the current BrowserOS page snapshot until text or regex appears.',
      parameters: browserOSOpenClawWaitToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSWaitTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Poll BrowserOS accessibility snapshots until the page is stable across consecutive observations. Requires take_snapshot when allowlist is non-empty.',
      parameters: browserOSOpenClawWaitForStablePageToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSWaitForStablePageTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Poll fixed BrowserOS page idle probes until readyState, DOM mutation, resource timing, and Long Tasks signals are quiet. Requires evaluate_script to be allowlisted.',
      parameters: browserOSOpenClawWaitForPageIdleToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSWaitForPageIdleTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Poll BrowserOS accessibility snapshots until the page is stable, then capture a native screenshot. Requires take_snapshot and take_screenshot when allowlist is non-empty.',
      parameters: browserOSOpenClawTakeStableScreenshotToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSTakeStableScreenshotTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_STATUS_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Check BrowserOS MCP reachability and active page state through readonly list_pages and get_active_page probes.',
      parameters: browserOSOpenClawStatusToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSStatusTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Read a unified current page context from BrowserOS get_active_page and an optional take_snapshot observation.',
      parameters: browserOSOpenClawGetPageContextToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSGetPageContextTool(executionContext, toolCallId, params),
    };
  }

  if (openClawToolName === BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description:
        'Resolve the current OpenClaw chat image attachments to local file paths for BrowserOS upload_file. Call this before browseros_upload_file when the user says to upload image 1, image 2, or an attached chat image.',
      parameters: browserOSOpenClawGetAttachmentPathsToolParameters as AnyAgentTool['parameters'],
      execute: (toolCallId, params) =>
        executeBrowserOSGetAttachmentPathsTool(executionContext, toolCallId, params),
    };
  }

  const navigationSpecs: Record<string, { script: string; successText: string }> = {
    [BROWSEROS_OPENCLAW_RELOAD_PAGE_TOOL_NAME]: {
      script: 'window.location.reload();',
      successText: 'BrowserOS page reload requested.',
    },
    [BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME]: {
      script: 'window.history.back();',
      successText: 'BrowserOS page back navigation requested.',
    },
    [BROWSEROS_OPENCLAW_GO_FORWARD_TOOL_NAME]: {
      script: 'window.history.forward();',
      successText: 'BrowserOS page forward navigation requested.',
    },
  };
  const spec = navigationSpecs[openClawToolName];
  if (spec === undefined) {
    return {
      label: 'BrowserOS',
      name: openClawToolName,
      description: 'Unknown BrowserOS derived tool.',
      parameters: browserOSOpenClawDerivedNavigationToolParameters as AnyAgentTool['parameters'],
      execute: async () =>
        failedOpenClawResult({
          error: `Unknown BrowserOS derived tool "${openClawToolName}"`,
          toolName: openClawToolName,
        }),
    };
  }

  return {
    label: 'BrowserOS',
    name: openClawToolName,
    description:
      'Run a BrowserOS page navigation command through the native evaluate_script MCP tool. Requires evaluate_script to be allowlisted.',
    parameters: browserOSOpenClawDerivedNavigationToolParameters as AnyAgentTool['parameters'],
    execute: (toolCallId, params) =>
      executeBrowserOSNavigationDerivedTool(executionContext, toolCallId, params, {
        openClawToolName,
        ...spec,
      }),
  };
}

export function createBrowserOSOpenClawCompactTools(
  options: BrowserOSOpenClawToolOptions = {},
): AnyAgentTool[] {
  const executionContext = createToolExecutionContext(options);

  return [createBrowserOSOpenClawToolFromContext(executionContext)];
}

export function createBrowserOSOpenClawTools(
  options: BrowserOSOpenClawToolOptions = {},
): AnyAgentTool[] {
  const executionContext = createToolExecutionContext(options);

  return [
    createBrowserOSOpenClawToolFromContext(executionContext),
    createBrowserOSOpenClawDerivedToolFromContext(
      BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
      executionContext,
    ),
    ...browserOSOpenClawCoreNativeToolNames.map((toolName) =>
      createBrowserOSOpenClawNamespacedToolFromContext(toolName, executionContext),
    ),
  ];
}

export function createBrowserOSOpenClawFullTools(
  options: BrowserOSOpenClawToolOptions = {},
): AnyAgentTool[] {
  const executionContext = createToolExecutionContext(options);

  return [
    createBrowserOSOpenClawToolFromContext(executionContext),
    ...browserOSTools.map((tool) =>
      createBrowserOSOpenClawNamespacedToolFromContext(tool.name, executionContext),
    ),
    ...browserOSOpenClawDerivedToolNames.map((toolName) =>
      createBrowserOSOpenClawDerivedToolFromContext(toolName, executionContext),
    ),
  ];
}
